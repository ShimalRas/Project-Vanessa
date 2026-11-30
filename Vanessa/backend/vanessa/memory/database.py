import sqlite3
from contextlib import closing
from pathlib import Path

from alembic import command
from alembic.config import Config
from sqlalchemy import URL, Engine, create_engine, event


def open_database(path: Path) -> Engine:
    path.parent.mkdir(parents=True, exist_ok=True)
    engine = create_engine(
        URL.create("sqlite", database=str(path)),
        connect_args={"check_same_thread": False, "timeout": 10},
    )

    @event.listens_for(engine, "connect")
    def configure_sqlite(connection, _record):
        cursor = connection.cursor()
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.execute("PRAGMA busy_timeout=10000")
        cursor.close()

    try:
        with engine.connect() as connection:
            connection.exec_driver_sql("PRAGMA journal_mode=WAL")
            connection.commit()
        config = Config()
        # ConfigParser interpolates percent signs; workspace paths may contain them.
        location = str(Path(__file__).parent / "migrations").replace("%", "%%")
        config.set_main_option("script_location", location)
        with engine.begin() as connection:
            config.attributes["connection"] = connection
            command.upgrade(config, "head")
        return engine
    except Exception:
        engine.dispose()
        raise


def backup_database(engine: Engine, destination: Path) -> None:
    """SQLite's online backup API captures committed data, including WAL contents."""
    destination = destination.resolve()
    # Exclusive creation prevents clobbering any existing database or export.
    with destination.open("xb"):
        pass
    try:
        with closing(sqlite3.connect(destination)) as target:
            connection = engine.raw_connection()
            try:
                connection.driver_connection.backup(target)
            finally:
                connection.close()
    except Exception:
        destination.unlink(missing_ok=True)  # Only the new file created above.
        raise
