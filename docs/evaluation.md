# What is tested, and what isn't

## The quote checks

Run `python -m evaluations.run` from `backend`, or scroll to **Quotes it refuses** on the page. Both use [eleven invented clauses](../backend/evaluations/cases.json).

Each case puts a clause on page two and tries a fair quote and a tampered one.

| Check | Result |
| --- | ---: |
| Fair quotes found | 11 of 11 |
| Tampered quotes refused | 11 of 11 |
| Right page | 11 of 11 |

The command fails if any of these drop. The cases are small and were written alongside the matcher. They catch regressions. They say nothing about how well a model reads a contract.

## The model, if you pay for it

`python -m evaluations.run --live` sends the same clauses to the model you configured. It makes 33 requests before retries and costs money. CI never runs it. It reports time, tokens and four simple counts:

- Does the governing law field name the right place?
- Does the answer contain the expected word or number?
- Does at least one quote start on page two?
- Does the model decline a question about the weather?

A wrong answer can still contain the right word, so read these as smoke tests. No result is published here, because I don't have one worth publishing. A real benchmark needs contracts the prompts have never seen and a lawyer to mark them.

## The test suites

- [Python](../backend/tests) uses real PDF and Word parsing with a fake model client. It covers broken model output, missing quotes, long contracts, sessions, expiry, failed jobs and deletion. Hypothesis generates odd Unicode for the position tests. CI requires 90% statement coverage.
- [TypeScript](../frontend/src) checks that the browser matcher gives the same answers as Python, and that highlights land on the right characters.
- [Playwright](../frontend/e2e/workspace.spec.ts) runs twice: against the full app with no key, and against the public page. It checks accessibility with axe and looks for sideways scrolling at 320, 390 and 768 pixels. One test replaces the API's replies so it can watch a review finish without paying for one.

The model itself is never called in tests. The default is `gpt-6-luna`, which OpenAI names as the replacement for `gpt-4o-mini` when that shuts down on 14 January 2027.
