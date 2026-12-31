"""Match source spans in extraction coordinates. A match says nothing about entailment."""

import re
from bisect import bisect_right

from pydantic import BaseModel

PAGE = re.compile(r"(?m)^\[Page (\d+)\]$")
QUOTES = str.maketrans({"‘": "'", "’": "'", "“": '"', "”": '"'})


class Citation(BaseModel):
    text: str
    page: int | None
    end_page: int | None
    start: int
    end: int


class Evidence:
    def __init__(self, text: str):
        self.text = text
        self.pages = [(m.start(), int(m[1])) for m in PAGE.finditer(text)]
        self.starts = [offset for offset, _ in self.pages]
        clean = PAGE.sub(lambda m: " " * len(m[0]), text)
        chars: list[str] = []
        self.offsets: list[int] = []
        for i, ch in enumerate(clean.translate(QUOTES)):
            if ch.isspace():
                if not chars or chars[-1] == " ":
                    continue
                ch = " "
            for c in ch.casefold():
                chars.append(c)
                self.offsets.append(i)
        self.normal = "".join(chars)

    def page(self, offset: int) -> int | None:
        i = bisect_right(self.starts, offset) - 1
        return self.pages[i][1] if i >= 0 else None

    def _fragment(self, part: str, start: int, stop: int) -> int:
        """Do not accept a fragment cut from inside a word or number."""
        while (pos := self.normal.find(part, start, stop)) >= 0:
            end = pos + len(part)
            left_ok = not pos or not (
                part[0].isalnum() and self.normal[pos - 1].isalnum()
            )
            right_ok = end == len(self.normal) or not (
                part[-1].isalnum() and self.normal[end].isalnum()
            )
            if left_ok and right_ok:
                return pos
            start = pos + 1
        return -1

    def locate(
        self, quote: object, start: int = 0, stop: int | None = None
    ) -> Citation | None:
        if not isinstance(quote, str) or len(quote) > 1000:
            return None
        q = " ".join(quote.translate(QUOTES).casefold().split()).strip('"')
        parts = [p.strip() for p in re.split(r"\.\.\.|…", q)]
        if not all(parts) or len("".join(parts)) < 8 or len(parts) > 5:
            return None
        # Try later occurrences if the first prefix cannot complete nearby.
        pos = bisect_right(self.offsets, start - 1)
        while (first := self._fragment(parts[0], pos, len(self.normal))) >= 0:
            pos = first + 1
            end = first + len(parts[0])
            for part in parts[1:]:
                nxt = self._fragment(part, end, end + 240 + len(part))
                if nxt < 0:
                    break
                end = nxt + len(part)
            else:
                a, b = self.offsets[first], self.offsets[end - 1] + 1
                if stop is not None and b > stop:
                    return None
                return Citation(
                    text=self.text[a:b],
                    start=a,
                    end=b,
                    page=self.page(a),
                    end_page=self.page(b - 1),
                )
        return None


def find_quote(quote: str, text: str) -> tuple[bool, int | None]:
    hit = Evidence(text).locate(quote)
    return (True, hit.page) if hit else (False, None)
