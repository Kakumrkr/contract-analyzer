import { useState } from "react";
import { api, message } from "./api";
type Check = {
  kind: string;
  positive: string;
  negative: string;
  page: number | null;
  rejected: boolean;
  clause: string;
};
type Report = {
  cases: number;
  counts: {
    source_matches: number;
    rejected_edits: number;
    correct_pages: number;
  };
  details: Check[];
};
export default function Evaluation() {
  const [report, setReport] = useState<Report>();
  const [error, setError] = useState("");
  async function evaluate() {
    setError("");
    try {
      setReport((await api.get<Report>("/evaluation")).data);
    } catch (e) {
      setError(message(e));
    }
  }
  return (
    <details className="box lab">
      <summary>How citation matching works</summary>
      <p>
        Test the matcher against eight synthetic clauses. Each has a faithful
        quote on page two and a deliberately changed version. This checks text
        and page location only. It cannot establish whether an interpretation is
        correct.
      </p>
      <button className="mode" onClick={evaluate}>
        Run citation checks
      </button>
      {error && <p role="alert">{error}</p>}
      {report && (
        <>
          <div className="row" role="status">
            <p>
              {report.counts.source_matches}/{report.cases} quotes located
            </p>
            <p>
              {report.counts.rejected_edits}/{report.cases} edits rejected
            </p>
            <p>
              {report.counts.correct_pages}/{report.cases} pages correct
            </p>
          </div>
          {report.details.map((c) => (
            <details key={c.kind}>
              <summary>
                {c.kind} ·{" "}
                {c.page === 2 && c.rejected ? "Passed" : "Review needed"}
              </summary>
              <p>{c.clause}</p>
              <small>
                Expected match · {c.page ? "Page " + c.page : "Missing"}
              </small>
              {c.positive}
              <small>
                Edited quote · {c.rejected ? "Rejected" : "Accepted"}
              </small>
              {c.negative}
            </details>
          ))}
        </>
      )}
    </details>
  );
}
