// The answer of a list: one sentence with its date, what became of its names, what to take along, and its plate, whose
// rows are the table. The plate stands from the first moment, because the list was dated in its form; the names of today
// come into it as they are answered. What waits for a person is counted in the sentences and is a filter of the rows.
import { useDeferredValue, useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import type { GraphDescription } from "../../api/types";
import { announce } from "../../lib/announce";
import { INFER } from "../../lib/convertParameters";
import { listCall } from "../../lib/api/calls";
import { databaseLabel } from "../../lib/databases";
import { otherRange, rangeArgument, spansOf, yearsWords, type ListDate, type Noun } from "../../lib/list/date";
import { authorsPart, methodsText } from "../../lib/list/export";
import { useKeptAnswers, useUnkept } from "../../lib/list/keep";
import {
  countsOf,
  inView,
  KINDS,
  otherDatabase,
  type Answered,
  type Chosen,
  type Counts,
  weightOf,
  type View,
} from "../../lib/list/outcome";
import { byMeasure, measureOf, type Order } from "../../lib/list/order";
import { byDate, namesOf } from "../../lib/list/plate";
import { bodyOf, goOn, shownIds, stopRun, type ListAsk, type ListBounds, type ListRun } from "../../lib/list/run";
import { askOf, settingOfRun } from "../../lib/list/ask";
import { sharedRows, sharersOf } from "../../lib/list/shared";
import { useListDate, type Dating } from "../../lib/list/useListDate";
import { idsWords, kindWords, ledeOf, nounOf, readRange, titleOf } from "../../lib/list/words";
import { groupedInteger } from "../../lib/numbers";
import { useOrganisms } from "../../lib/organisms";
import { useKept, useStays } from "../../lib/place";
import { waitsForWords } from "../../lib/recovery";
import { useReleaseDates } from "../../lib/releaseDatesContext";
import type { GraphReleases } from "../../lib/writtenAt";
import { ApiCall } from "../api/ApiCall";
import { WrittenAt } from "../form/ReleasePicker";
import { Signature } from "../Signature";
import { Line } from "../Line";
import { Button } from "../ui";
import { AddedIds } from "./AddIds";
import { AskAgain } from "./AskAgain";
import { AtOnce } from "./AtOnce";
import { EndRoom } from "./EndRoom";
import { Find } from "./Find";
import { ListPlate } from "./ListPlate";
import { ListProgress } from "./ListProgress";
import { LONG_FROM } from "./measures";
import { OrderRows } from "./OrderRows";
import { ResultTable } from "./ResultTable";
import { SignedPlate } from "./SignedPlate";
import { TakeAway } from "./TakeAway";

/** A list of more rows than this has a field to find one. */
const FIND_FROM = 30;
/** How long the ways to the names now are drawn after the last answer, ms (list.css). */
const DRAWN_MS = 700;

/** How the rows are looked through, which stays with the page in the visit's history (lib/place.ts). */
interface Look {
  order: Order;
  /** The column of the person's table that the rows were last ordered by (from 0). */
  column: number | null;
  view: View;
  /** The genes chosen when the view was opened: a gene chosen in it leaves the rows to look at only when the view is
   *  opened again, so that the row under the hand stays. */
  viewed: Chosen;
  sought: string;
}

/** The part shown: once it is told how sure every answer is, the rows that waited for it are among the others again.
 *  `counts`: of a list that is done. */
const viewOf = ({ view }: Look, counts: Counts | null): View =>
  view === "untold" && counts?.kinds.untold === 0 ? "all" : view;

const isLook = (value: unknown): value is Look => typeof value === "object" && value !== null && "viewed" in value;

/** Whether answers are coming, or have just come: the plate then draws what they bring once. */
function useArriving(running: boolean): boolean {
  const [arriving, setArriving] = useState(running);
  if (running && !arriving) setArriving(true);
  useEffect(() => {
    if (running || !arriving) return;
    const timer = window.setTimeout(setArriving, DRAWN_MS, false);
    return () => {
      window.clearTimeout(timer);
    };
  }, [running, arriving]);
  return arriving;
}

/** A run longer than this says on its way how far it is, at each quarter. */
const LONG_WAIT_MS = 5000;

/** Tell a reader who listens that the list has ended, in the words of its page, and in a long run how far it is. */
function useSaid({ state, answered, different }: ListRun, ended: string): void {
  const before = useRef({ state, since: null as number | null, quarter: 0 });
  useEffect(() => {
    const was = before.current;
    if (was.state === "running" && state !== "running") announce(ended);
    if (state !== "running") was.since = null;
    else was.since ??= Date.now();
    was.state = state;
    const quarter = Math.floor((4 * answered) / Math.max(1, different));
    if (was.since !== null && Date.now() - was.since > LONG_WAIT_MS && quarter > was.quarter && quarter < 4)
      announce(`${groupedInteger(answered)} of ${groupedInteger(different)} answered`);
    was.quarter = quarter;
  }, [state, answered, different, ended]);
}

export function ListResult({
  run,
  description,
  graph,
  bounds,
  dated,
  onEdit,
  onReadAt,
}: {
  run: ListRun;
  description: GraphDescription;
  graph: GraphReleases;
  bounds: ListBounds;
  /** The most names the server dates at once. */
  dated: number;
  onEdit: () => void;
  /** Convert the same list, read at another release. */
  onReadAt: (ask: ListAsk, date: ListDate | null) => void;
}) {
  const { answered, answers, chosen, list, more } = run;
  const { dates } = useReleaseDates();
  const noun = nounOf(list.identifiers);
  const dating = useListDate(run.organism, list.identifiers, {
    most: dated,
    to: run.ask.to,
    last: description.snapshot_release,
    still: 0,
  });
  const found = dating.state === "found" ? dating.found : null;
  const { releases } = description;
  const names = useMemo(() => namesOf(list.identifiers, found), [list.identifiers, found]);
  const stair = useMemo(
    () => byDate(names, { first: releases[0] ?? 0, last: releases.at(-1) ?? 0 }),
    [names, releases],
  );
  const counts = useMemo(
    () => countsOf([...answers.values()], chosen),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the answers are added in place; `answered` counts them
    [answers, answered, chosen],
  );
  const last = description.snapshot_release;
  const to = run.to ?? run.ask.to ?? last;
  const at = { to, last, dates };
  const done = run.state === "done";
  const arriving = useArriving(run.state === "running");
  const [atFirst] = useState<Look>({
    order: "date",
    column: null,
    view: "all",
    viewed: chosen,
    sought: "",
  });
  const [look, setLook] = useKept(`look.${run.id}`, atFirst, isLook);
  const { order, column, viewed, sought } = look;
  const view = viewOf(look, done ? counts : null);
  const measure = useMemo(() => (column === null ? null : measureOf(list, column)), [list, column]);
  const text = useDeferredValue(sought).trim().toLowerCase();
  const all = useMemo(
    () => {
      const each = (order === "yours" ? names : stair).map((name) => ({ name, row: answers.get(name.id) ?? null }));
      return measure && order.startsWith("column:") ? byMeasure(each, measure) : each;
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps -- as above
    [order, measure, stair, names, answers, answered],
  );
  const sharers = useMemo(
    () => sharersOf(answers.values(), chosen),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- as above
    [answers, answered, chosen],
  );
  const rows = useMemo(() => {
    const part =
      view === "all"
        ? [...all]
        : view === "shared"
          ? sharedRows(all, viewed === chosen ? sharers : sharersOf(answers.values(), viewed))
          : all.filter(({ row }) => row !== null && inView(row, view, viewed));
    if (order === "weight") {
      const weight = new Map(part.map(({ row }) => [row, row ? weightOf(row, viewed) : 0]));
      part.sort((a, b) => (weight.get(b.row) ?? 0) - (weight.get(a.row) ?? 0));
    }
    if (!text) return part;
    const holds = (id: string, row: Answered | null) =>
      [
        id,
        ...(row?.best ?? []).flatMap((g) => [
          g.name ?? "",
          g.gene,
          ...g.ids,
          ...more.flatMap(({ ids }) => ids.get(g.gene) ?? []),
        ]),
      ].some((t) => t.toLowerCase().includes(text));
    return part.filter(({ name, row }) => holds(name.id, row));
  }, [all, answers, sharers, order, view, viewed, chosen, more, text]);
  const call = useMemo(
    () => listCall(run.organism, bodyOf(run.ask, list.identifiers, run.date)),
    [run.organism, run.ask, run.date, list.identifiers],
  );
  const database = otherDatabase(run);
  const title = titleOf(run, counts, at);
  const lede = useMemo(
    () => ledeOf(run, done ? counts : countsOf([], {}), { to, last, dates }, done ? [...answers.values()] : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- as above
    [run, done, counts, to, last, dates, answers, answered],
  );
  useSaid(run, `${title} ${lede[0] ?? ""}`);
  const onItsWay = run.state === "running" || run.state === "stopped";
  const kept = useKeptAnswers(run) >= answered;
  const unkept = useUnkept(run);
  // The room the answer will take over the plate is kept while it comes: of a long list, whose rows are read by then, all
  // of it, for as long as the page stands and when a reader comes back to it (EndRoom.tsx); of a short one, that of its
  // sentences.
  const [seenComing] = useState(onItsWay && names.length > LONG_FROM);
  const held = useStays(`room.${run.id}`, seenComing);
  // The outline of a long list is that of all its names by their date: before other rows it gives way to their sum.
  const outlined = names.length > LONG_FROM && order === "date" && view === "all" && !text;
  const summed = names.length > LONG_FROM && !outlined;
  const inPlate = useMemo(() => (summed ? rows.map(({ name }) => name) : stair), [summed, rows, stair]);
  const spans = spansOf(readRange(run), dating.state === "found" ? dating.date : null, dates, noun, last);
  const columned = shownIds(run)?.database ?? database;
  const heads = {
    given: "In your list",
    name: to === last ? "Name now" : `Name at ${String(to)}`,
    id: columned ? databaseLabel(columned) : "Gene ID",
  };
  return (
    <section className="list-result" aria-label="The result" aria-busy={run.state === "running"} data-held={held}>
      <div className="list-result__over">
        <div className="list-result__top">
          <header
            className="page-head list-result__head"
            data-waits={onItsWay}
            data-dated={run.date !== null || undefined}
          >
            <h1 className="list-result__title" id="list-title" tabIndex={-1}>
              {title}
            </h1>
            {onItsWay ? (
              <ListProgress
                run={run}
                kept={kept ? "browser" : null}
                onStop={() => {
                  stopRun(run.organism);
                }}
                onGoOn={() => {
                  goOn(run.organism, bounds);
                }}
              />
            ) : (
              <p className="lede">
                <Line text={lede.join(" ")} />
              </p>
            )}
            {onItsWay ? null : <ReadOtherwise run={run} to={to} onReadAt={onReadAt} />}
          </header>
          <div className="list-result__do">
            <TakeAway run={run} description={description} />
            {unkept ? (
              <p className="list-result__unkept" role="status">
                This browser does not keep this list. Download it before you leave.
              </p>
            ) : null}
            <span className="list-result__apart" />
            <ApiCall request={call} most={bounds.batch} />
            <Button onClick={onEdit}>Edit</Button>
          </div>
          <div className="list-result__added">
            <AddedIds run={run} />
          </div>
          {names.length > 1 ? (
            <div className="list-result__views">
              <Filters
                counts={counts}
                shared={sharers.size}
                all={names.length}
                coming={run.state === "running" && !held}
                view={view}
                noun={noun}
                database={database}
                onView={(part) => {
                  // What is left to decide is read by its weight, unless the person chose an order; other rows have none.
                  const by =
                    part === "decide" && order === "date"
                      ? "weight"
                      : part !== "decide" && order === "weight"
                        ? "date"
                        : order;
                  setLook({ ...look, order: by, view: part, viewed: chosen });
                }}
              />
            </div>
          ) : null}
          <div className="list-result__at-once">
            <AskAgain run={run} left={counts.kinds.untold} view={view} bounds={bounds} />
            <AtOnce run={run} view={view} />
          </div>
        </div>
        {held ? <EndRoom run={run} to={to} last={last} dates={dates} /> : null}
      </div>
      <h2 className="visually-hidden">The {noun.many}, a row each</h2>
      <SignedPlate
        drawn={{ run, rows: all, noun, ...spans, heads, to, long: names.length > LONG_FROM }}
        outlined={outlined}
        title={title}
        order={
          <span className="list-result__order">
            {names.length > FIND_FROM ? (
              <Find
                value={sought}
                onChange={(text) => {
                  setLook({ ...look, sought: text });
                }}
              />
            ) : null}
            <OrderRows
              list={list}
              order={order}
              measure={measure}
              deciding={view === "decide"}
              onOrder={(next) => {
                const [, at] = next.split(":");
                setLook({ ...look, order: next, column: at === undefined ? column : Number(at) });
              }}
            />
          </span>
        }
        description={description}
      >
        <ListPlate
          description={description}
          names={inPlate}
          long={outlined}
          noun={noun}
          {...spans}
          heads={heads}
          corner={<ReadAt run={run} graph={graph} dating={dating} noun={noun} onReadAt={onReadAt} />}
          arriving={arriving}
        >
          {(frame) => (
            <ResultTable
              run={run}
              rows={rows}
              to={to}
              dated={found !== null}
              measure={order.startsWith("column:") ? measure : null}
              frame={frame}
              none={noneWords(view, text && sought.trim())}
              description={description}
            />
          )}
        </ListPlate>
      </SignedPlate>
      {run.at && run.state !== "running" ? <Signed run={run} at={run.at} description={description} /> : null}
    </section>
  );
}

/** The press that reads a list at the releases it fits, where it was read as today. */
function ReadOtherwise({
  run,
  to,
  onReadAt,
}: {
  run: ListRun;
  to: number;
  onReadAt: (ask: ListAsk, date: ListDate | null) => void;
}) {
  const { dates } = useReleaseDates();
  const other = run.date && otherRange(run.date, to);
  if (!other) return null;
  return (
    <Button
      onClick={() => {
        onReadAt(askOf({ ...settingOfRun(run), written: String(rangeArgument(other)) }, null), null);
      }}
    >
      Read it at {yearsWords(other, dates)}
    </Button>
  );
}

function Signed({ run, at, description }: { run: ListRun; at: string; description: GraphDescription }) {
  const { version } = useOrganisms();
  const { dates } = useReleaseDates();
  const cite = useMemo(
    () => ({
      sentence: methodsText({ run, description, version, dates, site: window.location.origin }),
      note: authorsPart(run),
    }),
    [run, description, version, dates],
  );
  return <Signature description={description} day={new Date(at)} cite={cite} />;
}

/** What stands in place of the rows where none is shown: of a kind, or with a text that is sought. */
function noneWords(view: View, sought: string): string {
  if (sought) return `No row has “${sought}”.`;
  return view === "decide" ? "Nothing is left to decide." : "No row is of this kind.";
}

/** Of the counts, those that are shown from the first answers: all, and what waits for a person. */
const FIRST_PARTS = 4;

/** The counts of the result, each a press that shows its rows; the parts that hold none are left out, and, of a
 *  short list, the kinds while the answers come, so that the rows do not move at each new one. */
function Filters({
  counts,
  shared,
  all,
  coming,
  view,
  noun,
  database,
  onView,
}: {
  counts: Counts;
  /** The identifiers that share their gene with another of the list. */
  shared: number;
  all: number;
  coming: boolean;
  view: View;
  noun: { one: string };
  /** Another database asked in place of Ensembl's genes. */
  database: string | null;
  onView: (view: View) => void;
}) {
  const parts: [View, number, string][] = [
    ["all", all, "in all"],
    ["decide", counts.decide, "to decide"],
    ["know", counts.know, "good to know"],
    ["chosen", counts.chosen, "chosen by you"],
    ...KINDS.map((kind): [View, number, string] => [kind, counts.kinds[kind], kindWords(kind, noun)]),
    ...(database === null
      ? []
      : (["several", "none"] as const).map((there): [View, number, string] => [
          there,
          counts.ids[there],
          idsWords(there, database),
        ])),
    ["shared", shared, "share a gene"],
  ];
  return (
    <div className="list-filters" role="group" aria-label="Which rows">
      {parts
        .filter(([part, n], i) => part === view || (n > 0 && (!coming || i < FIRST_PARTS)))
        .map(([part, n, words]) => (
          <button
            key={part}
            type="button"
            className="chip"
            data-view={part}
            aria-pressed={part === view}
            onClick={() => {
              onView(part);
            }}
          >
            <strong>{groupedInteger(n)}</strong> {words}
          </button>
        ))}
    </div>
  );
}

/** When the list was written, as it was read; another choice reads it so. */
function ReadAt({
  run,
  graph,
  dating,
  noun,
  onReadAt,
}: {
  run: ListRun;
  graph: GraphReleases;
  dating: Dating;
  noun: Noun;
  onReadAt: (ask: ListAsk, date: ListDate | null) => void;
}) {
  // Asked to be read by its date while that is still sought.
  const [wanted, setWanted] = useState(false);
  const setting = settingOfRun(run);
  const date = dating.state === "found" ? dating.date : null;
  const read = useEffectEvent((by: ListDate) => {
    onReadAt(askOf({ ...setting, written: INFER }, by), by);
  });
  const now = wanted && !run.date ? date : null;
  useEffect(() => {
    if (now) read(now);
  }, [now]);
  return (
    <div className="list-read-at">
      <WrittenAt
        graph={graph}
        value={setting.written}
        many
        onChange={(written) => {
          setWanted(false);
          onReadAt(askOf({ ...setting, written }, null), null);
        }}
        onFind={() => {
          if (!run.date) setWanted(true);
        }}
      />
      {wanted && dating.state !== "found" && dating.state !== "nothing" ? (
        <p className="list-read-at__words" role="status">
          {dating.state === "failed"
            ? "Its date could not be found."
            : dating.state === "finding" && dating.waiting
              ? waitsForWords(dating.waiting)
              : "Finding its date…"}
        </p>
      ) : wanted && !date ? (
        <p className="list-read-at__words" role="status">
          Too few {noun.many} to tell.
        </p>
      ) : null}
    </div>
  );
}
