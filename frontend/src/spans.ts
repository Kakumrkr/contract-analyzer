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
export function split(body: string, start: number, s?: Source) {
  const chars = Array.from(body);
  const a = s ? Math.max(0, s.start - start) : 0;
  const b = s ? Math.max(0, s.end - start) : 0;
  return [
    chars.slice(0, a).join(""),
    chars.slice(a, b).join(""),
    chars.slice(b).join(""),
  ];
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
