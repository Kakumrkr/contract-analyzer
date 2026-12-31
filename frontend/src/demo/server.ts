// Answers the app's requests inside the browser tab for the public demo page.
// Documents live in memory, so nothing is uploaded and a reload clears them.
import {
  AxiosError,
  AxiosHeaders,
  type AxiosResponse,
  type InternalAxiosRequestConfig,
} from "axios";
import type { Check, DocumentData, Report, Review, Turn } from "../api";
import { Evidence } from "../matcher";
import cases from "./cases.json";
import sample from "./sample.json";
import samplePdf from "./service_agreement.pdf?url";

const TTL = 86400;
const MAX_MB = 20;
type Stored = DocumentData & { pdf: () => Promise<ArrayBuffer> };
const docs = new Map<string, Stored>();
const analysis = sample.analysis as unknown as Review;
const expires = () => Math.floor(Date.now() / 1000) + TTL;

function addSample() {
  docs.set("sample", {
    id: "sample",
    filename: "Acme × Northwind.pdf",
    status: "ready",
    expires: expires(),
    sample: true,
    text: sample.text,
    history: [],
    analysis,
    started: 0,
    pdf: async () => (await fetch(samplePdf)).arrayBuffer(),
  });
}
addSample();
let sampleOpened = false;

class Refused extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

async function readPdf(data: ArrayBuffer) {
  const lib = await import("pdfjs-dist");
  lib.GlobalWorkerOptions.workerSrc = (
    await import("pdfjs-dist/build/pdf.worker.mjs?url")
  ).default;
  const pdf = await lib.getDocument({ data: data.slice(0) }).promise;
  const pages: string[] = [];
  for (let num = 1; num <= pdf.numPages; num++) {
    const page = await pdf.getPage(num);
    const { items } = await page.getTextContent();
    const text = items
      .map((i) => ("str" in i ? i.str + (i.hasEOL ? "\n" : "") : ""))
      .join("")
      .replace(/^\[Page (\d+)\]$/gm, "(Page $1)")
      .replace(/(?:^|\n)\s*page +\d+ +of +\d+\s*$/i, "")
      .trim();
    if (text) pages.push(`[Page ${num}]\n${text}`);
  }
  await pdf.loadingTask.destroy();
  return pages.join("\n\n");
}

async function upload(form: FormData) {
  const file = form.get("file") as File;
  if (!/\.pdf$/i.test(file.name))
    throw new Refused(
      400,
      "This page reads PDFs. The full app also reads Word files.",
    );
  const data = await file.arrayBuffer();
  const text = await readPdf(data).catch(() => {
    throw new Refused(
      400,
      "Couldn't read this file. It may be damaged or password-protected.",
    );
  });
  if (!text)
    throw new Refused(422, "No text found. Scanned pages aren't supported.");
  const id = crypto.randomUUID();
  docs.set(id, {
    id,
    filename: file.name,
    status: "uploaded",
    expires: expires(),
    sample: false,
    text,
    history: [],
    analysis: null,
    started: 0,
    pdf: async () => data.slice(0),
  });
  return { doc_id: id };
}

function evaluation(): Report {
  const details: Check[] = cases.map((c) => {
    const index = new Evidence(
      `[Page 1]\n${c.kind} agreement. This agreement is governed by the laws of ${c.law}.\n[Page 2]\n${c.clause}`,
    );
    return {
      ...c,
      page: index.locate(c.positive)?.page ?? null,
      rejected: index.locate(c.negative) === null,
    };
  });
  return {
    cases: details.length,
    details,
    counts: {
      source_matches: details.filter((d) => d.page !== null).length,
      correct_pages: details.filter((d) => d.page === 2).length,
      rejected_edits: details.filter((d) => d.rejected).length,
    },
  };
}

function find(id: string) {
  const doc = docs.get(id);
  if (!doc)
    throw new Refused(404, "This document was cleared when the page reloaded.");
  return doc;
}

function chat(id: string, question: string) {
  const doc = find(id);
  const topic = sample.topics.find(([pattern]) =>
    new RegExp(String(pattern), "i").test(question),
  );
  const risk = topic && analysis.risks[Number(topic[1])];
  const reply = {
    answer: risk ? risk.description : sample.no_answer,
    sources: risk?.source ? [risk.source] : [],
    unverified: false,
    partial: false,
  };
  const turns: Turn[] = [
    { role: "user", content: question },
    { role: "assistant", content: reply.answer, ...reply },
  ];
  doc.history = [...doc.history, ...turns];
  return reply;
}

async function route(method: string, url: string, body: unknown) {
  const [name, id, part] = url.split("/").filter(Boolean);
  if (name === "ready") return { ai: false, ttl: TTL, max_mb: MAX_MB };
  if (name === "evaluation") return evaluation();
  if (name === "upload") return upload(body as FormData);
  if (name === "chat") {
    const { doc_id, question } = body as { doc_id: string; question: string };
    return chat(doc_id, question);
  }
  if (name !== "documents") throw new Refused(404, "Not in the demo.");
  if (method === "post") {
    addSample();
    sampleOpened = true;
    return { doc_id: "sample" };
  }
  if (!id)
    return [...docs.values()]
      .filter((d) => !d.sample || sampleOpened)
      .map(({ id, filename, status, expires, sample }) => ({
        id,
        filename,
        status,
        expires,
        sample,
      }));
  if (method === "delete") return void docs.delete(id);
  if (part === "pdf") return find(id).pdf();
  return structuredClone({ ...find(id), pdf: undefined });
}

export async function answer(
  request: InternalAxiosRequestConfig,
): Promise<AxiosResponse> {
  const respond = (status: number, data: unknown): AxiosResponse => ({
    status,
    data,
    statusText: "",
    headers: new AxiosHeaders(),
    config: request,
  });
  try {
    const body =
      typeof request.data === "string"
        ? JSON.parse(request.data)
        : request.data;
    return respond(
      200,
      await route(request.method ?? "get", request.url ?? "", body),
    );
  } catch (e) {
    const status = e instanceof Refused ? e.status : 500;
    const detail =
      e instanceof Refused ? e.message : "Something went wrong in the demo.";
    throw new AxiosError(
      detail,
      undefined,
      request,
      null,
      respond(status, { detail }),
    );
  }
}
