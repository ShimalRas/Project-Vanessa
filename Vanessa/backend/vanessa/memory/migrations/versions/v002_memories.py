"""Local structured memories; preserves all v001 conversation tables."""

import sqlalchemy as sa
from alembic import op

revision = "002"
down_revision = "001"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "memories",
        sa.Column("id", sa.String(36), primary_key=True),
        sa.Column("category", sa.String(20), nullable=False),
        sa.Column("kind", sa.String(10), nullable=False),
        sa.Column("content", sa.Text(), nullable=False),
        sa.Column("search_text", sa.Text(), nullable=False),
        sa.Column("fingerprint", sa.String(64), nullable=False),
        sa.Column("verification", sa.String(20), nullable=False),
        sa.Column("importance", sa.Integer(), nullable=False),
        sa.Column("source", sa.String(30), nullable=False),
        sa.Column(
            "source_session_id",
            sa.String(36),
            sa.ForeignKey("conversations.id", ondelete="SET NULL"),
        ),
        sa.Column(
            "source_message_id", sa.Integer(), sa.ForeignKey("messages.id", ondelete="SET NULL")
        ),
        sa.Column("project_id", sa.String(100)),
        sa.Column("created_at", sa.String(40), nullable=False),
        sa.Column("updated_at", sa.String(40), nullable=False),
        sa.Column("is_deleted", sa.Boolean(), nullable=False),
        sa.Column("deleted_at", sa.String(40)),
        sa.CheckConstraint(
            "category IN ('personal','relationship','project','episodic','knowledge')",
            name="ck_memory_category",
        ),
        sa.CheckConstraint("kind IN ('factual','fiction')", name="ck_memory_kind"),
        sa.CheckConstraint(
            "verification IN ('user_confirmed','unverified')", name="ck_memory_verification"
        ),
        sa.CheckConstraint("importance BETWEEN 0 AND 100", name="ck_memory_importance"),
    )
    op.create_index(
        "ix_memories_active_fingerprint",
        "memories",
        ["fingerprint"],
        unique=True,
        sqlite_where=sa.text("is_deleted = 0"),
    )
    op.create_index(
        "ix_memories_retrieval",
        "memories",
        ["is_deleted", "verification", "category", "updated_at"],
    )
    op.create_index("ix_memories_project_id", "memories", ["project_id"])


def downgrade() -> None:
    op.drop_table("memories")
