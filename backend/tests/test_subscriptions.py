import pytest
from httpx import AsyncClient
from unittest.mock import MagicMock, patch

from backend.app.core.config import settings


@pytest.mark.asyncio
async def test_get_current_subscription_default_free(client: AsyncClient):
    """Workspace defaults to the Free plan with full plan catalog returned."""
    res = await client.get("/api/v1/subscriptions/current")
    assert res.status_code == 200
    data = res.json()
    assert data["plan_id"] == "free"
    assert data["billing_cycle"] == "monthly"
    assert data["status"] == "active"
    assert len(data["plans"]) == 3
    assert [p["id"] for p in data["plans"]] == ["free", "pro", "enterprise"]


@pytest.mark.asyncio
async def test_checkout_requires_stripe_key_for_paid_plan(client: AsyncClient, monkeypatch):
    """Paid checkout returns 503 with clear message when STRIPE_SECRET_KEY is unset."""
    monkeypatch.setattr(settings, "STRIPE_SECRET_KEY", None)
    res = await client.post(
        "/api/v1/subscriptions/checkout",
        json={"plan_id": "pro", "billing_cycle": "monthly"},
    )
    assert res.status_code == 503
    assert "STRIPE_SECRET_KEY" in res.json()["detail"]


@pytest.mark.asyncio
async def test_checkout_creates_stripe_session(client: AsyncClient, monkeypatch):
    """Paid checkout creates a Stripe Customer + Checkout Session and returns URL."""
    monkeypatch.setattr(settings, "STRIPE_SECRET_KEY", "sk_test_mock_1234567890")

    mock_customer = {"id": "cus_test_123"}
    mock_session = {
        "id": "cs_test_abc",
        "url": "https://checkout.stripe.com/c/pay/cs_test_abc",
    }

    with (
        patch("stripe.Customer.create", return_value=mock_customer) as mock_cust_create,
        patch("stripe.checkout.Session.create", return_value=mock_session) as mock_sess_create,
    ):
        res = await client.post(
            "/api/v1/subscriptions/checkout",
            json={"plan_id": "pro", "billing_cycle": "annual"},
        )

    assert res.status_code == 200
    body = res.json()
    assert body["checkout_url"] == "https://checkout.stripe.com/c/pay/cs_test_abc"
    assert body["session_id"] == "cs_test_abc"
    assert body["switched_directly"] is False
    mock_cust_create.assert_called_once()
    mock_sess_create.assert_called_once()


@pytest.mark.asyncio
async def test_billing_portal_session(client: AsyncClient, monkeypatch):
    """Billing portal endpoint returns a Stripe Customer Portal URL."""
    monkeypatch.setattr(settings, "STRIPE_SECRET_KEY", "sk_test_mock_1234567890")

    with (
        patch("stripe.Customer.create", return_value={"id": "cus_portal_1"}),
        patch(
            "stripe.billing_portal.Session.create",
            return_value={"url": "https://billing.stripe.com/p/session/test_portal"},
        ),
    ):
        res = await client.post("/api/v1/subscriptions/portal", json={})

    assert res.status_code == 200
    assert res.json()["portal_url"] == "https://billing.stripe.com/p/session/test_portal"


@pytest.mark.asyncio
async def test_stripe_webhook_updates_subscription(client: AsyncClient, monkeypatch):
    """Webhook checkout.session.completed upgrades workspace subscription in DB."""
    monkeypatch.setattr(settings, "STRIPE_SECRET_KEY", "sk_test_mock_1234567890")
    monkeypatch.setattr(settings, "STRIPE_WEBHOOK_SECRET", "whsec_test_secret")

    # Ensure subscription row exists for the current test user's workspace
    current_res = await client.get("/api/v1/subscriptions/current")
    assert current_res.status_code == 200
    company_name = current_res.json()["company_name"]

    mock_event = {
        "type": "checkout.session.completed",
        "data": {
            "object": {
                "customer": "cus_webhook_999",
                "subscription": "sub_webhook_999",
                "metadata": {
                    "company_name": company_name,
                    "plan_id": "enterprise",
                    "billing_cycle": "annual",
                },
            }
        },
    }

    with (
        patch("stripe.Webhook.construct_event", return_value=mock_event),
        patch(
            "stripe.PaymentMethod.list",
            return_value={
                "data": [
                    {"card": {"brand": "visa", "last4": "4242", "exp_month": 8, "exp_year": 2029}}
                ]
            },
        ),
        patch("stripe.Invoice.list", return_value={"data": []}),
    ):
        wh_res = await client.post(
            "/api/v1/subscriptions/webhook",
            content=b'{"id":"evt_1"}',
            headers={"Stripe-Signature": "t=123,v1=abc"},
        )
        assert wh_res.status_code == 200
        assert wh_res.json()["received"] is True

        updated = await client.get("/api/v1/subscriptions/current")
        assert updated.status_code == 200
        data = updated.json()
        assert data["plan_id"] == "enterprise"
        assert data["billing_cycle"] == "annual"
        assert data["status"] == "active"
        assert data["payment_method"]["brand"] == "Visa"
        assert data["payment_method"]["last4"] == "4242"
