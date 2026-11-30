"""Migrations run with an explicit connection owned by open_database()."""

from alembic import context

from vanessa.memory.models import Base

connection = context.config.attributes["connection"]
context.configure(connection=connection, target_metadata=Base.metadata)
with context.begin_transaction():
    context.run_migrations()
