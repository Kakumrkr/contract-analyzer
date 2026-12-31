# Crease

**Every word of the quote is in the contract. The contract says the opposite.**

Crease reads a contract, points at the clauses that could hurt you, and checks every quote it shows you. When a quote skipped something, it opens the gap and shows you the words that were folded away.

### [Try it in your browser](https://kakumrkr.github.io/contract-analyzer/)

[![A sentence from a contract reads "The cap does apply to Client's liability". The sheet is pulled open and the word "not" appears in the fold.](docs/crease.gif)](https://kakumrkr.github.io/contract-analyzer/)

## Why

Reading a contract properly takes a long time, and the clauses that matter most are usually buried halfway down page three. A model can read the whole thing in seconds. The question is whether you can trust what it tells you.

The usual answer is to make it quote the text, then look the quote up. The first version of this project did that. It isn't enough. Every quote below is real, and every one gives you the wrong idea:

| The quote | What it left out |
| --- | --- |
| "The cap does … apply to Client's liability" | **not** |
| "Either party may terminate immediately" | for material breach **not** cured within 15 days of notice |
| "Vendor may increase its rates … on 14 days notice" | by **up to 10%** per year |
| "All deliverables remain the property of Vendor" | **until** full payment is received |

All four come from [the three-page sample agreement](backend/examples/service_agreement.pdf). [The demo](https://kakumrkr.github.io/contract-analyzer/) has two more, and lets you fold the clauses yourself.

## What it does

![A finding about rate rises. The clause is highlighted in yellow, with the skipped words "by up to 10% per year" in pink.](docs/review.png)

Yellow is what was quoted. Pink is what was left out.

- **Finds the risky clauses** in a PDF or Word file, scores them from 1 to 5, and says who each one hurts.
- **Checks any quote you paste in,** from an email, a colleague or a chatbot. No model needed.
- **Answers questions** with the passage behind each answer. If nothing in the contract backs the answer, it says so.
- **Pulls out the terms:** parties, dates, value, payment, renewal, termination, governing law.
- **Compares two versions** word by word, and lists every deadline with a plain text search that doesn't depend on the model.

## Quotes it refuses

| The contract says | The quote says | |
| --- | --- | --- |
| a total fee of $240,000 | a total fee of $240 | Refused |
| a non-exclusive licence | exclusive licence | Refused |
| interest at 1.5% per month | interest … 5% per month | Refused |
| Rent is due … each calendar month | each calendar month … Rent is due | Refused |

The first three used to get through. A figure or a hyphenated word can no longer be cut in half. There are [eleven of these](backend/evaluations/cases.json), and the page runs all of them in front of you.

## Run it

With Docker:

```sh
docker compose up --build
```

Open [localhost:8080](http://localhost:8080). Everything except the model review works without a key. To review your own files, set `OPENAI_API_KEY` before you start it. That sends the text of the contract to OpenAI and costs money, so read [what is stored and sent](SECURITY.md) first.

<details>
<summary>Without Docker (Python 3.12, Node 22.13 or newer)</summary>

```sh
cd backend
python -m venv venv
source venv/bin/activate          # Windows: .\venv\Scripts\Activate.ps1
python -m pip install -r requirements-dev.txt
python -m uvicorn app.main:app --reload
```

In a second terminal:

```sh
cd frontend
npm ci
npm run dev
```

Open [localhost:5173](http://localhost:5173). For the model review, copy `backend/.env.example` to `backend/.env` and add your key. Use the same hostname for the page and the API, or the session cookie won't travel.

</details>

## How it is built

```mermaid
flowchart LR
    A[PDF or Word file] --> B[Text with page positions]
    B --> C[Model proposes risks, terms and quotes]
    C --> D[Matcher finds each quote]
    B --> D
    D --> E[Page, position and words left out]
    E --> F[Reader highlights the passage]
```

- **The model never supplies a page number.** It gives a quote. [evidence.py](backend/app/evidence.py) finds it, works out the page, and returns the skipped words and the rest of the sentence.
- **One set of rules, two languages.** The browser has [its own copy of the matcher](frontend/src/matcher.ts), so checking a pasted quote needs no server. Python records its answers to 320 generated quotes, and the TypeScript tests have to match all of them.
- **The demo is the real app.** The same React code runs on GitHub Pages with [a small stand-in for the API](frontend/src/demo/server.ts). A PDF you open there stays in the tab.
- **Contract text is data.** It goes to the model inside tags it can't close early, and the output is cleaned and checked before anything is saved.
- **Reviews are private to a browser session** and deleted after 24 hours. A slow job can't bring back a document you deleted.

React, TypeScript, FastAPI, SQLAlchemy, PostgreSQL or SQLite, pdf.js. More in [how it works](docs/architecture.md) and [what is tested](docs/evaluation.md).

## Tests

```sh
cd backend && python -m pytest          # API, extraction, matcher
cd frontend && npm test                 # matcher parity, text positions
npm run e2e                             # the full app in a real browser
npm run e2e:demo                        # the public page
```

None of them need a key or call a model. The browser tests also check accessibility, dark mode and screens down to 320 pixels wide. On Linux and macOS, run `npx playwright install chromium` once first.

## Where it stops

- It can tell you the words are there and what was skipped. It can't tell you what they mean. The sample shows why that matters: clause 1.2 renews the deal for a year, and clause 5.1 still lets either side leave on 30 days' notice. Quote either one perfectly and you have half the story.
- "Words that change the meaning" is a fixed list: *not*, *unless*, *until*, *up to* and so on. It will miss some.
- Scanned pages have no text to check. Very long contracts are cut off, and the page says so when that happens.
- I haven't measured how good the model's legal reading is. This is not legal advice.

---

Built by Rama Krishna Rao Kakumani. [LinkedIn](https://www.linkedin.com/in/rama-kakumani) · [Portfolio](https://rama-kakum.vercel.app) · [MIT](LICENSE)
