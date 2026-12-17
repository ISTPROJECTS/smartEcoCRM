from typing import Optional
import uuid
from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.ext.asyncio import AsyncSession

from backend.app.api.deps import get_current_active_user
from backend.app.db.session import get_db
from backend.app.models.user import User
from backend.app.schemas.lead import (
    LeadBulkDeleteRequest,
    LeadBulkDeleteResponse,
    LeadCreate,
    LeadListResponse,
    LeadResponse,
    LeadUpdate,
)
from backend.app.services.lead_service import LeadService, serialize_lead

router = APIRouter()


@router.get(
    "",
    response_model=LeadListResponse,
    status_code=status.HTTP_200_OK,
    summary="List leads",
)
async def list_leads(
    skip: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=200),
    search: Optional[str] = Query(None),
    lead_status: Optional[str] = Query(None, alias="status"),
    lead_source: Optional[str] = Query(None, alias="source"),
    lead_priority: Optional[str] = Query(None, alias="priority"),
    sort_order: str = Query("desc"),
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_active_user),
):
    items, total = await LeadService.get_leads(
        db=db,
        skip=skip,
        limit=limit,
        search=search,
        lead_status=lead_status,
        lead_source=lead_source,
        lead_priority=lead_priority,
        sort_order=sort_order,
        current_user=current_user,
    )
    return LeadListResponse(
        items=[serialize_lead(item) for item in items],
        total=total,
        skip=skip,
        limit=limit,
    )


@router.post(
    "",
    response_model=LeadResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Create lead",
)
async def create_lead(
    lead_in: LeadCreate,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_active_user),
):
    created = await LeadService.create_lead(db=db, lead_in=lead_in, current_user=current_user)
    return serialize_lead(created)


@router.post(
    "/bulk-delete",
    response_model=LeadBulkDeleteResponse,
    status_code=status.HTTP_200_OK,
    summary="Bulk soft-delete leads",
)
async def bulk_delete_leads(
    payload: LeadBulkDeleteRequest,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_active_user),
):
    deleted_count = 0
    for lid in payload.ids:
        lead = await LeadService.get_lead_by_id(db=db, lead_id=lid, current_user=current_user)
        if lead:
            await LeadService.delete_lead(db=db, lead=lead)
            deleted_count += 1
    await db.commit()
    return LeadBulkDeleteResponse(
        deleted_count=deleted_count,
        message=f"Successfully deleted {deleted_count} lead(s).",
    )


@router.get(
    "/{lead_id}",
    response_model=LeadResponse,
    status_code=status.HTTP_200_OK,
    summary="Retrieve lead",
)
async def get_lead(
    lead_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_active_user),
):
    lead = await LeadService.get_lead_by_id(db=db, lead_id=lead_id, current_user=current_user)
    if not lead:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Lead with ID '{lead_id}' not found",
        )
    return serialize_lead(lead)


@router.patch(
    "/{lead_id}",
    response_model=LeadResponse,
    status_code=status.HTTP_200_OK,
    summary="Update lead",
)
async def update_lead(
    lead_id: uuid.UUID,
    lead_in: LeadUpdate,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_active_user),
):
    lead = await LeadService.get_lead_by_id(db=db, lead_id=lead_id, current_user=current_user)
    if not lead:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Lead with ID '{lead_id}' not found",
        )
    updated = await LeadService.update_lead(db=db, lead=lead, lead_in=lead_in)
    return serialize_lead(updated)


@router.delete(
    "/{lead_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Soft-delete lead",
)
async def delete_lead(
    lead_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_active_user),
):
    lead = await LeadService.get_lead_by_id(db=db, lead_id=lead_id, current_user=current_user)
    if not lead:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Lead with ID '{lead_id}' not found",
        )
    await LeadService.delete_lead(db=db, lead=lead)
    return None


@router.post(
    "/{lead_id}/restore",
    response_model=LeadResponse,
    status_code=status.HTTP_200_OK,
    summary="Restore soft-deleted lead",
)
async def restore_lead(
    lead_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_active_user),
):
    lead = await LeadService.get_lead_by_id(
        db=db, lead_id=lead_id, current_user=current_user, include_deleted=True
    )
    if not lead or not lead.is_deleted:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Deleted lead with ID '{lead_id}' not found",
        )
    restored = await LeadService.restore_lead(db=db, lead=lead)
    return serialize_lead(restored)


@router.post(
    "/{lead_id}/convert",
    response_model=LeadResponse,
    status_code=status.HTTP_200_OK,
    summary="Convert lead to deal",
)
async def convert_lead(
    lead_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_active_user),
):
    lead = await LeadService.get_lead_by_id(db=db, lead_id=lead_id, current_user=current_user)
    if not lead:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Lead with ID '{lead_id}' not found",
        )
    converted = await LeadService.convert_lead_to_deal(
        db=db, lead=lead, current_user=current_user
    )
    return serialize_lead(converted)
