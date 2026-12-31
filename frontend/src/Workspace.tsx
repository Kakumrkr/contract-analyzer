import { useState, useEffect, useRef } from "react";
import { diffWords } from "diff";
import {
  ArrowUpRight,
  BookOpenCheck,
  MessagesSquare,
  GitCompare,
  ScanText,
  Flag,
  Send,
  Check,
  SlidersHorizontal,
} from "lucide-react";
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
import { rules } from "./spans";

type Focus = (source: Source) => void;
function Cite({ source, focus }: { source?: Source | null; focus: Focus }) {
  return source ? (
    <button className="cite" onClick={() => focus(source)}>
      <BookOpenCheck />{" "}
      {source.page
        ? "Page " +
          source.page +
          (source.end_page !== source.page ? "–" + source.end_page : "")
        : "View source"}{" "}
      <ArrowUpRight />
    </button>
  ) : (
    <small>No matched passage</small>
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
        <h2>Ask about this agreement</h2>
        <p>
          {doc.sample
            ? "This sample uses prewritten answers about five topics."
            : "Check each response against the linked passage."}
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
                No supporting quote matched. Verify this answer manually.
              </p>
            )}
            {t.partial && <small>Based on one selected excerpt.</small>}
          </div>
        ))}
        {busy && <p role="status">Checking the agreement…</p>}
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
        <button
          className="primary"
          disabled={busy || !question.trim()}
          aria-label="Send"
        >
          <Send />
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
      <h2>Compare revisions</h2>
      <p>
        Compare extracted words against another document from your library.{" "}
        <del>Removed</del> and <ins>added</ins> text is shown in context.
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
          Choose a revision
        </option>
        {items.map((i) => (
          <option value={i.id} key={i.id}>
            {i.filename}
          </option>
        ))}
      </select>
      {!items.length && (
        <p>
          <a href="#">Upload another document</a> to compare revisions.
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
          : "These revisions are too different for a quick comparison."}
      </div>
    </>
  );
}

function Checks({ doc, focus }: { doc: DocumentData; focus: Focus }) {
  const [limit, setLimit] = useState(30);
  const results = rules(doc.text, limit);
  return (
    <>
      <h2>Deadline scan</h2>
      <p>
        Find numeric day counts, including terms the model may have missed. This
        local rule reports up to 50 matches regardless of context.
      </p>
      <label>
        Minimum days{" "}
        <input
          type="number"
          min="1"
          value={limit}
          onChange={(e) => setLimit(Math.max(1, Number(e.target.value)))}
        />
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

const tabs = [
  ["Risks", Flag],
  ["Terms", ScanText],
  ["Chat", MessagesSquare],
  ["Compare", GitCompare],
  ["Rules", SlidersHorizontal],
] as const;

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
    if (window.innerWidth < 800)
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
        <section className="review box">
          <nav aria-label="Review tools">
            {tabs.map(([name, Icon], i) => (
              <button
                aria-pressed={tab === i}
                key={name}
                disabled={!a && i < 3}
                onClick={() => setTab(i)}
              >
                <Icon />
                {name}
              </button>
            ))}
          </nav>
          <div className="panel">
            {!a && (
              <div className="banner">
                {doc.status === "working"
                  ? "Analyzing sections…"
                  : config.ai
                    ? "Review unavailable. Check server configuration or retry."
                    : "Read-only mode · AI is off."}
                {config.ai &&
                  (doc.status !== "working" ||
                    Date.now() - doc.started / 1e6 > 600000) && (
                    <button onClick={retry}>Retry analysis</button>
                  )}
                {error}
              </div>
            )}
            {a?.truncated && (
              <p role="alert">
                Analysis reached its processing limit. Later clauses were
                omitted.
              </p>
            )}
            {a && tab === 0 && (
              <>
                <div className="row">
                  <h2>
                    Risk review <span>{risks.length}</span>
                  </h2>
                  <button
                    aria-pressed={filter}
                    className="mode"
                    onClick={() => setFilter(!filter)}
                  >
                    {filter && <Check />}High & critical
                  </button>
                </div>
                <p className="subtitle">
                  {matched} of {risks.length} findings link to a matching
                  passage.{" "}
                  {doc.sample
                    ? "Prewritten sample."
                    : "Check interpretations independently."}
                </p>
                {risks
                  .filter((r) => !filter || r.score >= 4)
                  .map((r, i) => (
                    <div
                      key={i}
                      className={
                        "risk " +
                        (r.source && selected?.start === r.source.start
                          ? "active"
                          : "")
                      }
                    >
                      <div className="row">
                        <span className={"tag score" + r.score}>
                          {severity[r.score]} · {r.score}/5
                        </span>
                        <Cite source={r.source} focus={focus} />
                      </div>
                      <h3>{r.title}</h3>
                      <p>{r.description}</p>
                    </div>
                  ))}
                {!risks.some((r) => !filter || r.score >= 4) && (
                  <p>No findings in this view.</p>
                )}
              </>
            )}
            {a && tab === 1 && (
              <>
                <h2>Agreement overview</h2>
                <p>{a.summary}</p>
                {a.summary_sources.map((s) => (
                  <Cite key={s.start} source={s} focus={focus} />
                ))}
                {Object.entries(labels).map(([k, v]) => (
                  <div key={k} className="line">
                    <div>
                      <small>{v}</small>
                      <strong>{a.schema[k] || "Unspecified"}</strong>
                    </div>
                    {a.schema[k] && (
                      <Cite source={a.evidence[k]} focus={focus} />
                    )}
                  </div>
                ))}
                <p>
                  {a.sections} section(s) processed ·{" "}
                  {a.tokens.toLocaleString()} analysis tokens
                </p>
              </>
            )}
            {a && (
              <div hidden={tab !== 2}>
                <Chat doc={doc} focus={focus} />
              </div>
            )}
            {tab === 3 && <Compare doc={doc} />}
            {tab === 4 && <Checks doc={doc} focus={focus} />}
          </div>
          <footer>
            For review only · Verify important terms with counsel.
          </footer>
        </section>
      </main>
      <div className="print">
        <h1>{doc.filename}</h1>
        {doc.sample && <p>Prewritten sample</p>}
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
                  {r.source?.text || "No matched source"}{" "}
                  {r.source?.page && " · p. " + r.source.page}
                </blockquote>
              </section>
            ))}
            <p>Informational review only. Verify findings independently.</p>
          </>
        ) : (
          <pre>{doc.text}</pre>
        )}
      </div>
    </>
  );
}
