// An answer at the end of its gene's line (AnswerPlate.tsx): the ID, copied by a press, and under it the gene's symbol,
// or for an ID of another database the gene it is of. Genes too many for words say both on one line.
import { Fragment, type ReactNode } from "react";
import type { ConversionResult } from "../../api/types";
import { databaseIdWords } from "../../lib/databases";
import { givenAtEnd, type Returned } from "../../lib/answer/returned";
import { GeneId } from "../Identifier";
import { CopyMark } from "./CopyMark";
import { ownerOfIds, symbolsAtEnd } from "./ends";

export function AnswerEnd({
  returned,
  result,
  organism,
  database,
  only,
  words,
  reason,
  copies,
}: {
  returned: Returned;
  result: ConversionResult;
  organism: string;
  /** The target database as asked (null: Ensembl's genes). */
  database: string | null;
  /** It is the only gene of the answer. */
  only: boolean;
  words: boolean;
  /** What this gene rests on, in lines, where that is not alike for all. */
  reason: readonly string[];
  /** The copies of the one gene, as the line that leads to them says them. */
  copies: string | null;
}) {
  const { gene, ids, none } = returned;
  const symbol = symbolsAtEnd(result, gene, words);
  if (none) return <p className="answer-end__of">no {databaseIdWords(database ?? "ensembl_gene")}</p>;
  const own = ids.length === 0;
  const given = givenAtEnd(returned, only);
  if (!words)
    return (
      <p className="answer-end__id">
        {own ? <GeneId id={gene} organism={organism} /> : <Ids ids={ids} database={database} />}
        {own ? <CopyMark text={gene} /> : null}
        {own && symbol !== null ? <span className="answer-end__symbol">{symbol.text}</span> : null}
      </p>
    );
  return (
    <>
      {own ? (
        <p className="answer-end__id">
          <GeneId id={gene} organism={organism} />
          <CopyMark text={gene} />
        </p>
      ) : !given.length ? (
        <p className="answer-end__id answer-end__id--counted">
          <Ids ids={ids} database={database} />
        </p>
      ) : (
        given.map((id) => (
          <p key={id} className="answer-end__id">
            <span className="mono">
              <bdi>{id}</bdi>
            </span>
            <CopyMark text={id} />
          </p>
        ))
      )}
      {own ? (
        symbol === null ? null : !symbol.all.length ? (
          <p className="answer-end__of answer-end__untold">{symbol.text}</p>
        ) : (
          <p className="answer-end__of">
            <span className="visually-hidden">{symbol.all.length > 1 ? "Its symbols: " : "Its symbol: "}</span>
            {symbol.text}
            <CopyMark
              text={symbol.all.join("\n")}
              {...(symbol.all.length > 1 ? { what: `all ${String(symbol.all.length)}` } : {})}
            />
          </p>
        )
      ) : (
        <p className="answer-end__of">
          {ownerOfIds(result, returned)}
          <GeneId id={gene} organism={organism} />
        </p>
      )}
      {reason.length ? (
        <p className="answer-end__reason">
          {reason.map((line, i) => (
            <Fragment key={line}>
              {i ? <br /> : null}
              {line}{" "}
            </Fragment>
          ))}
        </p>
      ) : null}
      {copies === null ? null : (
        <p className="answer-end__reason">
          and <a href="#set-apart">{copies}</a>
        </p>
      )}
    </>
  );
}

/** One ID, or how many there are, with a copy of all. */
function Ids({ ids, database }: { ids: readonly string[]; database: string | null }): ReactNode {
  const [only] = ids;
  if (ids.length === 1 && only !== undefined)
    return (
      <>
        <span className="mono">
          <bdi>{only}</bdi>
        </span>
        <CopyMark text={only} />
      </>
    );
  return (
    <>
      <span>
        {ids.length} {databaseIdWords(database ?? "ensembl_gene")}s
      </span>
      <CopyMark text={ids.join("\n")} what={`all ${String(ids.length)}`} />
    </>
  );
}
