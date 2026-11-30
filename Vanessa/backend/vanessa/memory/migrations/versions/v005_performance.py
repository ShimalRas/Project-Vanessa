"""Add nullable measurement metadata without rewriting original inference records."""

from alembic import op

revision = "005"
down_revision = "004"
branch_labels = None
depends_on = None
COLUMNS = {
    "ttft_ms": "REAL",
    "wall_ms": "REAL",
    "load_ms": "REAL",
    "prompt_eval_ms": "REAL",
    "context_length": "INTEGER",
    "keep_alive_seconds": "INTEGER",
    "profile": "TEXT",
    "context_budget": "TEXT",
}


def upgrade():
    for name, kind in COLUMNS.items():
        op.execute(f"ALTER TABLE hub_inference ADD COLUMN {name} {kind}")


def downgrade():
    for name in reversed(COLUMNS):
        op.execute(f"ALTER TABLE hub_inference DROP COLUMN {name}")
