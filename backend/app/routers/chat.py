from typing import Literal

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

from app import sample, store
from app.config import MAX_QUESTION_CHARS
from app.llm import LLMError, answer_question

router = APIRouter()


class ChatTurn(BaseModel):
    role: Literal["user", "assistant"]
    content: str = Field(max_length=10_000)


class ChatRequest(BaseModel):
    doc_id: str
    question: str = Field(max_length=MAX_QUESTION_CHARS)
    history: list[ChatTurn] = Field(default=[], max_length=50)


@router.post("/")
def chat(req: ChatRequest):

    record = store.fetch(req.doc_id)
    question = req.question.strip()
    if not question:
        raise HTTPException(400, "Question is empty.")
    history = record["history"]
    try:
        result = (
            sample.answer(record["analysis"], question)
            if record["sample"]
            else answer_question(
                record["text"],
                question,
                [t.model_dump() for t in req.history]
                or [{"role": t["role"], "content": t["content"]} for t in history],
            )
        )
    except LLMError as e:
        raise HTTPException(502, str(e)) from e
    turns = [
        {"role": "user", "content": question},
        {"role": "assistant", "content": result["answer"], **result},
    ]
    if not store.change(req.doc_id, history=(history + turns)[-50:]):
        raise HTTPException(404, "Document unavailable.")
    return result
