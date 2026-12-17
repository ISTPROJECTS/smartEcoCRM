from datetime import datetime
from typing import List, Optional
import uuid
from pydantic import BaseModel, Field, field_validator


class LeadCreate(BaseModel):
    lead_title: str = Field(..., min_length=1, max_length=255)
    lead_source: str = Field(default="Website", min_length=1, max_length=100)
    lead_status: str = Field(default="New", min_length=1, max_length=50)
    lead_priority: str = Field(default="Medium", max_length=20)
    responsible_user_id: Optional[uuid.UUID] = None
    contact_id: uuid.UUID
    company_id: Optional[uuid.UUID] = None
    notes: Optional[str] = None

    @field_validator("lead_title")
    @classmethod
    def validate_title(cls, v: str) -> str:
        cleaned = v.strip()
        if not cleaned:
            raise ValueError("Lead title cannot be blank")
        return cleaned

    @field_validator("lead_status")
    @classmethod
    def block_manual_converted(cls, v: str) -> str:
        if v.strip().lower() == "converted":
            raise ValueError("Lead status 'Converted' is system-controlled and cannot be set manually.")
        return v.strip()


class LeadUpdate(BaseModel):
    lead_title: Optional[str] = Field(default=None, min_length=1, max_length=255)
    lead_source: Optional[str] = Field(default=None, min_length=1, max_length=100)
    lead_status: Optional[str] = Field(default=None, min_length=1, max_length=50)
    lead_priority: Optional[str] = Field(default=None, max_length=20)
    responsible_user_id: Optional[uuid.UUID] = None
    contact_id: Optional[uuid.UUID] = None
    company_id: Optional[uuid.UUID] = None
    notes: Optional[str] = None

    @field_validator("lead_status")
    @classmethod
    def block_manual_converted(cls, v: Optional[str]) -> Optional[str]:
        if v is not None and v.strip().lower() == "converted":
            raise ValueError("Lead status 'Converted' is system-controlled and cannot be set manually.")
        return v.strip() if v is not None else v


class LeadResponse(BaseModel):
    id: uuid.UUID
    lead_title: str
    lead_source: str
    lead_status: str
    lead_priority: str
    notes: Optional[str] = None
    responsible_user_id: Optional[uuid.UUID] = None
    responsible_user_name: Optional[str] = None
    contact_id: Optional[uuid.UUID] = None
    contact_name: Optional[str] = None
    contact_email: Optional[str] = None
    contact_phone: Optional[str] = None
    contact_job_title: Optional[str] = None
    company_id: Optional[uuid.UUID] = None
    company_name: Optional[str] = None
    company_industry: Optional[str] = None
    company_website: Optional[str] = None
    converted_deal_id: Optional[uuid.UUID] = None
    created_at: datetime
    updated_at: datetime

    model_config = {"from_attributes": True}


class LeadListResponse(BaseModel):
    items: List[LeadResponse]
    total: int
    skip: int
    limit: int


class LeadBulkDeleteRequest(BaseModel):
    ids: List[uuid.UUID] = Field(..., min_length=1)


class LeadBulkDeleteResponse(BaseModel):
    deleted_count: int
    message: str
