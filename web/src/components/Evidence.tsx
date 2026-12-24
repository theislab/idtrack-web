// The marks of an answer's notes, wherever they stand: a warning a small triangle, a fact a dot (shape and words, never
// colour alone), and the bound this server sets where a note names one.
import docs from "../generated/idtrack_docs.json";
import { BOUND_BY_THE_SERVER, type EvidenceTone } from "../lib/evidence";
import { groupedInteger } from "../lib/numbers";
import { useLimits } from "../lib/vocabularyContext";
import { Mono } from "./ui";
import "../styles/evidence.css";

/** A mark's glyph: a warning's triangle, a fact's dot (a shape, never colour alone). */
export function EvidenceGlyph({ tone }: { tone: EvidenceTone }) {
  return tone === "warning" ? (
    <svg
      className="evidence__glyph evidence__glyph--warning"
      viewBox="0 0 10 10"
      width="10"
      height="10"
      aria-hidden="true"
    >
      <path d="M5 0.8 L9.4 9 L0.6 9 Z" />
    </svg>
  ) : (
    <svg
      className="evidence__glyph evidence__glyph--fact"
      viewBox="0 0 10 10"
      width="10"
      height="10"
      aria-hidden="true"
    >
      <circle cx="5" cy="5" r="2.6" />
    </svg>
  );
}

/** For a note whose way on, in IDTrack's sentence, is a larger `budget_states` (`BOUND_BY_THE_SERVER`): the bound
 *  this server sets on every search, and IDTrack's own default, under which the package follows the reading. */
export function BoundHere({ code }: { code: string }) {
  const limits = useLimits();
  if (!BOUND_BY_THE_SERVER.has(code)) return null;
  return (
    <>
      {" "}
      A search on this site ends at{" "}
      {limits ? (
        <>
          <Mono>{groupedInteger(limits.search_states)}</Mono> states
        </>
      ) : (
        "its bound of states"
      )}
      ; the Python package, at its default of <Mono>{groupedInteger(docs.searchBudget.budget)}</Mono>, follows the
      reading.
    </>
  );
}
