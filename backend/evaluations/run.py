"""Small, reviewable regression set. Paid model calls require --live."""

import argparse
import json
import re
from pathlib import Path
from statistics import mean
from time import perf_counter

from app import config
from app.evidence import Evidence
from app.llm import PROMPT_VERSION, analyse_contract, answer_question

CASES = json.loads(Path(__file__).with_name("cases.json").read_text(encoding="utf-8"))


def evaluate(live=False):
    totals = {"source_matches": 0, "rejected_edits": 0, "correct_pages": 0}
    timings = []
    details = []
    for case in CASES:
        clause = case["clause"]
        text = f"[Page 1]\n{case['kind']} agreement. This agreement is governed by the laws of {case['law']}.\n[Page 2]\n{clause}"
        start = perf_counter()
        index = Evidence(text)
        hit = index.locate(case["positive"])
        totals["source_matches"] += int(hit is not None)
        totals["correct_pages"] += int(hit is not None and hit.page == 2)
        rejected = index.locate(case["negative"]) is None
        totals["rejected_edits"] += int(rejected)
        details.append(
            {
                "kind": case["kind"],
                "clause": clause,
                "positive": case["positive"],
                "negative": case["negative"],
                "page": hit.page if hit else None,
                "rejected": rejected,
            }
        )
        if live:
            review = analyse_contract(text)
            answer = answer_question(text, case["question"], [])
            unrelated = answer_question(text, "What was yesterday's weather?", [])
            metrics = {
                "law_name_present": case["law"].lower()
                in (review["schema"]["governing_law"] or "").lower(),
                "answer_pattern_present": bool(
                    re.search(case["pattern"], answer["answer"], re.I)
                ),
                "answer_cites_page_two": any(s["page"] == 2 for s in answer["sources"]),
                "unrelated_declined": unrelated["off_topic"],
                "total_tokens": review["tokens"]
                + answer["tokens"]
                + unrelated["tokens"],
            }
            for name, score in metrics.items():
                totals[name] = totals.get(name, 0) + int(score)
        timings.append(perf_counter() - start)
    return {
        "cases": len(CASES),
        "details": details,
        "model": config.OPENAI_MODEL if live else None,
        "prompt": PROMPT_VERSION if live else None,
        "counts": totals,
        "mean_case_ms": round(1000 * mean(timings), 3),
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument(
        "--live",
        action="store_true",
        help="Send the synthetic cases to OpenAI (24 billable requests before retries)",
    )
    result = evaluate(parser.parse_args().live)
    result.pop("details")
    print(json.dumps(result, indent=2))
    if any(
        result["counts"][key] != len(CASES)
        for key in ("source_matches", "correct_pages", "rejected_edits")
    ):
        raise SystemExit(1)
