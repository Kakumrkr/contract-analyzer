import { useEffect, useState } from "react";
import { api, message, type Report } from "./api";

export default function Evaluation() {
  const [report, setReport] = useState<Report>();
  const [error, setError] = useState("");
  useEffect(() => {
    api
      .get<Report>("/evaluation")
      .then((r) => setReport(r.data))
      .catch((e) => setError(message(e)));
  }, []);
  return (
    <section className="refused" aria-labelledby="refused">
      <h2 id="refused">Quotes it refuses</h2>
      <p className="lede">
        {report?.cases ?? "Several"} invented clauses, each with a fair quote
        and one that was tampered with. The checker ran on all of them when this
        page opened.
        {report && (
          <>
            {" "}
            It found {report.counts.source_matches} of {report.cases} fair
            quotes and refused {report.counts.rejected_edits} of {report.cases}{" "}
            bad ones.
          </>
        )}
      </p>
      {error && <p role="alert">{error}</p>}
      {report && (
        <table>
          <thead>
            <tr>
              <th scope="col">The clause</th>
              <th scope="col">Tampered quote</th>
              <th scope="col">Result</th>
            </tr>
          </thead>
          <tbody>
            {report.details.map((c) => (
              <tr key={c.kind}>
                <td>{c.clause}</td>
                <td>{c.negative}</td>
                <td>{c.rejected ? "Refused" : "Got through"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <p className="limit">
        This tests whether words are on the page. It can’t tell whether
        somebody’s reading of them is right, and neither can Crease.
      </p>
    </section>
  );
}
