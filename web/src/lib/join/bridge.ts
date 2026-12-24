// Two lists as the plate of their join sets them (DESIGN.md, "Several lists"): the earlier list at the left and the later at
// the right, the releases between their dates, how each gene goes over from the one to the other, and the order of the
// rows. An identifier of a gene crosses as itself while a join by name (or ID) with a list of that release would still
// pair it, and from the release at which the later list's name took over it does not: this is read from the releases at
// which each identifier is what it is to its gene (`each_identifier`), and nothing is read out of a gap in them. Pure.
import { rangeOfArgument } from "../list/date";
import type { ReleaseRange } from "../values";
import {
  sharedGenes,
  SIDES,
  type JoinFeature,
  type JoinPair,
  type JoinPairs,
  type JoinRead,
  type Run,
  type Side,
  type Tenure,
} from "./pairs";
import { bankOf, listReading, type Bank } from "./dates";
import { isWeighed } from "./words";

/** The two lists on the plate. */
export interface Banks {
  /** The earlier one where releases lie between them (else list A), and the other. */
  left: Side;
  right: Side;
  /** Where each stands in time. */
  at: Record<Side, Bank>;
  /** The releases from the date of the one to the other's; null where no release lies between them for certain. */
  releases: readonly number[] | null;
}

/** The releases each list fits, as its dating found them; null: not known. */
export type Fits = Record<Side, ReleaseRange | null>;
export const NO_FITS: Fits = { a: null, b: null };

export function banksOf(summary: JoinRead, releases: readonly number[], fits: Fits = NO_FITS): Banks {
  const of = (side: Side) => bankOf(listReading(summary, side).range, fits[side], summary.to_release);
  const at = { a: of("a"), b: of("b") };
  const [a, b] = [at.a.range, at.b.range];
  // List A stands at the left unless time does not allow it: the releases between the two run from left to right.
  const turned = a !== null && b !== null && b.last < a.first;
  return banksAt(at, releases, turned ? "b" : "a");
}

/** The two lists with one of them at the left. */
export function banksAt(at: Banks["at"], releases: readonly number[], left: Side): Banks {
  const right = other(left);
  const [from, to] = [at[left].range, at[right].range];
  const apart = from !== null && to !== null && from.last < to.first;
  return { left, right, at, releases: apart ? releases.filter((r) => from.first <= r && r <= to.last) : null };
}

/** The ranges the lists fit, of those that fit more than one release. */
export const edgesOf = ({ at, left, right }: Banks): ReleaseRange[] =>
  [at[left].range, at[right].range].flatMap((range) => (range && range.first < range.last ? [range] : []));

/** The gene two rows meet by. */
export const sharedGene = ({ a, b }: JoinPair): string | null => sharedGenes(a, b)[0] ?? null;

/** What each of a pair's identifiers is to the gene they share. */
export function tenuresOf(pair: JoinPair): Record<Side, Tenure | null> {
  const gene = sharedGene(pair) ?? "";
  return { a: pair.a.tenures.get(gene) ?? null, b: pair.b.tenures.get(gene) ?? null };
}

/** Where one identifier of a gene took over from the other: the list whose identifier it is, the release from which it is
 *  the gene's, and the last release before it at which the other still was. */
export interface Takeover {
  side: Side;
  since: number;
  until: number;
}

const holds = (runs: readonly Run[], release: number) => runs.some(([a, b]) => a <= release && release <= b);
const other = (side: Side): Side => (side === "a" ? "b" : "a");

/** A gene has one name and one ID at a time; of its transcripts and synonyms none takes over from another. */
const ONE_AT_A_TIME: ReadonlySet<Tenure["kind"]> = new Set(["name", "gene_id"]);

/** The releases an identifier stood at in its list: those it was read at; of one that is read as today and had been the
 *  gene's before, those at which it was. */
function stoodAt({ releases }: Tenure, { readAt }: JoinFeature): ReleaseRange | null {
  const read = rangeOfArgument(readAt);
  const [first, last] = [releases[0]?.[0], releases.at(-1)?.[1]];
  if (!read || first === undefined || last === undefined) return read;
  return releases.some(([a, b]) => a <= read.last && read.first <= b) ? read : { first, last };
}

/** Where the later of a pair's two identifiers took over; null where neither did: they are of two kinds (a name and an
 *  ID), or both were the gene's at once. */
export function takeoverOf(pair: JoinPair): Takeover | null {
  if (pair.meeting !== "history") return null;
  const tenures = tenuresOf(pair);
  for (const side of SIDES) {
    const [then, now] = [tenures[side], tenures[other(side)]];
    if (!then || then.kind !== now?.kind || !ONE_AT_A_TIME.has(then.kind)) return null;
    const [was, is] = [stoodAt(then, pair[side]), rangeOfArgument(pair[other(side)].readAt)];
    if (!was || !is) return null;
    // The releases of its own list at which the earlier identifier was the gene's; the other must not have been then.
    const own = then.releases.filter(([a, b]) => a <= was.last && b >= was.first);
    const at = Math.max(was.first, own[0]?.[0] ?? Infinity);
    if (!own.length || holds(now.releases, at)) continue;
    const since = now.releases.filter(([a]) => a > at && a <= is.last).at(-1)?.[0];
    if (since === undefined) continue;
    const until = then.releases.filter(([a]) => a < since).at(-1)?.[1] ?? at;
    return { side: other(side), since, until: Math.min(until, since - 1) };
  }
  return null;
}

/** A stretch of a pair's line between the two dates: releases at which a join by name with a list of that release finds
 *  the pair, or misses it. */
export interface Stretch {
  first: number;
  last: number;
  found: boolean;
}

/** A pair's line over the releases between the dates, and the releases at which its gene's name changed. */
export interface Crossing {
  takeover: Takeover | null;
  stretches: readonly Stretch[];
  changes: readonly number[];
}

export function crossingOf(pair: JoinPair, { left, at, releases }: Banks): Crossing {
  const takeover = takeoverOf(pair);
  if (!releases) return { takeover, stretches: [], changes: [] };
  const [first = 0, last = first] = [releases[0], releases.at(-1)];
  const whole = (found: boolean) => ({ takeover, stretches: [{ first, last, found }], changes: [] });
  if (pair.meeting !== "history") return whole(true);
  const { [left]: then, [other(left)]: now } = tenuresOf(pair);
  if (!takeover || takeover.side === left || !then || !now) return whole(false);
  const own = at[left].range?.last ?? first;
  const stretches: Stretch[] = [];
  for (const release of releases) {
    // Within its own list's date an identifier is as the list gives it.
    const found =
      release < takeover.since && (release <= own || (holds(then.releases, release) && !holds(now.releases, release)));
    const line = stretches.at(-1);
    if (line?.found === found) line.last = release;
    else stretches.push({ first: release, last: release, found });
  }
  const changes = new Set([...stretches.slice(1).map((s) => s.first), takeover.since]);
  return { takeover, stretches, changes: [...changes].sort((x, y) => x - y) };
}

/** One line of the plate: an identifier of each list, or of one where the other's stands on another line. */
export interface BridgeRow {
  left: JoinFeature | null;
  right: JoinFeature | null;
}

/** Identifiers of both lists that belong together, drawn as one: each meets another of them and none outside (two genes
 *  that exchanged a name are two lines and three pairs). */
export interface Knot {
  key: string;
  rows: readonly BridgeRow[];
  /** Its pairs, each on the line of one of its two. */
  pairs: readonly JoinPair[];
  /** Those of equal names whose two each have a line of their own, so that theirs crosses the others. */
  across: readonly JoinPair[];
  /** The pairs of each identifier, by its key. */
  partners: ReadonlyMap<string, readonly JoinPair[]>;
}

/** Whether the identifiers of a knot are all of one gene, each pairing with each of the other list. */
export function isOneGene({ pairs }: Knot): boolean {
  const genes = new Set(pairs.map(sharedGene));
  const [lefts, rights] = SIDES.map((side) => new Set(pairs.map((p) => p[side].key)).size);
  return genes.size === 1 && !genes.has(null) && pairs.length === (lefts ?? 0) * (rights ?? 0);
}

/** From this many on, the pairs whose identifiers are equal in both lists stand on one line. */
export const FOLD_FROM = 12;

export interface Bridge {
  knots: readonly Knot[];
  /** The pairs folded into one line. */
  folded: readonly JoinPair[];
  /** The lines that are not drawn, of a join of long lists. */
  more: number;
}

/** The pairs of a join as the plate draws them: what is to be looked at first (equal names of two genes, names that were
 *  another gene's at the date of their list, then the ties
 *  and the equal names of which one has no gene), then the genes that were renamed, by the release that did, then what
 *  only history joins without such a release, and last what equal names join rightly. `drawn`: the pairs whose lines
 *  are drawn (null: all); of those that equal names join, one line stands for any number. */
export function bridgeOf({ pairs }: JoinPairs, banks: Banks, drawn: ReadonlySet<string> | null = null): Bridge {
  const groups = groupsOf(pairs).map((group) => ({ group, rank: rankOf(group) }));
  const isSame = ({ group, rank }: (typeof groups)[number]) => rank[0] === LAST && group.length === 1;
  const same = groups.filter(isSame);
  const fold = same.length >= FOLD_FROM;
  const own = fold ? groups.filter((one) => !isSame(one)) : groups;
  const shown = drawn ? own.filter(({ group }) => group.some((pair) => drawn.has(pair.key))) : own;
  const linesOf = ({ group }: (typeof groups)[number]) =>
    Math.max(...SIDES.map((side) => new Set(group.map((pair) => pair[side].key)).size));
  return {
    knots: shown
      .sort((x, y) => x.rank[0] - y.rank[0] || x.rank[1] - y.rank[1])
      .map(({ group }) => knotOf(group, banks)),
    folded: fold ? same.flatMap(({ group }) => group) : [],
    more: drawn ? own.filter((one) => !shown.includes(one)).reduce((n, one) => n + linesOf(one), 0) : 0,
  };
}

const LAST = 5;

function rankOf(pairs: readonly JoinPair[]): readonly [group: number, release: number] {
  if (pairs.some((p) => p.meeting === "apart")) return [0, 0];
  if (pairs.some((p) => p.a.then !== null || p.b.then !== null)) return [1, 0];
  if (pairs.some((p) => p.meeting === "unsettled" || p.a.status === "tie" || p.b.status === "tie")) return [2, 0];
  const since = pairs.flatMap((p) => takeoverOf(p)?.since ?? []);
  if (since.length) return [3, Math.min(...since)];
  // Equal names of one gene that another gene had or has too stand on a line of their own, which says it.
  const isPlain = ({ a, b, meeting }: JoinPair) => meeting === "both" && ![a, b].some((f) => isWeighed(f) || f.also);
  return [pairs.every(isPlain) ? LAST : 4, 0];
}

/** The pairs in groups that share no identifier, in the order of list A. */
export function groupsOf(pairs: readonly JoinPair[]): JoinPair[][] {
  const root = new Map<string, string>();
  const rootOf = (key: string): string => {
    let at = key;
    for (let up = root.get(at); up !== undefined && up !== at; up = root.get(at)) at = up;
    return at;
  };
  for (const { a, b } of pairs) {
    for (const key of [a.key, b.key]) if (!root.has(key)) root.set(key, key);
    root.set(rootOf(b.key), rootOf(a.key));
  }
  const groups = new Map<string, JoinPair[]>();
  for (const pair of pairs) {
    const key = rootOf(pair.a.key);
    const held = groups.get(key);
    if (held) held.push(pair);
    else groups.set(key, [pair]);
  }
  return [...groups.values()];
}

const inOrder = (features: Iterable<JoinFeature>): JoinFeature[] =>
  [...new Map([...features].map((f) => [f.key, f])).values()].sort((x, y) => (x.rows[0] ?? 0) - (y.rows[0] ?? 0));

function partnersOf(pairs: readonly JoinPair[]): Map<string, JoinPair[]> {
  const held = new Map<string, JoinPair[]>();
  for (const pair of pairs)
    for (const { key } of [pair.a, pair.b]) {
      const own = held.get(key);
      if (own) own.push(pair);
      else held.set(key, [pair]);
    }
  return held;
}

/** A group on its lines. A row of the right list stands beside one of its partners, first its equal, then the one with
 *  the fewest beside it, so that most lines lie level; equal names that are not shown to be one gene come together only
 *  where neither has a partner of its own gene. */
function knotOf(group: readonly JoinPair[], { left, right }: Banks): Knot {
  const crosses = (p: JoinPair) => p.meeting === "apart" || (p.meeting === "unsettled" && group.length > 1);
  const [across, pairs] = [group.filter(crosses), group.filter((p) => !crosses(p))];
  const lefts = inOrder(group.map((p) => p[left]));
  const beside = new Map<string, JoinFeature[]>(lefts.map((f) => [f.key, []]));
  const equal = new Set(pairs.filter((p) => p.meeting === "both").map((p) => p[right].key));
  const rights = inOrder(group.map((p) => p[right]));
  const partners = partnersOf(pairs);
  for (const f of [...rights.filter((r) => equal.has(r.key)), ...rights.filter((r) => !equal.has(r.key))]) {
    const own = partners.get(f.key) ?? [];
    const met = own.length ? own : across.filter((p) => p[right].key === f.key && !partners.has(p[left].key));
    const same = met.filter((p) => p.meeting === "both");
    const load = (p: JoinPair) => beside.get(p[left].key)?.length ?? 0;
    const [to] = (same.length ? same : met).toSorted((x, y) => load(x) - load(y));
    // Its equal of another gene has a partner of its own: it stands on a line for itself.
    if (to) beside.get(to[left].key)?.push(f);
    else beside.set(f.key, [f]);
  }
  const rows = [...beside].flatMap(([key, held]): BridgeRow[] => {
    const own = lefts.find((f) => f.key === key) ?? null;
    if (!held.length) return [{ left: own, right: null }];
    return held.map((f, i) => ({ left: i ? null : own, right: f }));
  });
  return { key: group.map((p) => p.key).join(" "), rows, pairs, across, partners };
}

/** What is in one list alone, in parts that share a reason, the largest first. */
export interface Alone {
  side: Side;
  count: number;
  parts: readonly { words: string; found: boolean; features: readonly JoinFeature[] }[];
}

export function aloneOf({ alone }: JoinPairs, side: Side, wordsOf: (feature: JoinFeature) => string): Alone {
  const parts = new Map<string, JoinFeature[]>();
  for (const feature of alone[side]) {
    const words = wordsOf(feature);
    const held = parts.get(words);
    if (held) held.push(feature);
    else parts.set(words, [feature]);
  }
  return {
    side,
    count: alone[side].length,
    parts: [...parts]
      .map(([words, features]) => ({ words, found: Boolean(features[0]?.genes.length), features }))
      .sort((x, y) => y.features.length - x.features.length),
  };
}
