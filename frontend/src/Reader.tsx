import { useEffect, useState, useMemo, useRef } from "react";
import {
  ChevronLeft,
  ChevronRight,
  FileText,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import type { PDFDocumentProxy } from "pdfjs-dist";
import { api, type DocumentData, type Source } from "./api";
import { normalize, pages, split } from "./spans";

function Original({
  pdf,
  num,
  highlight,
  failed,
}: {
  pdf: PDFDocumentProxy;
  num: number;
  highlight: string;
  failed: () => void;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    let stop = false;
    async function draw() {
      const page = await pdf.getPage(num);
      const viewport = page.getViewport({ scale: 2 });
      const canvas = document.createElement("canvas");
      canvas.width = viewport.width;
      canvas.height = viewport.height;
      await page.render({ canvas, viewport }).promise;
      if (stop) return;
      const ctx = canvas.getContext("2d")!;
      const items = (await page.getTextContent()).items.filter(
        (i) => "str" in i,
      );
      const text = items.map((i) => normalize(i.str)).join("");
      const search = normalize(highlight);
      if (search) {
        const from = text.indexOf(search);
        if (from < 0 || text.indexOf(search, from + 1) >= 0)
          throw new Error("Use extracted text for ambiguous spans");
        let pos = 0;
        ctx.globalCompositeOperation = "multiply";
        ctx.fillStyle = "#ffdf77";
        for (const item of items) {
          const len = normalize(item.str).length;
          if (len && pos + len > from && pos < from + search.length) {
            const [x, y] = viewport.convertToViewportPoint(
              item.transform[4],
              item.transform[5],
            );
            const h = item.height * viewport.scale;
            ctx.fillRect(x, y - h, item.width * viewport.scale, h * 1.25);
          }
          pos += len;
        }
      }
      if (stop || !ref.current) return;
      const target = ref.current;
      target.width = canvas.width;
      target.height = canvas.height;
      target.getContext("2d")!.drawImage(canvas, 0, 0);
    }
    draw().catch(() => {
      if (!stop) failed();
    });
    return () => {
      stop = true;
    };
  }, [pdf, num, highlight, failed]);
  return <canvas ref={ref} aria-label={"Original PDF page " + num} />;
}

function format(text: string) {
  return text
    .replace(/([a-z,])\n(?=[a-z(])/g, "$1 ")
    .split(/(^\d+\. [^\n]+|^### [^\n]+|^[A-Z ]{10,}$)/gm)
    .map((part, i) =>
      i % 2 ? <strong key={i}>{part.replace(/^### /, "")}</strong> : part,
    );
}
export default function Reader({
  doc,
  source,
}: {
  doc: DocumentData;
  source?: Source;
}) {
  const all = useMemo(() => pages(doc.text), [doc.text]);
  const [index, setIndex] = useState(0);
  const [zoom, setZoom] = useState(100);
  const [pdf, setPdf] = useState<PDFDocumentProxy>();
  const [original, setOriginal] = useState(false);
  const [error, setError] = useState(false);
  const scroller = useRef<HTMLDivElement>(null);
  const mark = useRef<HTMLElement>(null);
  const isPdf = doc.filename.toLowerCase().endsWith(".pdf");
  useEffect(() => {
    setIndex(
      Math.max(
        0,
        all.findIndex((p) => p.num === source?.page),
      ),
    );
  }, [source, all]);
  useEffect(() => {
    if (!isPdf || !original || pdf) return;
    let stop = false;
    async function load() {
      const lib = await import("pdfjs-dist");
      lib.GlobalWorkerOptions.workerSrc = (
        await import("pdfjs-dist/build/pdf.worker.mjs?url")
      ).default;
      const data = (
        await api.get("/documents/" + doc.id + "/pdf", {
          responseType: "arraybuffer",
        })
      ).data;
      const file = await lib.getDocument({ data }).promise;
      if (!stop) setPdf(file);
      else await file.loadingTask.destroy();
    }
    load().catch(() => {
      if (!stop) {
        setError(true);
        setOriginal(false);
      }
    });
    return () => {
      stop = true;
    };
  }, [doc.id, original, isPdf, pdf]);
  useEffect(
    () => () => {
      void pdf?.loadingTask.destroy();
    },
    [pdf],
  );
  const page = all[index];
  const [before, selected, after] = split(page.body, page.start, source);
  useEffect(() => {
    if (scroller.current) scroller.current.scrollTop = 0;
    if (selected && mark.current)
      mark.current.scrollIntoView({ block: "center" });
  }, [selected, index, original, source]);
  const failed = useMemo(
    () => () => {
      setError(true);
      setOriginal(false);
    },
    [],
  );
  return (
    <section className="reader" aria-label="Document reader">
      <div className="tools">
        <FileText />
        <strong>Source</strong>
        {isPdf && (
          <button
            className="mode"
            onClick={() => {
              setError(false);
              setOriginal(!original);
            }}
          >
            {original ? "Text view" : "Original PDF"}
          </button>
        )}
        <div className="spacer" />
        <button
          aria-label="Previous page"
          disabled={!index}
          onClick={() => setIndex(index - 1)}
        >
          <ChevronLeft />
        </button>
        <span>
          {index + 1} / {all.length}
        </span>
        <button
          aria-label="Next page"
          disabled={index === all.length - 1}
          onClick={() => setIndex(index + 1)}
        >
          <ChevronRight />
        </button>
        <button
          aria-label="Zoom out"
          disabled={zoom <= 80}
          onClick={() => setZoom(zoom - 10)}
        >
          <ZoomOut />
        </button>
        <button
          aria-label="Zoom in"
          disabled={zoom >= 160}
          onClick={() => setZoom(zoom + 10)}
        >
          <ZoomIn />
        </button>
      </div>
      {error && (
        <small role="status">
          Showing the extracted text for precise matching.
        </small>
      )}
      <div className="scroll" ref={scroller}>
        <article style={{ width: zoom + "%" }}>
          {original ? (
            pdf ? (
              <Original
                pdf={pdf}
                num={page.num}
                highlight={selected}
                failed={failed}
              />
            ) : (
              "Rendering…"
            )
          ) : (
            <div className="paper">
              <div className="folio">
                {doc.analysis?.schema.contract_type || "Contract"}{" "}
                <span>{isPdf ? "Page " + page.num : "DOCX"}</span>
              </div>
              <div className="prose" style={{ fontSize: zoom / 100 + "em" }}>
                {format(before)}
                {selected && (
                  <mark ref={mark}>{selected.replaceAll("\n", " ")}</mark>
                )}
                {format(after)}
              </div>
            </div>
          )}
        </article>
      </div>
    </section>
  );
}
