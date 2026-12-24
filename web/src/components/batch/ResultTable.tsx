// The rows of a list, which are its plate and its table at once (DESIGN.md, "The list"): the name given, its life over
// the releases, the gene's name now and its ID, or in their place why there is no single gene. A press anywhere on a row
// opens it in place; only the rows near the window are drawn, so a list of tens of thousands scrolls as a short one does.
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type MouseEvent,
  type ReactNode,
} from "react";
import type { GraphDescription } from "../../api/types";
import { FoldChevron } from "../v2/fold";
import { databaseLabel } from "../../lib/databases";
import { geneHref } from "../../lib/genePage";
import { otherDatabase, stretchesIn, withoutVersion, type Answered } from "../../lib/list/outcome";
import type { Measure } from "../../lib/list/order";
import { runsWords, sinceOf, type PlateName } from "../../lib/list/plate";
import { shownIds, type ListRun } from "../../lib/list/run";
import { nounOf, nowOf, type Now as NowOf } from "../../lib/list/words";
import { useKept } from "../../lib/place";
import { useRowWindow } from "../../lib/useRowWindow";
import type { RuleFrame } from "../figure/ReleaseRule";
import { Link } from "../ui";
import { Lane } from "./Lane";
import { columnsOf, LANE, LANE_UNDER, NAME_PAD, ROW } from "./measures";
import { OpenedRow } from "./OpenedRow";
import { isNews, shapeOf, withoutName } from "./rowShape";

/** Between two rows that a hairline parts, so that the eye keeps its line across the plate. */
const EVERY = 5;

const NONE: readonly number[] = [];
const arePlaces = (value: unknown): value is readonly number[] => Array.isArray(value);

export interface PlateRow {
  name: PlateName;
  /** Null until its answer has come. */
  row: Answered | null;
}

export function ResultTable({
  run,
  rows,
  to,
  dated,
  measure,
  frame,
  none,
  description,
}: {
  run: ListRun;
  /** The rows shown, in their order. */
  rows: readonly PlateRow[];
  /** The release asked. */
  to: number;
  /** The dating has come: a name without its releases was not among those dated. */
  dated: boolean;
  /** The column of the person's table that the rows stand by, whose cell each then shows. */
  measure: Measure | null;
  frame: RuleFrame;
  /** What is said where no row is shown. */
  none: string;
  description: GraphDescription;
}) {
  const table = useRef<HTMLTableElement>(null);
  /** The rows held open, by their places in the list. */
  const [open, setOpen] = useKept(`open.${run.id}`, NONE, arePlaces);
  const keys = useMemo(() => rows.map(({ name }) => name.place), [rows]);
  const { width, gutter } = frame;
  const { chosen, ask, to: target } = run;
  const shown = shownIds(run);
  const shapes = useMemo(
    () =>
      new Map(
        rows.map(({ name, row }) => {
          const now = row && nowOf(row, { chosen, ask, to: target }, shown);
          return [name.place, shapeOf(name.id, now, { width, gutter })];
        }),
      ),
    [rows, width, gutter, chosen, ask, target, shown],
  );
  const estimate = useCallback((place: number) => shapes.get(place)?.height ?? ROW, [shapes]);
  const { start, end, above, below, measured, offsetOf } = useRowWindow(table, keys, estimate, `rows.${run.id}`);
  /** The row that holds the focus stays drawn, however far it is scrolled away. */
  const [focused, setFocused] = useState<number | null>(null);
  const kept = focused === null ? -1 : keys.indexOf(focused);
  useEffect(() => {
    const element = table.current;
    const follow = ({ target }: FocusEvent) => {
      const row = target instanceof Element && element?.contains(target) ? target.closest("[data-place]") : null;
      setFocused(row instanceof HTMLElement ? Number(row.dataset["place"]) : null);
    };
    document.addEventListener("focusin", follow);
    return () => {
      document.removeEventListener("focusin", follow);
    };
  }, []);
  const toggle = useCallback(
    (place: number) => {
      setOpen((held) => (held.includes(place) ? held.filter((p) => p !== place) : [...held, place]));
    },
    [setOpen],
  );
  const database = shown?.database ?? otherDatabase(run);
  const noun = nounOf(run.list.identifiers).one;
  const columns = columnsOf(frame);
  // An opened row is two of the table's: how many are held open before each row, and in all.
  const before = useMemo(() => {
    const held = new Set(open);
    const counts = [0];
    for (const place of keys) counts.push((counts.at(-1) ?? 0) + (held.has(place) ? 1 : 0));
    return counts;
  }, [keys, open]);
  const rowAt = (i: number) => {
    const entry = rows[i];
    if (!entry) return null;
    const { name, row } = entry;
    return (
      <Row
        key={name.place}
        name={name}
        row={row}
        run={run}
        to={to}
        dated={dated}
        measured={measured}
        cell={measure ? (measure.of.get(name.id)?.cell ?? "") : null}
        frame={frame}
        index={i + 2 + (before[i] ?? 0)}
        apart={shapes.get(name.place)?.apart ?? false}
        fifth={i > 0 && i % EVERY === 0}
        open={open.includes(name.place)}
        onToggle={toggle}
        description={description}
      />
    );
  };
  // The rows and the room of those left out, in one row of children, so that a row that goes out of the window with the
  // focus in it stays the same element.
  const room = (key: string, height: number) => (height > 0 ? <Space key={key} height={height} /> : null);
  const topOf = (i: number) => offsetOf(keys[i] ?? -1) ?? 0;
  const drawn: ReactNode[] =
    kept >= 0 && kept < start
      ? [room("first", topOf(kept)), rowAt(kept), room("above", above - topOf(kept + 1))]
      : [room("above", above)];
  for (let i = start; i < end; i++) drawn.push(rowAt(i));
  if (kept >= end) {
    const whole = topOf(end) + below;
    const under = kept + 1 < keys.length ? topOf(kept + 1) : whole;
    drawn.push(room("below", topOf(kept) - topOf(end)), rowAt(kept), room("last", whole - under));
  } else drawn.push(room("below", below));
  return (
    <>
      <table
        className="list-table"
        ref={table}
        aria-rowcount={rows.length + 1 + (before.at(-1) ?? 0)}
        data-under={!gutter || undefined}
        style={{ "--row-said": `${String(columns.name + columns.id - NAME_PAD)}px` } as CSSProperties}
      >
        <colgroup>
          <col style={{ width: frame.gutter }} />
          <col style={{ width: frame.scale.x1 - frame.scale.x0 }} />
          <col style={{ width: columns.name }} />
          <col style={{ width: columns.id }} />
        </colgroup>
        <thead className="visually-hidden">
          <tr aria-rowindex={1}>
            <th scope="col">Your {noun}</th>
            <th scope="col">Found</th>
            <th scope="col">{to === description.snapshot_release ? "Name now" : `Name at ${String(to)}`}</th>
            <th scope="col">{database ? databaseLabel(database) : "Gene ID"}</th>
          </tr>
        </thead>
        {drawn}
      </table>
      {rows.length ? null : <p className="list-table__none">{none}</p>}
    </>
  );
}

const COLUMNS = 4;

const Space = ({ height }: { height: number }) => (
  <tbody aria-hidden="true">
    <tr>
      <td colSpan={COLUMNS} className="list-table__space" style={{ height }} />
    </tr>
  </tbody>
);

function Row({
  name,
  row,
  run,
  to,
  dated,
  cell,
  frame,
  index,
  apart,
  fifth,
  open,
  onToggle,
  measured,
  description,
}: PlateRow & {
  run: ListRun;
  to: number;
  dated: boolean;
  /** What the person's table has of it in the column the rows stand by; null: they stand by none. */
  cell: string | null;
  frame: RuleFrame;
  /** Its place among the rows of the whole table, drawn or not. */
  index: number;
  /** On a phone: its ID stands on a line of its own. */
  apart: boolean;
  fifth: boolean;
  open: boolean;
  onToggle: (place: number) => void;
  measured: (key: number, height: number) => void;
  description: GraphDescription;
}) {
  const { id, place, times, found } = name;
  const body = useRef<HTMLTableSectionElement>(null);
  // An opened row grows as its answer comes; one never opened is as high as its stylesheet says.
  const wasOpen = useRef(false);
  useLayoutEffect(() => {
    const element = body.current;
    if (!element || !(open || wasOpen.current)) return;
    wasOpen.current = true;
    const tell = () => {
      measured(place, element.getBoundingClientRect().height);
    };
    tell();
    if (!open) return;
    const observer = new ResizeObserver(tell);
    observer.observe(element);
    return () => {
      observer.disconnect();
    };
  }, [open, place, measured]);
  const { gutter, scale } = frame;
  const lane = gutter ? { height: ROW, y: ROW / 2, bar: LANE } : { height: 16, y: 7, bar: LANE_UNDER };
  // The lane's cell begins where the rule does after a gutter, and at the frame's edge where there is none.
  const from = gutter ? scale.x0 : 0;
  const drawn = useMemo(
    () => ({ ...scale, x: (release: number) => scale.x(release) - from, x0: scale.x0 - from, x1: scale.x1 - from }),
    [scale, from],
  );
  const { chosen } = run;
  const stretches = useMemo(() => stretchesIn(found, row, chosen), [found, row, chosen]);
  const now = row ? nowOf(row, run, shownIds(run)) : null;
  const press = (event: MouseEvent) => {
    if (!row || (event.target instanceof Element && event.target.closest("a, button"))) return;
    // A text selected in a row is not a press on it.
    if (window.getSelection()?.toString()) return;
    onToggle(place);
  };
  return (
    <tbody ref={body} className="list-row" data-place={place} data-open={open || undefined} data-kind={row?.kind}>
      {/* The button in its first cell opens the row from the keyboard; a press elsewhere on the line does the same. */}
      <tr
        className="list-row__line"
        aria-rowindex={index}
        data-fifth={fifth || undefined}
        data-apart={apart || undefined}
        onClick={press}
      >
        <th scope="row">
          <button
            type="button"
            className="list-row__open"
            aria-expanded={open}
            aria-disabled={!row}
            onClick={() => {
              if (row) onToggle(place);
            }}
          >
            <FoldChevron />
            <bdi className="mono">{id}</bdi>
            {times > 1 ? <span className="list-row__times">×{times}</span> : null}
            {cell === null ? null : <span className="list-row__cell">{cell}</span>}
          </button>
        </th>
        <td className="list-row__lane">
          <svg width={drawn.x1} height={lane.height} aria-hidden="true">
            <Lane
              stretches={stretches}
              since={sinceOf(stretches.own, row, to)}
              scale={drawn}
              y={lane.y}
              height={lane.bar}
            />
          </svg>
          {found === null && dated && row?.kind !== "apart" ? (
            <span className="list-row__undated">not in the dated sample</span>
          ) : null}
          <span className="visually-hidden">{runsWords(found && stretches.own, scale, stretches.others)}</span>
        </td>
        <Now now={now} row={row} columns={columnsOf(frame)} organism={run.organism} />
      </tr>
      {open && row ? (
        <tr className="list-row__more" aria-rowindex={index + 1}>
          <td colSpan={COLUMNS}>
            <OpenedRow row={row} found={found} run={run} description={description} frame={frame} />
          </td>
        </tr>
      ) : null}
    </tbody>
  );
}

/** The gene of today: its name and its ID, with what is said under them; or, over both, why there is no single gene. An
 *  Ensembl gene ID opens its gene; the ID of another database is only written. */
function Now({
  now,
  row,
  columns,
  organism,
}: {
  now: NowOf | null;
  row: Answered | null;
  columns: { name: number };
  organism: string;
}) {
  if (!now)
    return (
      <>
        <td />
        <td />
      </>
    );
  if ("words" in now)
    return (
      <td className="list-row__what" data-calm={!now.waits || undefined} colSpan={2}>
        <span className="list-row__why">{now.words}</span>
        <Note words={now.note} warned />
      </td>
    );
  const { gene, id, held, note, warned } = now;
  return (
    <>
      <td
        className="list-row__name"
        data-changed={isNews(row) || undefined}
        data-without={gene.name === null || undefined}
      >
        <span className={gene.name === null ? "list-row__gene" : "list-row__gene mono"}>
          {gene.name ?? withoutName(gene, columns)}
        </span>
        <Note words={note} warned={warned} />
      </td>
      <td
        className={held ? "list-row__id mono" : "list-row__id"}
        data-changed={(held && row?.kind === "moved") || undefined}
      >
        {held && withoutVersion(id) === withoutVersion(gene.gene) ? (
          <Link to={geneHref(organism, withoutVersion(id))}>{id}</Link>
        ) : (
          <bdi>{id}</bdi>
        )}
      </td>
    </>
  );
}

/** What is said under a row's words, over both columns. */
const Note = ({ words, warned }: { words: string | null; warned: boolean }) =>
  words ? (
    <span className="list-row__note" data-warned={warned || undefined}>
      {words}
    </span>
  ) : null;
