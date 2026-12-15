from datetime import datetime
import uuid
from typing import Optional
from sqlalchemy import Boolean, DateTime, Integer, String
from sqlalchemy.orm import Mapped, mapped_column
from backend.app.db.base import Base, GUID, TimestampMixin


class Subscription(Base, TimestampMixin):
    """Workspace-level subscription record synchronized with Stripe."""

    __tablename__ = "subscriptions"

    id: Mapped[uuid.UUID] = mapped_column(
        GUID(),
        primary_key=True,
        default=uuid.uuid4,
    )
    company_name: Mapped[str] = mapped_column(
        String(255),
        unique=True,
        index=True,
        nullable=False,
    )
    plan_id: Mapped[str] = mapped_column(
        String(50),
        default="free",
        nullable=False,
    )  # "free" | "pro" | "enterprise"
    billing_cycle: Mapped[str] = mapped_column(
        String(20),
        default="monthly",
        nullable=False,
    )  # "monthly" | "annual"
    status: Mapped[str] = mapped_column(
        String(50),
        default="active",
        nullable=False,
    )  # "active" | "trialing" | "past_due" | "canceled" | "incomplete"

    stripe_customer_id: Mapped[Optional[str]] = mapped_column(
        String(255),
        index=True,
        nullable=True,
    )
    stripe_subscription_id: Mapped[Optional[str]] = mapped_column(
        String(255),
        index=True,
        nullable=True,
    )
    stripe_price_id: Mapped[Optional[str]] = mapped_column(
        String(255),
        nullable=True,
    )

    current_period_start: Mapped[Optional[datetime]] = mapped_column(
        DateTime(timezone=True),
        nullable=True,
    )
    current_period_end: Mapped[Optional[datetime]] = mapped_column(
        DateTime(timezone=True),
        nullable=True,
    )
    cancel_at_period_end: Mapped[bool] = mapped_column(
        Boolean,
        default=False,
        nullable=False,
    )

    # Cached default payment method summary from Stripe (never stores raw card numbers)
    payment_method_brand: Mapped[Optional[str]] = mapped_column(
        String(50),
        nullable=True,
    )
    payment_method_last4: Mapped[Optional[str]] = mapped_column(
        String(10),
        nullable=True,
    )
    payment_method_exp_month: Mapped[Optional[int]] = mapped_column(
        Integer,
        nullable=True,
    )
    payment_method_exp_year: Mapped[Optional[int]] = mapped_column(
        Integer,
        nullable=True,
    )

    def __repr__(self) -> str:
        return (
            f"<Subscription(company='{self.company_name}', "
            f"plan='{self.plan_id}', status='{self.status}')>"
        )
