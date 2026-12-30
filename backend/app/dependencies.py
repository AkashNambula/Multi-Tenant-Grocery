from typing import Annotated

from fastapi import Depends, Request
from sqlalchemy.orm import Session

from .auth import identity, require
from .database import get_db
from .repositories import fail, resolve_store


Db = Annotated[Session, Depends(get_db, scope="function")]


def authorized_shop(request: Request, db, slug, module, *, write=True):
    store = resolve_store(db, slug, locked=write)
    return store, require(request, db, "shop-admin", store, module)


def authorized_customer(request: Request, db, slug, *, write=True):
    store = resolve_store(db, slug, locked=write)
    return store, require(request, db, "customer", store)


def optional_customer(request: Request, db, store):
    actor = identity(request, db, optional=True)
    if actor and (actor.user.role != "customer" or actor.session.tenant_id != store.id):
        fail("This account does not have access.", 403)
    return actor
