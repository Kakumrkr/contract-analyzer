# How it works

A review holds two kinds of information. The model proposes a reading of the contract and a quote to support it. The application finds the quote, works out where it is, and shows what it skipped. A finding with no matching passage stays on screen and says so.

```mermaid
sequenceDiagram
    actor Reader
    participant UI as React app
    participant API as FastAPI
    participant DB as Database
    participant Model as OpenAI
    Reader->>UI: Choose a PDF or Word file
    UI->>API: Upload, with the session cookie
    API->>DB: Store the text and the PDF
    UI->>API: Ask for a review
    API->>DB: Claim the job
    API-->>UI: Working
    loop Each part of the contract
        API->>Model: Text and instructions
        Model-->>API: Terms, risks and quotes
    end
    API->>API: Find each quote and what it left out
    API->>DB: Save, if the job is still wanted
    UI->>API: Poll the status, then fetch the review
    Reader->>UI: Pick a finding
    UI->>UI: Highlight the passage
```

## Finding a quote

[`Evidence.locate`](../backend/app/evidence.py) does this:

1. The extractor labels each PDF page and keeps the paragraphs and tables of a Word file in order.
2. The text and the quote are folded the same way: case, curly quotes, runs of spaces and words hyphenated over a line break stop mattering. Every folded character remembers its position in the original.
3. The quote is split at each `…` or `...`. The pieces have to appear in order, at most 240 characters apart, with at least eight characters and no more than five pieces.
4. A piece can't start or stop inside a word or a figure. `$240` is not a quote of `$240,000`, `5%` is not a quote of `1.5%`, and `exclusive` is not a quote of `non-exclusive`.

## Finding what it left out

The result has four extra parts:

| Field | Meaning |
| --- | --- |
| `skipped` | The words behind each `…` |
| `lead` | The start of the sentence, if the quote begins partway in |
| `rest` | The end of the sentence, if the quote stops early |
| `turns` | Words in any of those that tend to change the meaning, plus figures an ellipsis hid |

A sentence ends at a full stop followed by a capital or a number, at a blank line, or at the next numbered clause. "Acme Ltd. Vendor" will fool it, which makes `rest` too short. It never affects whether a quote is found. A sentence can run over a page break.

Positions count characters the way Python does. The browser uses `Array.from` so that an emoji is one character on both sides.

If a clause appears twice, the first one wins. A quote can also be real, complete and still beside the point.

## The same rules in the browser

[`matcher.ts`](../frontend/src/matcher.ts) repeats the logic so a pasted quote can be checked without a server. Two copies can drift, so [`export.py`](../backend/evaluations/export.py) cuts 320 quotes out of five awkward texts with a fixed seed, records Python's full answer to each, and [the TypeScript test](../frontend/src/matcher.test.ts) has to reproduce them. A Python test fails if the recorded answers are out of date.

After changing the matcher, the sample or the cases, run `python -m evaluations.export` from `backend`.

## The public page

`npm run build:demo` builds the same app with [a stand-in for the API](../frontend/src/demo/server.ts) that runs in the tab. The sample review comes from the same Python code as the real one. A PDF is read with pdf.js and never leaves the browser. Its text can differ slightly from what the Python extractor produces.

## Long contracts

[The review](../backend/app/llm.py) keeps short contracts whole. Longer ones are cut at a paragraph or line break into parts of up to 120,000 characters or 90,000 bytes, four at most by default. The page says when text was left unread.

Each part gets one request. The first value found for a term wins unless a later one has a quote behind it, and the highest score is kept when two parts report the same risk. This keeps the cost predictable. It can miss links between parts, and it doesn't reconcile amendments that disagree.

A question goes to the part that shares the most words with it, along with the last ten messages. That can miss synonyms. The page says when an answer came from one part of a longer contract.

## Storage and failures

[SQLAlchemy Core](../backend/app/store.py) talks to SQLite in development and PostgreSQL under Compose, where Alembic owns the schema. Reviews saved by earlier versions still open. They just don't have the left-out words.

A job is claimed with one conditional update, so two requests can't both start it. The start time identifies the worker that may save the result. A failed job can be retried and a stuck one can be replaced after ten minutes. If the document is deleted or expires first, there is no row to update, so the result is dropped.

Jobs run inside the API process, so a restart can interrupt one. Several workers would need a real queue, shared rate limits and care around simultaneous chat messages.

## Routes

Every document route needs the same session cookie. Sharing a link doesn't share the document.

| Method | Route | What it does |
| --- | --- | --- |
| GET | `/health`, `/ready` | Is the process up, is the database up, page settings |
| GET | `/evaluation` | Run the quote checks |
| POST | `/documents/sample` | Open the sample with its prepared review |
| GET | `/documents/` | List this session's documents |
| POST | `/upload/` | Take a file in the `file` field |
| POST | `/analysis/{id}?defer=true` | Start a review, or return the saved one |
| GET | `/documents/{id}/status` | Status only, without the text |
| GET | `/documents/{id}` | Text, review and chat |
| GET | `/documents/{id}/pdf` | The original PDF |
| POST | `/chat/` | `doc_id`, `question` and optional history |
| DELETE | `/documents/{id}` | Delete the document and everything with it |

Without `defer=true` the review runs before the response is sent. Comparing versions happens in the browser and gives up after 250 ms or 5,000 edits.
