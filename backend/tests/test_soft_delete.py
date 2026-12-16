import uuid
import pytest
from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from backend.app.models.company import Company
from backend.app.models.contact import Contact
from backend.app.models.deal import Deal


@pytest.mark.asyncio
async def test_soft_delete_and_restore_deal(client: AsyncClient, db_session: AsyncSession):
    """Deleting a deal sets is_deleted=True & deleted_at without removing the DB row, and restore brings it back."""
    create_res = await client.post(
        "/api/v1/deals",
        json={"title": "Soft Delete Deal", "amount": 5000, "currency": "USD"},
    )
    assert create_res.status_code == 201
    deal_id = create_res.json()["id"]

    # Soft delete
    del_res = await client.delete(f"/api/v1/deals/{deal_id}")
    assert del_res.status_code == 204

    # Hidden from GET and list
    assert (await client.get(f"/api/v1/deals/{deal_id}")).status_code == 404
    list_res = await client.get("/api/v1/deals")
    assert all(d["id"] != deal_id for d in list_res.json()["items"])

    # Still exists in DB with is_deleted=True and deleted_at populated
    row = (
        await db_session.execute(select(Deal).where(Deal.id == uuid.UUID(deal_id)))
    ).scalar_one_or_none()
    assert row is not None
    assert row.is_deleted is True
    assert row.deleted_at is not None

    # Restore brings it back
    restore_res = await client.post(f"/api/v1/deals/{deal_id}/restore")
    assert restore_res.status_code == 200
    assert restore_res.json()["id"] == deal_id
    assert (await client.get(f"/api/v1/deals/{deal_id}")).status_code == 200


@pytest.mark.asyncio
async def test_soft_delete_and_restore_contact(client: AsyncClient, db_session: AsyncSession):
    """Deleting a contact soft-deletes it, frees its email for reuse, and supports restore."""
    create_res = await client.post(
        "/api/v1/contacts",
        json={
            "first_name": "Maya",
            "last_name": "Lin",
            "email": "maya.lin@example.com",
            "phone": "+15550009999",
        },
    )
    assert create_res.status_code == 201
    contact_id = create_res.json()["id"]

    # Soft delete
    del_res = await client.delete(f"/api/v1/contacts/{contact_id}")
    assert del_res.status_code == 204
    assert (await client.get(f"/api/v1/contacts/{contact_id}")).status_code == 404

    # Row still in DB
    row = (
        await db_session.execute(select(Contact).where(Contact.id == uuid.UUID(contact_id)))
    ).scalar_one_or_none()
    assert row is not None
    assert row.is_deleted is True
    assert row.deleted_at is not None

    # Duplicate detection ignores soft-deleted contact
    recreate_res = await client.post(
        "/api/v1/contacts",
        json={
            "first_name": "Maya",
            "last_name": "Lin",
            "email": "maya.lin@example.com",
            "phone": "+15550009999",
        },
    )
    assert recreate_res.status_code == 201

    # Restore original contact
    restore_res = await client.post(f"/api/v1/contacts/{contact_id}/restore")
    assert restore_res.status_code == 200
    assert (await client.get(f"/api/v1/contacts/{contact_id}")).status_code == 200


@pytest.mark.asyncio
async def test_soft_delete_and_restore_company(client: AsyncClient, db_session: AsyncSession):
    """Deleting a company soft-deletes it, allows deletion once its contacts are soft-deleted, and supports restore."""
    comp_res = await client.post(
        "/api/v1/companies",
        json={"name": "SoftDel Industries", "website": "https://softdel.example.com"},
    )
    assert comp_res.status_code == 201
    company_id = comp_res.json()["id"]

    # Attach a contact; deleting company should fail with 409 while contact is active
    contact_res = await client.post(
        "/api/v1/contacts",
        json={
            "first_name": "Sam",
            "last_name": "Lee",
            "email": "sam@softdel.example.com",
            "company_id": company_id,
        },
    )
    assert contact_res.status_code == 201
    contact_id = contact_res.json()["id"]

    blocked_res = await client.delete(f"/api/v1/companies/{company_id}")
    assert blocked_res.status_code == 409

    # Soft-delete the contact, then company soft-delete should succeed
    assert (await client.delete(f"/api/v1/contacts/{contact_id}")).status_code == 204
    del_comp_res = await client.delete(f"/api/v1/companies/{company_id}")
    assert del_comp_res.status_code == 204
    assert (await client.get(f"/api/v1/companies/{company_id}")).status_code == 404

    row = (
        await db_session.execute(select(Company).where(Company.id == uuid.UUID(company_id)))
    ).scalar_one_or_none()
    assert row is not None
    assert row.is_deleted is True
    assert row.deleted_at is not None

    # Restore company
    restore_res = await client.post(f"/api/v1/companies/{company_id}/restore")
    assert restore_res.status_code == 200
    assert (await client.get(f"/api/v1/companies/{company_id}")).status_code == 200
