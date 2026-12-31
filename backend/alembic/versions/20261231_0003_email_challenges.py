"""Add email verification, OTP challenges and rate limits."""
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects.mysql import DATETIME

revision = "20261231_0003"
down_revision = "20261230_0002"
branch_labels = None
depends_on = None

timestamp = sa.DateTime().with_variant(DATETIME(fsp=6), "mysql")


def upgrade():
    op.add_column("users", sa.Column("email_verified", sa.Boolean(), nullable=True))
    op.create_table(
        "email_challenges",
        sa.Column("key", sa.String(64), primary_key=True),
        sa.Column("nonce", sa.String(64), nullable=False),
        sa.Column("code_digest", sa.String(64), nullable=False),
        sa.Column("user_id", sa.String(80), sa.ForeignKey("users.id")),
        sa.Column("requested_at", timestamp, nullable=False),
        sa.Column("expires_at", timestamp, nullable=False),
        sa.Column("attempts", sa.Integer(), nullable=False),
        sa.Column("delivered", sa.Boolean(), nullable=False),
        sa.Column("used", sa.Boolean(), nullable=False),
        sa.Column("reset_digest", sa.String(64)),
    )
    op.create_index("ix_email_challenges_expires_at", "email_challenges", ["expires_at"])
    op.create_table(
        "email_rate_limits",
        sa.Column("key", sa.String(64), primary_key=True),
        sa.Column("expires_at", timestamp, nullable=False),
        sa.Column("count", sa.Integer(), nullable=False),
    )
    op.create_index("ix_email_rate_limits_expires_at", "email_rate_limits", ["expires_at"])


def downgrade():
    op.drop_table("email_rate_limits")
    op.drop_table("email_challenges")
    op.drop_column("users", "email_verified")
