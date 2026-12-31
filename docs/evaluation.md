# Evaluation protocol

## Reproduce the offline checks

From `backend` with the development dependencies installed, run `python -m evaluations.run`. The library also exposes **How citation matching works** with expandable examples. Both use the same [runner](../backend/evaluations/run.py) and [eight synthetic cases](../backend/evaluations/cases.json).

Each case places a governing-law statement on page one and a target clause on page two. The runner tries a faithful quote and an edited version. It exits unsuccessfully if any of the three checks regresses.

| Check | Observed on Python 3.12, Windows | Failure condition |
| --- | ---: | --- |
| Faithful quotes located | 8 / 8 | Expected passage missing |
| Edited quotes rejected | 8 / 8 | Changed or reordered wording accepted |
| Correct opening page | 8 / 8 | Missing or wrong page |

The fixtures cover employment, confidentiality, lease, freelance, licensing, vendor, consulting and services clauses. They are deliberately small regression examples. The same cases guided development, so these scores should never be presented as real-world model accuracy.

The runner reports elapsed milliseconds per case. Offline timing includes index construction and two lookups on short strings. It excludes file extraction, network time and the user interface.

## Optional provider evaluation

With a configured key, `python -m evaluations.run --live` sends synthetic text to the selected model. This costs money and makes 24 requests before retries. CI never enables it. The command outputs the model, prompt version, mean wall time per three-call case, total reported tokens, and counts for four simple checks.

- Does the governing law field include the expected jurisdiction?
- Does the answer contain the expected word or numeric pattern?
- Did at least one located answer quote begin on page two?
- Did the model decline a weather question?

Pattern matches can reward wrong answers. These checks cannot measure legal correctness, risk severity, unsupported reasoning or resistance to instructions embedded in a contract. No provider benchmark is claimed here. Use a separately annotated, held-out collection and human review before drawing broader conclusions.

## Test boundaries

The [API suite](../backend/tests) uses a fake model client and real document parsers. It exercises malformed output, missing evidence, multi-part analysis, session isolation, cleanup, job failure and deletion. Hypothesis generates Unicode prefixes for offset tests. The coverage gate measures Python statements under `app`.

[Vitest](../frontend/src/spans.test.ts) checks page mapping and numeric rules. [Playwright](../frontend/e2e/workspace.spec.ts) runs the local API with an empty key, checks the sample through the browser, scans the risk view with axe, and tests mobile layout. The job transition test substitutes API responses for analysis so it can verify polling and print layout without billing a model.
