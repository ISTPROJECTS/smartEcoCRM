import asyncio
import uuid
from fastapi import APIRouter, Depends, status
from sqlalchemy.ext.asyncio import AsyncSession

from backend.app.api.deps import require_role
from backend.app.db.session import get_db
from backend.app.models.user import User
from backend.app.schemas.backup import (
    BackupCreateRequest,
    BackupOverviewResponse,
    BackupRecordResponse,
    BackupSettingsResponse,
    BackupSettingsUpdateRequest,
    RecoveryLogResponse,
    StorageStatusResponse,
)
from backend.app.services import backup_service

router = APIRouter()
admin_only = require_role("admin")


@router.get(
    "/overview",
    response_model=BackupOverviewResponse,
    summary="Get backups, KPIs, settings, storage status, and recovery history (Admin only)",
)
async def get_backup_overview(
    current_user: User = Depends(admin_only),
    db: AsyncSession = Depends(get_db),
):
    company_name = backup_service.get_workspace_key(current_user)
    return await backup_service.get_backup_overview(db, company_name)


@router.post(
    "",
    response_model=BackupRecordResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Create a manual database backup (Admin only)",
)
async def create_manual_backup(
    payload: BackupCreateRequest,
    current_user: User = Depends(admin_only),
    db: AsyncSession = Depends(get_db),
):
    company_name = backup_service.get_workspace_key(current_user)
    record = await backup_service.create_backup(
        db=db,
        company_name=company_name,
        backup_type="manual",
        name=payload.name,
        description=payload.description,
        created_by=current_user,
    )
    return BackupRecordResponse.model_validate(record)


@router.delete(
    "/{backup_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Delete a backup file and its record (Admin only)",
)
async def delete_backup(
    backup_id: uuid.UUID,
    current_user: User = Depends(admin_only),
    db: AsyncSession = Depends(get_db),
):
    company_name = backup_service.get_workspace_key(current_user)
    await backup_service.delete_backup(db, company_name, backup_id)
    return None


@router.post(
    "/{backup_id}/restore",
    response_model=RecoveryLogResponse,
    summary="Restore the database from a completed backup snapshot (Admin only)",
)
async def restore_backup(
    backup_id: uuid.UUID,
    current_user: User = Depends(admin_only),
    db: AsyncSession = Depends(get_db),
):
    company_name = backup_service.get_workspace_key(current_user)
    log = await backup_service.restore_backup(
        db=db,
        company_name=company_name,
        backup_id=backup_id,
        initiated_by=current_user,
    )
    return RecoveryLogResponse.model_validate(log)


@router.put(
    "/settings",
    response_model=BackupSettingsResponse,
    summary="Update automatic backup schedule and retention settings (Admin only)",
)
async def update_backup_settings(
    payload: BackupSettingsUpdateRequest,
    current_user: User = Depends(admin_only),
    db: AsyncSession = Depends(get_db),
):
    company_name = backup_service.get_workspace_key(current_user)
    setting = await backup_service.update_backup_settings(db, company_name, payload)
    return BackupSettingsResponse.model_validate(setting)


@router.post(
    "/storage/test",
    response_model=StorageStatusResponse,
    summary="Test configured .env backup storage directory availability and write permissions (Admin only)",
)
async def test_storage(
    current_user: User = Depends(admin_only),
):
    return await asyncio.to_thread(backup_service.test_storage_connection)
