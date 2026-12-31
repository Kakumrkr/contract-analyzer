"""Write the files the browser build needs, so the demo and the API cannot drift.

Run it after changing the matcher, the sample or the cases:
    python -m evaluations.export
"""

import json
import random
from pathlib import Path

from app import config, sample
from app.evidence import Evidence
from app.extractor import extract_text

FRONTEND = config.BACKEND_DIR.parent / "frontend/src"
PDF = config.BACKEND_DIR / "examples/service_agreement.pdf"
CASES = Path(__file__).with_name("cases.json")

# Awkward text on purpose: page breaks, hyphens, figures, accents, emoji, wide letters
TEXTS = [
    "[Page 1]\nThe vendor may\n\n[Page 2]\nnot terminate. Fees rise by 1.5% a year.",
    "Vendor grants a non-\nexclusive licence. “Losses” exclude $1,240,000 or -5% drift.",
    "📝 Straße rent is due… monthly, unless waived.\n\n(a) Größe counts.\n(b) Not this.",
    "Acme Ltd. may assign. Subject to clause 9, no fee is owed until 3 May 2025.",
]


def quotes(text: str, count: int, rng: random.Random):
    """Cut random pieces out of the text: some whole, some mid-word, some reordered."""
    for _ in range(count):
        words = text.split()
        i = rng.randrange(len(words))
        first = words[i : i + rng.randint(2, 9)]
        j = min(len(words) - 1, i + len(first) + rng.randint(0, 14))
        second = words[j : j + rng.randint(1, 6)]
        kind = rng.randrange(5)
        if kind == 0:
            yield " ".join(first)
        elif kind == 1:
            yield " ".join(first) + " … " + " ".join(second)
        elif kind == 2:
            yield " ".join(second) + " ... " + " ".join(first)
        elif kind == 3:
            yield " ".join(first)[rng.randint(0, 3) :].upper()
        else:
            yield " ".join(first)[: -rng.randint(1, 3)] + " … " + " ".join(second)


def parity(sample_text: str) -> list[dict]:
    rng = random.Random(2025)
    groups = []
    for text, count in [(sample_text, 160), *((t, 40) for t in TEXTS)]:
        index = Evidence(text)
        checks = []
        for quote in quotes(text, count, rng):
            hit = index.locate(quote)
            checks.append(
                {"quote": quote, "hit": hit.model_dump(mode="json") if hit else None}
            )
        groups.append({"text": text, "checks": checks})
    return groups


def files() -> dict[Path, bytes]:
    text = extract_text(PDF.read_bytes(), ".pdf")

    def dump(value) -> bytes:
        return (json.dumps(value, indent=1, ensure_ascii=False) + "\n").encode()

    return {
        FRONTEND / "demo/sample.json": dump(
            {
                "text": text,
                "analysis": sample.review(text),
                "topics": sample.TOPICS,
                "no_answer": sample.NO_ANSWER,
            }
        ),
        FRONTEND / "demo/cases.json": CASES.read_bytes(),
        FRONTEND / "demo/service_agreement.pdf": PDF.read_bytes(),
        FRONTEND / "parity.json": dump(parity(text)),
    }


if __name__ == "__main__":
    for path, data in files().items():
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(data)
        print(path.relative_to(config.BACKEND_DIR.parent))
