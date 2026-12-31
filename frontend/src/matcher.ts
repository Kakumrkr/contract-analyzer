// The same rules as backend/app/evidence.py, for checks that run in the browser.
// matcher.test.ts holds the two together with answers recorded from Python.
import type { Source, Span } from "./api";

const PAGE = /^\[Page (\d+)\]$/gm;
const PAGE_AND_SPACE = /\s*^\[Page \d+\]$\s*/gm;
const BREAK =
  /(?<=[.!?])\s+(?=[A-Z0-9"“([#])|\n\s*\n|^[ \t]*(?:\d+(?:\.\d+)+\.?|\d+[.)]|\([a-z]\))\s+/gm;
const TURNS =
  /\b(?:not|no|never|neither|nor|none|unless|until|except|excluding|only|if|provided|however|without|subject to|other than|up to|at least|at most)\b/gi;
const FIGURES = /\$?\d(?:[\d,.]*\d)?%?/g;
const SAME: Record<string, string> = {
  "‘": "'",
  "’": "'",
  "“": '"',
  "”": '"',
  "‐": "-",
  "‑": "-",
  ß: "ss",
  ς: "σ",
};
const MAX_GAP = 240;
const MAX_PIECES = 5;
const MAX_CONTEXT = 400;

const word = (c: string) => /[\p{L}\p{N}]/u.test(c);
const digit = (c: string) => /\d/.test(c);
const blank = (s: string) => " ".repeat(s.length);

function fold(text: string) {
  let out = "";
  const offsets: number[] = [];
  let i = -1;
  for (const raw of text) {
    i++;
    let ch = SAME[raw] ?? raw;
    if (/\s/.test(ch)) {
      const last = out.at(-1);
      if (!last || last === " ") continue;
      if (last === "-" && out.length > 1 && word(out.at(-2)!)) continue;
      ch = " ";
    }
    for (const c of ch.toLowerCase()) {
      out += c;
      for (let n = 0; n < c.length; n++) offsets.push(i);
    }
  }
  return { out, offsets };
}

function after(list: number[], value: number) {
  const i = list.findIndex((n) => n > value);
  return i < 0 ? list.length : i;
}

export class Evidence {
  private chars: string[];
  private flat: string[];
  private labels: { start: number; num: number }[] = [];
  private breaks: { start: number; end: number }[] = [];
  private normal: string;
  private offsets: number[];

  constructor(text: string) {
    // Positions count characters the way Python does, so an emoji is one
    const at = (index: number) => Array.from(text.slice(0, index)).length;
    const flat = text.replace(PAGE_AND_SPACE, blank);
    this.chars = Array.from(text);
    this.flat = Array.from(flat);
    for (const m of text.matchAll(PAGE))
      this.labels.push({ start: at(m.index), num: Number(m[1]) });
    for (const m of flat.matchAll(BREAK))
      this.breaks.push({
        start: at(m.index),
        end: at(m.index + m[0].length),
      });
    const { out, offsets } = fold(text.replace(PAGE, blank));
    this.normal = out;
    this.offsets = offsets;
  }

  private page(offset: number) {
    return this.labels.findLast((l) => l.start <= offset)?.num ?? null;
  }

  private joined(i: number) {
    const s = this.normal;
    if (i <= 0 || i >= s.length) return false;
    const left = s[i - 1];
    const right = s[i];
    const before = s[i - 2] ?? " ";
    const next = s[i + 1] ?? " ";
    if (word(left) && word(right)) return true;
    if (left === "-" && word(right)) return word(before) || digit(right);
    if (word(left) && right === "-") return word(next);
    if (".,".includes(left) && digit(right)) return digit(before);
    return digit(left) && ".,".includes(right) && digit(next);
  }

  private piece(part: string, start: number, stop: number) {
    let pos = this.normal.indexOf(part, start);
    while (pos >= 0 && pos + part.length <= stop) {
      if (!this.joined(pos) && !this.joined(pos + part.length)) return pos;
      pos = this.normal.indexOf(part, pos + 1);
    }
    return -1;
  }

  private span(a: number, b: number): Span | null {
    while (a < b && /\s/.test(this.chars[a])) a++;
    while (b > a && /\s/.test(this.chars[b - 1])) b--;
    if (!/[\p{L}\p{N}_]/u.test(this.flat.slice(a, b).join(""))) return null;
    return { text: this.chars.slice(a, b).join(""), start: a, end: b };
  }

  locate(quote: string, from = 0): Source | null {
    if (Array.from(quote).length > 1000) return null;
    const q = fold(quote)
      .out.trim()
      .replace(/^"+|"+$/g, "");
    const parts = q.split(/\.\.\.|…/).map((p) => p.trim());
    if (
      parts.some((p) => !p) ||
      Array.from(parts.join("")).length < 8 ||
      parts.length > MAX_PIECES
    )
      return null;
    let pos = after(this.offsets, from - 1);
    for (;;) {
      const first = this.piece(parts[0], pos, this.normal.length);
      if (first < 0) return null;
      pos = first + 1;
      let end = first + parts[0].length;
      const gaps: [number, number][] = [];
      const complete = parts.slice(1).every((part) => {
        const next = this.piece(part, end, end + MAX_GAP + part.length);
        if (next < 0) return false;
        gaps.push([end, next]);
        end = next + part.length;
        return true;
      });
      if (complete)
        return this.cite(this.offsets[first], this.offsets[end - 1] + 1, gaps);
    }
  }

  private cite(a: number, b: number, gaps: [number, number][]): Source {
    const skipped = gaps
      .map(([x, y]) => this.span(this.offsets[x - 1] + 1, this.offsets[y]))
      .filter((s) => s !== null);
    const top = this.breaks.findLast((m) => m.end <= a)?.end ?? 0;
    const bottom =
      this.breaks.find((m) => m.end > a && m.start >= b)?.start ??
      this.chars.length;
    const lead = this.span(Math.max(top, a - MAX_CONTEXT), a);
    const rest = this.span(b, Math.min(bottom, b + MAX_CONTEXT));
    const find = (list: (Span | null)[], pattern: RegExp) =>
      list.flatMap((s) =>
        s
          ? (this.flat.slice(s.start, s.end).join("").match(pattern) ?? [])
          : [],
      );
    return {
      text: this.chars.slice(a, b).join(""),
      start: a,
      end: b,
      page: this.page(a),
      end_page: this.page(b - 1),
      skipped,
      lead,
      rest,
      turns: [
        ...new Set([
          ...find([lead, ...skipped, rest], TURNS).map((t) => t.toLowerCase()),
          ...find(skipped, FIGURES),
        ]),
      ],
    };
  }
}
