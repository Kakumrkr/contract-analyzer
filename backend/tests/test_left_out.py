"""What a quote left out, and the shortened quotes that used to get through."""

import pytest

from app import config
from app.evidence import Evidence
from app.extractor import extract_text
from evaluations import export

SAMPLE = extract_text(export.PDF.read_bytes(), ".pdf")


def test_an_ellipsis_cannot_hide_a_word():
    hit = Evidence(SAMPLE).locate("The cap does … apply to Client’s liability")
    assert hit
    assert [s.text for s in hit.skipped] == ["not"]
    assert hit.turns == ["not"]
    assert hit.lead is None  # the clause number is not part of the sentence


@pytest.mark.parametrize(
    "quote, rest, turns",
    [
        (
            "Either party may terminate immediately",
            "for material breach not cured\nwithin 15 days of notice.",
            ["not"],
        ),
        (
            "All deliverables remain the property of Vendor",
            "until full payment is received.",
            ["until"],
        ),
        (
            "Neither party is liable for delays",
            "caused by events beyond its control,\nincluding adverse market conditions.",
            [],
        ),
    ],
)
def test_a_quote_that_stops_early_shows_the_rest(quote, rest, turns):
    hit = Evidence(SAMPLE).locate(quote)
    assert hit and hit.rest and hit.rest.text == rest
    assert hit.turns == turns


def test_a_hidden_figure_is_flagged():
    hit = Evidence(SAMPLE).locate("Vendor may increase its rates … on 14 days notice.")
    assert hit and hit.skipped[0].text == "by up to 10% per year"
    assert hit.turns == ["up to", "10%"]
    assert hit.rest is None


def test_a_whole_clause_leaves_nothing_out():
    hit = Evidence(SAMPLE).locate("Invoices are payable within 30 days (Net 30).")
    assert hit and not hit.skipped and not hit.lead and not hit.rest and not hit.turns


@pytest.mark.parametrize(
    "text, quote",
    [
        ("A total fee of $240,000 is due.", "A total fee of $240"),
        ("Client pays $1,240,000 in total.", "240,000 in total"),
        ("Fees may rise by 1.5% per year.", "5% per year"),
        ("The balance moved by -5% overall.", "5% overall"),
        ("A non-exclusive licence to Client.", "exclusive licence to Client"),
        ("A non-\nexclusive licence to Client.", "exclusive licence to Client"),
        ("Fees are payable non-refundable.", "Fees are payable non"),
    ],
)
def test_half_a_figure_or_word_is_not_a_quote(text, quote):
    assert Evidence(text).locate(quote) is None


def test_words_hyphenated_over_a_line_still_match():
    text = "A non-\nexclusive licence to Client."
    hit = Evidence(text).locate("a non-exclusive licence")
    assert hit and hit.text == "A non-\nexclusive licence"


def test_a_sentence_carries_over_a_page_break():
    text = "[Page 1]\nThe vendor may\n\n[Page 2]\nnot terminate this agreement."
    hit = Evidence(text).locate("The vendor may")
    assert hit and hit.rest and hit.rest.text.startswith("[Page 2]\nnot")
    assert hit.turns == ["not"]


@pytest.mark.skipif(
    not (config.BACKEND_DIR.parent / "frontend/src").exists(),
    reason="backend checked out on its own",
)
def test_browser_files_are_up_to_date():
    stale = [p.name for p, data in export.files().items() if p.read_bytes() != data]
    assert not stale, "run: python -m evaluations.export"
