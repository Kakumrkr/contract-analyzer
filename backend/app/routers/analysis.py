from fastapi import APIRouter, BackgroundTasks, HTTPException

from app import store
from app.llm import LLMError, analyse_contract

router = APIRouter()


def process(doc_id, text, started, background=False):
    try:
        result = analyse_contract(text)
    except Exception as exc:
        store.change(doc_id, store.docs.c.started == started, status="failed")
        if background:
            return
        if isinstance(exc, LLMError):
            raise HTTPException(502, str(exc)) from exc
        raise
    if not store.change(
        doc_id, store.docs.c.started == started, status="ready", analysis=result
    ):
        if not background:
            raise HTTPException(404, "Document unavailable.")
    return result


@router.post("/{doc_id}")
def analyse(doc_id: str, tasks: BackgroundTasks, defer: bool = False):
    record = store.fetch(doc_id)
    if record["analysis"] is not None:
        return record["analysis"]
    started = store.claim(doc_id)
    if not started:
        raise HTTPException(409, "Analysis already started.")
    if defer:
        tasks.add_task(process, doc_id, record["text"], started, True)
        return {"status": "working"}
    return process(doc_id, record["text"], started)
