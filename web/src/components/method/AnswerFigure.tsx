// Stage e on a real answer, up close: the last steps of the path at the target release, as a table: each best answer,
// an id of the database asked, with the Ensembl gene it is attached to and the forms it is attached through (the gene
// itself, its transcript, its translation), read from the api's `final` steps of each best candidate (`final_path`);
// then the result's status in IDTrack's word and what it means. A cut is stated: the first rows, every one in the answer
// itself, one link away. The drawing of the answer is the stage's; this act's close-up draws no marks of its own.
import type { ConversionResult } from "../../api/types";
import { databaseLabel } from "../../lib/databases";
import { readAtText } from "../../lib/method/play";
import { useVocabulary } from "../../lib/vocabularyContext";
import { Link, Mono, Prose, StatusBadge, TableFrame } from "../ui";

/** How many answers the table holds; the rest are the answer's, one link away. */
const SHOWN = 12;

/** Each best answer: its id, its gene, and the Ensembl forms between them (the `final` steps' sources). */
function answersOf(result: ConversionResult): { target: string; gene: string; through: string[] }[] {
  const steps = result.path?.steps ?? [];
  return result.candidates
    .filter((c) => c.best)
    .map((c) => ({
      target: c.target,
      gene: c.gene,
      through: c.final_path
        .map((i) => steps[i])
        .flatMap((s) => (s?.kind === "final" && s.source !== null && s.source !== c.gene ? [s.source] : [])),
    }));
}

export function AnswerFigure({ result, href }: { result: ConversionResult; href: string | null }) {
  const vocabulary = useVocabulary();
  const db = databaseLabel(result.final_database ?? "ensembl_gene");
  const answers = answersOf(result);
  const shown = answers.slice(0, SHOWN);
  const meaning = vocabulary.statuses.get(result.status)?.meaning;
  return (
    <div className="answer-fig">
      <p className="answer-fig__lead">
        <Mono>{result.query_id}</Mono>, read at release <Mono>{readAtText(result)}</Mono>, answered at{" "}
        <Mono>{result.to_release}</Mono> in {db}
        {shown.length < answers.length ? (
          <>
            : the first {shown.length} of {answers.length} best answers
            {href ? (
              <>
                {" "}
                (every one: <Link to={href}>open this answer</Link>)
              </>
            ) : null}
          </>
        ) : null}
        .
      </p>
      <TableFrame label="The best answers and the gene each is attached to">
        <table className="table">
          <thead>
            <tr>
              <th scope="col">Answer</th>
              <th scope="col">Its gene</th>
              <th scope="col">Through</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((a) => (
              <tr key={`${a.gene}-${a.target}`}>
                <td>
                  <Mono>{a.target}</Mono>
                </td>
                <td>
                  <Mono>{a.gene}</Mono>
                </td>
                <td>
                  {a.through.length ? (
                    a.through.map((id, i) => (
                      <span key={id}>
                        {i ? ", " : ""}
                        <Mono>{id}</Mono>
                      </span>
                    ))
                  ) : (
                    <span className="muted">the gene itself</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </TableFrame>
      <p className="answer-fig__status">
        <span className="label">Status</span> <StatusBadge status={result.status} said />
        {meaning ? (
          <>
            : <Prose text={meaning} />
          </>
        ) : null}
      </p>
    </div>
  );
}
