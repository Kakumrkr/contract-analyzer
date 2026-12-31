# How a finding reaches the reader

A review contains two different kinds of information. The model proposes an interpretation and a supporting quotation. The application computes the location, retains the original wording, and labels any finding for which it cannot locate evidence.

```mermaid
sequenceDiagram
    actor Reviewer
    participant UI as React workspace
    participant API as FastAPI
    participant DB as SQL store
    participant Model as OpenAI
    Reviewer->>UI: Choose PDF or DOCX
    UI->>API: Upload with browser session
    API->>DB: Store extracted text and optional PDF
    API-->>UI: Return document ID
    UI->>API: Request background analysis
    API->>DB: Claim unfinished review
    API-->>UI: Return working status
    loop Bounded excerpts
        API->>Model: Excerpt and review instructions
        Model-->>API: Proposed fields, risks and quotes
    end
    API->>API: Match evidence inside each excerpt
    API->>DB: Update only an active, owned job
    UI->>API: Check status and retrieve review
    Reviewer->>UI: Select a finding
    UI->>UI: Highlight stored source coordinates
```

## Why track source coordinates?

Consider the sentence “The vendor may **not** terminate.” A shortened quotation such as “The vendor may … terminate” could change how someone reads it. [Evidence.locate](../backend/app/evidence.py) matches the pieces in sequence, then returns the entire source interval, including the omitted word.

1. The extractor assigns PDF page labels, keeps DOCX paragraphs and tables in order, and reserves page-marker syntax.
2. The matcher folds case, normalizes quote marks, collapses whitespace and skips page labels. Each normalized character retains its original Unicode code point index.
3. Matching requires at least eight characters across one to five nonempty fragments. Each gap can span at most 240 normalized characters. The first matching interval inside the submitted excerpt wins.
4. Offsets use a half-open interval. JavaScript uses `Array.from` so characters outside the basic multilingual plane stay aligned with Python.
5. The [reader](../frontend/src/Reader.tsx) renders the precise text span. In PDF mode it looks for a unique string in the PDF.js text layer and highlights intersecting text runs. These runs can include adjacent words. If the mapping fails, the reader returns to extracted text.

A repeated clause can point to its first occurrence. A matching clause can still be irrelevant, contradicted elsewhere or misinterpreted. The model supplies neither the page number nor an assurance of correctness.

## Context and cost

[The analysis pipeline](../backend/app/llm.py) keeps short documents together. Each part is capped at 120,000 characters and reduced until it fits 90,000 UTF-8 bytes. For larger inputs it prefers paragraph or line breaks. These are conservative size limits, not exact token counts. The default maximum is four parts. The UI flags omitted text.

Analysis makes one model request per part before retries. It combines summaries, takes the first populated field unless a later value has stronger quotation support, and keeps the highest-scored risk per identical case-folded title. This favors predictable request counts. It can miss relationships across boundaries and does not reconcile conflicting amendments.

Chat selects one processed excerpt by distinct word overlap with the question and recent context. A tie favors the earlier excerpt. The UI marks partial answers. The last ten messages are capped at 1,000 characters each for model context. This strategy can miss synonyms and indirect references. The application waits for the complete JSON response before showing answers so it can check quotes first.

## Persistence and failure handling

[SQLAlchemy Core](../backend/app/store.py) uses SQLite for development and PostgreSQL under Compose. Alembic owns the PostgreSQL schema. Each document stores its latest analysis, original PDF if applicable, extracted text, and up to 50 chat messages. SQLite creates the table automatically for a fresh workspace.

The review job uses an atomic conditional update. An existing result is reused. Duplicate in-flight requests receive HTTP 409. The job start value identifies the worker allowed to save the result. A failed job can retry, and a stale claim can be replaced after ten minutes. Deleting or expiring the row prevents completion from recreating it.

FastAPI background tasks run in the API process. A restart can interrupt work, and a very slow job can outlive its claim. A multi-worker deployment would need a durable queue, coordinated quotas, and concurrency control for simultaneous chat writes.

## API map

All document routes require the same session cookie. The browser uses hash routes for reloadable navigation. Sharing a URL alone does not grant access.

| Method | Route | Behavior |
| --- | --- | --- |
| GET | `/health`, `/ready` | Process and database readiness, UI settings |
| GET | `/evaluation` | Run the synthetic citation checks offline |
| POST | `/documents/sample` | Extract the example PDF and attach curated findings |
| GET | `/documents/` | List current session documents |
| POST | `/upload/` | Accept a multipart field named `file` |
| POST | `/analysis/{id}?defer=true` | Claim a background job or return cached results |
| GET | `/documents/{id}/status` | Poll status without transferring contract text |
| GET | `/documents/{id}` | Fetch text, review and history |
| GET | `/documents/{id}/pdf` | Retrieve the PDF bytes when available |
| POST | `/chat/` | Send `doc_id`, `question` and optional recent history |
| DELETE | `/documents/{id}` | Remove the document and its related data |

The synchronous analysis route remains available without `defer=true`. The frontend compares extracted words locally and limits diff computation to 250 ms or 5,000 edits. Formatting-only changes and image content are outside its scope.
