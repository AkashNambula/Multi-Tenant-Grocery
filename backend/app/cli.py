import argparse
from getpass import getpass

from sqlalchemy import select
from pathlib import Path
import sys

from alembic import command
from alembic.config import Config
from sqlalchemy.exc import OperationalError

from .config import ROOT
from .database import SessionLocal, create_database
from . import models as m
from .auth import hash_password, revoke_user
from .seed import import_file, seed_demo


def migrate():
    config = Config(str(ROOT / "alembic.ini"))
    command.upgrade(config, "head")


def main():
    parser = argparse.ArgumentParser(description="Run OneVisit Grocery or manage its data.")
    commands = parser.add_subparsers(dest="command", required=True)
    commands.add_parser("serve", help="Start the local API on http://127.0.0.1:8001.")
    commands.add_parser("init-db", help="Create the configured database if needed and apply migrations.")
    commands.add_parser("seed-demo", help="Insert the original fictional demo stores and users.")
    legacy = commands.add_parser("import-legacy", help="Import a private browser export without replacing existing data.")
    legacy.add_argument("path", type=Path)
    create_admin = commands.add_parser("create-admin", help="Create the initial Super Admin and prompt for a password.")
    create_admin.add_argument("username")
    password = commands.add_parser("set-password", help="Set a migrated account password using its user ID.")
    password.add_argument("user_id")
    args = parser.parse_args()
    if args.command == "serve":
        import uvicorn

        uvicorn.run("app.main:app", host="127.0.0.1", port=8001)
        return 0

    try:
        if args.command == "init-db":
            create_database()
            migrate()
            print("Database initialized and migrations applied.")
        elif args.command == "seed-demo":
            with SessionLocal.begin() as db:
                changed = seed_demo(db)
            print("Demo records inserted." if changed else "Demo seed was already applied.")
        elif args.command in {"create-admin", "set-password"}:
            password = getpass("New password: ")
            if not 8 <= len(password) <= 128 or getpass("Repeat password: ") != password:
                raise ValueError("Use 8 to 128 matching password characters.")
            with SessionLocal.begin() as db:
                if args.command == "create-admin":
                    from .repositories import uid
                    import re
                    if not re.fullmatch(r"[A-Za-z0-9._@+-]{1,120}", args.username):
                        raise ValueError("Enter a valid administrator username.")
                    if db.scalar(select(m.User.id).where(m.User.username == args.username.lower())):
                        raise ValueError("This username is already in use.")
                    db.add(m.User(id=uid(), role="super-admin", name="Platform Administrator",
                                  username=args.username.lower(), password_hash=hash_password(password)))
                else:
                    user = db.get(m.User, args.user_id, with_for_update=True)
                    if not user:
                        raise ValueError("User ID not found.")
                    user.password_hash = hash_password(password)
                    revoke_user(db, user.id)
            print("Password saved.")
        else:
            with SessionLocal.begin() as db:
                try:
                    counts = import_file(db, args.path)
                    db.flush()
                except Exception:
                    for upload in db.info.pop("new_uploads", []):
                        upload.unlink(missing_ok=True)
                    raise
            print(f"Inserted {counts['inserted']} records, skipped {counts['skipped']} existing records, "
                  f"created {counts['locked']} sign-in-disabled accounts.")
    except OperationalError as error:
        number = error.orig.args[0] if error.orig.args else "unknown"
        print(f"MySQL operation failed (error {number}). Check backend/.env and MySQL permissions.", file=sys.stderr)
        return 1
    except ValueError as error:
        print("Initialization or import failed. Check the input format and record constraints.", file=sys.stderr)
        if type(error) is ValueError and args.command in {"create-admin", "set-password"}:
            print(str(error), file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
