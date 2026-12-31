"""Durable document storage. Every read and update is scoped to the browser session."""

import time
from contextvars import ContextVar
from functools import lru_cache

import sqlalchemy as sa
from fastapi import HTTPException
from sqlalchemy.pool import NullPool

from app import config

owner: ContextVar[str] = ContextVar("owner")
metadata = sa.MetaData()
docs = sa.Table(
    "documents",
    metadata,
    sa.Column("id", sa.String(36), primary_key=True),
    sa.Column("owner", sa.String(64), nullable=False, index=True),
    sa.Column("expires", sa.BigInteger, nullable=False, index=True),
    sa.Column("filename", sa.Text, nullable=False),
    sa.Column("text", sa.Text, nullable=False),
    sa.Column("pdf", sa.LargeBinary),
    sa.Column("sample", sa.Boolean, nullable=False),
    sa.Column("analysis", sa.JSON(none_as_null=True)),
    sa.Column("history", sa.JSON, nullable=False),
    sa.Column("status", sa.String(16), nullable=False),
    sa.Column("started", sa.BigInteger, nullable=False),
)


@lru_cache(maxsize=4)
def connect(url: str):
    db = sa.create_engine(url, poolclass=NullPool)
    if db.dialect.name == "sqlite":
        metadata.create_all(db)
    return db


def engine():
    if config.DATABASE_URL:
        return connect(config.DATABASE_URL)
    config.DATA_DIR.mkdir(parents=True, exist_ok=True)
    return connect(f"sqlite:///{config.DATA_DIR / 'workspace.db'}")


def visible():
    return (docs.c.owner == owner.get()) & (docs.c.expires > int(time.time()))


def create(doc_id, filename, text, pdf=None, sample=False, analysis=None):
    with engine().begin() as c:
        c.execute(
            docs.insert().values(
                id=doc_id,
                owner=owner.get(),
                filename=filename,
                text=text,
                pdf=pdf,
                expires=int(time.time()) + config.TTL_SECONDS,
                sample=sample,
                analysis=analysis,
                history=[],
                status="ready" if analysis else "uploaded",
                started=0,
            )
        )


def fetch(doc_id, *, binary=False, status_only=False):
    fields = (
        [docs.c.pdf]
        if binary
        else [col for col in docs.c if col.name not in ("owner", "pdf")]
    )
    if status_only:
        fields = [docs.c.status, docs.c.started]
    with engine().connect() as c:
        row = (
            c.execute(sa.select(*fields).where(visible(), docs.c.id == doc_id))
            .mappings()
            .first()
        )
    if row is None:
        raise HTTPException(404, "Document unavailable or expired.")
    return dict(row)


def listing():
    with engine().connect() as c:
        q = (
            sa.select(
                docs.c.id, docs.c.filename, docs.c.expires, docs.c.status, docs.c.sample
            )
            .where(visible())
            .order_by(docs.c.expires.desc())
        )
        return [dict(row) for row in c.execute(q).mappings()]


def change(doc_id, *conditions, **values):
    with engine().begin() as c:
        return (
            c.execute(
                docs.update()
                .where(visible(), docs.c.id == doc_id, *conditions)
                .values(**values)
            ).rowcount
            == 1
        )


def claim(doc_id):
    now = time.time_ns()
    available = (docs.c.status != "working") | (docs.c.started < now - 600_000_000_000)
    if change(
        doc_id, available, docs.c.analysis.is_(None), status="working", started=now
    ):
        return now
    return None


def remove(doc_id):
    with engine().begin() as c:
        c.execute(docs.delete().where(visible(), docs.c.id == doc_id))


def purge():
    with engine().begin() as c:
        c.execute(docs.delete().where(docs.c.expires <= int(time.time())))
