# ContractAI

**Check AI findings against the original contract.** ContractAI extracts key terms from PDF and DOCX agreements, flags risks and answers follow-up questions. Select a citation to highlight the matching passage in the original PDF or extracted text.

The Python backend checks quotations against the uploaded document and computes page numbers and text offsets. The React and TypeScript reader uses those coordinates to show the surrounding wording, including text skipped by an ellipsis.

[Quick start](#quick-start) · [How it works](docs/architecture.md) · [Evaluation](docs/evaluation.md) · [Data handling](SECURITY.md) · [Sample PDF](backend/examples/service_agreement.pdf)

![A renewal finding in ContractAI links directly to the highlighted 30-day notice clause on page one](docs/screenshots/analysis.png)

**Try the sample without an API key.** After [starting the app](#quick-start), select **Explore sample agreement**. Choose **Page 1** beside **Automatic renewal**, then **Original PDF** to check the 30-day notice period. In **Chat**, ask **Can rates increase?** and follow the answer to clause 2.3. The sample pairs prewritten findings and answers with the same PDF extractor and citation matcher used for uploads.

## What makes a citation useful?

A quote can be genuine and still be misleading. For example, “The vendor may … terminate” can omit the word **not**. ContractAI checks the order and distance of the fragments and displays the full intervening passage. Unmatched findings remain visible with a warning. A match establishes where words appear. The interpretation still needs human review.

| Review task | Implementation |
| --- | --- |
| Investigate a risk | Severity filter, affected-party explanation and source location when available |
| Check the deal terms | Nine structured fields, summary and matched evidence |
| Ask a follow-up | Recent conversation context, source links and partial-context warnings |
| Compare revisions | Local word-level additions and deletions between two documents |
| Scan for time limits | Set a minimum number of days and review up to 50 matching phrases in context |
| Keep a record | Print or save a PDF report with findings and quotations |

<details>
<summary>See the original PDF, chat and library</summary>

![PDF.js displays the highlighted renewal paragraph in the uploaded page layout](docs/screenshots/original.png)

![A question about pricing links to the rate increase clause](docs/screenshots/chat.png)

![Sample chat explains the boundaries of its prewritten answers](docs/screenshots/chat-guardrail.png)

![Library with a sample review and a PDF or DOCX upload](docs/screenshots/upload.png)

</details>

## Quick start

With Docker Compose, run the following from the repository root.

```sh
docker compose up --build
```

Open [localhost:8080](http://localhost:8080). The stack includes PostgreSQL, FastAPI, and nginx serving the React build. No key is required for the sample, document reader, comparison, day-count scan or citation checks. Use `docker compose down` to stop the stack. The database volume persists.

To enable model analysis for your own uploads, set `OPENAI_API_KEY` in the shell or a local root `.env` before starting Compose. **This sends extracted text to OpenAI and can incur charges.** Use non-sensitive files. Read the [storage and session limits](SECURITY.md) before uploading.

<details>
<summary>Run locally with SQLite, Python 3.12 and Node 24</summary>

Create a virtual environment in the backend directory.

```sh
cd backend
python -m venv venv
```

Activate it with `.\venv\Scripts\Activate.ps1` in PowerShell or `source venv/bin/activate` on macOS and Linux. Then start the API.

```sh
python -m pip install -r requirements-dev.txt
python -m uvicorn app.main:app --reload
```

For optional AI analysis, copy [backend/.env.example](backend/.env.example) to `backend/.env`, set the key and restart the API. The local API exposes [interactive documentation](http://localhost:8000/docs).

Start the web app in a second terminal.

```sh
cd frontend
npm ci
npm run dev
```

Open [localhost:5173](http://localhost:5173). Keep the same hostname for the API and browser so the session cookie travels with requests. For a different port, update `FRONTEND_ORIGIN` and `VITE_BACKEND_URL` as needed.

</details>

## Engineering and evaluation

| Local check | Result |
| --- | --- |
| Python API, extraction and property tests | 46 passed · 94.51% application statement coverage |
| TypeScript unit tests | 4 passed |
| Playwright on Edge | 3 passed · review, mobile layout and print flow |
| Offline citation evaluation | 8/8 faithful quotes located · 8/8 edited quotes rejected · 8/8 correct pages |

The [eight synthetic examples](backend/evaluations/cases.json) test whether the matcher locates faithful quotations and rejects edited ones. Model accuracy and legal judgment remain unevaluated. In the library, expand **How citation matching works** and select **Run citation checks** to inspect each case. The [evaluation guide](docs/evaluation.md) explains the optional model benchmark.

```mermaid
flowchart LR
    A[PDF or DOCX] --> B[FastAPI extraction]
    B --> C[(SQLite or PostgreSQL)]
    B --> D[Bounded excerpts]
    D --> E[Model proposals]
    E --> F[Source matching]
    B --> F
    F --> C
    C --> G[React review workspace]
    G --> H[PDF.js and text highlights]
```

- **[Evidence matcher](backend/app/evidence.py)** maps normalized text back to original Unicode offsets and page ranges.
- **[Review pipeline](backend/app/llm.py)** processes bounded excerpts, validates findings with Pydantic and records reported token use.
- **[Persistence](backend/app/store.py)** scopes reads and writes to browser sessions and prevents delayed jobs from recreating deleted reviews.
- **[CI](.github/workflows/ci.yml)** checks lint, types, tests, coverage, browser behavior, a production build and the PostgreSQL Compose stack.

See [architecture and trade-offs](docs/architecture.md) for the sequence diagram, API map and failure handling.

## Verification

From the backend directory with the virtual environment active, run the following.

```sh
ruff check app tests evaluations migrations
ruff format --check app tests evaluations migrations
mypy app
python -m pytest --cov=app --cov-fail-under=90
python -m evaluations.run
```

From the frontend directory, keep the backend virtual environment active for Playwright and leave ports 5182 and 8012 free.

```sh
npm run lint
npm test
npm run build
# On Linux or macOS, install Chromium first
npx playwright install chromium
npm run e2e
```

The browser suite uses Edge on Windows and Chromium elsewhere. It starts its own API with a blank provider key.

## Limits

- This local review tool uses browser sessions and a default 24-hour retention window. It has no account recovery or sharing. Earlier JSON files remain outside the new retention system.
- Image-only scans require OCR elsewhere. DOCX files use extracted text, and PDF highlights can span neighboring words.
- Long agreements can exceed the configured processing budget. Chat selects a single excerpt and may miss cross-references. Check the full agreement for exceptions.
- Model findings and risk scores can be wrong. This tool does not provide legal advice.

[MIT](LICENSE) · Rama Krishna Rao Kakumani
