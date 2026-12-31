import type { Source } from "./api";
import Pleat, { useGlide } from "./Pleat";

const label = /\s*\[Page \d+\]\s*/g;
export const tidy = (text: string) =>
  text.replace(label, " ").replace(/\s+/g, " ").trim();
export const count = (text: string) => tidy(text).split(" ").length;

/** Words the quote skipped. With `all`, the rest of the sentence counts too. */
export function left(hit: Source, all = false) {
  const spans = [...(hit.skipped ?? []), ...(all ? [hit.lead, hit.rest] : [])];
  const words = spans.reduce((n, s) => n + (s ? count(s.text) : 0), 0);
  return words === 1
    ? "1 word left out"
    : words
      ? words + " words left out"
      : "";
}

/** The quoted lines with everything they left out unfolded between them. */
export default function Opened({ hit }: { hit: Source }) {
  const open = useGlide(1, 0, 1100);
  const lines: { text: string; missing: boolean }[] = [];
  const add = (text: string | undefined, missing: boolean) => {
    if (text && tidy(text)) lines.push({ text: tidy(text), missing });
  };
  const chars = Array.from(hit.text);
  let at = hit.start;
  add(hit.lead?.text, true);
  for (const s of hit.skipped ?? []) {
    add(chars.slice(at - hit.start, s.start - hit.start).join(""), false);
    add(s.text, true);
    at = s.end;
  }
  add(chars.slice(at - hit.start).join(""), false);
  add(hit.rest?.text, true);
  return (
    <div className="opened">
      {lines.map((line, i) =>
        line.missing ? (
          <Pleat key={i} open={open}>
            <p>{line.text}</p>
          </Pleat>
        ) : (
          <p key={i}>{line.text}</p>
        ),
      )}
    </div>
  );
}
