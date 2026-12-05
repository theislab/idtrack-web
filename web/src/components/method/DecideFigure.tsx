// The Decide act on a real answer: how many candidates reached the target release, what IDTrack names as having
// decided the answer and how many independent origins agree, then the kinds of statement in IDTrack's order as the
// Convert page's Decision tab shows them (`StatementTable`, one table for both), and, where it differs from the answer,
// what Ensembl's record alone gives (`record_answer`, kept beside every answer so that one that departs from the record
// never does so silently). Every code by its title; every value the api's.
import type { ConversionResult } from "../../api/types";
import { groupedInteger } from "../../lib/numbers";
import { titleOf } from "../../lib/vocabulary";
import { useVocabulary } from "../../lib/vocabularyContext";
import { StatementTable } from "../ResultDecision";
import { Mono } from "../ui";

export function DecideFigure({ result }: { result: ConversionResult }) {
  const v = useVocabulary();
  const answer = new Set(result.answer_genes);
  const record = result.record_answer;
  const departs =
    record !== null && answer.size > 0 && (record.length !== answer.size || record.some((g) => !answer.has(g)));
  return (
    <div className="decide-fig">
      <p className="decide-fig__reached">
        <Mono>{groupedInteger(result.candidates.length)}</Mono>{" "}
        {result.candidates.length === 1 ? "candidate reached" : "candidates reached"} the target release
        {result.decided_by ? (
          <>
            ; decided by {titleOf(v, "decidedBy", result.decided_by)}
            {result.agreement ? <>, {titleOf(v, "agreements", result.agreement)}</> : null}
          </>
        ) : null}
        .
      </p>
      <StatementTable result={result} />
      {departs ? (
        <p className="decide-fig__record">
          {record.length ? (
            <>
              Ensembl&apos;s record alone gives{" "}
              {record.map((g, i) => (
                <span key={g}>
                  {i ? ", " : ""}
                  <Mono>{g}</Mono>
                </span>
              ))}
              .
            </>
          ) : (
            <>Ensembl&apos;s record alone names no gene at the target release.</>
          )}
        </p>
      ) : null}
    </div>
  );
}
