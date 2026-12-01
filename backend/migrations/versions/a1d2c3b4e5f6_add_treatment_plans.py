"""add treatment_plans table (plans were previously kept in the browser only)

Revision ID: a1d2c3b4e5f6
Revises: f9a8b7c6d5e4
Create Date: 2026-12-01 09:00:00.000000

"""

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = "a1d2c3b4e5f6"
down_revision = "f9a8b7c6d5e4"
branch_labels = None
depends_on = None


def upgrade():
    existing_tables = set(sa.inspect(op.get_bind()).get_table_names())
    if "treatment_plans" in existing_tables:
        return
    op.create_table(
        "treatment_plans",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("patient_id", sa.Integer(), sa.ForeignKey("patients.id", ondelete="CASCADE"), nullable=False),
        sa.Column("created_by_user_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
        sa.Column("status", sa.String(32), nullable=False, server_default="Approved"),
        sa.Column("details_json", sa.JSON(), nullable=False),
        sa.Column("created_at", sa.DateTime(), nullable=False),
        sa.Column("updated_at", sa.DateTime(), nullable=False),
    )
    op.create_index("ix_treatment_plans_patient_id", "treatment_plans", ["patient_id"])
    op.create_index("ix_treatment_plans_created_by_user_id", "treatment_plans", ["created_by_user_id"])
    op.create_index("ix_treatment_plans_status", "treatment_plans", ["status"])
    op.create_index("ix_treatment_plans_created_at", "treatment_plans", ["created_at"])


def downgrade():
    op.drop_table("treatment_plans")
