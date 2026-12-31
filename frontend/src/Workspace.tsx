import { useState, useEffect, useMemo, useRef } from "react";
import { diffWords } from "diff";
import {
  api,
  list,
  getDoc,
  labels,
  message,
  severity,
  type Entry,
  type Config,
  type DocumentData,
  type Source,
  type Turn,
} from "./api";
import Reader from "./Reader";
import { Evidence } from "./matcher";
import { Missing } from "./FoldIt";
import Opened, { left } from "./Opened";
import { rules } from "./spans";

type Focus = (source: Source) => void;
function Cite({ source, focus }: { source?: Source | null; focus: Focus }) {
  if (!source) return <small className="none">No matching passage</small>;
  const missing = left(source);
  return (
    <button className="cite" onClick={() => focus(source)}>
      <u>
        {source.page
          ? "Page " +
            source.page +
            (source.end_page !== source.page ? "–" + source.end_page : "")
          : "Show in text"}
      </u>
      {missing && <span>{missing}</span>}
    </button>
  );
}

const TRY = [
  "The cap does … apply to Client’s liability",
  "Either party may terminate immediately",
  "Client shall pay Vendor a total fee of $240",
];
function Quote({ doc, focus }: { doc: DocumentData; focus: Focus }) {
  const [quote, setQuote] = useState("");
  const index = useMemo(() => new Evidence(doc.text), [doc.text]);
  const hit = useMemo(() => index.locate(quote), [index, quote]);
  const enough = quote.trim().length >= 8;
  function check(text: string) {
    setQuote(text);
    const found = index.locate(text);
    if (found) focus(found);
  }
  const words = hit ? left(hit, true) : "";
  return (
    <>
      <h2>Check a quote</h2>
      <p>
        Paste a line somebody sent you, from an email or from a chatbot. Use
        three dots where they did.
      </p>
      <textarea
        aria-label="Quote to check"
        rows={3}
        maxLength={1000}
        value={quote}
        placeholder="The vendor may … terminate"
        onChange={(e) => check(e.target.value)}
      />
      {doc.sample && (
        <div className="tries">
          {TRY.map((t) => (
            <button key={t} className="suggest" onClick={() => check(t)}>
              {t}
            </button>
          ))}
        </div>
      )}
      <div aria-live="polite">
        {hit && (
          <>
            <h3>
              {hit.page ? `It’s on page ${hit.page}. ` : "It’s in the text. "}
              {words ? words + "." : "Nothing was left out."}
            </h3>
            <Opened key={hit.start + "-" + hit.end + words} hit={hit} />
            {!!hit.turns?.length && (
              <p>
                Look at{" "}
                {hit.turns.map((t, i) => (
                  <span key={t}>
                    {i > 0 && ", "}
                    <b className="turn">{t}</b>
                  </span>
                ))}
                . {hit.turns.length === 1 ? "It" : "They"} can change what the
                sentence means.
              </p>
            )}
          </>
        )}
        {!hit && enough && (
          <>
            <h3>That isn’t in this contract.</h3>
            <p>
              Words may have been changed, put in a different order, or cut in
              the middle of a word or a figure.
            </p>
          </>
        )}
      </div>
    </>
  );
}

function Chat({ doc, focus }: { doc: DocumentData; focus: Focus }) {
  const [turns, setTurns] = useState(doc.history);
  const [question, setQuestion] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const thread = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (thread.current) thread.current.scrollTop = thread.current.scrollHeight;
  }, [turns, busy]);
  async function send(q: string) {
    if (busy || !q.trim()) return;
    setBusy(true);
    setQuestion("");
    setError("");
    try {
      const { data } = await api.post("/chat/", {
        doc_id: doc.id,
        question: q,
      });
      const next: Turn[] = [
        ...turns,
        { role: "user", content: q },
        { role: "assistant", content: data.answer, ...data },
      ];
      setTurns(next);
    } catch (e) {
      setError(message(e));
      setQuestion(q);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="chat">
      <div ref={thread} className="thread">
        <h2>Ask about it</h2>
        <p>
          {doc.sample
            ? "The sample has answers written in advance, on six topics."
            : "Open the passage behind an answer before you rely on it."}
        </p>
        {[
          "Can rates increase?",
          "What triggers renewal?",
          "What if an invoice is late?",
        ].map((q) => (
          <button
            key={q}
            className="suggest"
            disabled={busy}
            onClick={() => send(q)}
          >
            {q}
          </button>
        ))}
        {turns.map((t, i) => (
          <div className={"bubble " + t.role} key={i}>
            {t.content}
            {t.sources?.map((s, j) => (
              <Cite key={j} source={s} focus={focus} />
            ))}
            {t.unverified && (
              <p role="alert">
                Nothing in the contract matched the quote behind this answer.
              </p>
            )}
            {t.partial && <small>Based on one selected excerpt.</small>}
          </div>
        ))}
        {busy && <p role="status">Reading the agreement…</p>}
        {error && <p role="alert">{error}</p>}
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          send(question);
        }}
      >
        <input
          aria-label="Question"
          maxLength={2000}
          value={question}
          placeholder="Ask a question…"
          onChange={(e) => setQuestion(e.target.value)}
        />
        <button className="primary" disabled={busy || !question.trim()}>
          Send
        </button>
      </form>
    </div>
  );
}

function Compare({ doc }: { doc: DocumentData }) {
  const [items, setItems] = useState<Entry[]>([]);
  const [other, setOther] = useState<DocumentData>();
  const [error, setError] = useState("");
  useEffect(() => {
    list()
      .then((i) => setItems(i.filter((v) => v.id !== doc.id)))
      .catch((e) => setError(message(e)));
  }, [doc.id]);
  const parts = other
    ? diffWords(doc.text, other.text, { timeout: 250, maxEditLength: 5000 })
    : [];
  return (
    <>
      <h2>Compare two versions</h2>
      <p>
        Pick another document you have opened. <del>Removed</del> and{" "}
        <ins>added</ins> words are marked.
      </p>
      <select
        aria-label="Compare to"
        value={other?.id || ""}
        onChange={async (e) => {
          try {
            setError("");
            setOther(await getDoc(e.target.value));
          } catch (e) {
            setError(message(e));
          }
        }}
      >
        <option disabled value="">
          Choose a document
        </option>
        {items.map((i) => (
          <option value={i.id} key={i.id}>
            {i.filename}
          </option>
        ))}
      </select>
      {!items.length && (
        <p>
          <a href="#open">Open another document</a> first.
        </p>
      )}
      {error && <p role="alert">{error}</p>}
      <div className="diff">
        {parts
          ? parts.map((p, i) =>
              p.added ? (
                <ins key={i}>{p.value}</ins>
              ) : p.removed ? (
                <del key={i}>{p.value}</del>
              ) : (
                p.value
              ),
            )
          : "These two are too different to compare."}
      </div>
    </>
  );
}

function Checks({ doc, focus }: { doc: DocumentData; focus: Focus }) {
  const [limit, setLimit] = useState(30);
  const results = rules(doc.text, limit);
  return (
    <>
      <h2>Every number of days</h2>
      <p>
        A plain text search with no model involved, so it also finds deadlines a
        model skipped. It stops at 50.
      </p>
      <label>
        At least{" "}
        <input
          type="number"
          min="1"
          value={limit}
          onChange={(e) => setLimit(Math.max(1, Number(e.target.value)))}
        />{" "}
        days
      </label>
      {results.map((s) => (
        <div className="line" key={s.start}>
          {s.text}
          <Cite source={s} focus={focus} />
        </div>
      ))}
      {!results.length && <p>No matches.</p>}
    </>
  );
}

const tabs = ["Risks", "Terms", "Ask", "Check a quote", "Compare", "Days"];

export default function Workspace({
  doc,
  config,
}: {
  doc: DocumentData;
  config: Config;
}) {
  const a = doc.analysis;
  const [tab, setTab] = useState(a ? 0 : 3);
  const [selected, setSelected] = useState<Source | undefined>(
    a?.risks[0]?.source || undefined,
  );
  const [error, setError] = useState("");
  function focus(s: Source) {
    setSelected({ ...s });
    if (window.innerWidth < 800 && tab !== 3)
      document.querySelector(".reader")?.scrollIntoView();
  }
  const risks = a?.risks || [];
  const [filter, setFilter] = useState(false);
  const matched = risks.filter((r) => r.source).length;
  async function retry() {
    try {
      await api.post("/analysis/" + doc.id + "?defer=true");
      location.reload();
    } catch (e) {
      setError(message(e));
    }
  }
  return (
    <>
      <main className="workspace">
        <Reader source={selected} doc={doc} />
        <section className="review" aria-label="Review">
          <nav aria-label="Review tools">
            {tabs.map((name, i) => (
              <button
                aria-pressed={tab === i}
                key={name}
                disabled={!a && i < 3}
                onClick={() => setTab(i)}
              >
                {name}
              </button>
            ))}
          </nav>
          <div className="panel">
            {!a && !__DEMO__ && (
              <div className="banner">
                {doc.status === "working"
                  ? "Analyzing the contract…"
                  : config.ai
                    ? "The review didn’t finish."
                    : "No API key is set, so there is no model review. Everything else works."}
                {config.ai &&
                  (doc.status !== "working" ||
                    Date.now() - doc.started / 1e6 > 600000) && (
                    <button onClick={retry}>Try again</button>
                  )}
                {error}
              </div>
            )}
            {a?.truncated && (
              <p role="alert">
                This contract is longer than the limit. The last clauses were
                not reviewed.
              </p>
            )}
            {a && tab === 0 && (
              <>
                <div className="row">
                  <h2>{risks.length} things to check</h2>
                  <label className="only">
                    <input
                      type="checkbox"
                      checked={filter}
                      onChange={() => setFilter(!filter)}
                    />{" "}
                    Serious only
                  </label>
                </div>
                <p className="subtitle">
                  {matched === risks.length
                    ? "Each one opens the passage it came from."
                    : `${matched} of ${risks.length} open the passage they came from.`}{" "}
                  {doc.sample && "The sample review was written in advance."}
                </p>
                {risks
                  .filter((r) => !filter || r.score >= 4)
                  .map((r) => {
                    const active =
                      !!r.source && selected?.start === r.source.start;
                    return (
                      <div
                        key={r.title}
                        className={active ? "risk active" : "risk"}
                      >
                        <div
                          className="score"
                          title={severity[r.score] + ", 5 is the worst"}
                        >
                          <span>{r.score}</span>
                          <small>{severity[r.score]}</small>
                        </div>
                        <div>
                          <h3>{r.title}</h3>
                          <p>{r.description}</p>
                          <Cite source={r.source} focus={focus} />
                          {active &&
                            r.source?.skipped?.map((s) => (
                              <Missing
                                key={s.start}
                                text={s.text}
                                turns={r.source?.turns ?? []}
                              />
                            ))}
                        </div>
                      </div>
                    );
                  })}
                {!risks.some((r) => !filter || r.score >= 4) && (
                  <p>Nothing serious here.</p>
                )}
              </>
            )}
            {a && tab === 1 && (
              <>
                <h2>The deal</h2>
                <p>{a.summary}</p>
                {a.summary_sources.map((s) => (
                  <Cite key={s.start} source={s} focus={focus} />
                ))}
                {Object.entries(labels).map(([k, v]) => (
                  <div key={k} className="line">
                    <div>
                      <small>{v}</small>
                      <strong>{a.schema[k] || "Not stated"}</strong>
                    </div>
                    {a.schema[k] && (
                      <Cite source={a.evidence[k]} focus={focus} />
                    )}
                  </div>
                ))}
                {a.tokens > 0 && (
                  <p className="subtitle">
                    This review used {a.tokens.toLocaleString()} tokens.
                  </p>
                )}
              </>
            )}
            {a && (
              <div hidden={tab !== 2}>
                <Chat doc={doc} focus={focus} />
              </div>
            )}
            {tab === 3 && <Quote doc={doc} focus={focus} />}
            {tab === 4 && <Compare doc={doc} />}
            {tab === 5 && <Checks doc={doc} focus={focus} />}
          </div>
          <footer>
            This is not legal advice. Have a lawyer check anything that matters.
          </footer>
        </section>
      </main>
      <div className="print">
        <h1>{doc.filename}</h1>
        {doc.sample && <p>Sample review, written in advance.</p>}
        {a ? (
          <>
            <p>
              {a.truncated && "Partial analysis. "}
              {a.summary}
            </p>
            {Object.entries(labels).map(([k, v]) => (
              <p key={k}>
                <b>{v}</b> {a.schema[k] || "—"}{" "}
                {a.evidence[k]?.page && " · p. " + a.evidence[k].page}
              </p>
            ))}
            <h2>Findings</h2>
            {risks.map((r, i) => (
              <section key={i}>
                <h3>
                  {severity[r.score]} · {r.title}
                </h3>
                {r.description}
                <blockquote>
                  {r.source?.text || "No matching passage"}{" "}
                  {r.source?.page && " · p. " + r.source.page}
                </blockquote>
              </section>
            ))}
            <p>This is not legal advice.</p>
          </>
        ) : (
          <pre>{doc.text}</pre>
        )}
      </div>
    </>
  );
}
