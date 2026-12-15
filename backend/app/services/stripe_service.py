from datetime import datetime, timezone
from typing import Any, Dict, List, Optional, Tuple
from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
import stripe

from backend.app.core.config import settings
from backend.app.models.subscription import Subscription
from backend.app.models.user import User
from backend.app.schemas.subscription import (
    BillingCycle,
    CheckoutSessionResponse,
    InvoiceSummary,
    PaymentMethodSummary,
    PlanId,
    PlanInfo,
    PortalSessionResponse,
    SubscriptionOverviewResponse,
)

PLANS_CATALOG: List[PlanInfo] = [
    PlanInfo(
        id="free",
        name="Free",
        tagline="Essential CRM tools for solo founders and small teams getting started.",
        monthly_price=0,
        annual_price_per_month=0,
        popular=False,
        features=[
            "Up to 3 team members",
            "Up to 500 contacts & companies",
            "Kanban deals pipeline",
            "Tasks & activity tracking",
            "Standard dashboard metrics",
            "Community email support",
        ],
    ),
    PlanInfo(
        id="pro",
        name="Pro",
        tagline="Built for growing sales teams that need automation and reporting.",
        monthly_price=29,
        annual_price_per_month=23,
        popular=True,
        features=[
            "Up to 15 team members",
            "Up to 10,000 contacts & companies",
            "Dynamic Form Builder & custom fields",
            "Team efficiency reports & CSV export",
            "Bulk import & bulk delete actions",
            "Priority email & chat support",
        ],
    ),
    PlanInfo(
        id="enterprise",
        name="Enterprise",
        tagline="Full-scale CRM governance, unlimited capacity, and dedicated support.",
        monthly_price=79,
        annual_price_per_month=63,
        popular=False,
        features=[
            "Unlimited team members & workspaces",
            "Unlimited contacts, deals & companies",
            "Unlimited custom forms & fields",
            "Advanced role permissions & audit logs",
            "Higher API rate limits & webhooks",
            "Dedicated account manager & 99.9% SLA",
        ],
    ),
]

PLANS_BY_ID: Dict[str, PlanInfo] = {p.id: p for p in PLANS_CATALOG}


def is_stripe_configured() -> bool:
    key = (settings.STRIPE_SECRET_KEY or "").strip()
    return bool(key and not key.startswith("sk_test_your_") and key != "changeme")


def _configure_stripe() -> None:
    if not is_stripe_configured():
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=(
                "Stripe is not configured. Set STRIPE_SECRET_KEY in your backend .env file "
                "to enable live/test payments."
            ),
        )
    stripe.api_key = settings.STRIPE_SECRET_KEY


def get_workspace_key(user: User) -> str:
    if user.company_name and user.company_name.strip():
        return user.company_name.strip()
    return f"user:{user.id}"


def _configured_price_id(plan_id: PlanId, billing_cycle: BillingCycle) -> Optional[str]:
    mapping = {
        ("pro", "monthly"): settings.STRIPE_PRICE_PRO_MONTHLY,
        ("pro", "annual"): settings.STRIPE_PRICE_PRO_ANNUAL,
        ("enterprise", "monthly"): settings.STRIPE_PRICE_ENTERPRISE_MONTHLY,
        ("enterprise", "annual"): settings.STRIPE_PRICE_ENTERPRISE_ANNUAL,
    }
    val = mapping.get((plan_id, billing_cycle))
    return val.strip() if val and val.strip() else None


def _resolve_plan_from_price_id(price_id: Optional[str]) -> Optional[Tuple[PlanId, BillingCycle]]:
    if not price_id:
        return None
    reverse_map: Dict[str, Tuple[PlanId, BillingCycle]] = {}
    pairs: List[Tuple[Optional[str], PlanId, BillingCycle]] = [
        (settings.STRIPE_PRICE_PRO_MONTHLY, "pro", "monthly"),
        (settings.STRIPE_PRICE_PRO_ANNUAL, "pro", "annual"),
        (settings.STRIPE_PRICE_ENTERPRISE_MONTHLY, "enterprise", "monthly"),
        (settings.STRIPE_PRICE_ENTERPRISE_ANNUAL, "enterprise", "annual"),
    ]
    for cfg_id, p_id, cycle in pairs:
        if cfg_id and cfg_id.strip():
            reverse_map[cfg_id.strip()] = (p_id, cycle)
    return reverse_map.get(price_id)


def _ts_to_dt(ts: Optional[int]) -> Optional[datetime]:
    if not ts:
        return None
    return datetime.fromtimestamp(ts, tz=timezone.utc)


def _extract_attr(obj: Any, key: str, default: Any = None) -> Any:
    if obj is None:
        return default
    if isinstance(obj, dict):
        return obj.get(key, default)
    return getattr(obj, key, default)


async def get_or_create_subscription(db: AsyncSession, company_name: str) -> Subscription:
    result = await db.execute(
        select(Subscription).where(Subscription.company_name == company_name)
    )
    sub = result.scalar_one_or_none()
    if sub:
        return sub

    sub = Subscription(
        company_name=company_name,
        plan_id="free",
        billing_cycle="monthly",
        status="active",
    )
    db.add(sub)
    await db.commit()
    await db.refresh(sub)
    return sub


def _build_payment_method_summary(sub: Subscription) -> Optional[PaymentMethodSummary]:
    if not sub.payment_method_last4:
        return None
    return PaymentMethodSummary(
        brand=(sub.payment_method_brand or "Card").title(),
        last4=sub.payment_method_last4,
        exp_month=sub.payment_method_exp_month,
        exp_year=sub.payment_method_exp_year,
    )


def _fetch_stripe_invoices(customer_id: Optional[str]) -> List[InvoiceSummary]:
    if not customer_id or not is_stripe_configured():
        return []
    try:
        stripe.api_key = settings.STRIPE_SECRET_KEY
        stripe_invoices = stripe.Invoice.list(customer=customer_id, limit=12)
        items: List[InvoiceSummary] = []
        for inv in _extract_attr(stripe_invoices, "data", []) or []:
            created_ts = _extract_attr(inv, "created")
            created_str = (
                datetime.fromtimestamp(created_ts, tz=timezone.utc).strftime("%b %d, %Y")
                if created_ts
                else ""
            )
            lines = _extract_attr(_extract_attr(inv, "lines"), "data", []) or []
            desc = (
                _extract_attr(lines[0], "description")
                if lines
                else "Subscription Invoice"
            ) or "Subscription Invoice"
            amount_cents = _extract_attr(inv, "amount_paid", 0) or 0
            items.append(
                InvoiceSummary(
                    id=str(_extract_attr(inv, "id", "")),
                    number=_extract_attr(inv, "number"),
                    date=created_str,
                    description=str(desc),
                    amount_paid=round(amount_cents / 100.0, 2),
                    currency=str(_extract_attr(inv, "currency", "usd")),
                    status=str(_extract_attr(inv, "status", "paid")).title(),
                    invoice_pdf=_extract_attr(inv, "invoice_pdf"),
                    hosted_invoice_url=_extract_attr(inv, "hosted_invoice_url"),
                )
            )
        return items
    except Exception:
        return []


def _apply_payment_method_from_stripe(sub: Subscription, customer_id: str) -> None:
    """Fetch default payment method details from Stripe and cache non-sensitive summary."""
    if not is_stripe_configured():
        return
    try:
        stripe.api_key = settings.STRIPE_SECRET_KEY
        pm_list = stripe.PaymentMethod.list(customer=customer_id, type="card", limit=1)
        data = _extract_attr(pm_list, "data", []) or []
        if data:
            card = _extract_attr(data[0], "card")
            if card:
                sub.payment_method_brand = _extract_attr(card, "brand")
                sub.payment_method_last4 = _extract_attr(card, "last4")
                sub.payment_method_exp_month = _extract_attr(card, "exp_month")
                sub.payment_method_exp_year = _extract_attr(card, "exp_year")
    except Exception:
        pass


def _apply_stripe_subscription_object(sub: Subscription, stripe_sub: Any) -> None:
    """Synchronize local Subscription ORM model from a Stripe Subscription object."""
    sub.stripe_subscription_id = _extract_attr(stripe_sub, "id")
    sub.status = str(_extract_attr(stripe_sub, "status", "active"))
    sub.cancel_at_period_end = bool(_extract_attr(stripe_sub, "cancel_at_period_end", False))

    period_start = _extract_attr(stripe_sub, "current_period_start")
    period_end = _extract_attr(stripe_sub, "current_period_end")
    sub.current_period_start = _ts_to_dt(period_start)
    sub.current_period_end = _ts_to_dt(period_end)

    metadata = _extract_attr(stripe_sub, "metadata") or {}
    meta_plan = _extract_attr(metadata, "plan_id")
    meta_cycle = _extract_attr(metadata, "billing_cycle")

    items_data = _extract_attr(_extract_attr(stripe_sub, "items"), "data", []) or []
    price_obj = _extract_attr(items_data[0], "price") if items_data else None
    price_id = _extract_attr(price_obj, "id") if price_obj else None
    if price_id:
        sub.stripe_price_id = str(price_id)

    resolved = _resolve_plan_from_price_id(price_id)
    if meta_plan in ("free", "pro", "enterprise"):
        sub.plan_id = meta_plan
    elif resolved:
        sub.plan_id = resolved[0]

    if meta_cycle in ("monthly", "annual"):
        sub.billing_cycle = meta_cycle
    elif resolved:
        sub.billing_cycle = resolved[1]
    elif price_obj:
        interval = _extract_attr(_extract_attr(price_obj, "recurring"), "interval")
        if interval == "year":
            sub.billing_cycle = "annual"
        elif interval == "month":
            sub.billing_cycle = "monthly"

    if sub.status == "canceled":
        sub.plan_id = "free"
        sub.billing_cycle = "monthly"
        sub.cancel_at_period_end = False

    customer_id = _extract_attr(stripe_sub, "customer")
    if customer_id and isinstance(customer_id, str):
        sub.stripe_customer_id = customer_id
        _apply_payment_method_from_stripe(sub, customer_id)


async def get_subscription_overview(
    db: AsyncSession,
    company_name: str,
) -> SubscriptionOverviewResponse:
    sub = await get_or_create_subscription(db, company_name)
    invoices = _fetch_stripe_invoices(sub.stripe_customer_id)
    return SubscriptionOverviewResponse(
        company_name=sub.company_name,
        plan_id=sub.plan_id,  # type: ignore[arg-type]
        billing_cycle=sub.billing_cycle,  # type: ignore[arg-type]
        status=sub.status,
        stripe_configured=is_stripe_configured(),
        stripe_customer_id=sub.stripe_customer_id,
        stripe_subscription_id=sub.stripe_subscription_id,
        current_period_start=sub.current_period_start,
        current_period_end=sub.current_period_end,
        cancel_at_period_end=sub.cancel_at_period_end,
        payment_method=_build_payment_method_summary(sub),
        invoices=invoices,
        plans=PLANS_CATALOG,
    )


async def _ensure_stripe_customer(db: AsyncSession, sub: Subscription, user: User) -> str:
    if sub.stripe_customer_id:
        return sub.stripe_customer_id
    customer = stripe.Customer.create(
        email=user.email,
        name=sub.company_name,
        metadata={
            "company_name": sub.company_name,
            "user_id": str(user.id),
        },
    )
    sub.stripe_customer_id = str(_extract_attr(customer, "id"))
    await db.commit()
    await db.refresh(sub)
    return sub.stripe_customer_id


async def create_checkout_session(
    db: AsyncSession,
    user: User,
    plan_id: PlanId,
    billing_cycle: BillingCycle,
    success_url: Optional[str] = None,
    cancel_url: Optional[str] = None,
) -> CheckoutSessionResponse:
    company_name = get_workspace_key(user)
    sub = await get_or_create_subscription(db, company_name)

    # Downgrade to Free plan
    if plan_id == "free":
        if sub.stripe_subscription_id and is_stripe_configured():
            _configure_stripe()
            try:
                updated = stripe.Subscription.modify(
                    sub.stripe_subscription_id,
                    cancel_at_period_end=True,
                )
                _apply_stripe_subscription_object(sub, updated)
                await db.commit()
                return CheckoutSessionResponse(
                    switched_directly=True,
                    message=(
                        "Your paid subscription is scheduled to cancel at the end of the "
                        "current billing period, after which your workspace will move to Free."
                    ),
                )
            except stripe.error.StripeError as exc:
                raise HTTPException(
                    status_code=status.HTTP_502_BAD_GATEWAY,
                    detail=f"Stripe error while scheduling cancellation: {exc.user_message or str(exc)}",
                )

        sub.plan_id = "free"
        sub.billing_cycle = "monthly"
        sub.status = "active"
        sub.cancel_at_period_end = False
        await db.commit()
        return CheckoutSessionResponse(
            switched_directly=True,
            message="Workspace is now on the Free plan.",
        )

    _configure_stripe()
    plan = PLANS_BY_ID[plan_id]
    customer_id = await _ensure_stripe_customer(db, sub, user)

    base_frontend = settings.FRONTEND_URL.rstrip("/")
    resolved_success_url = (
        success_url
        or f"{base_frontend}/subscription?checkout=success&session_id={{CHECKOUT_SESSION_ID}}"
    )
    resolved_cancel_url = cancel_url or f"{base_frontend}/subscription?checkout=canceled"

    configured_price = _configured_price_id(plan_id, billing_cycle)
    if configured_price:
        line_item: Dict[str, Any] = {"price": configured_price, "quantity": 1}
    else:
        unit_amount_usd = (
            plan.annual_price_per_month * 12
            if billing_cycle == "annual"
            else plan.monthly_price
        )
        line_item = {
            "price_data": {
                "currency": "usd",
                "product_data": {
                    "name": f"smartEco CRM {plan.name} Plan",
                    "description": plan.tagline,
                },
                "unit_amount": unit_amount_usd * 100,
                "recurring": {
                    "interval": "year" if billing_cycle == "annual" else "month",
                },
            },
            "quantity": 1,
        }

    try:
        session = stripe.checkout.Session.create(
            customer=customer_id,
            mode="subscription",
            line_items=[line_item],
            success_url=resolved_success_url,
            cancel_url=resolved_cancel_url,
            allow_promotion_codes=True,
            metadata={
                "company_name": company_name,
                "plan_id": plan_id,
                "billing_cycle": billing_cycle,
            },
            subscription_data={
                "metadata": {
                    "company_name": company_name,
                    "plan_id": plan_id,
                    "billing_cycle": billing_cycle,
                }
            },
        )
    except stripe.error.StripeError as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"Unable to create Stripe Checkout session: {exc.user_message or str(exc)}",
        )

    return CheckoutSessionResponse(
        checkout_url=str(_extract_attr(session, "url")),
        session_id=str(_extract_attr(session, "id")),
        switched_directly=False,
        message="Redirecting to Stripe Checkout.",
    )


async def create_portal_session(
    db: AsyncSession,
    user: User,
    return_url: Optional[str] = None,
) -> PortalSessionResponse:
    _configure_stripe()
    company_name = get_workspace_key(user)
    sub = await get_or_create_subscription(db, company_name)
    customer_id = await _ensure_stripe_customer(db, sub, user)

    base_frontend = settings.FRONTEND_URL.rstrip("/")
    resolved_return_url = return_url or f"{base_frontend}/subscription"

    try:
        portal = stripe.billing_portal.Session.create(
            customer=customer_id,
            return_url=resolved_return_url,
        )
    except stripe.error.StripeError as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"Unable to open Stripe Billing Portal: {exc.user_message or str(exc)}",
        )

    return PortalSessionResponse(portal_url=str(_extract_attr(portal, "url")))


async def sync_subscription_from_stripe(
    db: AsyncSession,
    company_name: str,
    session_id: Optional[str] = None,
) -> SubscriptionOverviewResponse:
    sub = await get_or_create_subscription(db, company_name)
    if not is_stripe_configured():
        return await get_subscription_overview(db, company_name)

    _configure_stripe()

    try:
        if session_id:
            checkout_session = stripe.checkout.Session.retrieve(
                session_id,
                expand=["subscription"],
            )
            customer_id = _extract_attr(checkout_session, "customer")
            if customer_id and isinstance(customer_id, str):
                sub.stripe_customer_id = customer_id

            stripe_sub = _extract_attr(checkout_session, "subscription")
            if isinstance(stripe_sub, str):
                stripe_sub = stripe.Subscription.retrieve(stripe_sub)
            if stripe_sub:
                _apply_stripe_subscription_object(sub, stripe_sub)
            elif sub.stripe_customer_id:
                _apply_payment_method_from_stripe(sub, sub.stripe_customer_id)

        elif sub.stripe_subscription_id:
            stripe_sub = stripe.Subscription.retrieve(sub.stripe_subscription_id)
            _apply_stripe_subscription_object(sub, stripe_sub)

        elif sub.stripe_customer_id:
            subs = stripe.Subscription.list(customer=sub.stripe_customer_id, limit=1)
            data = _extract_attr(subs, "data", []) or []
            if data:
                _apply_stripe_subscription_object(sub, data[0])
            else:
                _apply_payment_method_from_stripe(sub, sub.stripe_customer_id)

        await db.commit()
        await db.refresh(sub)
    except stripe.error.StripeError as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"Failed to sync subscription with Stripe: {exc.user_message or str(exc)}",
        )

    return await get_subscription_overview(db, company_name)


async def set_cancel_at_period_end(
    db: AsyncSession,
    company_name: str,
    cancel_at_period_end: bool,
) -> SubscriptionOverviewResponse:
    sub = await get_or_create_subscription(db, company_name)
    if not sub.stripe_subscription_id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="No active Stripe subscription found to update.",
        )

    _configure_stripe()
    try:
        updated = stripe.Subscription.modify(
            sub.stripe_subscription_id,
            cancel_at_period_end=cancel_at_period_end,
        )
        _apply_stripe_subscription_object(sub, updated)
        await db.commit()
        await db.refresh(sub)
    except stripe.error.StripeError as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"Stripe error updating subscription renewal: {exc.user_message or str(exc)}",
        )

    return await get_subscription_overview(db, company_name)


async def _find_subscription_for_webhook(
    db: AsyncSession,
    company_name: Optional[str] = None,
    customer_id: Optional[str] = None,
    stripe_sub_id: Optional[str] = None,
) -> Optional[Subscription]:
    if company_name:
        res = await db.execute(
            select(Subscription).where(Subscription.company_name == company_name)
        )
        sub = res.scalar_one_or_none()
        if sub:
            return sub

    if stripe_sub_id:
        res = await db.execute(
            select(Subscription).where(Subscription.stripe_subscription_id == stripe_sub_id)
        )
        sub = res.scalar_one_or_none()
        if sub:
            return sub

    if customer_id:
        res = await db.execute(
            select(Subscription).where(Subscription.stripe_customer_id == customer_id)
        )
        sub = res.scalar_one_or_none()
        if sub:
            return sub

    return None


async def handle_webhook_event(
    db: AsyncSession,
    payload: bytes,
    sig_header: Optional[str],
) -> Dict[str, Any]:
    if not settings.STRIPE_WEBHOOK_SECRET:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="STRIPE_WEBHOOK_SECRET is not configured on the server.",
        )
    if not sig_header:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Missing Stripe-Signature header.",
        )

    try:
        event = stripe.Webhook.construct_event(
            payload=payload,
            sig_header=sig_header,
            secret=settings.STRIPE_WEBHOOK_SECRET,
        )
    except ValueError:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid Stripe webhook payload.",
        )
    except stripe.error.SignatureVerificationError:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid Stripe webhook signature.",
        )

    event_type = str(_extract_attr(event, "type", ""))
    data_obj = _extract_attr(_extract_attr(event, "data"), "object")

    if event_type == "checkout.session.completed":
        metadata = _extract_attr(data_obj, "metadata") or {}
        company_name = _extract_attr(metadata, "company_name")
        customer_id = _extract_attr(data_obj, "customer")
        stripe_sub_id = _extract_attr(data_obj, "subscription")
        plan_id = _extract_attr(metadata, "plan_id")
        billing_cycle = _extract_attr(metadata, "billing_cycle")

        sub = await _find_subscription_for_webhook(
            db, company_name=company_name, customer_id=customer_id, stripe_sub_id=stripe_sub_id
        )
        if not sub and company_name:
            sub = await get_or_create_subscription(db, company_name)
        if sub:
            if customer_id:
                sub.stripe_customer_id = str(customer_id)
            if stripe_sub_id:
                sub.stripe_subscription_id = str(stripe_sub_id)
            if plan_id in ("free", "pro", "enterprise"):
                sub.plan_id = plan_id
            if billing_cycle in ("monthly", "annual"):
                sub.billing_cycle = billing_cycle
            sub.status = "active"
            sub.cancel_at_period_end = False
            if customer_id:
                _apply_payment_method_from_stripe(sub, str(customer_id))
            await db.commit()

    elif event_type in (
        "customer.subscription.created",
        "customer.subscription.updated",
        "customer.subscription.deleted",
    ):
        metadata = _extract_attr(data_obj, "metadata") or {}
        company_name = _extract_attr(metadata, "company_name")
        customer_id = _extract_attr(data_obj, "customer")
        stripe_sub_id = _extract_attr(data_obj, "id")

        sub = await _find_subscription_for_webhook(
            db, company_name=company_name, customer_id=customer_id, stripe_sub_id=stripe_sub_id
        )
        if not sub and company_name:
            sub = await get_or_create_subscription(db, company_name)
        if sub:
            _apply_stripe_subscription_object(sub, data_obj)
            if event_type == "customer.subscription.deleted":
                sub.status = "canceled"
                sub.plan_id = "free"
                sub.billing_cycle = "monthly"
                sub.cancel_at_period_end = False
            await db.commit()

    elif event_type in ("invoice.payment_succeeded", "invoice.payment_failed"):
        customer_id = _extract_attr(data_obj, "customer")
        stripe_sub_id = _extract_attr(data_obj, "subscription")
        sub = await _find_subscription_for_webhook(
            db, customer_id=customer_id, stripe_sub_id=stripe_sub_id
        )
        if sub:
            if event_type == "invoice.payment_failed":
                sub.status = "past_due"
            elif event_type == "invoice.payment_succeeded" and sub.status == "past_due":
                sub.status = "active"
            if customer_id:
                _apply_payment_method_from_stripe(sub, str(customer_id))
            await db.commit()

    return {"received": True, "event_type": event_type}
