from datetime import datetime, timezone
import uuid
from typing import List, Optional, Tuple
from fastapi import HTTPException, status
from sqlalchemy import func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from backend.app.core.duplicate_detection import (
    check_contact_duplicate,
    normalize_phone,
    raise_bulk_duplicate_conflict,
)
from backend.app.models.company import Company
from backend.app.models.contact import Contact
from backend.app.models.user import User
from backend.app.schemas.contact import ContactCreate, ContactUpdate


class ContactService:
    @staticmethod
    async def get_contacts(
        db: AsyncSession,
        skip: int = 0,
        limit: int = 50,
        search: Optional[str] = None,
        company_id: Optional[uuid.UUID] = None,
        sort_field: Optional[str] = "created_at",
        sort_order: Optional[str] = "desc",
        current_user: Optional[User] = None,
        include_deleted: bool = False,
    ) -> Tuple[List[Contact], int]:
        """Fetch a paginated list of contacts with optional search, company filtering, sorting, and account isolation."""
        base_query = select(Contact)
        if not include_deleted:
            base_query = base_query.where(Contact.is_deleted.is_(False))

        if current_user:
            if getattr(current_user, "company_name", None):
                base_query = base_query.where(Contact.company_name == current_user.company_name)
            elif getattr(current_user, "role", "agent") != "admin":
                base_query = base_query.where(Contact.user_id == current_user.id)

        if company_id:
            base_query = base_query.where(Contact.company_id == company_id)

        if search and search.strip():
            term = f"%{search.strip()}%"
            full_name_expr = Contact.first_name.concat(" ").concat(Contact.last_name)
            base_query = base_query.where(
                or_(
                    Contact.first_name.ilike(term),
                    Contact.last_name.ilike(term),
                    full_name_expr.ilike(term),
                    Contact.email.ilike(term),
                    Contact.phone.ilike(term),
                    Contact.job_title.ilike(term),
                    Contact.stage.ilike(term),
                )
            )

        # Count total matching
        count_stmt = select(func.count()).select_from(base_query.subquery())
        total_res = await db.execute(count_stmt)
        total = total_res.scalar() or 0

        # Determine sort column
        allowed_sorts = {
            "created_at": Contact.created_at,
            "first_name": Contact.first_name,
            "last_name": Contact.last_name,
            "email": Contact.email,
            "phone": Contact.phone,
            "job_title": Contact.job_title,
            "stage": Contact.stage,
        }
        col = allowed_sorts.get(sort_field or "created_at", Contact.created_at)
        order_clause = col.asc() if (sort_order or "").lower() == "asc" else col.desc()

        # Eager load company, user, deals, and activities
        stmt = (
            base_query.options(
                selectinload(Contact.company),
                selectinload(Contact.user),
                selectinload(Contact.deals),
                selectinload(Contact.activities),
            )
            .order_by(order_clause)
            .offset(skip)
            .limit(limit)
        )

        result = await db.execute(stmt)
        items = list(result.scalars().all())
        return items, total

    @staticmethod
    async def get_contact_by_id(
        db: AsyncSession,
        contact_id: uuid.UUID,
        current_user: Optional[User] = None,
        include_deleted: bool = False,
    ) -> Optional[Contact]:
        """Fetch a single contact by UUID with company, user, deals, and activities eagerly loaded and account validation."""
        stmt = (
            select(Contact)
            .where(Contact.id == contact_id)
            .options(
                selectinload(Contact.company),
                selectinload(Contact.user),
                selectinload(Contact.deals),
                selectinload(Contact.activities),
            )
        )
        if not include_deleted:
            stmt = stmt.where(Contact.is_deleted.is_(False))
        if current_user:
            if getattr(current_user, "company_name", None):
                stmt = stmt.where(Contact.company_name == current_user.company_name)
            elif getattr(current_user, "role", "agent") != "admin":
                stmt = stmt.where(Contact.user_id == current_user.id)

        result = await db.execute(stmt)
        return result.scalar_one_or_none()

    @staticmethod
    async def create_contact(
        db: AsyncSession, contact_in: ContactCreate, current_user: Optional[User] = None
    ) -> Contact:
        """Create a new contact after validating company existence, verifying duplicate detection, and assigning owner."""
        if contact_in.company_id:
            company_stmt = select(Company).where(
                Company.id == contact_in.company_id, Company.is_deleted.is_(False)
            )
            company_res = await db.execute(company_stmt)
            if not company_res.scalar_one_or_none():
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail=f"Company with ID '{contact_in.company_id}' does not exist",
                )

        contact_data = contact_in.model_dump()
        workspace = None
        user_id = None
        is_admin = False

        if current_user:
            workspace = getattr(current_user, "company_name", None)
            user_id = current_user.id
            is_admin = getattr(current_user, "role", "agent") == "admin"

            if not contact_data.get("company_name") and workspace:
                contact_data["company_name"] = workspace
            if not contact_data.get("user_id") or not is_admin:
                contact_data["user_id"] = user_id

        target_workspace = contact_data.get("company_name") or workspace

        # Check for duplicates based on (first_name + last_name), email, and phone
        await check_contact_duplicate(
            db=db,
            first_name=contact_in.first_name,
            last_name=contact_in.last_name,
            email=contact_in.email,
            phone=contact_in.phone,
            workspace=target_workspace,
            user_id=user_id,
            is_admin=is_admin,
        )

        new_contact = Contact(**contact_data)
        db.add(new_contact)
        await db.flush()

        created = await ContactService.get_contact_by_id(db, new_contact.id)
        if not created:
            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail="Failed to retrieve created contact",
            )
        return created

    @staticmethod
    async def bulk_create_contacts(
        db: AsyncSession, contacts_in: List[ContactCreate], current_user: Optional[User] = None
    ) -> List[Contact]:
        """Batch create contacts using single-pass duplicate validation and eager loading."""
        if not contacts_in:
            return []

        workspace = getattr(current_user, "company_name", None) if current_user else None
        user_id = current_user.id if current_user else None
        is_admin = (getattr(current_user, "role", "agent") == "admin") if current_user else False

        # 1. Validate all referenced company_ids in one query
        company_ids = {c.company_id for c in contacts_in if c.company_id is not None}
        company_names_by_id: dict[uuid.UUID, str] = {}
        if company_ids:
            comp_res = await db.execute(
                select(Company.id, Company.name).where(
                    Company.id.in_(company_ids), Company.is_deleted.is_(False)
                )
            )
            company_names_by_id = {row.id: row.name for row in comp_res.all()}
            for cid in company_ids:
                if cid not in company_names_by_id:
                    raise HTTPException(
                        status_code=status.HTTP_400_BAD_REQUEST,
                        detail=f"Company with ID '{cid}' does not exist",
                    )

        # 2. Preload existing identity keys in the workspace once (O(1) per row lookup)
        existing_stmt = (
            select(
                Contact.first_name,
                Contact.last_name,
                Contact.email,
                Contact.phone,
                Company.name.label("linked_company_name"),
            )
            .outerjoin(Company, Contact.company_id == Company.id)
            .where(Contact.is_deleted.is_(False))
        )

        if workspace:
            existing_stmt = existing_stmt.where(Contact.company_name == workspace)
        elif user_id and not is_admin:
            existing_stmt = existing_stmt.where(Contact.user_id == user_id)

        seen_names: dict[tuple[str, str], tuple[str, str, Optional[str], Optional[str]]] = {}
        seen_emails: dict[str, tuple[str, str, Optional[str]]] = {}
        seen_phones: dict[str, tuple[str, str, Optional[str]]] = {}

        existing_rows = await db.execute(existing_stmt)
        for row in existing_rows.all():
            fn_k = (row.first_name or "").strip().lower()
            ln_k = (row.last_name or "").strip().lower()
            if fn_k and ln_k and (fn_k, ln_k) not in seen_names:
                seen_names[(fn_k, ln_k)] = (
                    row.first_name,
                    row.last_name,
                    row.linked_company_name,
                    row.email,
                )
            if row.email and row.email.strip():
                em_k = row.email.strip().lower()
                if em_k not in seen_emails:
                    seen_emails[em_k] = (row.first_name, row.last_name, row.email)
            ph_k = normalize_phone(row.phone)
            if ph_k and ph_k not in seen_phones:
                seen_phones[ph_k] = (row.first_name, row.last_name, row.phone)

        # 3. Validate all items in memory and build ORM objects
        new_contacts: List[Contact] = []
        created_ids: List[uuid.UUID] = []
        duplicate_errors: List[str] = []

        for idx, contact_in in enumerate(contacts_in, start=1):
            contact_data = contact_in.model_dump()
            if current_user:
                if not contact_data.get("company_name") and workspace:
                    contact_data["company_name"] = workspace
                if not contact_data.get("user_id") or not is_admin:
                    contact_data["user_id"] = user_id

            fn_clean = (contact_in.first_name or "").strip().lower()
            ln_clean = (contact_in.last_name or "").strip().lower()
            em_clean = contact_in.email.strip().lower() if contact_in.email and contact_in.email.strip() else None
            ph_digits = normalize_phone(contact_in.phone)

            row_reasons: List[str] = []
            if fn_clean and ln_clean and (fn_clean, ln_clean) in seen_names:
                c_fn, c_ln, c_comp_name, c_em = seen_names[(fn_clean, ln_clean)]
                company_info = f" (Company: {c_comp_name})" if c_comp_name else ""
                email_info = f", {c_em}" if c_em else ""
                row_reasons.append(f"name '{c_fn} {c_ln}' already exists{company_info}{email_info}")

            if em_clean and em_clean in seen_emails:
                c_fn, c_ln, c_em = seen_emails[em_clean]
                row_reasons.append(f"email '{c_em}' already exists ({f'{c_fn} {c_ln}'.strip()})")

            if ph_digits and ph_digits in seen_phones:
                c_fn, c_ln, c_ph = seen_phones[ph_digits]
                row_reasons.append(f"phone '{c_ph}' already exists ({f'{c_fn} {c_ln}'.strip()})")

            if row_reasons:
                display_name = f"{contact_in.first_name} {contact_in.last_name}".strip()
                duplicate_errors.append(
                    f"Row {idx} ({display_name}): " + "; ".join(row_reasons)
                )
                continue

            linked_comp = company_names_by_id.get(contact_in.company_id) if contact_in.company_id else None
            if fn_clean and ln_clean:
                seen_names[(fn_clean, ln_clean)] = (
                    contact_in.first_name,
                    contact_in.last_name,
                    linked_comp,
                    contact_in.email,
                )
            if em_clean:
                seen_emails[em_clean] = (contact_in.first_name, contact_in.last_name, contact_in.email)
            if ph_digits:
                seen_phones[ph_digits] = (contact_in.first_name, contact_in.last_name, contact_in.phone)

            contact_id = uuid.uuid4()
            new_contacts.append(Contact(id=contact_id, **contact_data))
            created_ids.append(contact_id)

        if duplicate_errors:
            raise_bulk_duplicate_conflict("contact", duplicate_errors)

        db.add_all(new_contacts)
        await db.flush()

        # 4. Eagerly load created contacts in batches for serialization
        created_by_id: dict[uuid.UUID, Contact] = {}
        for i in range(0, len(created_ids), 500):
            batch_ids = created_ids[i : i + 500]
            stmt = (
                select(Contact)
                .where(Contact.id.in_(batch_ids))
                .options(
                    selectinload(Contact.company),
                    selectinload(Contact.user),
                    selectinload(Contact.deals),
                    selectinload(Contact.activities),
                )
            )
            res = await db.execute(stmt)
            for c in res.scalars().all():
                created_by_id[c.id] = c

        return [created_by_id[cid] for cid in created_ids if cid in created_by_id]

    @staticmethod
    async def update_contact(
        db: AsyncSession, contact: Contact, contact_in: ContactUpdate, current_user: Optional[User] = None
    ) -> Contact:
        """Partially update an existing contact after validating duplicate detection for modified identity fields."""
        contact_id = contact.id
        update_data = contact_in.model_dump(exclude_unset=True)

        # Check if identity fields (name, email, phone) were changed
        new_fn = update_data.get("first_name", contact.first_name)
        new_ln = update_data.get("last_name", contact.last_name)
        new_em = update_data.get("email", contact.email)
        new_ph = update_data.get("phone", contact.phone)

        identity_changed = (
            ("first_name" in update_data and (new_fn or "").strip().lower() != (contact.first_name or "").strip().lower())
            or ("last_name" in update_data and (new_ln or "").strip().lower() != (contact.last_name or "").strip().lower())
            or ("email" in update_data and (new_em or "").strip().lower() != (contact.email or "").strip().lower())
            or ("phone" in update_data and (new_ph or "").strip() != (contact.phone or "").strip())
        )

        if identity_changed:
            workspace = contact.company_name or (getattr(current_user, "company_name", None) if current_user else None)
            user_id = current_user.id if current_user else contact.user_id
            is_admin = getattr(current_user, "role", "agent") == "admin" if current_user else False

            await check_contact_duplicate(
                db=db,
                first_name=new_fn,
                last_name=new_ln,
                email=new_em,
                phone=new_ph,
                exclude_id=contact_id,
                workspace=workspace,
                user_id=user_id,
                is_admin=is_admin,
            )

        if "company_id" in update_data:
            if update_data["company_id"] is not None:
                company_stmt = select(Company).where(
                    Company.id == update_data["company_id"], Company.is_deleted.is_(False)
                )
                company_res = await db.execute(company_stmt)
                company_obj = company_res.scalar_one_or_none()
                if not company_obj:
                    raise HTTPException(
                        status_code=status.HTTP_400_BAD_REQUEST,
                        detail=f"Company with ID '{update_data['company_id']}' does not exist",
                    )
                contact.company = company_obj
                contact.company_id = update_data["company_id"]
            else:
                contact.company = None
                contact.company_id = None
                update_data.pop("company_id", None)

        for field, value in update_data.items():
            setattr(contact, field, value)

        await db.flush()
        updated = await ContactService.get_contact_by_id(db, contact_id)
        if not updated:
            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail="Failed to retrieve updated contact",
            )
        return updated

    @staticmethod
    async def delete_contact(db: AsyncSession, contact: Contact) -> None:
        """Soft-delete a contact by setting is_deleted=True and deleted_at."""
        contact.is_deleted = True
        contact.deleted_at = datetime.now(timezone.utc)
        await db.flush()

    @staticmethod
    async def restore_contact(db: AsyncSession, contact: Contact) -> Contact:
        """Restore a previously soft-deleted contact."""
        contact.is_deleted = False
        contact.deleted_at = None
        await db.flush()
        restored = await ContactService.get_contact_by_id(db, contact.id)
        if not restored:
            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail="Failed to retrieve restored contact",
            )
        return restored
