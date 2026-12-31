"""Find a quote in the contract, and find what the quote left out.

A match says where the words are. It says nothing about whether they support a claim.
frontend/src/matcher.ts is the same logic for the browser. The two are held together
by frontend/src/parity.json.
"""

import re
from bisect import bisect_right

from pydantic import BaseModel

PAGE = re.compile(r"(?m)^\[Page (\d+)\]$")
SAME = str.maketrans({"‘": "'", "’": "'", "“": '"', "”": '"', "‐": "-", "‑": "-"})
MAX_GAP = 240
MAX_PIECES = 5
MAX_CONTEXT = 400

# Where one sentence or numbered clause stops and the next one starts
BREAK = re.compile(
    r"(?m)(?<=[.!?])\s+(?=[A-Z0-9\"“(\[#])|\n\s*\n"
    r"|^[ \t]*(?:\d+(?:\.\d+)+\.?|\d+[.)]|\([a-z]\))\s+"
)
# Words that change what a sentence means when they go missing
TURNS = re.compile(
    r"\b(?:not|no|never|neither|nor|none|unless|until|except|excluding|only|if|"
    r"provided|however|without|subject to|other than|up to|at least|at most)\b",
    re.I,
)
FIGURES = re.compile(r"\$?\d(?:[\d,.]*\d)?%?")


class Span(BaseModel):
    text: str
    start: int
    end: int


class Citation(Span):
    page: int | None
    end_page: int | None
    skipped: list[Span] = []  # hidden behind an ellipsis
    lead: Span | None = None  # start of the sentence, before the quote
    rest: Span | None = None  # end of the sentence, after the quote
    turns: list[str] = []  # left-out words that change the meaning


def fold(text: str) -> tuple[str, list[int]]:
    """Ignore case, spacing, curly quotes and words hyphenated over a line break."""
    chars: list[str] = []
    offsets: list[int] = []
    for i, ch in enumerate(text.translate(SAME)):
        if ch.isspace():
            if not chars or chars[-1] == " ":
                continue
            if chars[-1] == "-" and len(chars) > 1 and chars[-2].isalnum():
                continue
            ch = " "
        for c in ch.casefold():
            chars.append(c)
            offsets.append(i)
    return "".join(chars), offsets


class Evidence:
    def __init__(self, text: str):
        self.text = text
        self.pages = [(m.start(), int(m[1])) for m in PAGE.finditer(text)]
        self.starts = [offset for offset, _ in self.pages]
        self.normal, self.offsets = fold(PAGE.sub(lambda m: " " * len(m[0]), text))
        # A sentence can run over a page break, so the label is not a boundary
        self.flat = re.sub(
            r"\s*^\[Page \d+\]$\s*", lambda m: " " * len(m[0]), text, flags=re.M
        )

    def page(self, offset: int) -> int | None:
        i = bisect_right(self.starts, offset) - 1
        return self.pages[i][1] if i >= 0 else None

    def _joined(self, i: int) -> bool:
        """True when a cut before character i would split a word or a figure.

        "$240" is not a quote of "$240,000", and "exclusive" is not a quote of
        "non-exclusive".
        """
        s = self.normal
        if i <= 0 or i >= len(s):
            return False
        left, right = s[i - 1], s[i]
        if left.isalnum() and right.isalnum():
            return True
        before = s[i - 2] if i > 1 else " "
        after = s[i + 1] if i + 1 < len(s) else " "
        if left == "-" and right.isalnum():
            return before.isalnum() or right.isdigit()
        if left.isalnum() and right == "-":
            return after.isalnum()
        if left in ".," and right.isdigit():
            return before.isdigit()
        return left.isdigit() and right in ".," and after.isdigit()

    def _piece(self, part: str, start: int, stop: int) -> int:
        while (pos := self.normal.find(part, start, stop)) >= 0:
            if not self._joined(pos) and not self._joined(pos + len(part)):
                return pos
            start = pos + 1
        return -1

    def _span(self, a: int, b: int) -> Span | None:
        raw = self.text[a:b]
        a += len(raw) - len(raw.lstrip())
        b -= len(raw) - len(raw.rstrip())
        if not re.search(r"\w", self.flat[a:b]):
            return None
        return Span(text=self.text[a:b], start=a, end=b)

    def _sentence(self, a: int, b: int) -> tuple[int, int]:
        start, end = 0, len(self.text)
        for m in BREAK.finditer(self.flat):
            if m.end() <= a:
                start = m.end()
            elif m.start() >= b:
                end = m.start()
                break
        return max(start, a - MAX_CONTEXT), min(end, b + MAX_CONTEXT)

    def locate(
        self, quote: object, start: int = 0, stop: int | None = None
    ) -> Citation | None:
        if not isinstance(quote, str) or len(quote) > 1000:
            return None
        q = fold(quote)[0].strip().strip('"')
        parts = [p.strip() for p in re.split(r"\.\.\.|…", q)]
        if not all(parts) or len("".join(parts)) < 8 or len(parts) > MAX_PIECES:
            return None
        pos = bisect_right(self.offsets, start - 1)
        # Try later occurrences if the first piece cannot be completed nearby
        while (first := self._piece(parts[0], pos, len(self.normal))) >= 0:
            pos = first + 1
            end = first + len(parts[0])
            gaps = []
            for part in parts[1:]:
                nxt = self._piece(part, end, end + MAX_GAP + len(part))
                if nxt < 0:
                    break
                gaps.append((end, nxt))
                end = nxt + len(part)
            else:
                a, b = self.offsets[first], self.offsets[end - 1] + 1
                if stop is not None and b > stop:
                    return None
                return self._cite(a, b, gaps)
        return None

    def _cite(self, a: int, b: int, gaps: list[tuple[int, int]]) -> Citation:
        skipped = [
            s
            for x, y in gaps
            if (s := self._span(self.offsets[x - 1] + 1, self.offsets[y]))
        ]
        top, bottom = self._sentence(a, b)
        lead, rest = self._span(top, a), self._span(b, bottom)
        turns = [
            m[0].lower()
            for s in (lead, *skipped, rest)
            if s
            for m in TURNS.finditer(self.flat[s.start : s.end])
        ]
        # A figure only counts when an ellipsis hid it. Most sentences have some.
        turns += [
            m[0] for s in skipped for m in FIGURES.finditer(self.flat[s.start : s.end])
        ]
        return Citation(
            text=self.text[a:b],
            start=a,
            end=b,
            page=self.page(a),
            end_page=self.page(b - 1),
            skipped=skipped,
            lead=lead,
            rest=rest,
            turns=list(dict.fromkeys(turns)),
        )


def find_quote(quote: str, text: str) -> tuple[bool, int | None]:
    hit = Evidence(text).locate(quote)
    return (True, hit.page) if hit else (False, None)
