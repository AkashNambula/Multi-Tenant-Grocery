import io
import re
import warnings

from PIL import Image, ImageOps, UnidentifiedImageError

from .. import models as m
from ..config import settings
from ..repositories import fail, uid


REFERENCE = re.compile(r"/api/media/([a-zA-Z0-9_-]{1,80})/([a-f0-9]{32})")
DEMO_IMAGE = re.compile(r"/demo-products/[a-z]+-[0-9]+\.webp")
FORMATS = {"JPEG": "image/jpeg", "PNG": "image/png", "WEBP": "image/webp", "GIF": "image/gif"}
MAX_PIXELS = 16_000_000


def storage_path(tenant_id, filename):
    root = settings.upload_root
    path = (root / tenant_id / filename).resolve()
    if not path.is_relative_to(root) or path.parent != root / tenant_id:
        fail("Invalid file path.", 404)
    return path


def save_upload(db, tenant_id, actor, purpose, file):
    raw = file.file.read(settings.app_max_upload_bytes + 1)
    if len(raw) > settings.app_max_upload_bytes:
        fail("Images must be 5 MB or smaller.", 413)
    try:
        with warnings.catch_warnings():
            warnings.simplefilter("error", Image.DecompressionBombWarning)
            with Image.open(io.BytesIO(raw)) as source:
                if source.format not in FORMATS or FORMATS[source.format] != file.content_type:
                    fail("Choose a JPEG, PNG, WebP, or GIF image.", 415)
                if source.width * source.height > MAX_PIXELS:
                    fail("Images must be 16 megapixels or smaller.", 413)
                frame = ImageOps.exif_transpose(source).convert("RGBA")
    except (UnidentifiedImageError, OSError, ValueError, Image.DecompressionBombError, Image.DecompressionBombWarning):
        fail("The file does not contain a valid image.", 415)
    id = uid()
    encoded = io.BytesIO()
    frame.save(encoded, format="WEBP", quality=86, method=4)
    path = storage_path(tenant_id, id + ".webp")
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("xb") as target:
        target.write(encoded.getbuffer())
    db.info.setdefault("new_uploads", []).append(path)
    db.add(m.Upload(tenant_id=tenant_id, id=id, filename=path.name, purpose=purpose, owner_id=actor.id))
    return f"/api/media/{tenant_id}/{id}"


def publish(db, store, actor, reference, purpose, *, trusted_demo=False):
    if not reference:
        return ""
    if trusted_demo and DEMO_IMAGE.fullmatch(reference):
        return reference
    match = REFERENCE.fullmatch(reference)
    if not match or match[1] != store.id:
        fail("Use an image uploaded for this store.")
    upload = db.get(m.Upload, (store.id, match[2]))
    if not upload or upload.purpose != purpose or (
        upload.owner_id != actor.id and (not upload.published or purpose == "review")
    ):
        fail("This image is unavailable.", 404)
    upload.published = True
    return reference
