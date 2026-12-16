from datetime import datetime
from typing import List, Literal, Optional
import uuid
from pydantic import BaseModel, Field


BackupFrequency = Literal["hourly", "daily", "weekly", "monthly"]


class BackupCreateRequest(BaseModel):
    name: Optional[str] = Field(default=None, max_length=200)
    description: Optional[str] = Field(default=None, max_length=1000)


class BackupRecordResponse(BaseModel):
    id: uuid.UUID
    company_name: str
    name: str
    description: Optional[str] = None
    backup_type: str
    status: str
    file_name: Optional[str] = None
    file_path: Optional[str] = None
    size_bytes: int = 0
    scope: str
    created_by_name: str
    error_message: Optional[str] = None
    created_at: datetime

    model_config = {"from_attributes": True}


class BackupSettingsResponse(BaseModel):
    company_name: str
    auto_enabled: bool
    frequency: str
    scheduled_time: str
    timezone: str
    retention_days: int
    notify_on_failure: bool
    last_run_at: Optional[datetime] = None

    model_config = {"from_attributes": True}


class BackupSettingsUpdateRequest(BaseModel):
    auto_enabled: bool
    frequency: BackupFrequency = "daily"
    scheduled_time: str = Field(default="02:00", max_length=20)
    timezone: str = Field(default="Asia/Kolkata", max_length=64)
    retention_days: int = Field(default=30, ge=1, le=365)
    notify_on_failure: bool = True


class RecoveryLogResponse(BaseModel):
    id: uuid.UUID
    company_name: str
    backup_id: Optional[uuid.UUID] = None
    backup_name: str
    status: str
    initiated_by_name: str
    duration_seconds: Optional[float] = None
    error_message: Optional[str] = None
    created_at: datetime

    model_config = {"from_attributes": True}


class StorageStatusResponse(BaseModel):
    available: bool
    free_space_gb: Optional[float] = None
    message: str


class BackupKpisResponse(BaseModel):
    last_successful_at: Optional[datetime] = None
    auto_enabled: bool = False
    available_count: int = 0
    failed_count: int = 0


class BackupOverviewResponse(BaseModel):
    company_name: str
    kpis: BackupKpisResponse
    storage: StorageStatusResponse
    settings: BackupSettingsResponse
    backups: List[BackupRecordResponse] = Field(default_factory=list)
    recoveries: List[RecoveryLogResponse] = Field(default_factory=list)
