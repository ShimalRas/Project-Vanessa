"""Keep source snapshots with reviewed edits. Older edits retain their original receipts."""

from alembic import op

revision = "008"
down_revision = "007"
branch_labels = None
depends_on = None


def upgrade():
    op.execute("""CREATE TABLE progress_reviews (
        edit_id TEXT PRIMARY KEY REFERENCES project_edits(id) ON DELETE CASCADE,
        evidence TEXT NOT NULL, approved_order INTEGER UNIQUE, approved_at TEXT)""")


def downgrade():
    op.execute("DROP TABLE progress_reviews")
