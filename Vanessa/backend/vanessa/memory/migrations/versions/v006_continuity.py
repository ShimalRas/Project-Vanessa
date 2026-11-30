"""Add derived context and durable task operation receipts; preserve every existing row."""

from alembic import op

revision = "006"
down_revision = "005"
branch_labels = None
depends_on = None


def upgrade():
    op.execute("""CREATE TABLE conversation_context (
        conversation_id TEXT PRIMARY KEY REFERENCES conversations(id) ON DELETE CASCADE,
        revision INTEGER NOT NULL, data TEXT NOT NULL, updated_at TEXT NOT NULL)""")
    op.execute("""CREATE TABLE hub_workflows (
        conversation_id TEXT PRIMARY KEY REFERENCES conversations(id) ON DELETE CASCADE,
        id TEXT NOT NULL UNIQUE, revision INTEGER NOT NULL,
        status TEXT NOT NULL, data TEXT NOT NULL, updated_at TEXT NOT NULL)""")
    op.execute("""CREATE TABLE hub_task_operations (
        operation_id TEXT PRIMARY KEY, task_id TEXT NOT NULL REFERENCES hub_tasks(id)
        ON DELETE CASCADE, created_at TEXT NOT NULL)""")
    op.execute("""CREATE TABLE conversation_summaries (
        conversation_id TEXT PRIMARY KEY REFERENCES conversations(id) ON DELETE CASCADE,
        revision INTEGER NOT NULL, data TEXT NOT NULL, updated_at TEXT NOT NULL)""")


def downgrade():
    for table in [
        "conversation_summaries",
        "hub_task_operations",
        "hub_workflows",
        "conversation_context",
    ]:
        op.execute("DROP TABLE " + table)
