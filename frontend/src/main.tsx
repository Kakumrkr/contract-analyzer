import {
  StrictMode,
  Component,
  type ReactNode,
  useEffect,
  useState,
} from "react";
import { createRoot } from "react-dom/client";
import {
  Layers,
  Moon,
  Sun,
  Trash2,
  ArrowUpRight,
  FileText,
  UploadCloud,
  ArrowRight,
  LockKeyhole,
  ChevronRight,
  Printer,
} from "lucide-react";
import {
  api,
  getDoc,
  list,
  message,
  path,
  type Config,
  type DocumentData,
  type Entry,
} from "./api";
import Evaluation from "./Evaluation";
import Workspace from "./Workspace";
import "./style.css";

class Boundary extends Component<{ children: ReactNode }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? (
      <main>
        Unable to show this view. <a href="/">Return to library</a>
      </main>
    ) : (
      this.props.children
    );
  }
}

function Library({ config }: { config: Config }) {
  const [items, setItems] = useState<Entry[]>([]);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [file, setFile] = useState<File>();
  const [drag, setDrag] = useState(false);
  useEffect(() => {
    list()
      .then(setItems)
      .catch((e) => setError(message(e)));
  }, []);
  async function start(f?: File) {
    if (busy) return;
    setError("");
    try {
      if (
        f &&
        (!/\.(pdf|docx)$/i.test(f.name) ||
          !f.size ||
          f.size > config.max_mb * 1048576)
      )
        throw new RangeError();
      setBusy(f ? "Uploading…" : "Opening sample…");
      const data = new FormData();
      if (f) data.append("file", f);
      const {
        data: { doc_id },
      } = f
        ? await api.post("/upload/", data, {
            onUploadProgress: (p) => {
              if (p.loaded === p.total) setBusy("Extracting text…");
            },
          })
        : await api.post("/documents/sample");
      if (f && config.ai) await api.post("/analysis/" + doc_id + "?defer=true");
      location.hash = path(doc_id);
    } catch (e) {
      setError(
        e instanceof RangeError
          ? "Choose a nonempty PDF or DOCX within the size limit."
          : message(e),
      );
      setBusy("");
    }
  }
  return (
    <main className="library">
      <div className="intro">
        <span className="eyebrow">Contract review</span>
        <h1>
          Read the terms.
          <br />
          Check the <em>source.</em>
        </h1>
        <p>
          Inspect key terms, trace risks to the original clause and compare
          revisions in one workspace.
        </p>
        <button className="primary" disabled={!!busy} onClick={() => start()}>
          Explore sample agreement <ArrowRight />
        </button>
        <small>Prewritten review · No API key needed</small>
      </div>
      <div className="box upload">
        <label
          className={drag ? "drop drag" : "drop"}
          onDragOver={(e) => {
            e.preventDefault();
            setDrag(true);
          }}
          onDragLeave={() => setDrag(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDrag(false);
            setFile(e.dataTransfer.files[0]);
          }}
        >
          <input
            type="file"
            aria-label="Select contract"
            accept=".pdf,.docx"
            onChange={(e) => setFile(e.target.files?.[0])}
          />
          <span className="tile">
            <UploadCloud />
          </span>
          <strong>{file?.name || "Drop a contract here"}</strong>
          <span>
            or <u>browse files</u> · PDF, DOCX up to {config.max_mb} MB
          </span>
        </label>
        <p className="note">
          <LockKeyhole />{" "}
          <span>
            Stored for {+(config.ttl / 3600).toFixed(2)} hours in this
            workspace.{" "}
            {config.ai
              ? "Analysis sends extracted text to OpenAI."
              : "AI is off. You can still read and compare documents."}{" "}
            Use non-sensitive files.
          </span>
        </p>
        <button
          className="primary"
          disabled={!file || !!busy}
          onClick={() => start(file)}
        >
          {config.ai ? "Upload and analyze" : "Open document"}
          <ArrowUpRight />
        </button>
      </div>
      {busy && <p role="status">{busy}</p>}
      {error && <p role="alert">{error}</p>}
      <section className="recent">
        <h2>Recent documents</h2>
        {items.length === 0 ? (
          <p>Documents from this browser session will appear here.</p>
        ) : (
          items.map((i) => (
            <div key={i.id} className="line">
              <a href={path(i.id)}>
                <FileText />
                {i.filename}
                <small>{i.sample ? "Sample" : i.status}</small>
              </a>
              <button
                aria-label={"Delete " + i.filename}
                onClick={async () => {
                  if (confirm("Delete this document and its history?")) {
                    try {
                      await api.delete("/documents/" + i.id);
                      setItems(await list());
                    } catch (e) {
                      setError(message(e));
                    }
                  }
                }}
              >
                <Trash2 />
              </button>
            </div>
          ))
        )}
      </section>
      <Evaluation />
    </main>
  );
}

function App() {
  const [id, setId] = useState(location.hash.slice(2));
  const [doc, setDoc] = useState<DocumentData>();
  const [config, setConfig] = useState<Config>();
  const [error, setError] = useState("");
  const [dark, setDark] = useState(localStorage.theme === "dark");
  useEffect(() => {
    document.documentElement.dataset.theme = localStorage.theme = dark
      ? "dark"
      : "light";
  }, [dark]);
  useEffect(() => {
    function change() {
      setDoc(undefined);
      setError("");
      setId(location.hash.slice(2));
    }
    window.addEventListener("hashchange", change);
    return () => window.removeEventListener("hashchange", change);
  }, []);
  useEffect(() => {
    let stopped = false;
    let timer: number;
    async function load(poll = false) {
      try {
        if (poll) {
          const { data } = await api.get("/documents/" + id + "/status");
          if (stopped) return;
          if (
            data.status === "working" &&
            Date.now() - data.started / 1e6 < 600000
          ) {
            timer = window.setTimeout(() => load(true), 1800);
            return;
          }
        }
        const c = (await api.get<Config>("/ready")).data;
        if (stopped) return;
        setConfig(c);
        if (!id) return;
        const d = await getDoc(id);
        if (stopped) return;
        setDoc(d);
        if (d.status === "working" && Date.now() - d.started / 1e6 < 600000)
          timer = window.setTimeout(() => load(true), 1800);
      } catch (e) {
        if (!stopped) setError(message(e));
      }
    }
    load();
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [id]);
  return (
    <>
      <header>
        <a className="brand" href="#">
          <span>
            <Layers />
          </span>{" "}
          ContractAI
        </a>
        <a className="crumb" href="#">
          Library
        </a>
        {doc && (
          <>
            <ChevronRight />
            <b>{doc.filename}</b>
            {doc.sample && <span className="chip">Sample</span>}
          </>
        )}
        <div className="spacer" />
        {doc && (
          <button onClick={() => window.print()} aria-label="Print report">
            <Printer />
            <span>Export PDF</span>
          </button>
        )}
        <button aria-label="Toggle theme" onClick={() => setDark(!dark)}>
          {dark ? <Sun /> : <Moon />}
        </button>
      </header>
      {error ? (
        <main role="alert">
          {error} <a href="#">Library</a>
        </main>
      ) : !config || (id && !doc) ? (
        <main role="status">Opening workspace…</main>
      ) : doc ? (
        <Workspace key={doc.id + doc.status} doc={doc} config={config} />
      ) : (
        <Library config={config} />
      )}
    </>
  );
}
createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <Boundary>
      <App />
    </Boundary>
  </StrictMode>,
);
