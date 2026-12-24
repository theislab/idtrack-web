// Two lists joined here, from the answers of each: a join longer than the server makes in one request. Each list is
// converted in the batches a list is sent in (lib/list/run.ts) and read where the join would read it, and the rows are
// those of IDTrack's report as far as the pairs need them, by its own rules (`idtrack.join`): the genes of an answer, and
// what an exact join compares. What the report counts beside them (every way of joining, a class for each row) is left
// out. tests/joinParts.test.ts holds the pairs of a recorded join made here to those of its report.
import { groupsOf } from "./bridge";
import { SIDES, type JoinPair, type JoinPairs, type JoinRead, type JoinRows, type PairRow, type Side } from "./pairs";
import { otherRange, rangeArgument, rangeOfArgument } from "../list/date";
import {
  atDateOf,
  chosenOf,
  copiedBy,
  genesOf as takenOf,
  isUntold,
  withoutVersion,
  type Answered,
  type Gene,
} from "../list/outcome";
import type { Counted } from "../list/allowance";
import type { ListRun } from "../list/run";

/** The two lists on their way. */
export type Parts = Record<Side, ListRun>;

/** How far both are together: they are converted one after the other. */
export const bothOf = ({ a, b }: Parts): Omit<Counted, "state"> => ({
  answered: a.answered + b.answered,
  different: a.different + b.different,
  searched: a.searched + b.searched,
  waiting: a.waiting ?? b.waiting,
  asked: a.asked ?? b.asked,
  requests: [...a.requests, ...b.requests],
  full: b.full ?? a.full,
});

const ID = /^(?:ENS[A-Z]*\d{11}|LRG_\d+)(?:\.\d+)?(?:_PAR_Y)?$/i;
const VERSIONED = /^(ENS[A-Z]*\d{11}|LRG_\d+)\.\d+$/i;
/** From this share of IDs on a list is one of gene IDs, joined by them, and else one of names. */
const IDS_FROM = 0.9;

/** An identifier as an exact join compares it: an ID without its version. */
export const withoutIdVersion = (id: string) => id.trim().replace(VERSIONED, "$1");

export const holdsIds = (identifiers: readonly string[]) =>
  identifiers.length > 0 && identifiers.filter((id) => ID.test(id.trim())).length / identifiers.length > IDS_FROM;

/** The answers that a join pairs: one gene or a tie, also of a gene that the database asked has no ID of. */
const ANSWERED: ReadonlySet<Answered["status"]> = new Set(["converted", "tie", "no_target"]);
/** The genes of a row: the one a person chose, else those of its answer. */
const bestOf = (row: Answered | undefined, { chosen }: ListRun): readonly Gene[] =>
  row && (ANSWERED.has(row.status) || Object.hasOwn(chosen, row.id)) ? takenOf(row, chosen) : [];

/** The genes that several rows of a list lead to, each to one gene. */
function sharedIn(run: ListRun): ReadonlySet<string> {
  const rows = new Map<string, number>();
  for (const id of run.list.identifiers) {
    const row = run.answers.get(id);
    const [only, ...more] = bestOf(row, run);
    if (only && !more.length) rows.set(only.gene, (rows.get(only.gene) ?? 0) + 1);
  }
  return new Set([...rows].flatMap(([gene, n]) => (n > 1 ? [gene] : [])));
}

/** What another gene is called beside a name: its symbol, or its ID where that is the same name. */
export const calledBeside = (name: string, { gene, symbol }: { gene: string; symbol: string | null }): string =>
  symbol && symbol !== name ? symbol : withoutVersion(gene);

/** What the gene is called whose name a row was at the date of its list, where that is another. */
export function thenOf(row: Answered): string | null {
  const [first] = atDateOf(row);
  return first ? calledBeside(row.id, { gene: first.gene, symbol: first.name }) : null;
}

/** The rows of one list. */
export function rowsOfList(side: Side, run: ListRun, byId: boolean): PairRow[] {
  const shared = sharedIn(run);
  // A list of names that fits other releases than it is read at: only of such a one is a name's gene at its date told.
  const dated = !byId && run.date !== null && run.to !== null && otherRange(run.date, run.to) !== null;
  return run.list.identifiers.map((query, position) => {
    const row = run.answers.get(query);
    const best = bestOf(row, run);
    const status = row && best.length === 1 && row.best.length !== 1 ? "converted" : (row?.status ?? "error");
    // The report's symbols are the official ones alone.
    const names = best.map(({ name, official }) => (official ? name : null) ?? "");
    const merged = best.length === 1 && best.some(({ gene }) => shared.has(gene));
    return {
      side,
      position,
      query,
      gene: best.map(({ gene }) => gene).join(";"),
      symbol: names.some(Boolean) ? names.join(";") : "",
      target: best.flatMap(({ ids }) => ids).join(";"),
      status,
      route: row?.route ?? "",
      read_at: row?.at ? String(rangeArgument(row.at)) : "",
      notes: row?.cautions.map(({ code }) => code).join(";") ?? "",
      report_class: merged ? "merged_in_list" : status,
      exact_id: byId ? withoutIdVersion(query) : "",
      // A copy of a name (`TBCE-1` beside `TBCE`) is compared as that name.
      exact_symbol: byId ? "" : ((row && copiedBy(row)) ?? query),
      then: row && !chosenOf(row, run.chosen) ? thenOf(row) : null,
      also: row && !chosenOf(row, run.chosen) ? row.also : null,
      untold: {
        date: dated && row !== undefined && isUntold(row) && !chosenOf(row, run.chosen),
        name: best.some(({ official }) => official === null),
      },
    };
  });
}

/** The rows of both lists, once all of them are answered. */
export function rowsOfParts(parts: Parts): JoinRows {
  const ids = { a: holdsIds(parts.a.list.identifiers), b: holdsIds(parts.b.list.identifiers) };
  const table = SIDES.flatMap((side) => rowsOfList(side, parts[side], ids[side]));
  const read = (side: Side): JoinRead["sides"][string] => {
    const { ask, date } = parts[side];
    return { read_at: ask.from === null ? null : String(ask.from), dating: date?.sentence ?? null };
  };
  return {
    summary: {
      sides: { a: read("a"), b: read("b") },
      to_release: parts.a.to ?? parts.b.to ?? 0,
      to_database: parts.a.ask.database,
      methods: {
        by_id: { a: ids.a && ids.b ? {} : null },
        by_symbol: { a: !ids.a && !ids.b ? {} : null },
      },
    },
    table,
  };
}

/** The most groups of identifiers the plate draws of such a join, and the pairs of a group that is not drawn: a tie of
 *  hundreds of genes would fill it alone. */
const DRAWN = 100;
const GROUP_MOST = 12;

/** Whether one of a pair's names is or was another gene's too. */
const isAlso = ({ a, b }: JoinPair) => a.also !== null || b.also !== null;

/** Whether one of a pair's names was another gene's at the date of its list. */
const wasAnother = ({ a, b }: JoinPair) => a.then !== null || b.then !== null;

/** The pairs that the plate draws one by one, by their keys: at most half of them are what is to be looked at first
 *  (equal names of two genes, ties, names without a gene), the others what only history joins. `readings`: the most
 *  readings the server makes for the lives of their identifiers; `releases`: the releases of the graph. */
export function drawnOf(
  { pairs }: JoinPairs,
  { summary }: JoinRows,
  { readings, releases }: { readings: number; releases: readonly number[] },
): ReadonlySet<string> {
  const groups = groupsOf(pairs).filter(
    (group) =>
      group.length <= GROUP_MOST &&
      !(group.length === 1 && group[0]?.meeting === "both" && !group.some((pair) => wasAnother(pair) || isAlso(pair))),
  );
  const looked = groups.filter((group) =>
    group.some((p) => (p.meeting !== "history" && p.meeting !== "both") || wasAnother(p)),
  );
  const others = groups.filter((group) => !looked.includes(group));
  const half = Math.max(DRAWN / 2, DRAWN - others.length);
  const each = SIDES.map((side) => {
    const range = rangeOfArgument(summary.sides[side]?.read_at);
    return range ? releases.filter((r) => range.first <= r && r <= range.last).length : 1;
  });
  const [inA = 1, inB = 1] = each;
  let left = readings;
  const drawn: string[] = [];
  let count = 0;
  for (const group of [...looked.slice(0, half), ...others]) {
    const asked = new Set(group.map((p) => p.a.key)).size * inA + new Set(group.map((p) => p.b.key)).size * inB;
    if (count === DRAWN || asked > left) break;
    left -= asked;
    count++;
    drawn.push(...group.map((p) => p.key));
  }
  return new Set(drawn);
}
