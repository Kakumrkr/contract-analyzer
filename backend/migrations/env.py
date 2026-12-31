from alembic import context

from app.store import engine, metadata

with engine().begin() as connection:
    context.configure(connection=connection, target_metadata=metadata)
    context.run_migrations()
