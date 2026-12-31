"""Store applications and one-time Shop Admin invitations."""
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects.mysql import DATETIME

revision = "20261231_0004"
down_revision = "20261231_0003"
branch_labels = None
depends_on = None

timestamp = sa.DateTime().with_variant(DATETIME(fsp=6), "mysql")


def upgrade():
    op.create_table(
        "store_requests",
        sa.Column("id", sa.String(80), primary_key=True),
        sa.Column("contact_key", sa.String(64), unique=True, nullable=False),
        sa.Column("owner", sa.String(200), nullable=False),
        sa.Column("store_name", sa.String(200), nullable=False),
        sa.Column("email", sa.String(254), nullable=False),
        sa.Column("phone", sa.String(10), nullable=False),
        sa.Column("location", sa.String(200), nullable=False),
        sa.Column("message", sa.Text(), nullable=False),
        sa.Column("status", sa.String(12), nullable=False),
        sa.Column("reason", sa.Text()),
        sa.Column("store_id", sa.String(80), sa.ForeignKey("stores.id"), unique=True),
        sa.Column("reviewed_by", sa.String(80), sa.ForeignKey("users.id")),
        sa.Column("reviewed_at", timestamp),
        sa.Column("created_at", timestamp, nullable=False),
    )
    op.create_index("ix_store_requests_status", "store_requests", ["status"])
    op.create_table(
        "shop_invitations",
        sa.Column("user_id", sa.String(80), primary_key=True),
        sa.Column("tenant_id", sa.String(80), nullable=False),
        sa.Column("email", sa.String(254), nullable=False),
        sa.Column("digest", sa.String(64), unique=True, nullable=False),
        sa.Column("expires_at", timestamp, nullable=False),
        sa.Column("used_at", timestamp),
        sa.ForeignKeyConstraint(["tenant_id", "user_id"], ["store_users.tenant_id", "store_users.id"]),
    )


def downgrade():
    op.drop_table("shop_invitations")
    op.drop_table("store_requests")
