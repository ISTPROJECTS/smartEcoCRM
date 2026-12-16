"""Add backup_records, backup_settings, and recovery_logs tables

Revision ID: 0009_add_backup_and_recovery_tables
Revises: 0008_add_subscriptions_table
Create Date: 2026-12-16 11:08:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from backend.app.db.base import GUID


# revision identifiers, used by Alembic.
revision: str = "0009_add_backup_and_recovery_tables"
down_revision: Union[str, None] = "0008_add_subscriptions_table"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "backup_records",
        sa.Column("id", GUID(), nullable=False),
        sa.Column("company_name", sa.String(length=255), nullable=False),
        sa.Column("name", sa.String(length=255), nullable=False),
        sa.Column("description", sa.Text(), nullable=True),
        sa.Column("backup_type", sa.String(length=30), nullable=False, server_default="manual"),
        sa.Column("status", sa.String(length=30), nullable=False, server_default="in_progress"),
        sa.Column("file_name", sa.String(length=255), nullable=True),
        sa.Column("file_path", sa.String(length=500), nullable=True),
        sa.Column("size_bytes", sa.BigInteger(), nullable=False, server_default="0"),
        sa.Column("scope", sa.String(length=100), nullable=False, server_default="Complete CRM database"),
        sa.Column("created_by_user_id", GUID(), nullable=True),
        sa.Column("created_by_name", sa.String(length=255), nullable=False, server_default="System Scheduler"),
        sa.Column("error_message", sa.Text(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.ForeignKeyConstraint(["created_by_user_id"], ["users.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(op.f("ix_backup_records_company_name"), "backup_records", ["company_name"], unique=False)

    op.create_table(
        "backup_settings",
        sa.Column("id", GUID(), nullable=False),
        sa.Column("company_name", sa.String(length=255), nullable=False),
        sa.Column("auto_enabled", sa.Boolean(), nullable=False, server_default=sa.text("false")),
        sa.Column("frequency", sa.String(length=30), nullable=False, server_default="daily"),
        sa.Column("scheduled_time", sa.String(length=20), nullable=False, server_default="02:00"),
        sa.Column("timezone", sa.String(length=64), nullable=False, server_default="Asia/Kolkata"),
        sa.Column("retention_days", sa.Integer(), nullable=False, server_default="30"),
        sa.Column("notify_on_failure", sa.Boolean(), nullable=False, server_default=sa.text("true")),
        sa.Column("last_run_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("company_name"),
    )
    op.create_index(op.f("ix_backup_settings_company_name"), "backup_settings", ["company_name"], unique=True)

    op.create_table(
        "recovery_logs",
        sa.Column("id", GUID(), nullable=False),
        sa.Column("company_name", sa.String(length=255), nullable=False),
        sa.Column("backup_id", GUID(), nullable=True),
        sa.Column("backup_name", sa.String(length=255), nullable=False),
        sa.Column("status", sa.String(length=30), nullable=False, server_default="in_progress"),
        sa.Column("initiated_by_user_id", GUID(), nullable=True),
        sa.Column("initiated_by_name", sa.String(length=255), nullable=False, server_default="Admin User"),
        sa.Column("duration_seconds", sa.Float(), nullable=True),
        sa.Column("error_message", sa.Text(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.ForeignKeyConstraint(["backup_id"], ["backup_records.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["initiated_by_user_id"], ["users.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(op.f("ix_recovery_logs_company_name"), "recovery_logs", ["company_name"], unique=False)


def downgrade() -> None:
    op.drop_index(op.f("ix_recovery_logs_company_name"), table_name="recovery_logs")
    op.drop_table("recovery_logs")

    op.drop_index(op.f("ix_backup_settings_company_name"), table_name="backup_settings")
    op.drop_table("backup_settings")

    op.drop_index(op.f("ix_backup_records_company_name"), table_name="backup_records")
    op.drop_table("backup_records")
