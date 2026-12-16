"""Add soft delete columns (is_deleted, deleted_at) to deals, contacts, and companies

Revision ID: 0010_add_soft_delete_to_crm_entities
Revises: 0009_add_backup_and_recovery_tables
Create Date: 2026-12-16 12:55:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = "0010_add_soft_delete_to_crm_entities"
down_revision: Union[str, None] = "0009_add_backup_and_recovery_tables"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    for table in ("deals", "contacts", "companies"):
        with op.batch_alter_table(table, schema=None) as batch_op:
            batch_op.add_column(
                sa.Column(
                    "is_deleted",
                    sa.Boolean(),
                    nullable=False,
                    server_default=sa.text("false"),
                )
            )
            batch_op.add_column(
                sa.Column("deleted_at", sa.DateTime(timezone=True), nullable=True)
            )
            batch_op.create_index(
                batch_op.f(f"ix_{table}_is_deleted"),
                ["is_deleted"],
                unique=False,
            )


def downgrade() -> None:
    for table in ("companies", "contacts", "deals"):
        with op.batch_alter_table(table, schema=None) as batch_op:
            batch_op.drop_index(batch_op.f(f"ix_{table}_is_deleted"))
            batch_op.drop_column("deleted_at")
            batch_op.drop_column("is_deleted")
