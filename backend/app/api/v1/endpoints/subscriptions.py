from fastapi import APIRouter, Depends, Header, Request
from sqlalchemy.ext.asyncio import AsyncSession

from backend.app.api.deps import get_current_active_user
from backend.app.db.session import get_db
from backend.app.models.user import User
from backend.app.schemas.subscription import (
    CancelSubscriptionRequest,
    CheckoutSessionRequest,
    CheckoutSessionResponse,
    PortalSessionRequest,
    PortalSessionResponse,
    SubscriptionOverviewResponse,
    SyncSubscriptionRequest,
)
from backend.app.services import stripe_service

router = APIRouter()
webhook_router = APIRouter()


@router.get(
    "/current",
    response_model=SubscriptionOverviewResponse,
    summary="Get current workspace subscription, plans, payment method, and Stripe invoices",
)
async def get_current_subscription(
    current_user: User = Depends(get_current_active_user),
    db: AsyncSession = Depends(get_db),
):
    company_name = stripe_service.get_workspace_key(current_user)
    return await stripe_service.get_subscription_overview(db, company_name)


@router.post(
    "/checkout",
    response_model=CheckoutSessionResponse,
    summary="Create a Stripe Checkout session to subscribe or switch plans",
)
async def create_checkout_session(
    payload: CheckoutSessionRequest,
    current_user: User = Depends(get_current_active_user),
    db: AsyncSession = Depends(get_db),
):
    return await stripe_service.create_checkout_session(
        db=db,
        user=current_user,
        plan_id=payload.plan_id,
        billing_cycle=payload.billing_cycle,
        success_url=payload.success_url,
        cancel_url=payload.cancel_url,
    )


@router.post(
    "/portal",
    response_model=PortalSessionResponse,
    summary="Create a Stripe Customer Billing Portal session to manage payment methods & invoices",
)
async def create_billing_portal_session(
    payload: PortalSessionRequest,
    current_user: User = Depends(get_current_active_user),
    db: AsyncSession = Depends(get_db),
):
    return await stripe_service.create_portal_session(
        db=db,
        user=current_user,
        return_url=payload.return_url,
    )


@router.post(
    "/sync",
    response_model=SubscriptionOverviewResponse,
    summary="Sync workspace subscription status and payment method from Stripe",
)
async def sync_subscription(
    payload: SyncSubscriptionRequest,
    current_user: User = Depends(get_current_active_user),
    db: AsyncSession = Depends(get_db),
):
    company_name = stripe_service.get_workspace_key(current_user)
    return await stripe_service.sync_subscription_from_stripe(
        db=db,
        company_name=company_name,
        session_id=payload.session_id,
    )


@router.post(
    "/cancel",
    response_model=SubscriptionOverviewResponse,
    summary="Schedule or undo cancellation at period end in Stripe",
)
async def update_cancellation(
    payload: CancelSubscriptionRequest,
    current_user: User = Depends(get_current_active_user),
    db: AsyncSession = Depends(get_db),
):
    company_name = stripe_service.get_workspace_key(current_user)
    return await stripe_service.set_cancel_at_period_end(
        db=db,
        company_name=company_name,
        cancel_at_period_end=payload.cancel_at_period_end,
    )


@webhook_router.post(
    "/webhook",
    summary="Stripe webhook receiver for subscription lifecycle events",
)
async def stripe_webhook(
    request: Request,
    stripe_signature: str | None = Header(default=None, alias="Stripe-Signature"),
    db: AsyncSession = Depends(get_db),
):
    raw_body = await request.body()
    return await stripe_service.handle_webhook_event(
        db=db,
        payload=raw_body,
        sig_header=stripe_signature,
    )
