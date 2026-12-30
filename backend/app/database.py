from datetime import datetime, timezone

from sqlalchemy import create_engine, text
from sqlalchemy.orm import DeclarativeBase, sessionmaker

from .config import settings


class Base(DeclarativeBase):
    pass


def utcnow():
    return datetime.now(timezone.utc).replace(tzinfo=None)


def mysql_engine(database=True):
    return create_engine(settings.database_url(database), pool_pre_ping=True, pool_recycle=1800,
                         isolation_level="READ COMMITTED", hide_parameters=True)


engine = mysql_engine()
SessionLocal = sessionmaker(engine, expire_on_commit=False)


def get_db():
    with SessionLocal() as db:
        try:
            with db.begin():
                yield db
        except BaseException:
            for path in db.info.pop("new_uploads", []):
                path.unlink(missing_ok=True)
            raise

def create_database():
    bootstrap = mysql_engine(database=False)
    try:
        with bootstrap.begin() as connection:
            connection.execute(text(f"CREATE DATABASE IF NOT EXISTS `{settings.db_name}` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci"))
    finally:
        bootstrap.dispose()
