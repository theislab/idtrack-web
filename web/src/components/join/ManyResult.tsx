// The answer of more than two lists: how many genes all of them hold, and a table with a row for each gene and a column
// for each list. Two lists have their own picture (JoinResult.tsx).
import { useMemo } from "react";
import type { GraphDescription } from "../../api/types";
import { databaseLabel } from "../../lib/databases";
import { unpairedWords } from "../../lib/join/words";
import { bankOf, listReading, rangeWithDates, readAsToday, readOf } from "../../lib/join/dates";
import { joinMany, letterOf, LISTS_MOST, outsideLeft } from "../../lib/join/many";
import type { ManyMade } from "../../lib/join/manyFiles";
import { manyHead, manyLoses, manyMethodsText, manyQuiet, manyUntold } from "../../lib/join/manyWords";
import type { ReadAt } from "../../lib/join/methods";
import { joinRowsOf, listsOf, referencesIn } from "../../lib/join/more";
import { SIDES } from "../../lib/join/pairs";
import { digestOf, type JoinAnswer, type JoinRun } from "../../lib/join/run";
import { rangeOfArgument } from "../../lib/list/date";
import { useOrganisms } from "../../lib/organisms";
import { useReleaseDates } from "../../lib/releaseDatesContext";
import { Signature } from "../Signature";
import { Button } from "../ui";
import { ColumnsMenu } from "./ColumnsMenu";
import { ManyTable, type ManyHead } from "./ManyTable";
import { ManyTakeAway } from "./ManyTakeAway";
import { KeptHere, NotTold } from "./NotTold";
import { useTakenColumns } from "./useTakenColumns";

export function ManyResult({
  join,
  answer,
  at,
  description,
  link,
  onAdd,
  onRemove,
  onAgain,
  onEdit,
}: {
  join: JoinRun;
  answer: JoinAnswer;
  /** When the two lists were answered (ISO 8601). */
  at: string;
  description: GraphDescription;
  /** The join as the part of an address after its `#`. */
  link: () => Promise<string>;
  /** Opens the form with a place for another list. */
  onAdd: () => void;
  onRemove: (id: string) => void;
  /** Joins again as it was asked. */
  onAgain: () => void;
  onEdit: () => void;
}) {
  const { organism } = description;
  const { asked, more, moreReferences, pairing } = join;
  const { summary } = joinRowsOf(answer);
  const { to_release: to, to_database: database } = summary;
  const { version } = useOrganisms();
  const { dates } = useReleaseDates();
  const added = useMemo(() => more.filter(({ run }) => run.state === "done"), [more]);
  const lists = useMemo(() => listsOf({ asked, answer, more: added }), [asked, answer, added]);
  const references = useMemo(() => referencesIn({ answer, moreReferences }), [answer, moreReferences]);
  const joined = useMemo(() => joinMany(lists, references), [lists, references]);
  const unpaired = useMemo(
    () => (pairing === "unknown" ? outsideLeft(lists, references).length : 0),
    [pairing, lists, references],
  );
  const own = useMemo(() => lists.map((list) => list.own), [lists]);
  const [taken, take] = useTakenColumns(own);
  const loses = manyLoses(joined);
  const read = useMemo(
    (): ReadAt[] => [
      ...SIDES.map((side) => {
        const { range, dating } = listReading(summary, side);
        const fits = asked.dates[side]?.range ?? null;
        return { range: readOf(bankOf(range, fits, to)), dated: dating !== null, fits };
      }),
      ...added.map(({ run }) => ({
        range: rangeOfArgument(run.ask.from),
        dated: run.date !== null,
        fits: run.date?.range ?? null,
      })),
    ],
    [summary, asked, to, added],
  );
  const made = useMemo(
    (): ManyMade => ({
      organism,
      read: read.map(({ range, dated }) =>
        range ? `${rangeWithDates(range, dates)}${dated ? ", found from the list" : ""}` : "each where the data has it",
      ),
      to,
      database,
      version,
      site: window.location.origin,
      digest: digestOf(answer) ?? description.content_digest,
      unpaired,
      at: added.reduce((last, { run }) => (run.at !== null && run.at > last ? run.at : last), at),
    }),
    [organism, read, dates, to, database, version, answer, description, unpaired, added, at],
  );
  const heads = useMemo(
    () =>
      own.map(({ name, cells }, i): ManyHead => {
        const range = read[i]?.range ?? null;
        return {
          letter: letterOf(i),
          name: name ?? "pasted",
          n: cells.length,
          read: range ? `read at ${rangeWithDates(range, dates)}` : readAsToday(to, description.snapshot_release),
          from: range,
          id: added[i - SIDES.length]?.run.id ?? null,
        };
      }),
    [own, read, dates, added, to, description.snapshot_release],
  );
  const cite = useMemo(
    () => ({ sentence: manyMethodsText(joined, { ...made, own, read, dates }) }),
    [joined, made, own, read, dates],
  );
  const untold = [...manyUntold(joined), unpairedWords(unpaired)].filter((said) => said !== null);
  const inDatabase = database === null || database === "ensembl_gene" ? "" : ` as ${databaseLabel(database)}`;
  return (
    <>
      <header className="page-head join-head">
        <h1 id="join-summary" tabIndex={-1}>
          {manyHead(joined, lists.length)}
        </h1>
        {loses === null ? null : <p className="lede">{loses}</p>}
        {untold.length ? <NotTold said={untold} onAgain={onAgain} /> : null}
        <p className="join-head__quiet">{manyQuiet(joined, to, inDatabase)}</p>
      </header>
      <div className="join-do">
        <ManyTakeAway joined={joined} own={own} made={made} taken={taken} link={link} />
        <ColumnsMenu own={own} taken={taken} onTake={take} />
        <KeptHere />
        <span className="join-do__apart" />
        {lists.length < LISTS_MOST ? <Button onClick={onAdd}>Add a list</Button> : null}
        <Button onClick={onEdit}>Edit</Button>
      </div>
      <h2 className="visually-hidden">The genes, a row each</h2>
      <ManyTable
        // Its order and part are those of these lists.
        key={heads.map(({ id }) => id).join()}
        joined={joined}
        heads={heads}
        own={own}
        taken={taken}
        organism={organism}
        to={to}
        database={database}
        kept={`many.${String(join.id)}`}
        onRemove={onRemove}
      />
      <Signature description={description} day={new Date(made.at)} cite={cite} />
    </>
  );
}
