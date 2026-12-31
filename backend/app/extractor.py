"""Preserve document order and reserve page labels for the extractor."""

import io
import re
from zipfile import ZipFile

import pdfplumber
from docx import Document
from docx.table import Table


def clean(raw: str) -> str:
    text = "\n".join(
        line.rstrip() for line in raw.replace("\0", "").splitlines()
    ).strip()
    text = re.sub(r"(?m)^\[Page (\d+)\]$", r"(Page \1)", text)
    return re.sub(r"\n{3,}", "\n\n", text)


def _extract_pdf(data: bytes) -> str:
    pages = []
    with pdfplumber.open(io.BytesIO(data)) as pdf:
        for i, page in enumerate(pdf.pages, 1):
            text = clean(page.extract_text() or "")
            text = re.sub(r"(?i)(?:^|\n)page +\d+ +of +\d+$", "", text).strip()
            if text:
                pages.append(f"[Page {i}]\n{text}")
            page.close()
    return "\n\n".join(pages)


def _extract_docx(data: bytes) -> str:
    with ZipFile(io.BytesIO(data)) as archive:
        if sum(entry.file_size for entry in archive.infolist()) > 100 * 1024**2:
            raise ValueError("Expanded document exceeds limit.")
    doc = Document(io.BytesIO(data))
    lines = []
    for block in doc.iter_inner_content():
        if isinstance(block, Table):
            for row in block.rows:
                cells = [cell.text.strip() for cell in row.cells if cell.text.strip()]
                if cells:
                    lines.append(" | ".join(cells))
        elif text := block.text.strip():
            prefix = (
                "### " if block.style and block.style.name.startswith("Heading") else ""
            )
            lines.append(prefix + text)
    return clean("\n\n".join(lines))


def extract_text(data: bytes, ext: str) -> str:
    if ext == ".pdf":
        return _extract_pdf(data)
    if ext == ".docx":
        return _extract_docx(data)
    raise ValueError(f"Unsupported file type: {ext}")
