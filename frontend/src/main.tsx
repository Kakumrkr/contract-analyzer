import {
  StrictMode,
  Component,
  type ReactNode,
  useEffect,
  useState,
} from "react";
import { createRoot } from "react-dom/client";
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
import FoldIt from "./FoldIt";
import Hero from "./Hero";
import Workspace from "./Workspace";
import "./style.css";

const REPO = "https://github.com/Kakumrkr/contract-analyzer";
const docId = () =>
  location.hash.startsWith("#/") ? location.hash.slice(2) : "";

class Boundary extends Component<{ children: ReactNode }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? (
      <main>
        Something broke on this page. <a href=".">Start again</a>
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
          ? "Choose a PDF or DOCX that isn’t empty and is within the size limit."
          : message(e),
      );
      setBusy("");
    }
  }
  return (
    <main className="library">
      <Hero />
      <FoldIt />
      <section className="open" id="open" aria-labelledby="open-title">
        <div>
          <h2 id="open-title">Open a contract</h2>
          <p className="lede">
            Start with the sample: a three-page services agreement with six
            things worth arguing about.
          </p>
          <button className="primary" disabled={!!busy} onClick={() => start()}>
            Open the sample
          </button>
        </div>
        <div>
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
              accept={__DEMO__ ? ".pdf" : ".pdf,.docx"}
              onChange={(e) => setFile(e.target.files?.[0])}
            />
            <strong>{file?.name || "Or use your own"}</strong>
            <span>
              Drop a {__DEMO__ ? "PDF" : "PDF or Word file"} here, or click to
              choose. Up to {config.max_mb} MB.
            </span>
          </label>
          <p className="note">
            {__DEMO__
              ? "Your file is read in this tab and never uploaded. You can check quotes, compare versions and list deadlines. The model review needs the full app and your own key."
              : `Kept for ${+(config.ttl / 3600).toFixed(2)} hours, then deleted. ${
                  config.ai
                    ? "Analysis sends the text to OpenAI, so don’t use confidential files."
                    : "No API key is set, so nothing is sent anywhere."
                }`}
          </p>
          <button
            className="primary"
            disabled={!file || !!busy}
            onClick={() => start(file)}
          >
            {config.ai ? "Upload and analyze" : "Open document"}
          </button>
        </div>
        {busy && <p role="status">{busy}</p>}
        {error && <p role="alert">{error}</p>}
        {items.length > 0 && (
          <div className="recent">
            <h3>Opened before</h3>
            {items.map((i) => (
              <div key={i.id} className="line">
                <a href={path(i.id)}>{i.filename}</a>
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
                  Delete
                </button>
              </div>
            ))}
          </div>
        )}
      </section>
      <Evaluation />
      <footer className="colophon">
        <p>
          Built by Rama Krishna Rao Kakumani. Python, FastAPI, React and
          TypeScript. <a href={REPO}>Read the code</a>,{" "}
          <a href="https://www.linkedin.com/in/rama-kakumani">LinkedIn</a>,{" "}
          <a href="https://rama-kakum.vercel.app">portfolio</a>.
        </p>
      </footer>
    </main>
  );
}

function App() {
  const [id, setId] = useState(docId);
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
      setId((before) => {
        if (before !== docId()) {
          setDoc(undefined);
          setError("");
        }
        return docId();
      });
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
          Crease
        </a>
        {doc && <b className="name">{doc.filename}</b>}
        <div className="spacer" />
        {doc ? (
          <>
            <a href="#">Close</a>
            <button className="plain" onClick={() => window.print()}>
              Print report
            </button>
          </>
        ) : (
          <a href={REPO}>Code</a>
        )}
        <button
          className="plain"
          aria-label="Toggle theme"
          onClick={() => setDark(!dark)}
        >
          {dark ? "Light" : "Dark"}
        </button>
      </header>
      {error ? (
        <main role="alert">
          {error} <a href="#">Go back</a>
        </main>
      ) : !config || (id && !doc) ? (
        <main role="status">Opening…</main>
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
