"""Session-scoped review workspace."""

import sqlalchemy as sa
from alembic import op

revision = "001"
down_revision = None


def upgrade():
    op.create_table(
        "documents",
        sa.Column("id", sa.String(36), primary_key=True),
        sa.Column("owner", sa.String(64), nullable=False, index=True),
        sa.Column("expires", sa.BigInteger, nullable=False, index=True),
        sa.Column("filename", sa.Text, nullable=False),
        sa.Column("text", sa.Text, nullable=False),
        sa.Column("pdf", sa.LargeBinary),
        sa.Column("sample", sa.Boolean, nullable=False),
        sa.Column("analysis", sa.JSON(none_as_null=True)),
        sa.Column("history", sa.JSON, nullable=False),
        sa.Column("status", sa.String(16), nullable=False),
        sa.Column("started", sa.BigInteger, nullable=False),
    )


def downgrade():
    op.drop_table("documents")
