"""Curated answers for the bundled synthetic agreement. No provider calls."""

import re

from app.llm import SCHEMA_FIELDS, build_review


def review(text):
    clauses = dict(re.findall(r"(?ms)^(\d\.\d) (.*?)(?=\n(?:\d|\[)|\Z)", text))
    quotes = [
        "MASTER SERVICES AGREEMENT",
        'Acme Corp ("Client")\nand Northwind Software Ltd ("Vendor")',
        clauses["7.1"],
        clauses["1.1"],
        clauses["1.1"],
        clauses["2.1"],
        clauses["2.2"],
        clauses["1.2"],
        clauses["5.1"],
    ]
    values = [
        "Master services agreement",
        "Acme Corp & Northwind Software",
        "Delaware, USA",
        "Jan 1, 2025",
        "Dec 31, 2025",
        "$240,000",
        "Net 30 · monthly",
        "12 months",
        "30 days’ written notice",
    ]
    findings = [
        (
            "4.2",
            5,
            "IP claims fall outside the cap",
            "Acme’s exposure for IP infringement is excluded from the liability limit. Check whether insurance covers this exception.",
        ),
        (
            "1.2",
            4,
            "Automatic renewal",
            "Either party must give written notice at least 30 days before the term ends to avoid another year.",
        ),
        (
            "3.2",
            4,
            "Late invoices end the licence",
            "An invoice more than 14 days overdue ends the interim licence. Confirm the scope of work affected.",
        ),
        (
            "2.3",
            3,
            "Rates can rise on short notice",
            "Northwind may raise rates by up to 10% per year with 14 days’ notice.",
        ),
        (
            "3.1",
            3,
            "Ownership depends on payment",
            "Northwind retains the deliverables until it receives full payment.",
        ),
    ]
    return build_review(
        text,
        [
            {
                "schema": dict(zip(SCHEMA_FIELDS, values)),
                "evidence": dict(zip(SCHEMA_FIELDS, quotes)),
                "summary": "Acme hires Northwind for a one-year engagement worth $240,000. Fees are billed monthly and the agreement renews automatically unless either party gives notice.",
                "summary_quote": clauses["2.1"],
                "risks": [
                    dict(title=t, description=d, score=s, quote=clauses[k])
                    for k, s, t, d in findings
                ],
            }
        ],
        len(text),
    )


def answer(analysis, question):
    for term, i in [
        ("liability|claims", 0),
        ("renew", 1),
        ("late|licence|license|overdue", 2),
        ("price|rate|increase", 3),
        (r"\bown|deliverable", 4),
    ]:
        if re.search(term, question, re.I):
            risk = analysis["risks"][i]
            return dict(
                answer=risk["description"],
                sources=[risk["source"]],
                off_topic=False,
                unverified=False,
                partial=False,
                tokens=0,
            )
    return dict(
        answer="The sample covers liability, renewal, late invoices, rates and ownership. Try one of those topics.",
        sources=[],
        off_topic=True,
        unverified=False,
        partial=False,
        tokens=0,
    )
