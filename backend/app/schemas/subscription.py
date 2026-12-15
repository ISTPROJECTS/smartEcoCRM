from datetime import datetime
from typing import List, Literal, Optional
from pydantic import BaseModel, Field


PlanId = Literal["free", "pro", "enterprise"]
BillingCycle = Literal["monthly", "annual"]


class PlanInfo(BaseModel):
    id: PlanId
    name: str
    tagline: str
    monthly_price: int
    annual_price_per_month: int
    popular: bool = False
    features: List[str]


class PaymentMethodSummary(BaseModel):
    brand: str
    last4: str
    exp_month: Optional[int] = None
    exp_year: Optional[int] = None


class InvoiceSummary(BaseModel):
    id: str
    number: Optional[str] = None
    date: str
    description: str
    amount_paid: float
    currency: str = "usd"
    status: str
    invoice_pdf: Optional[str] = None
    hosted_invoice_url: Optional[str] = None


class SubscriptionOverviewResponse(BaseModel):
    company_name: str
    plan_id: PlanId
    billing_cycle: BillingCycle
    status: str
    stripe_configured: bool
    stripe_customer_id: Optional[str] = None
    stripe_subscription_id: Optional[str] = None
    current_period_start: Optional[datetime] = None
    current_period_end: Optional[datetime] = None
    cancel_at_period_end: bool = False
    payment_method: Optional[PaymentMethodSummary] = None
    invoices: List[InvoiceSummary] = Field(default_factory=list)
    plans: List[PlanInfo] = Field(default_factory=list)


class CheckoutSessionRequest(BaseModel):
    plan_id: PlanId
    billing_cycle: BillingCycle = "monthly"
    success_url: Optional[str] = None
    cancel_url: Optional[str] = None


class CheckoutSessionResponse(BaseModel):
    checkout_url: Optional[str] = None
    session_id: Optional[str] = None
    switched_directly: bool = False
    message: str


class PortalSessionRequest(BaseModel):
    return_url: Optional[str] = None


class PortalSessionResponse(BaseModel):
    portal_url: str


class SyncSubscriptionRequest(BaseModel):
    session_id: Optional[str] = None


class CancelSubscriptionRequest(BaseModel):
    cancel_at_period_end: bool = True
