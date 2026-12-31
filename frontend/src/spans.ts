import type { Source } from "./api";
export function pages(text: string) {
  const matches = [...text.matchAll(/^\[Page (\d+)\]$/gm)];
  if (!matches.length) return [{ num: 1, start: 0, body: text }];
  let start = 0;
  return matches.map((m, i) => {
    const raw = text.slice(m.index, matches[i + 1]?.index);
    const header = raw.match(/^\[Page \d+\]\s*/)![0];
    const page = {
      num: Number(m[1]),
      start: start + header.length,
      body: raw.slice(header.length).trimEnd(),
    };
    start += Array.from(raw).length;
    return page;
  });
}
export type Segment = { text: string; kind: "plain" | "quote" | "left" };
/** Cut one page into plain text, quoted text and words the quote skipped. */
export function segments(body: string, start: number, s?: Source): Segment[] {
  const chars = Array.from(body);
  const cut = (from: number, to: number, kind: Segment["kind"]) => ({
    text: chars
      .slice(Math.max(0, from - start), Math.max(0, to - start))
      .join(""),
    kind,
  });
  if (!s) return [{ text: body, kind: "plain" }];
  const list = [cut(start, s.start, "plain")];
  let at = s.start;
  for (const gap of s.skipped ?? []) {
    list.push(cut(at, gap.start, "quote"), cut(gap.start, gap.end, "left"));
    at = gap.end;
  }
  list.push(cut(at, s.end, "quote"), cut(s.end, start + chars.length, "plain"));
  return list;
}
export function normalize(text: string) {
  return text
    .replace(/\s/g, "")
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .toLowerCase();
}
export function rules(text: string, limit: number) {
  const findings: Source[] = [];
  for (const p of pages(text)) {
    for (const m of p.body.matchAll(
      /\b(\d+)\s+(?:calendar\s+|business\s+)?days?\b/gi,
    )) {
      if (Number(m[1]) < limit) continue;
      const start = p.start + Array.from(p.body.slice(0, m.index)).length;
      findings.push({
        page: p.num,
        end_page: p.num,
        text: m[0],
        start,
        end: start + m[0].length,
      });
      if (findings.length === 50) return findings;
    }
  }
  return findings;
}
