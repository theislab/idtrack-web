// The IDs of an answer that the drawing leaves out, in columns under it: those of a gene whose line says only their
// number, and the genes of a tie without a line. Each is copied by a press, and so are all.
import { useState, type ReactNode } from "react";
import type { ConversionResult } from "../../api/types";
import { databaseIdWords } from "../../lib/databases";
import { symbolOf, countedOf } from "../../lib/answer/words";
import { listedUnder, type Returned } from "../../lib/answer/returned";
import { groupedInteger } from "../../lib/numbers";
import { usePrinting } from "../../lib/printing";
import { GeneId } from "../Identifier";
import { Button } from "../ui";
import { CopyMark } from "./CopyMark";

/** The IDs of a set shown at once. */
const SHOWN = 60;

function Set({
  title,
  ids,
  rows,
}: {
  title: ReactNode;
  /** The IDs a press copies together. */
  ids: readonly string[];
  rows: readonly { key: string; row: ReactNode }[];
}) {
  const [opened, setOpened] = useState(false);
  // A sheet holds every ID: nothing can be pressed on it.
  const all = usePrinting() || opened;
  const shown = all || rows.length <= SHOWN * 1.2 ? rows : rows.slice(0, SHOWN);
  return (
    <section className="answer-set">
      <h2 className="answer-set__title">
        {title}
        <CopyMark text={ids.join("\n")} what={`all ${String(ids.length)}`} />
      </h2>
      <ul className="answer-set__ids">
        {shown.map(({ key, row }) => (
          <li key={key}>{row}</li>
        ))}
      </ul>
      {shown.length < rows.length ? (
        <Button
          onClick={() => {
            setOpened(true);
          }}
        >
          Show all {groupedInteger(rows.length)}
        </Button>
      ) : null}
    </section>
  );
}

export function AnswerSets({
  returned,
  drawn,
  result,
  organism,
  database,
}: {
  returned: readonly Returned[];
  /** Whether the drawing holds a gene. */
  drawn: (gene: string) => boolean;
  result: ConversionResult;
  organism: string;
  /** The target database (null: Ensembl's genes). */
  database: string | null;
}) {
  const { many, left } = listedUnder(returned, drawn);
  const what = databaseIdWords(database ?? "ensembl_gene");
  return (
    <>
      {many.map(({ gene, ids }) => (
        <Set
          key={gene}
          title={`The ${groupedInteger(ids.length)} ${what}s of ${symbolOf(result, gene) ?? gene}`}
          ids={ids}
          rows={ids.map((id) => ({
            key: id,
            row: (
              <>
                <span className="mono">{id}</span>
                <CopyMark text={id} />
              </>
            ),
          }))}
        />
      ))}
      {left.length ? (
        <Set
          title={`The other ${groupedInteger(left.length)} ${countedOf(result)}${left.length === 1 ? "" : "s"} of the tie`}
          ids={left.flatMap(({ gene, ids, none }) => (none ? [] : ids.length ? ids : [gene]))}
          rows={left.map(({ gene, ids: [id], none }) => ({
            key: gene,
            row: none ? (
              <>
                <GeneId id={gene} organism={organism} /> no {what}
              </>
            ) : (
              <>
                {id === undefined ? <GeneId id={gene} organism={organism} /> : <span className="mono">{id}</span>}
                <CopyMark text={id ?? gene} />
              </>
            ),
          }))}
        />
      ) : null}
    </>
  );
}
