from datetime import datetime, timezone
from decimal import Decimal
import uuid
from typing import List, Optional, Tuple
from fastapi import HTTPException, status
from sqlalchemy import func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from backend.app.models.company import Company
from backend.app.models.contact import Contact
from backend.app.models.deal import Deal
from backend.app.models.lead import Lead
from backend.app.models.pipeline_stage import PipelineStage
from backend.app.models.user import User
from backend.app.schemas.lead import LeadCreate, LeadResponse, LeadUpdate


def serialize_lead(lead: Lead) -> LeadResponse:
    """Convert a Lead ORM instance with loaded relationships into a LeadResponse."""
    contact = lead.contact
    company = lead.company
    user = lead.responsible_user

    contact_name = None
    if contact:
        contact_name = f"{contact.first_name or ''} {contact.last_name or ''}".strip() or contact.email

    return LeadResponse(
        id=lead.id,
        lead_title=lead.lead_title,
        lead_source=lead.lead_source,
        lead_status=lead.lead_status,
        lead_priority=lead.lead_priority,
        notes=lead.notes,
        responsible_user_id=lead.responsible_user_id,
        responsible_user_name=user.full_name if user else None,
        contact_id=lead.contact_id,
        contact_name=contact_name,
        contact_email=contact.email if contact else None,
        contact_phone=contact.phone if contact else None,
        contact_job_title=contact.job_title if contact else None,
        company_id=lead.company_id,
        company_name=company.name if company else None,
        company_industry=company.industry if company else None,
        company_website=company.website if company else None,
        converted_deal_id=lead.converted_deal_id,
        created_at=lead.created_at,
        updated_at=lead.updated_at,
    )


class LeadService:
    @staticmethod
    async def get_leads(
        db: AsyncSession,
        skip: int = 0,
        limit: int = 50,
        search: Optional[str] = None,
        lead_status: Optional[str] = None,
        lead_source: Optional[str] = None,
        lead_priority: Optional[str] = None,
        sort_order: str = "desc",
        current_user: Optional[User] = None,
        include_deleted: bool = False,
    ) -> Tuple[List[Lead], int]:
        base_query = select(Lead)
        if not include_deleted:
            base_query = base_query.where(Lead.is_deleted.is_(False))

        if current_user:
            if getattr(current_user, "company_name", None):
                base_query = base_query.where(Lead.company_name == current_user.company_name)
            elif getattr(current_user, "role", "agent") != "admin":
                base_query = base_query.where(Lead.responsible_user_id == current_user.id)

        if lead_status and lead_status.strip().lower() != "all":
            base_query = base_query.where(Lead.lead_status == lead_status.strip())

        if lead_source and lead_source.strip().lower() != "all":
            base_query = base_query.where(Lead.lead_source == lead_source.strip())

        if lead_priority and lead_priority.strip().lower() != "all":
            base_query = base_query.where(Lead.lead_priority == lead_priority.strip())

        if search and search.strip():
            term = f"%{search.strip()}%"
            contact_full_name = Contact.first_name.concat(" ").concat(Contact.last_name)
            base_query = base_query.where(
                or_(
                    Lead.lead_title.ilike(term),
                    Lead.notes.ilike(term),
                    Lead.contact.has(contact_full_name.ilike(term)),
                    Lead.contact.has(Contact.email.ilike(term)),
                    Lead.contact.has(Contact.phone.ilike(term)),
                    Lead.company.has(Company.name.ilike(term)),
                )
            )

        count_stmt = select(func.count()).select_from(base_query.subquery())
        total = (await db.execute(count_stmt)).scalar() or 0

        order_clause = (
            Lead.created_at.asc()
            if (sort_order or "").lower() == "asc"
            else Lead.created_at.desc()
        )

        stmt = (
            base_query.options(
                selectinload(Lead.contact),
                selectinload(Lead.company),
                selectinload(Lead.responsible_user),
            )
            .order_by(order_clause)
            .offset(skip)
            .limit(limit)
        )
        items = list((await db.execute(stmt)).scalars().all())
        return items, total

    @staticmethod
    async def get_lead_by_id(
        db: AsyncSession,
        lead_id: uuid.UUID,
        current_user: Optional[User] = None,
        include_deleted: bool = False,
    ) -> Optional[Lead]:
        stmt = (
            select(Lead)
            .where(Lead.id == lead_id)
            .options(
                selectinload(Lead.contact),
                selectinload(Lead.company),
                selectinload(Lead.responsible_user),
            )
        )
        if not include_deleted:
            stmt = stmt.where(Lead.is_deleted.is_(False))

        if current_user:
            if getattr(current_user, "company_name", None):
                stmt = stmt.where(Lead.company_name == current_user.company_name)
            elif getattr(current_user, "role", "agent") != "admin":
                stmt = stmt.where(Lead.responsible_user_id == current_user.id)

        return (await db.execute(stmt)).scalar_one_or_none()

    @staticmethod
    async def create_lead(
        db: AsyncSession,
        lead_in: LeadCreate,
        current_user: Optional[User] = None,
    ) -> Lead:
        # 1. Validate active Contact
        contact = (
            await db.execute(
                select(Contact).where(
                    Contact.id == lead_in.contact_id, Contact.is_deleted.is_(False)
                )
            )
        ).scalar_one_or_none()
        if not contact:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Contact with ID '{lead_in.contact_id}' does not exist",
            )

        # 2. Validate active Company (or default from Contact if omitted)
        resolved_company_id = lead_in.company_id or contact.company_id
        if resolved_company_id:
            company = (
                await db.execute(
                    select(Company).where(
                        Company.id == resolved_company_id, Company.is_deleted.is_(False)
                    )
                )
            ).scalar_one_or_none()
            if not company:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail=f"Company with ID '{resolved_company_id}' does not exist",
                )

        # 3. Validate Responsible User (auto-assign logged-in user for non-admins)
        is_admin = getattr(current_user, "role", "agent") == "admin" if current_user else False
        if current_user and not is_admin:
            resolved_user_id = current_user.id
        else:
            resolved_user_id = lead_in.responsible_user_id or (
                current_user.id if current_user else None
            )
        if resolved_user_id:
            owner = (
                await db.execute(select(User).where(User.id == resolved_user_id))
            ).scalar_one_or_none()
            if not owner:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail=f"User with ID '{resolved_user_id}' does not exist",
                )

        workspace = getattr(current_user, "company_name", None) if current_user else None

        new_lead = Lead(
            lead_title=lead_in.lead_title,
            lead_source=lead_in.lead_source,
            lead_status=lead_in.lead_status,
            lead_priority=lead_in.lead_priority,
            notes=lead_in.notes,
            contact_id=lead_in.contact_id,
            company_id=resolved_company_id,
            responsible_user_id=resolved_user_id,
            company_name=workspace,
        )
        db.add(new_lead)
        await db.flush()

        created = await LeadService.get_lead_by_id(db, new_lead.id)
        if not created:
            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail="Failed to retrieve created lead",
            )
        return created

    @staticmethod
    async def update_lead(
        db: AsyncSession,
        lead: Lead,
        lead_in: LeadUpdate,
    ) -> Lead:
        update_data = lead_in.model_dump(exclude_unset=True)

        if "contact_id" in update_data and update_data["contact_id"] is not None:
            contact = (
                await db.execute(
                    select(Contact).where(
                        Contact.id == update_data["contact_id"],
                        Contact.is_deleted.is_(False),
                    )
                )
            ).scalar_one_or_none()
            if not contact:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail=f"Contact with ID '{update_data['contact_id']}' does not exist",
                )

        if "company_id" in update_data and update_data["company_id"] is not None:
            company = (
                await db.execute(
                    select(Company).where(
                        Company.id == update_data["company_id"],
                        Company.is_deleted.is_(False),
                    )
                )
            ).scalar_one_or_none()
            if not company:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail=f"Company with ID '{update_data['company_id']}' does not exist",
                )

        if "responsible_user_id" in update_data and update_data["responsible_user_id"] is not None:
            owner = (
                await db.execute(
                    select(User).where(User.id == update_data["responsible_user_id"])
                )
            ).scalar_one_or_none()
            if not owner:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail=f"User with ID '{update_data['responsible_user_id']}' does not exist",
                )

        for field, value in update_data.items():
            setattr(lead, field, value)

        await db.flush()
        updated = await LeadService.get_lead_by_id(db, lead.id)
        if not updated:
            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail="Failed to retrieve updated lead",
            )
        return updated

    @staticmethod
    async def delete_lead(db: AsyncSession, lead: Lead) -> None:
        """Soft-delete a lead."""
        lead.is_deleted = True
        lead.deleted_at = datetime.now(timezone.utc)
        await db.flush()

    @staticmethod
    async def restore_lead(db: AsyncSession, lead: Lead) -> Lead:
        """Restore a previously soft-deleted lead."""
        lead.is_deleted = False
        lead.deleted_at = None
        await db.flush()
        restored = await LeadService.get_lead_by_id(db, lead.id)
        if not restored:
            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail="Failed to retrieve restored lead",
            )
        return restored

    @staticmethod
    async def convert_lead_to_deal(
        db: AsyncSession,
        lead: Lead,
        current_user: Optional[User] = None,
    ) -> Lead:
        """Convert a lead into a Deal and mark the lead status as Converted."""
        if lead.lead_status == "Converted" and lead.converted_deal_id:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="This lead has already been converted to a deal.",
            )

        first_stage = (
            await db.execute(select(PipelineStage).order_by(PipelineStage.order.asc()))
        ).scalars().first()
        if not first_stage:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="No pipeline stages configured to create a deal.",
            )

        new_deal = Deal(
            title=lead.lead_title,
            amount=Decimal("0.00"),
            currency="INR",
            stage_id=first_stage.id,
            contact_id=lead.contact_id,
            company_id=lead.company_id,
            responsible_user_id=lead.responsible_user_id or (current_user.id if current_user else None),
            company_name=lead.company_name or (getattr(current_user, "company_name", None) if current_user else None),
            description=lead.notes,
        )
        db.add(new_deal)
        await db.flush()

        lead.lead_status = "Converted"
        lead.converted_deal_id = new_deal.id
        await db.flush()

        refreshed = await LeadService.get_lead_by_id(db, lead.id)
        if not refreshed:
            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail="Failed to retrieve converted lead",
            )
        return refreshed
