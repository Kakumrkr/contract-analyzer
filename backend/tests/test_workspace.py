import pytest
from fastapi.testclient import TestClient
from hypothesis import given
from hypothesis import strategies as st

from app import config, store
from app.evidence import Evidence
from app.llm import analyse_contract
from app.main import app
from tests.conftest import docx_bytes, upload


def sample(client):
    return "/documents/" + client.post("/documents/sample").json()["doc_id"]


def test_sample_works_without_network(client, fake_llm):
    url = sample(client)
    doc = client.get(url).json()
    assert len(doc["analysis"]["evidence"]) == 9
    for risk in doc["analysis"]["risks"]:
        s = risk["source"]
        assert doc["text"][s["start"] : s["end"]] == s["text"]
    assert client.get(url + "/pdf").content.startswith(b"%PDF")
    result = client.post(
        "/chat/", json={"doc_id": doc["id"], "question": "Can rates change?"}
    ).json()
    assert result["sources"][0]["page"] == 1
    assert len(client.get(url).json()["history"]) == 2
    assert not fake_llm.calls


def test_private_and_deletable(client):
    url = sample(client)
    other = TestClient(app)
    assert other.get("/documents/").json() == []
    assert other.get(url).status_code == other.get(url + "/pdf").status_code == 404
    assert other.post("/analysis/" + url.split("/")[-1]).status_code == 404
    other.delete(url)
    assert client.get(url).status_code == 200
    assert client.delete(url).status_code == 204
    assert client.get(url).status_code == 404


def test_expiry(client, monkeypatch):
    monkeypatch.setattr(config, "TTL_SECONDS", -1)
    url = sample(client)
    assert client.get(url).status_code == 404
    store.purge()
    with store.engine().connect() as c:
        assert not c.execute(store.docs.select()).first()


def test_background_job(client, pdf_doc, fake_llm):
    fake_llm.replies.append(
        {
            "summary": "Review",
            "risks": [{"title": "Review", "quote": "Invented source"}],
        }
    )
    assert (
        client.post("/analysis/" + pdf_doc + "?defer=true").json()["status"]
        == "working"
    )
    doc = client.get("/documents/" + pdf_doc).json()
    assert doc["analysis"]["risks"][0]["source"] is None
    assert doc["status"] == "ready"


def test_docx_has_no_pdf(client):
    key = upload(client, docx_bytes(), "test.docx").json()["doc_id"]
    assert client.get("/documents/" + key + "/pdf").status_code == 404


def test_multipart_analysis(fake_llm, monkeypatch):
    monkeypatch.setattr(config, "MAX_CONTEXT_CHARS", 30)
    fake_llm.replies.extend(
        [
            {"summary": "First"},
            {
                "schema": {"renewal": "Annual"},
                "evidence": {"renewal": "Renews every year."},
            },
        ]
    )
    result = analyse_contract("Agreed on January first.\nRenews every year.")
    assert result["sections"] == 2
    assert result["evidence"]["renewal"]["start"] == 25
    assert not result["truncated"]


@pytest.mark.parametrize(
    "quote",
    [
        "with notice ... Vendor may",
        "Vendor may ... not ... with notice",
        "Vendor may ... with notice ...",
        "Vendor may ... with notice ... 5%",
    ],
)
def test_reject_bad_gaps(quote):
    assert Evidence("Vendor may end with notice.").locate(quote) is None


@given(st.text(alphabet="abcdef 123😀", max_size=80))
def test_unicode_offsets(prefix):
    text = prefix + "\n[Page 2]\nThe vendor may\n[Page 4]\nnot terminate."
    hit = Evidence(text).locate("the vendor may ... terminate.")
    assert hit and hit.page == 2 and hit.end_page == 4
    assert "not" in text[hit.start : hit.end] == hit.text


def test_origin_and_headers(client):
    assert (
        client.post(
            "/documents/sample", headers={"origin": "https://example.org"}
        ).status_code
        == 403
    )
    r = client.get("/ready")
    assert r.headers["cache-control"] == "no-store" and r.headers["x-request-id"]
    assert "HttpOnly" in r.headers["set-cookie"]


def test_public_evaluation_is_offline(client, fake_llm):
    r = client.get("/evaluation").json()
    assert r["cases"] == 8 and len(r["details"]) == 8
    assert r["model"] is None and all(v == 8 for v in r["counts"].values())
    assert not fake_llm.calls


def test_retry_after_failure(client, pdf_doc, fake_llm):
    fake_llm.replies.extend(["broken", {"summary": "Recovered"}])
    url = "/analysis/" + pdf_doc + "?defer=true"
    client.post(url)
    status = client.get("/documents/" + pdf_doc + "/status").json()
    assert status["status"] == "failed" and "text" not in status
    client.post(url)
    assert client.get("/documents/" + pdf_doc + "/status").json()["status"] == "ready"


def test_evidence_is_scoped_to_analyzed_part(fake_llm, monkeypatch):
    monkeypatch.setattr(config, "MAX_CONTEXT_CHARS", 30)
    fake_llm.replies.extend(
        [
            {"risks": [{"title": "Missing", "quote": "Renews every year."}]},
            {"summary": "Renewal"},
        ]
    )
    r = analyse_contract("Agreed on January first.\nRenews every year.")
    assert r["risks"][0]["source"] is None


def test_no_write_after_delete(client, fake_llm, pdf_doc, monkeypatch):
    from app.routers import analysis

    def deleting(text):
        store.remove(pdf_doc)
        return {"summary": "Too late"}

    monkeypatch.setattr(analysis, "analyse_contract", deleting)
    assert client.post("/analysis/" + pdf_doc).status_code == 404
    assert client.get("/documents/").json() == []


def test_rate_limit(monkeypatch, client):
    import app.main as main

    monkeypatch.setattr(main, "hits", {})
    monkeypatch.setattr(config, "RATE_LIMIT", 1)
    assert client.post("/documents/sample").status_code == 200
    assert client.post("/documents/sample").status_code == 429


def test_numeric_suffix_cannot_change_rate():
    assert (
        Evidence("Vendor may increase rates by 15% per year.").locate(
            "Vendor may ... 5% per year"
        )
        is None
    )


def test_offline_model_scoring_path(fake_llm):
    from evaluations.run import CASES, evaluate

    for case in CASES:
        fake_llm.replies.extend(
            [
                {"schema": {"governing_law": case["law"]}},
                {"answer": case["clause"], "sources": [{"text": case["clause"]}]},
                {"off_topic": True},
            ]
        )
    scores = evaluate(live=True)["counts"]
    assert len(fake_llm.calls) == 3 * len(CASES)
    assert scores["unrelated_declined"] == scores["answer_cites_page_two"] == len(CASES)
