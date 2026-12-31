import os
import sys
from pathlib import Path
from uuid import uuid4

from alembic import command
from alembic.config import Config
import pytest
from sqlalchemy import create_engine, event, text
from sqlalchemy.orm import sessionmaker

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app import database
from app.config import ROOT, settings
from app.seed import seed_demo
from app.services import email
from smtp_mailbox import Mailbox


@pytest.fixture
def smtp(monkeypatch):
    mailbox = Mailbox()
    monkeypatch.setattr(settings, "smtp_username", "smtp-mock@example.test")
    monkeypatch.setattr(settings, "smtp_app_password", "test app password")
    monkeypatch.setattr(email.smtplib, "SMTP_SSL", mailbox.connect)
    return mailbox


@pytest.fixture(scope="session")
def mysql_enabled():
    return os.environ.get("TEST_MYSQL") == "1"


@pytest.fixture
def provisioned(monkeypatch, tmp_path, mysql_enabled, smtp):
    monkeypatch.setattr(settings, "app_env", "test")
    monkeypatch.setattr(settings, "app_upload_dir", tmp_path / "uploads")
    if mysql_enabled:
        monkeypatch.setattr(settings, "db_name", "onevisit_pytest_" + uuid4().hex)
        database.create_database()
        engine = database.mysql_engine()
    else:
        engine = create_engine("sqlite:///" + (tmp_path / "grocery.sqlite3").as_posix(), hide_parameters=True)

        @event.listens_for(engine, "connect")
        def sqlite_constraints(connection, _record):
            connection.execute("PRAGMA foreign_keys=ON")

    monkeypatch.setattr(database, "engine", engine)
    sessions = sessionmaker(engine, expire_on_commit=False)
    monkeypatch.setattr(database, "SessionLocal", sessions)
    config = Config(str(ROOT / "alembic.ini"))
    command.upgrade(config, "head")
    with sessions.begin() as db:
        assert seed_demo(db)
    try:
        yield sessions
    finally:
        engine.dispose()
        if mysql_enabled:
            expected_prefix = "onevisit_pytest_"
            name = settings.db_name
            assert name.startswith(expected_prefix) and len(name) == len(expected_prefix) + 32
            admin = database.mysql_engine(database=False)
            with admin.begin() as connection:
                connection.execute(text(f"DROP DATABASE `{name}`"))
            admin.dispose()
