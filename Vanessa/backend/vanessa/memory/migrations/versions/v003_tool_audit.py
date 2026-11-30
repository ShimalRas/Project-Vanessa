"""Private-content-free tool audit; preserve conversations and memories."""

import sqlalchemy as sa
from alembic import op

revision = "003"
down_revision = "002"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "tool_executions",
        sa.Column("id", sa.String(36), primary_key=True),
        sa.Column("request_id", sa.String(36), nullable=False),
        sa.Column(
            "conversation_id", sa.String(36), sa.ForeignKey("conversations.id", ondelete="SET NULL")
        ),
        sa.Column("created_at", sa.String(40), nullable=False),
        sa.Column("finished_at", sa.String(40)),
        sa.Column("tool", sa.String(64), nullable=False),
        sa.Column("arguments_json", sa.Text(), nullable=False),
        sa.Column("permission_tier", sa.String(10), nullable=False),
        sa.Column("permission_decision", sa.String(30), nullable=False),
        sa.Column("status", sa.String(30), nullable=False),
        sa.Column("result_summary", sa.Text(), nullable=False),
        sa.Column("duration_ms", sa.Integer(), nullable=False),
        sa.Column("error_code", sa.String(50)),
        sa.Column("error_message", sa.String(300)),
    )
    op.create_index(
        "ix_tools_session_created", "tool_executions", ["conversation_id", "created_at"]
    )
    op.create_index("ix_tools_request", "tool_executions", ["request_id"])


def downgrade() -> None:
    op.drop_table("tool_executions")
