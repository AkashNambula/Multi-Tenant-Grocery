"""Run the existing browser suites against a disposable MySQL database."""
import argparse
import os
from pathlib import Path
import shutil
import socket
import subprocess
import sys
import time
from urllib.request import urlopen
from uuid import uuid4

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from alembic import command
from alembic.config import Config
from sqlalchemy import text

from app.config import ROOT, settings
from app.database import mysql_engine
from app.seed import seed_demo
from sqlalchemy.orm import Session


def free_port():
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        return sock.getsockname()[1]


def wait_for(url, process):
    deadline = time.monotonic() + 90
    while time.monotonic() < deadline:
        if process.poll() is not None:
            raise RuntimeError("A browser test service exited. Inspect backend/.test-runtime/browser logs.")
        try:
            with urlopen(url, timeout=2) as response:
                if response.status == 200:
                    return
        except OSError:
            time.sleep(0.2)
    raise RuntimeError("A browser test service did not become ready.")


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--suite", choices=("smoke", "tenancy", "all"), default="all")
    args = parser.parse_args()
    name = "onevisit_e2e_" + uuid4().hex
    settings.db_name = name
    settings.app_env = "test"
    runtime = ROOT / ".test-runtime" / name
    runtime.mkdir(parents=True, exist_ok=True)
    backend_port, frontend_port = free_port(), free_port()
    backend_url = f"http://127.0.0.1:{backend_port}"
    frontend_url = f"http://127.0.0.1:{frontend_port}"
    environment = {
        **os.environ, "DB_NAME": name, "DB_HOST": settings.db_host, "DB_PORT": str(settings.db_port),
        "DB_USER": settings.db_user, "DB_PASSWORD": settings.db_password, "APP_ENV": "test",
        "APP_UPLOAD_DIR": str(runtime / "uploads"), "APP_ALLOWED_ORIGINS": frontend_url,
        "APP_COOKIE_SECURE": "false", "API_PROXY_TARGET": backend_url,
        "FRONTEND_URL": frontend_url, "API_UPSTREAM": backend_url,
        "SMTP_USERNAME": "smtp-mock@example.test", "SMTP_APP_PASSWORD": "test app password",
        "TEST_MAILBOX_FILE": str(runtime / "mailbox.jsonl"),
    }
    engine = None
    processes = []
    admin = mysql_engine(database=False)
    try:
        with admin.begin() as connection:
            connection.execute(text(f"CREATE DATABASE `{name}` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci"))
        from app import database
        engine = mysql_engine()
        database.engine = engine
        command.upgrade(Config(str(ROOT / "alembic.ini")), "head")
        with Session(engine) as db, db.begin():
            seed_demo(db)
        frontend = ROOT.parent / "frontend"
        with (runtime / "backend.log").open("w") as backend_log, (runtime / "frontend.log").open("w") as frontend_log:
            backend = subprocess.Popen(
                [sys.executable, "tests/browser_api.py", str(backend_port)],
                cwd=ROOT, env=environment, stdout=backend_log, stderr=subprocess.STDOUT,
            )
            processes.append(backend)
            preview = subprocess.Popen(
                [shutil.which("node"), "node_modules/vite/bin/vite.js", "preview", "--configLoader", "runner",
                 "--host", "127.0.0.1", "--port", str(frontend_port), "--strictPort"],
                cwd=frontend, env=environment, stdout=frontend_log, stderr=subprocess.STDOUT,
            )
            processes.append(preview)
            wait_for(backend_url + "/api/ready", backend)
            wait_for(frontend_url, preview)
            scripts = {"smoke": "frontend-smoke.mjs", "tenancy": "tenant-routing.mjs"}
            selected = scripts.values() if args.suite == "all" else [scripts[args.suite]]
            for script in selected:
                result = subprocess.run([shutil.which("node"), "tests/" + script], cwd=frontend, env=environment)
                if result.returncode:
                    print(f"Browser diagnostics saved in {runtime.relative_to(ROOT)}.", flush=True)
                    return result.returncode
        return 0
    finally:
        for process in reversed(processes):
            process.terminate()
            try:
                process.wait(10)
            except subprocess.TimeoutExpired:
                process.kill()
                process.wait()
        if engine:
            engine.dispose()
        assert name.startswith("onevisit_e2e_") and len(name) == len("onevisit_e2e_") + 32
        with admin.begin() as connection:
            connection.execute(text(f"DROP DATABASE IF EXISTS `{name}`"))
        admin.dispose()


if __name__ == "__main__":
    raise SystemExit(main())
