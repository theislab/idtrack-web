// An answer's evidence checked again (`GET …/convert/evidence-check`, IDTrack's `API.verify_evidence`): the Evidence
// tab's last line. IDTrack finds every row of evidence again in the graph's stored tables by the look-ups of its kind
// and decides the answer again from the rows; the line says how many rows were found again, or lists IDTrack's
// sentences of what was not, as it writes them. An answer without rows of evidence has nothing to check.
import type { EvidenceCheckQuery, EvidenceCheckResponse } from "../api/types";
import { groupedInteger } from "./numbers";

/** A conversion's query as the Convert page asked it. */
export type AskedQuery = Readonly<Record<string, string | number | boolean | null>>;

/** The check's request for a conversion: convert's arguments without the path (`explain`), which no check reads;
 *  null where the answer holds no row of evidence (or the query names no identifier). */
export function evidenceCheckQuery(query: AskedQuery, rows: number): EvidenceCheckQuery | null {
  if (!rows || typeof query["identifier"] !== "string") return null;
  return Object.fromEntries(Object.entries(query).filter(([key]) => key !== "explain")) as EvidenceCheckQuery;
}

/** The line of a check: every row found again, or IDTrack's sentences of what was not. */
export function evidenceCheckLine(check: Pick<EvidenceCheckResponse, "rows" | "problems">): {
  found: boolean;
  /** The rows found again, in words: "its one row of evidence was", "all 12 of its rows of evidence were". */
  rows: string;
  problems: readonly string[];
} {
  const rows =
    check.rows === 1 ? "its one row of evidence was" : `all ${groupedInteger(check.rows)} of its rows of evidence were`;
  return { found: !check.problems.length, rows, problems: check.problems };
}
