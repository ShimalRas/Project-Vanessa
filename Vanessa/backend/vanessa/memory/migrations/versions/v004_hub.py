"""Add Hub records without changing existing conversation, memory or audit rows."""

from alembic import op

revision = "004"
down_revision = "003"
branch_labels = None
depends_on = None


def upgrade():
    statements = [
        (
            "CREATE TABLE hub_projects (id TEXT PRIMARY KEY, data TEXT NOT NULL, "
            "created_at TEXT NOT NULL, updated_at TEXT NOT NULL)"
        ),
        (
            "CREATE TABLE hub_tasks (id TEXT PRIMARY KEY, project_id TEXT "
            "REFERENCES hub_projects(id) ON DELETE SET NULL, data TEXT NOT NULL, "
            "created_at TEXT NOT NULL, updated_at TEXT NOT NULL)"
        ),
        (
            "CREATE TABLE hub_knowledge_roots (id TEXT PRIMARY KEY, workspace_id "
            "TEXT NOT NULL, path TEXT NOT NULL, label TEXT NOT NULL, indexed_at "
            "TEXT, truncated INTEGER NOT NULL DEFAULT 0, UNIQUE(workspace_id,path))"
        ),
        (
            "CREATE TABLE hub_documents (id TEXT PRIMARY KEY, root_id TEXT NOT NULL"
            " REFERENCES hub_knowledge_roots(id) ON DELETE CASCADE, path TEXT NOT "
            "NULL, title TEXT NOT NULL, content TEXT NOT NULL, content_hash TEXT "
            "NOT NULL, modified_at TEXT NOT NULL, indexed_at TEXT NOT NULL, "
            "UNIQUE(root_id,path))"
        ),
        "CREATE VIRTUAL TABLE hub_document_fts USING fts5(doc_id UNINDEXED, title, content)",
        (
            "CREATE TABLE hub_activity (id TEXT PRIMARY KEY, kind TEXT NOT NULL, "
            "target_id TEXT, created_at TEXT NOT NULL)"
        ),
        "CREATE INDEX ix_hub_activity_time ON hub_activity(created_at)",
        (
            "CREATE TABLE hub_inference (id TEXT PRIMARY KEY, model TEXT NOT NULL, "
            "input_tokens INTEGER NOT NULL, output_tokens INTEGER NOT NULL, "
            "duration_ms INTEGER NOT NULL, generation_ms INTEGER, created_at TEXT "
            "NOT NULL)"
        ),
        (
            "CREATE TABLE hub_citations (id TEXT PRIMARY KEY, conversation_id TEXT "
            "NOT NULL REFERENCES conversations(id) ON DELETE CASCADE, message_id "
            "INTEGER NOT NULL REFERENCES messages(id) ON DELETE CASCADE, sources "
            "TEXT NOT NULL)"
        ),
    ]
    for statement in statements:
        op.execute(statement)


def downgrade():
    for name in [
        "hub_citations",
        "hub_inference",
        "hub_activity",
        "hub_document_fts",
        "hub_documents",
        "hub_knowledge_roots",
        "hub_tasks",
        "hub_projects",
    ]:
        op.execute("DROP TABLE " + name)
