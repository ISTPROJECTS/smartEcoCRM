from datetime import datetime
import uuid
from typing import TYPE_CHECKING, Optional
from sqlalchemy import Boolean, DateTime, ForeignKey, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship
from backend.app.db.base import Base, GUID, TimestampMixin

if TYPE_CHECKING:
    from backend.app.models.company import Company
    from backend.app.models.contact import Contact
    from backend.app.models.deal import Deal
    from backend.app.models.user import User


class Lead(Base, TimestampMixin):
    """CRM Lead model tracking incoming enquiries linked to a Contact and optional Company."""

    __tablename__ = "leads"

    id: Mapped[uuid.UUID] = mapped_column(
        GUID(),
        primary_key=True,
        default=uuid.uuid4,
    )
    lead_title: Mapped[str] = mapped_column(
        String(255),
        index=True,
        nullable=False,
    )
    lead_source: Mapped[str] = mapped_column(
        String(100),
        default="Website",
        nullable=False,
    )
    lead_status: Mapped[str] = mapped_column(
        String(50),
        default="New",
        index=True,
        nullable=False,
    )
    lead_priority: Mapped[str] = mapped_column(
        String(20),
        default="Medium",
        nullable=False,
    )
    notes: Mapped[Optional[str]] = mapped_column(
        Text,
        nullable=True,
    )
    contact_id: Mapped[Optional[uuid.UUID]] = mapped_column(
        GUID(),
        ForeignKey("contacts.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    company_id: Mapped[Optional[uuid.UUID]] = mapped_column(
        GUID(),
        ForeignKey("companies.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    responsible_user_id: Mapped[Optional[uuid.UUID]] = mapped_column(
        GUID(),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    converted_deal_id: Mapped[Optional[uuid.UUID]] = mapped_column(
        GUID(),
        ForeignKey("deals.id", ondelete="SET NULL"),
        nullable=True,
    )
    company_name: Mapped[Optional[str]] = mapped_column(
        String(255),
        index=True,
        nullable=True,
    )
    is_deleted: Mapped[bool] = mapped_column(
        Boolean,
        default=False,
        nullable=False,
        index=True,
    )
    deleted_at: Mapped[Optional[datetime]] = mapped_column(
        DateTime(timezone=True),
        nullable=True,
    )

    # Relationships
    contact: Mapped[Optional["Contact"]] = relationship("Contact")
    company: Mapped[Optional["Company"]] = relationship("Company")
    responsible_user: Mapped[Optional["User"]] = relationship("User")
    converted_deal: Mapped[Optional["Deal"]] = relationship("Deal")

    def __repr__(self) -> str:
        return f"<Lead(id={self.id}, title='{self.lead_title}', status='{self.lead_status}')>"
