from typing import Annotated, Literal

from fastapi import APIRouter, File, Request, UploadFile
from fastapi.responses import FileResponse

from .. import models as m, schemas as s
from ..auth import require
from ..dependencies import Db, authorized_customer, authorized_shop
from ..repositories import audit, fail
from ..services.uploads import save_upload, storage_path

router = APIRouter(tags=["Images"])
Purpose = Literal["product", "category", "logo", "banner", "review"]


@router.post("/platform/uploads/{tenant_id}/{purpose}", status_code=201)
def platform_upload(tenant_id: s.Id, purpose: Literal["logo", "banner"], request: Request,
                    file: Annotated[UploadFile, File()], db: Db):
    actor = require(request, db, "super-admin")
    return {"reference": save_upload(db, tenant_id, actor, purpose, file)}


@router.post("/stores/{slug}/uploads/{purpose}", status_code=201)
def store_upload(slug: str, purpose: Purpose, request: Request, file: Annotated[UploadFile, File()], db: Db):
    if purpose == "review":
        store, actor = authorized_customer(request, db, slug)
    else:
        module = {"product": "products", "category": "categories", "logo": "settings", "banner": "banners"}[purpose]
        store, actor = authorized_shop(request, db, slug, module)
    reference = save_upload(db, store.id, actor, purpose, file)
    audit(db, actor, "upload_image", purpose, store)
    return {"reference": reference}


@router.get("/media/{tenant_id}/{image_id}")
def image(tenant_id: s.Id, image_id: s.Id, db: Db):
    upload = db.get(m.Upload, (tenant_id, image_id))
    if not upload or not upload.published:
        fail("Image unavailable.", 404)
    store = db.get(m.Store, tenant_id)
    if not store or not store.active:
        fail("Image unavailable.", 404)
    path = storage_path(tenant_id, upload.filename)
    if not path.is_file():
        fail("Image unavailable.", 404)
    return FileResponse(path, media_type="image/webp", headers={"X-Content-Type-Options": "nosniff",
                                                               "Cache-Control": "public, max-age=300"})
