"""Store immutable project edit proposals and their original bytes locally."""

from alembic import op

revision = "007"
down_revision = "006"
branch_labels = None
depends_on = None


def upgrade():
    op.execute("""CREATE TABLE project_edits (
        id TEXT PRIMARY KEY, project_id TEXT NOT NULL, workspace TEXT NOT NULL,
        folder TEXT NOT NULL, path TEXT NOT NULL, identity TEXT NOT NULL,
        original BLOB NOT NULL, proposed BLOB NOT NULL, digest TEXT NOT NULL,
        status TEXT NOT NULL, created_at TEXT NOT NULL)""")
    op.execute("CREATE INDEX project_edits_project ON project_edits(project_id, created_at)")


def downgrade():
    op.execute("DROP TABLE project_edits")
