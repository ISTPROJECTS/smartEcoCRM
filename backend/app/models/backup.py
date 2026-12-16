from datetime import datetime
import uuid
from typing import Optional
from sqlalchemy import BigInteger, Boolean, DateTime, Float, ForeignKey, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column
from backend.app.db.base import Base, GUID, TimestampMixin


class BackupRecord(Base, TimestampMixin):
    """Stores metadata for manual, automatic, and pre-restore CRM database backups."""

    __tablename__ = "backup_records"

    id: Mapped[uuid.UUID] = mapped_column(
        GUID(),
        primary_key=True,
        default=uuid.uuid4,
    )
    company_name: Mapped[str] = mapped_column(
        String(255),
        index=True,
        nullable=False,
    )
    name: Mapped[str] = mapped_column(
        String(255),
        nullable=False,
    )
    description: Mapped[Optional[str]] = mapped_column(
        Text,
        nullable=True,
    )
    backup_type: Mapped[str] = mapped_column(
        String(30),
        default="manual",
        nullable=False,
    )  # "manual" | "automatic" | "pre_restore"
    status: Mapped[str] = mapped_column(
        String(30),
        default="in_progress",
        nullable=False,
    )  # "in_progress" | "completed" | "failed"
    file_name: Mapped[Optional[str]] = mapped_column(
        String(255),
        nullable=True,
    )
    file_path: Mapped[Optional[str]] = mapped_column(
        String(500),
        nullable=True,
    )
    size_bytes: Mapped[int] = mapped_column(
        BigInteger,
        default=0,
        nullable=False,
    )
    scope: Mapped[str] = mapped_column(
        String(100),
        default="Complete CRM database",
        nullable=False,
    )
    created_by_user_id: Mapped[Optional[uuid.UUID]] = mapped_column(
        GUID(),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
    created_by_name: Mapped[str] = mapped_column(
        String(255),
        default="System Scheduler",
        nullable=False,
    )
    error_message: Mapped[Optional[str]] = mapped_column(
        Text,
        nullable=True,
    )

    def __repr__(self) -> str:
        return f"<BackupRecord(name='{self.name}', type='{self.backup_type}', status='{self.status}')>"


class BackupSetting(Base, TimestampMixin):
    """Stores automatic backup schedule and retention policy per company workspace."""

    __tablename__ = "backup_settings"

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
    auto_enabled: Mapped[bool] = mapped_column(
        Boolean,
        default=False,
        nullable=False,
    )
    frequency: Mapped[str] = mapped_column(
        String(30),
        default="daily",
        nullable=False,
    )  # "hourly" | "daily" | "weekly" | "monthly"
    scheduled_time: Mapped[str] = mapped_column(
        String(20),
        default="02:00",
        nullable=False,
    )
    timezone: Mapped[str] = mapped_column(
        String(64),
        default="Asia/Kolkata",
        nullable=False,
    )
    retention_days: Mapped[int] = mapped_column(
        Integer,
        default=30,
        nullable=False,
    )
    notify_on_failure: Mapped[bool] = mapped_column(
        Boolean,
        default=True,
        nullable=False,
    )
    last_run_at: Mapped[Optional[datetime]] = mapped_column(
        DateTime(timezone=True),
        nullable=True,
    )

    def __repr__(self) -> str:
        return f"<BackupSetting(company='{self.company_name}', auto_enabled={self.auto_enabled})>"


class RecoveryLog(Base, TimestampMixin):
    """Audit log of database restore operations."""

    __tablename__ = "recovery_logs"

    id: Mapped[uuid.UUID] = mapped_column(
        GUID(),
        primary_key=True,
        default=uuid.uuid4,
    )
    company_name: Mapped[str] = mapped_column(
        String(255),
        index=True,
        nullable=False,
    )
    backup_id: Mapped[Optional[uuid.UUID]] = mapped_column(
        GUID(),
        ForeignKey("backup_records.id", ondelete="SET NULL"),
        nullable=True,
    )
    backup_name: Mapped[str] = mapped_column(
        String(255),
        nullable=False,
    )
    status: Mapped[str] = mapped_column(
        String(30),
        default="in_progress",
        nullable=False,
    )  # "in_progress" | "completed" | "failed"
    initiated_by_user_id: Mapped[Optional[uuid.UUID]] = mapped_column(
        GUID(),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
    initiated_by_name: Mapped[str] = mapped_column(
        String(255),
        default="Admin User",
        nullable=False,
    )
    duration_seconds: Mapped[Optional[float]] = mapped_column(
        Float,
        nullable=True,
    )
    error_message: Mapped[Optional[str]] = mapped_column(
        Text,
        nullable=True,
    )

    def __repr__(self) -> str:
        return f"<RecoveryLog(backup='{self.backup_name}', status='{self.status}')>"
