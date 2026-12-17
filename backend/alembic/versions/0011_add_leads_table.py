"""Add leads table with soft delete and Contact/Company/Deal links

Revision ID: 0011_add_leads_table
Revises: 0010_add_soft_delete_to_crm_entities
Create Date: 2026-12-17 15:15:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from backend.app.db.base import GUID


# revision identifiers, used by Alembic.
revision: str = "0011_add_leads_table"
down_revision: Union[str, None] = "0010_add_soft_delete_to_crm_entities"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "leads",
        sa.Column("id", GUID(), nullable=False),
        sa.Column("lead_title", sa.String(length=255), nullable=False),
        sa.Column("lead_source", sa.String(length=100), nullable=False, server_default="Website"),
        sa.Column("lead_status", sa.String(length=50), nullable=False, server_default="New"),
        sa.Column("lead_priority", sa.String(length=20), nullable=False, server_default="Medium"),
        sa.Column("notes", sa.Text(), nullable=True),
        sa.Column("contact_id", GUID(), nullable=True),
        sa.Column("company_id", GUID(), nullable=True),
        sa.Column("responsible_user_id", GUID(), nullable=True),
        sa.Column("converted_deal_id", GUID(), nullable=True),
        sa.Column("company_name", sa.String(length=255), nullable=True),
        sa.Column("is_deleted", sa.Boolean(), nullable=False, server_default=sa.text("false")),
        sa.Column("deleted_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.ForeignKeyConstraint(["contact_id"], ["contacts.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["company_id"], ["companies.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["responsible_user_id"], ["users.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["converted_deal_id"], ["deals.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(op.f("ix_leads_lead_title"), "leads", ["lead_title"], unique=False)
    op.create_index(op.f("ix_leads_lead_status"), "leads", ["lead_status"], unique=False)
    op.create_index(op.f("ix_leads_contact_id"), "leads", ["contact_id"], unique=False)
    op.create_index(op.f("ix_leads_company_id"), "leads", ["company_id"], unique=False)
    op.create_index(op.f("ix_leads_responsible_user_id"), "leads", ["responsible_user_id"], unique=False)
    op.create_index(op.f("ix_leads_company_name"), "leads", ["company_name"], unique=False)
    op.create_index(op.f("ix_leads_is_deleted"), "leads", ["is_deleted"], unique=False)


def downgrade() -> None:
    op.drop_index(op.f("ix_leads_is_deleted"), table_name="leads")
    op.drop_index(op.f("ix_leads_company_name"), table_name="leads")
    op.drop_index(op.f("ix_leads_responsible_user_id"), table_name="leads")
    op.drop_index(op.f("ix_leads_company_id"), table_name="leads")
    op.drop_index(op.f("ix_leads_contact_id"), table_name="leads")
    op.drop_index(op.f("ix_leads_lead_status"), table_name="leads")
    op.drop_index(op.f("ix_leads_lead_title"), table_name="leads")
    op.drop_table("leads")
