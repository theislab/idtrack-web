// Stage a on a real answer, drawn: the typed string at the left; the steps of a match as a ladder of dots joined by a
// hairline, in IDTrack's order (the api's vocabulary, `match_steps`), each tried on names, then on synonyms, before the
// next (IDTrack's documentation, "How an Identifier Is Read"): the steps before the one that matched found nothing
// (hollow), the one the answer names (`match`) found the identifier of the graph (`graph_id`, filled, the thread turning
// out of the ladder to it), the later ones were not needed; the prefixes that applied before it; at the right, the
// release it was read at, whether that release was given or inferred, the databases that attach it there and its
// entry genes. Each step's state is said in words beside it (no mark to key); what each step compares is the act's
// terms.
import type { ConversionResult } from "../../api/types";
import { databaseLabel } from "../../lib/databases";
import { matchParts, spaced } from "../../lib/vocabulary";
import { useVocabulary } from "../../lib/vocabularyContext";
import { readAtText } from "../../lib/method/play";
import { Mono } from "../ui";
import { Defined } from "./Defined";

export function ReadFigure({ result }: { result: ConversionResult }) {
  const vocabulary = useVocabulary();
  const parts = result.match ? matchParts(vocabulary, result.match) : [];
  const step = parts.find((p) => p.role === "step")?.code ?? null;
  const prefixes = parts.filter((p) => p.role === "prefix");
  const steps = [...vocabulary.matchSteps.entries()];
  const at = steps.findIndex(([code]) => code === step);
  const entries = [...new Set(result.candidates.map((c) => c.entry_gene))];
  return (
    <div className="read-fig">
      <div className="read-fig__in">
        <span className="read-fig__label">Typed</span>
        <q className="read-fig__typed mono">{result.query_id}</q>
        {prefixes.length ? (
          <ul className="read-fig__prefixes" aria-label="Prefixes of the match that applied">
            {prefixes.map((p) => (
              <li key={p.code}>
                <Defined code={p.code} meaning={p.meaning} />
              </li>
            ))}
          </ul>
        ) : null}
      </div>
      <div className="read-fig__ladder">
        <p className="read-fig__label">Steps of a match, in the order IDTrack tries them (their meanings: Its terms)</p>
        <ol className="read-fig__steps" aria-label="The steps of a match, in the order IDTrack tries them">
          {steps.map(([code], i) => {
            const state = at < 0 ? "unknown" : i < at ? "missed" : i === at ? "matched" : "unneeded";
            return (
              <li key={code} className={`read-fig__step read-fig__step--${state}`}>
                <span className="read-fig__code mono">{spaced(code)}</span>
                <span className="read-fig__state">
                  {state === "matched" ? (
                    <>
                      matched <Mono strong>{result.graph_id ?? "—"}</Mono>
                    </>
                  ) : state === "missed" ? (
                    "found nothing"
                  ) : state === "unneeded" ? (
                    "not needed"
                  ) : (
                    ""
                  )}
                </span>
              </li>
            );
          })}
        </ol>
      </div>
      <dl className="read-fig__out">
        <div>
          <dt>Read at release</dt>
          <dd>
            <Mono strong>{readAtText(result)}</Mono>{" "}
            <span className="muted">
              {result.read_at_given === null
                ? "(the default reading: none given)"
                : result.read_at_fallback
                  ? "(not where given)"
                  : "(as given)"}
            </span>
          </dd>
        </div>
        {result.from_databases.length ? (
          <div>
            <dt>Attached there by</dt>
            <dd>{result.from_databases.map(databaseLabel).join(", ")}</dd>
          </div>
        ) : null}
        {entries.length ? (
          <div>
            <dt>{entries.length === 1 ? "Entry gene" : "Entry genes"}</dt>
            <dd>
              {entries.map((g, i) => (
                <span key={g}>
                  <Mono>{g}</Mono>
                  {i < entries.length - 1 ? ", " : ""}
                </span>
              ))}
            </dd>
          </div>
        ) : null}
      </dl>
    </div>
  );
}
