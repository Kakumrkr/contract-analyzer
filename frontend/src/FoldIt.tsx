import { useMemo, useState } from "react";
import { Evidence } from "./matcher";
import { count, tidy } from "./Opened";
import sample from "./demo/sample.json";

// Each one hides real words from a real clause. The range is the words to fold away.
const TRICKS = [
  { claim: "The cap covers IP claims", clause: "4.2", hide: "not" },
  {
    claim: "Either side can leave on the spot",
    clause: "5.2",
    hide: "for material breach not cured within 15 days of notice.",
  },
  {
    claim: "Rates can rise by any amount",
    clause: "2.3",
    hide: "by up to 10%",
  },
  {
    claim: "The vendor owns the work for good",
    clause: "3.1",
    hide: "until full payment is received.",
  },
  {
    claim: "It renews and you can’t stop it",
    clause: "1.2",
    hide: "unless either party gives written notice at least 30 days before the end of the current term.",
  },
  {
    claim: "Nobody answers for delays",
    clause: "6.1",
    hide: "caused by events beyond its control, including adverse market conditions.",
  },
];

const index = new Evidence(sample.text);
const clauses = new Map(
  [
    ...sample.text.matchAll(/^(\d\.\d) ([^]*?)(?=\n(?:\d|\n|\[)|$(?![^]))/gm),
  ].map((m) => [
    m[1],
    {
      words: m[2].split(/\s+/),
      start: Array.from(sample.text.slice(0, m.index)).length,
    },
  ]),
);

function hidden(words: string[], phrase: string) {
  const list = phrase.split(" ");
  const from = words.findIndex((_, i) =>
    list.every((w, j) => words[i + j] === w),
  );
  return new Set(list.map((_, j) => from + j));
}

export default function FoldIt() {
  const [pick, setPick] = useState(0);
  const { clause, hide } = TRICKS[pick];
  const { words, start } = clauses.get(clause)!;
  const [gone, setGone] = useState(() => hidden(words, hide));

  const quote = useMemo(
    () =>
      words
        .map((w, i) => (gone.has(i) ? "\0" : w))
        .join(" ")
        .replace(/\0(?: \0)*/g, "…")
        .replace(/^… ?| ?…$/g, ""),
    [words, gone],
  );
  const hit = useMemo(() => index.locate(quote, start), [quote, start]);
  const missing = hit
    ? [hit.lead, ...(hit.skipped ?? []), hit.rest].filter((s) => !!s)
    : [];
  const total = missing.reduce((n, s) => n + count(s.text), 0);

  function choose(i: number) {
    setPick(i);
    setGone(hidden(clauses.get(TRICKS[i].clause)!.words, TRICKS[i].hide));
  }
  function toggle(i: number) {
    const next = new Set(gone);
    if (!next.delete(i)) next.add(i);
    setGone(next);
  }

  return (
    <section className="foldit" aria-labelledby="foldit">
      <h2 id="foldit">Six false claims, no false words</h2>
      <p className="lede">
        All six come from the same three-page agreement. Pick a claim to see
        which words were folded away to make it. Then tap any word and try it
        yourself.
      </p>
      <div className="bench">
        <ol className="claims">
          {TRICKS.map((t, i) => (
            <li key={t.clause}>
              <button aria-pressed={i === pick} onClick={() => choose(i)}>
                “{t.claim}”
              </button>
            </li>
          ))}
        </ol>
        <div className="work">
          <div className="sheet strip" key={clause}>
            <i className="num">{clause}</i>
            {words.map((w, i) => (
              <button
                key={i}
                className={gone.has(i) ? "word gone" : "word"}
                style={
                  { "--w": Math.max(1.4, w.length * 0.64) + "em" } as object
                }
                aria-pressed={gone.has(i)}
                aria-label={gone.has(i) ? w + ", folded away" : w}
                onClick={() => toggle(i)}
              >
                <span>{w}</span>
              </button>
            ))}
          </div>
          <div className="verdict" aria-live="polite">
            {hit ? (
              <>
                <p>
                  <strong>
                    {total
                      ? `Real quote, ${total} ${total === 1 ? "word" : "words"} missing`
                      : "Nothing left out"}
                  </strong>
                  <span>
                    {total
                      ? `Found on page ${hit.page}. This is what it skipped:`
                      : `This is the whole clause, on page ${hit.page}. Tap a word to fold it away.`}
                  </span>
                </p>
                {missing.map((s) => (
                  <Missing
                    key={s.start}
                    text={s.text}
                    turns={hit.turns ?? []}
                  />
                ))}
                {total > 0 && (
                  <button className="unfold" onClick={() => setGone(new Set())}>
                    Unfold it all
                  </button>
                )}
              </>
            ) : (
              <p>
                <strong>Refused</strong>
                <span>
                  Too little is left to call it a quote. Crease wants at least
                  eight characters, in five pieces or fewer.
                </span>
              </p>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}

/** Left-out words, with the ones that change the meaning marked. */
export function Missing({ text, turns }: { text: string; turns: string[] }) {
  const clean = tidy(text);
  const marked = turns.length
    ? clean.split(
        new RegExp(
          `(?<![\\w.])(${turns
            .map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
            .join("|")})(?!\\w)`,
          "gi",
        ),
      )
    : [clean];
  return (
    <p className="missing">
      {marked.map((part, i) => (i % 2 ? <b key={i}>{part}</b> : part))}
    </p>
  );
}
