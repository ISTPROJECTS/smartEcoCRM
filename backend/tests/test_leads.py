import uuid
import pytest
from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from backend.app.models.deal import Deal
from backend.app.models.lead import Lead
from backend.tests.conftest import TEST_COMPANY_ID, TEST_CONTACT_ID


@pytest.mark.asyncio
async def test_lead_crud_filter_and_soft_delete(client: AsyncClient, db_session: AsyncSession):
    """Verify creating, listing, filtering, updating, soft-deleting, and restoring a lead."""
    # 1. Manual 'Converted' status is rejected
    bad_res = await client.post(
        "/api/v1/leads",
        json={
            "lead_title": "Should Fail",
            "lead_source": "Website",
            "lead_status": "Converted",
            "contact_id": str(TEST_CONTACT_ID),
        },
    )
    assert bad_res.status_code == 422

    # 2. Create lead
    create_res = await client.post(
        "/api/v1/leads",
        json={
            "lead_title": "Indoor Air Quality Monitoring Enquiry",
            "lead_source": "LinkedIn",
            "lead_status": "New",
            "lead_priority": "High",
            "contact_id": str(TEST_CONTACT_ID),
            "company_id": str(TEST_COMPANY_ID),
            "notes": "Needs 20 IAQ sensors",
        },
    )
    assert create_res.status_code == 201
    created = create_res.json()
    lead_id = created["id"]
    assert created["lead_title"] == "Indoor Air Quality Monitoring Enquiry"
    assert created["contact_name"] == "Alice Johnson"
    assert created["company_name"] == "Acme Corp"
    assert created["lead_priority"] == "High"

    # 3. List & filter
    list_res = await client.get(
        "/api/v1/leads",
        params={"search": "Air Quality", "status": "New", "source": "LinkedIn", "priority": "High"},
    )
    assert list_res.status_code == 200
    assert list_res.json()["total"] == 1
    assert list_res.json()["items"][0]["id"] == lead_id

    # 4. Update lead
    patch_res = await client.patch(
        f"/api/v1/leads/{lead_id}",
        json={"lead_status": "Qualified", "lead_priority": "Medium"},
    )
    assert patch_res.status_code == 200
    assert patch_res.json()["lead_status"] == "Qualified"
    assert patch_res.json()["lead_priority"] == "Medium"

    # 5. Soft delete
    del_res = await client.delete(f"/api/v1/leads/{lead_id}")
    assert del_res.status_code == 204
    assert (await client.get(f"/api/v1/leads/{lead_id}")).status_code == 404

    row = (
        await db_session.execute(select(Lead).where(Lead.id == uuid.UUID(lead_id)))
    ).scalar_one_or_none()
    assert row is not None
    assert row.is_deleted is True
    assert row.deleted_at is not None

    # 6. Restore
    restore_res = await client.post(f"/api/v1/leads/{lead_id}/restore")
    assert restore_res.status_code == 200
    assert restore_res.json()["id"] == lead_id


@pytest.mark.asyncio
async def test_convert_lead_to_deal(client: AsyncClient, db_session: AsyncSession):
    """Converting a lead creates a Deal and marks the lead status as Converted."""
    create_res = await client.post(
        "/api/v1/leads",
        json={
            "lead_title": "Factory Sensor Rollout",
            "lead_source": "Website",
            "lead_status": "Qualified",
            "lead_priority": "High",
            "contact_id": str(TEST_CONTACT_ID),
            "company_id": str(TEST_COMPANY_ID),
        },
    )
    assert create_res.status_code == 201
    lead_id = create_res.json()["id"]

    conv_res = await client.post(f"/api/v1/leads/{lead_id}/convert")
    assert conv_res.status_code == 200
    converted = conv_res.json()
    assert converted["lead_status"] == "Converted"
    assert converted["converted_deal_id"] is not None

    deal = (
        await db_session.execute(
            select(Deal).where(Deal.id == uuid.UUID(converted["converted_deal_id"]))
        )
    ).scalar_one_or_none()
    assert deal is not None
    assert deal.title == "Factory Sensor Rollout"

    # Second conversion attempt returns 409 Conflict
    dup_conv = await client.post(f"/api/v1/leads/{lead_id}/convert")
    assert dup_conv.status_code == 409
