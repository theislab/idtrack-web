// The layout of gene ids and the history between them (an answer of `GET /organisms/{organism}/lineages`, or a part of
// one): every id is a level line on one row over the releases at which a version of it is active, from its first release
// to its last; an id takes the row nearest the centre line free from its first release on (the longest-lived of those
// born together first), an id that continues one other id takes that id's row, an id a history edge leads into the free
// row nearest its sources', and a row an id leaves is taken by the next id born on its side, so that no line ever moves
// and the rows a release holds are its ids alive, with the rows left by ids retired until another takes them. Nothing
// here draws: the 404's strip does (components/threadStrip.ts).
import type { LineagesResponse } from "../../api/types";

/** A family's place in the order of its cohort: a hash of its index (Knuth's multiplicative hash), so that families
 *  given one after the other lie scattered through each cohort, never side by side in a band. */
const familyHash = (f: number) => Math.imul(f + 1, 2654435761) >>> 0;

/** Per id, the id it continues, or -1: the source of a history edge one to one into it (the only edge out of its
 *  source across that pair of releases, the only one into it), where the source's last release comes before its own
 *  first. */
function continuations(
  edges: readonly (number | null)[][],
  index: ReadonlyMap<number, number>,
  birth: readonly number[],
  death: readonly number[],
): Int32Array {
  const outs = new Map<string, number>();
  const ins = new Map<string, number>();
  for (const edge of edges) {
    const [a, b, old, now] = edge.map(Number) as [number, number, number, number];
    const key = `${String(old)}|${String(now)}`;
    outs.set(`${String(a)}|${key}`, (outs.get(`${String(a)}|${key}`) ?? 0) + 1);
    ins.set(`${String(b)}|${key}`, (ins.get(`${String(b)}|${key}`) ?? 0) + 1);
  }
  const from = new Int32Array(birth.length).fill(-1);
  for (const edge of edges) {
    const [a, b, old, now] = edge.map(Number) as [number, number, number, number];
    const key = `${String(old)}|${String(now)}`;
    if (outs.get(`${String(a)}|${key}`) !== 1 || ins.get(`${String(b)}|${key}`) !== 1) continue;
    const ka = index.get(old);
    const kb = index.get(now);
    if (ka === undefined || kb === undefined) continue;
    if ((death[a] ?? 0) < (birth[b] ?? 0) && (from[b] ?? -1) === -1) from[b] = a;
  }
  return from;
}

/** Per family (by its index), 1 where it stands on the upper side: the families dealt in the api's order to the side
 *  that holds fewer ids so far, so that the two sides balance. */
function balancedSides(starts: readonly number[]): Uint8Array {
  const sides = new Uint8Array(Math.max(0, starts.length - 1));
  const held = [0, 0];
  for (let f = 0; f < starts.length - 1; f++) {
    const size = (starts[f + 1] ?? 0) - (starts[f] ?? 0);
    const up = (held[0] ?? 0) <= (held[1] ?? 0);
    sides[f] = up ? 1 : 0;
    held[up ? 0 : 1] = (held[up ? 0 : 1] ?? 0) + size;
  }
  return sides;
}

/** A history edge between two ids: its ends (indices into the answer's `ids`), the releases it leaves and reaches (by
 *  index), and whether it is one of a fan of Ensembl's mapping: its source goes to two ids or more across that pair of
 *  releases, or its target comes from two or more (else one id continues another). */
export interface LineageEdge {
  source: number;
  target: number;
  from: number;
  to: number;
  fan: boolean;
}

export interface LineageLayout {
  releases: number[];
  /** The rows in use, at least one: at most one id alive in each at a release. */
  widest: number;
  /** Per id, its row from the top (0 the outermost upper row; -1 an id active at no release). */
  rows: Int32Array;
  /** Per id, its runs of active releases, as `[first, last]` release indices. */
  runs: [number, number][][];
  edges: LineageEdge[];
}

/** The birth of an id active at no release: later than every release. */
const NEVER = Number.MAX_SAFE_INTEGER;

/** The lanes of the two sides, numbered out from the centre line: each id's (-1 none), and how many each side has. The
 *  ids come in the `order` of their births; `upper` says an id's side. */
function placed({
  order,
  birth,
  death,
  predecessor,
  sources,
  upper,
}: {
  order: readonly number[];
  birth: readonly number[];
  death: readonly number[];
  predecessor: Int32Array;
  sources: ReadonlyMap<number, readonly number[]>;
  upper: (id: number) => boolean;
}): { lane: Int32Array; up: number; down: number } {
  const lane = new Int32Array(order.length).fill(-1);
  const busy = { upper: [] as number[], lower: [] as number[] };
  /** The lane an id is drawn to: the median lane of its sources on its side placed so far (-1 none). */
  const anchorOf = (i: number) => {
    const anchors = (sources.get(i) ?? [])
      .filter((a) => upper(a) === upper(i))
      .map((a) => lane[a] ?? -1)
      .filter((l) => l >= 0)
      .sort((p, q) => p - q);
    return anchors.length ? (anchors[Math.floor((anchors.length - 1) / 2)] ?? -1) : -1;
  };
  for (let start = 0; start < order.length;) {
    // One cohort: the ids born at one release; those that continue an id first, then those history edges lead into
    // in the order of their sources' lanes (each then takes the free row nearest), then the others.
    const born = birth[order[start] ?? 0] ?? NEVER;
    let end = start;
    while (end < order.length && (birth[order[end] ?? 0] ?? NEVER) === born) end++;
    const anchor = new Map(order.slice(start, end).map((i) => [i, anchorOf(i)]));
    const cohort = order
      .slice(start, end)
      .map((i, at) => ({ i, at, kept: (predecessor[i] ?? -1) >= 0, near: anchor.get(i) ?? -1 }))
      .sort(
        (p, q) =>
          Number(q.kept) - Number(p.kept) ||
          Number(q.near >= 0) - Number(p.near >= 0) ||
          (p.near >= 0 && q.near >= 0 ? p.near - q.near : 0) ||
          p.at - q.at,
      );
    start = end;
    if (born === NEVER) continue;
    for (const { i, near } of cohort) {
      const rows = upper(i) ? busy.upper : busy.lower;
      const from = predecessor[i] ?? -1;
      const kept = from >= 0 ? (lane[from] ?? -1) : -1;
      const keeps = kept >= 0 && (rows[kept] ?? NEVER) < born;
      const goal = Math.max(0, near);
      let row = keeps ? kept : -1;
      for (let r = 0; !keeps && r < rows.length; r++)
        if ((rows[r] ?? NEVER) < born && (row < 0 || Math.abs(r - goal) < Math.abs(row - goal))) row = r;
      if (row < 0) row = rows.length;
      rows[row] = death[i] ?? 0;
      lane[i] = row;
    }
  }
  return { lane, up: busy.upper.length, down: busy.lower.length };
}

/** The layout of an answer of `GET .../lineages`. */
export function layoutLineages(body: LineagesResponse): LineageLayout {
  const releases = body.releases;
  const index = new Map(releases.map((r, k) => [r, k]));
  const count = body.ids.length;
  const runs = body.active.map((list) =>
    list.flatMap((run): [number, number][] => {
      const a = index.get(run[0] ?? Number.NaN);
      const b = index.get(run[1] ?? Number.NaN);
      return a === undefined || b === undefined ? [] : [[a, b]];
    }),
  );
  // Each id keeps one row for its whole life (a thread is level from its first release to its last): the rows of a
  // side are numbered out from the centre line; an id takes the row nearest the centre that is free from its first
  // release on, the longest-lived of those born together first, so that the short-lived stand outside and the rim
  // retreats as they retire; an id that continues one other id (a history edge one to one) takes that id's row where
  // it is free, so that a renamed gene is one level line; an id that history edges lead into takes the free row nearest
  // the rows of their sources (their median), so that a split or a merge is drawn short. A row an id leaves is taken by the next id born on its side;
  // no line ever moves into it. Each family stands on one side of the centre line, the sides balanced by their ids.
  const familyFirst = new Int32Array(count);
  const fstarts = [...body.family_starts, count];
  for (let f = 0; f < fstarts.length - 1; f++)
    for (let i = fstarts[f] ?? 0; i < (fstarts[f + 1] ?? 0); i++) familyFirst[i] = f;
  const birth = runs.map((list) => Math.min(NEVER, ...list.map(([a]) => a)));
  const death = runs.map((list) => Math.max(-1, ...list.map(([, b]) => b)));
  const predecessor = continuations(body.edges, index, birth, death);
  const upperFamily = balancedSides(fstarts);
  const upper = (i: number) => upperFamily[familyFirst[i] ?? 0] === 1;
  const order = Array.from({ length: count }, (_, i) => i).sort(
    (p, q) =>
      (birth[p] ?? 0) - (birth[q] ?? 0) ||
      (death[q] ?? 0) - (birth[q] ?? 0) - ((death[p] ?? 0) - (birth[p] ?? 0)) ||
      familyHash(familyFirst[p] ?? 0) - familyHash(familyFirst[q] ?? 0) ||
      p - q,
  );
  // Per id, the ids its history edges come from: a new id takes the free row nearest theirs.
  const sources = new Map<number, number[]>();
  for (const edge of body.edges) {
    const a = Number(edge[0]);
    const b = Number(edge[1]);
    if (a === b) continue;
    const list = sources.get(b) ?? [];
    list.push(a);
    sources.set(b, list);
  }
  const { lane, up, down } = placed({ order, birth, death, predecessor, sources, upper });
  // The rows from the top down: the upper side's outermost first.
  const active = (i: number, k: number) => (runs[i] ?? []).some(([a, b]) => a <= k && k <= b);
  const fan = fanReader(body.edges);
  return {
    releases,
    widest: Math.max(1, up + down),
    rows: lane.map((l, i) => (l < 0 ? -1 : upper(i) ? up - 1 - l : up + l)),
    runs,
    edges: body.edges.flatMap((edge): LineageEdge[] => {
      const [source, target, old, now] = edge.map(Number) as [number, number, number, number];
      const from = index.get(old);
      const to = index.get(now);
      if (from === undefined || to === undefined || !active(source, from) || !active(target, to)) return [];
      return [{ source, target, from, to, fan: fan(source, target, old, now) }];
    }),
  };
}

/** Whether a history edge is one of a fan (`LineageEdge.fan`). */
function fanReader(edges: readonly (number | null)[][]): (a: number, b: number, old: number, now: number) => boolean {
  const ends = new Map<string, number>();
  const outOf = (a: number, old: number, now: number) => `out|${String(a)}|${String(old)}|${String(now)}`;
  const into = (b: number, old: number, now: number) => `in|${String(b)}|${String(old)}|${String(now)}`;
  for (const edge of edges) {
    const [a, b, old, now] = edge.map(Number) as [number, number, number, number];
    for (const key of [outOf(a, old, now), into(b, old, now)]) ends.set(key, (ends.get(key) ?? 0) + 1);
  }
  return (a, b, old, now) => (ends.get(outOf(a, old, now)) ?? 0) > 1 || (ends.get(into(b, old, now)) ?? 0) > 1;
}
