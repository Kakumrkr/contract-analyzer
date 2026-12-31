from uuid import uuid4

from fastapi import APIRouter, HTTPException, Response

from app import config, sample, store
from app.extractor import extract_text

router = APIRouter()


@router.get("/")
def documents():
    return store.listing()


@router.post("/sample")
def example():
    data = (config.BACKEND_DIR / "examples/service_agreement.pdf").read_bytes()
    text = extract_text(data, ".pdf")
    key = str(uuid4())
    store.create(key, "Acme × Northwind.pdf", text, data, True, sample.review(text))
    return {"doc_id": key}


@router.get("/{key}")
def document(key: str):
    return store.fetch(key)


@router.get("/{key}/pdf")
def pdf(key: str):
    data = store.fetch(key, binary=True)["pdf"]
    if not data:
        raise HTTPException(404, "No PDF available.")
    return Response(
        data,
        media_type="application/pdf",
        headers={
            "Content-Disposition": "attachment; filename=contract.pdf",
            "X-Content-Type-Options": "nosniff",
        },
    )


@router.delete("/{key}", status_code=204)
def delete(key: str):
    store.remove(key)


@router.get("/{key}/status")
def status(key: str):
    return store.fetch(key, status_only=True)
