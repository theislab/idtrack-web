// The Evidence tab's last line: the answer's evidence checked again by IDTrack (lib/evidenceCheck.ts), asked when the
// tab is opened. Quiet when everything is found again; IDTrack's sentences, as written, where something is not.
import { api } from "../api/client";
import { evidenceCheckLine, evidenceCheckQuery, type AskedQuery } from "../lib/evidenceCheck";
import { docsPage } from "../lib/links";
import { useRequest } from "../lib/useRequest";
import { EvidenceGlyph } from "./Evidence";

const VERIFY_DOCS = docsPage("reference/api.html#idtrack.api.API.verify_evidence");

export function EvidenceCheck({ organism, query, rows }: { organism: string; query: AskedQuery; rows: number }) {
  const asked = evidenceCheckQuery(query, rows);
  const check = useRequest(asked === null ? null : `${organism}|evidence-check|${JSON.stringify(asked)}`, (signal) =>
    api.evidenceCheck(organism, asked ?? { identifier: "" }, { signal }),
  );
  if (asked === null) return null;
  const how = (
    <a href={VERIFY_DOCS} target="_blank" rel="noreferrer">
      how
    </a>
  );
  if (check.state === "failed")
    return <p className="evidence-check">The evidence could not be checked again just now.</p>;
  if (check.state !== "done")
    return (
      <p className="evidence-check" aria-busy="true">
        Checking the evidence again…
      </p>
    );
  const line = evidenceCheckLine(check.answer.data);
  if (line.found)
    return (
      <p className="evidence-check">
        Checked again by IDTrack ({how}): {line.rows} found again in the graph&rsquo;s stored tables, and the answer
        decided again from them.
      </p>
    );
  return (
    <div className="evidence-check evidence-check--problems">
      <p>
        <EvidenceGlyph tone="warning" /> Checked again by IDTrack ({how}): not everything was found again.
      </p>
      <ul>
        {line.problems.map((problem) => (
          <li key={problem}>{problem}</li>
        ))}
      </ul>
    </div>
  );
}
