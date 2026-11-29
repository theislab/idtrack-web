// The layout of a graph's lineage field (`GET /organisms/{organism}/lineages`): every gene id given is a level line on
// one row of the field over the releases at which a version of it is active, from its first release to its last; an
// id takes the row nearest the centre line free from its first release on (the longest-lived of those born together
// first), an id that continues one other id takes that id's row, an id a history edge leads into the free row nearest
// its sources', and a row an id leaves is taken by the next id born on its side, so that no line ever moves and the rows a release holds are its ids alive, with the rows left by ids
// retired until another takes them. Coordinates are fractions: x from 0 (the graph's first release) to 1 (its last), y
// from -0.5 to 0.5 of the field's height, the rows filling it. Nothing here draws; the renderer
// (components/explore/field.ts) reads the typed arrays.
import type { LineagesResponse } from "../../api/types";

/** An edge's floats: x0, y0, x1, y1 and its kind (0 one to one, 1 a fan of Ensembl's mapping). */
export const EDGE_FLOATS = 5;
/** A dot's floats: x and y. */
export const DOT_FLOATS = 2;
/** A family's place in the order of its cohort: a hash of its index (Knuth's multiplicative hash), so that families
 *  the api gives together (the showcase's first) lie scattered through each cohort, never side by side in a band. */
const familyHash = (f: number) => Math.imul(f + 1, 2654435761) >>> 0;

/** Per id, the id it continues, or -1: the source of a history edge one to one into it (the only edge out of its
 *  source across that pair of releases, the only one into it), where the source's last release comes before its own
 *  first. */
function continuations(
  edges: readonly (number | null)[][],
  index: ReadonlyMap<number, number>,
  birth: Int32Array,
  death: Int32Array,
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

export interface LineageLayout {
  releases: number[];
  /** Ids given, and all ids of the graph. */
  shown: number;
  genes: number;
  /** Per release (by index): the active ids from the top edge to the bottom (indices into `ids`). */
  columns: Int32Array[];
  /** The rows of the field (its height): every row an id holds, at most one id alive in it at a release. */
  widest: number;
  /** Per id, its row from the top edge (0 the outermost upper row; -1 an id active at no release). */
  rows: Int32Array;
  /** Per id, the y of the id at each release index (NaN where it is not active), row-major: id * releases + k. */
  y: Float32Array;
  edges: Float32Array;
  /** Per id, its first edge (edges stand with their family, the family's from its first id); length ids + 1. */
  edgeStart: Int32Array;
  /** The new versions: x and y per dot (`DOT_FLOATS`). */
  dots: Float32Array;
  /** Per edge (in the order of `edges`): the release index it leaves from, and its part in its fans (0 not a fan, 1 an
   *  outer curve of a fan out of its source or into its target, 2 an inner curve). */
  edgeGap: Int32Array;
  /** Per edge (in the order of `edges`): its source id and its target id. */
  edgeIds: Int32Array;
  edgeRole: Uint8Array;
  /** Per id, its family's first and last id (inclusive). */
  familyOf: Int32Array;
  /** The ids of the families of the showcase's journeys come first: those before this index. */
  focusIds: number;
  /** Counts of what is drawn, for the caption and the text alternative. */
  counts: { versions: number; edges: number; fans: number; families: number; singles: number };
  ids: string[];
  /** Per id, its runs of active releases, flat (`first, last` pairs), from `runStart[id]` to `runStart[id + 1]`. */
  runs: Int32Array;
  runStart: Int32Array;
  versionCounts: Int32Array;
  /** Per dot (in the order of `dots`), the id it is a new version of. */
  dotOwners: Int32Array;
}

/** What the page asks of its worker (./lineageWorker.ts): the api's answer as sent. */
export interface LayoutAsk {
  raw: string;
}

/** An identifier as the field names its ids: its stable id, without version, in upper case. */
export function stableName(name: string): string {
  return name
    .trim()
    .replace(/\.\d+$/, "")
    .toUpperCase();
}

/** A fraction of the axis for a release index: releases evenly spaced (Ensembl's releases are consecutive numbers). */
const xOf = (k: number, n: number) => (n > 1 ? k / (n - 1) : 0.5);

/** The layout of an answer of `GET .../lineages`. */
export function layoutLineages(body: LineagesResponse): LineageLayout {
  const releases = body.releases;
  const n = releases.length;
  const index = new Map(releases.map((r, k) => [r, k]));
  const count = body.ids.length;
  // Which releases each id is active at, by index.
  const on = new Uint8Array(count * n);
  body.active.forEach((runs, i) => {
    for (const run of runs) {
      const a = index.get(run[0] ?? Number.NaN);
      const b = index.get(run[1] ?? Number.NaN);
      if (a === undefined || b === undefined) continue;
      for (let k = a; k <= b; k++) on[i * n + k] = 1;
    }
  });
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
  const birth = new Int32Array(count).fill(n);
  const death = new Int32Array(count).fill(-1);
  for (let i = 0; i < count; i++)
    for (let k = 0; k < n; k++)
      if (on[i * n + k]) {
        if (birth[i] === n) birth[i] = k;
        death[i] = k;
      }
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
  const lane = new Int32Array(count).fill(-1);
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
    const born = birth[order[start] ?? 0] ?? n;
    let end = start;
    while (end < order.length && (birth[order[end] ?? 0] ?? n) === born) end++;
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
    if (born >= n) continue;
    for (const { i, near } of cohort) {
      const rows = upper(i) ? busy.upper : busy.lower;
      const from = predecessor[i] ?? -1;
      const kept = from >= 0 ? (lane[from] ?? -1) : -1;
      const keeps = kept >= 0 && (rows[kept] ?? n) < born;
      const goal = Math.max(0, near);
      let row = keeps ? kept : -1;
      for (let r = 0; !keeps && r < rows.length; r++)
        if ((rows[r] ?? n) < born && (row < 0 || Math.abs(r - goal) < Math.abs(row - goal))) row = r;
      if (row < 0) row = rows.length;
      rows[row] = death[i] ?? 0;
      lane[i] = row;
    }
  }
  // The rows from the top edge down: the upper side's outermost first; the field centred on the rows in use, its
  // height the rows of both sides.
  const rowsUp = busy.upper.length;
  const rowsDown = busy.lower.length;
  const widest = Math.max(1, rowsUp + rowsDown);
  /** A row's place from the top edge (0 the outermost upper row). */
  const rowOf = (i: number) => (upper(i) ? rowsUp - 1 - (lane[i] ?? 0) : rowsUp + (lane[i] ?? 0));
  const y = new Float32Array(count * n).fill(Number.NaN);
  const rowIndex = new Int32Array(count).fill(-1);
  for (let i = 0; i < count; i++) {
    if ((lane[i] ?? -1) < 0) continue;
    rowIndex[i] = rowOf(i);
    const yi = (rowOf(i) + 0.5) / widest - 0.5;
    for (let k = 0; k < n; k++) if (on[i * n + k]) y[i * n + k] = yi;
  }
  const columns: Int32Array[] = [];
  for (let k = 0; k < n; k++) {
    const column: number[] = [];
    for (let i = 0; i < count; i++) if (on[i * n + k]) column.push(i);
    column.sort((p, q) => (rowIndex[p] ?? 0) - (rowIndex[q] ?? 0));
    columns.push(Int32Array.from(column));
  }
  const fanOf = fanReader(body.edges, (i, release) => {
    const k = index.get(release);
    return k === undefined ? Number.NaN : (y[i * n + k] ?? Number.NaN);
  });
  const familyOf = new Int32Array(count * 2);
  const starts = [...body.family_starts, count];
  for (let f = 0; f < starts.length - 1; f++)
    for (let i = starts[f] ?? 0; i < (starts[f + 1] ?? 0); i++) {
      familyOf[2 * i] = starts[f] ?? 0;
      familyOf[2 * i + 1] = (starts[f + 1] ?? 1) - 1;
    }
  const edges: number[] = [];
  const edgeIdPairs: number[] = [];
  const edgeGap: number[] = [];
  const edgeRole: number[] = [];
  const edgeStart = new Int32Array(count + 1);
  let fans = 0;
  let drawnEdges = 0;
  // Edges in the order of their family's first id, so that a family's edges are contiguous.
  const firstOf = (edge: (number | null)[]) => familyOf[2 * Number(edge[0])] ?? 0;
  const byFamily = [...body.edges].sort((p, q) => firstOf(p) - firstOf(q));
  let cursor = 0;
  for (let i = 0; i < count; i++) {
    edgeStart[i] = edges.length / EDGE_FLOATS;
    for (let edge = byFamily[cursor]; edge && firstOf(edge) === i; edge = byFamily[cursor]) {
      const [a, b, old, now] = edge.map(Number) as [number, number, number, number];
      cursor++;
      const ka = index.get(old);
      const kb = index.get(now);
      if (ka === undefined || kb === undefined) continue;
      const ya = y[a * n + ka];
      const yb = y[b * n + kb];
      if (ya === undefined || yb === undefined || Number.isNaN(ya) || Number.isNaN(yb)) continue;
      const role = fanOf(a, b, old, now);
      if (role) fans++;
      drawnEdges++;
      edges.push(xOf(ka, n), ya, xOf(kb, n), yb, role ? 1 : 0);
      edgeIdPairs.push(a, b);
      edgeGap.push(ka);
      edgeRole.push(role);
    }
  }
  edgeStart[count] = edges.length / EDGE_FLOATS;
  const dots: number[] = [];
  const dotOwners: number[] = [];
  const versionCounts = new Int32Array(count);
  body.versions.forEach((list, i) => {
    versionCounts[i] = list.length;
    for (const release of list) {
      const k = index.get(release);
      if (k === undefined) continue;
      const yk = y[i * n + k];
      if (yk === undefined || Number.isNaN(yk)) continue;
      dots.push(xOf(k, n), yk);
      dotOwners.push(i);
    }
  });
  const focusIds = body.family_starts[body.focus_families] ?? count;
  const edgeArray = Float32Array.from(edges);
  const dotArray = Float32Array.from(dots);
  const singles = [...body.family_starts, count].reduce(
    (sum, start, f, all) => sum + (f > 0 && start - (all[f - 1] ?? 0) === 1 ? 1 : 0),
    0,
  );
  return {
    releases,
    shown: count,
    genes: body.genes,
    columns,
    widest,
    rows: rowIndex,
    y,
    edges: edgeArray,
    edgeStart,
    dots: dotArray,
    edgeGap: Int32Array.from(edgeGap),
    edgeIds: Int32Array.from(edgeIdPairs),
    edgeRole: Uint8Array.from(edgeRole),
    familyOf,
    focusIds,
    counts: {
      versions: dots.length / DOT_FLOATS,
      edges: drawnEdges,
      fans,
      families: body.family_starts.length,
      singles,
    },
    ids: body.ids,
    ...flatRuns(body.active),
    versionCounts,
    dotOwners: Int32Array.from(dotOwners),
  };
}

/** Each history edge's part in Ensembl's fans: 0 where it is the one edge of its source across its pair of releases
 *  and the one edge into its target there (one id continued by another); else a fan (the mapping fanning out of a
 *  version to two or more ids, or in from two or more), 1 where the edge is an outer curve of its source's fan out or
 *  of its target's fan in (the farthest of its targets or sources up or down, by `yOf`), 2 an inner curve. */
function fanReader(
  edges: readonly (number | null)[][],
  yOf: (id: number, release: number) => number,
): (a: number, b: number, old: number, now: number) => 0 | 1 | 2 {
  const outs = new Map<string, { n: number; lo: number; hi: number }>();
  const ins = new Map<string, { n: number; lo: number; hi: number }>();
  const add = (map: typeof outs, key: string, at: number) => {
    const s = map.get(key) ?? { n: 0, lo: Infinity, hi: -Infinity };
    map.set(key, { n: s.n + 1, lo: Math.min(s.lo, at), hi: Math.max(s.hi, at) });
  };
  for (const edge of edges) {
    const [a, b, old, now] = edge.map(Number) as [number, number, number, number];
    add(outs, `${String(a)}|${String(old)}|${String(now)}`, yOf(b, now));
    add(ins, `${String(b)}|${String(old)}|${String(now)}`, yOf(a, old));
  }
  return (a, b, old, now) => {
    const out = outs.get(`${String(a)}|${String(old)}|${String(now)}`);
    const into = ins.get(`${String(b)}|${String(old)}|${String(now)}`);
    if ((out?.n ?? 0) < 2 && (into?.n ?? 0) < 2) return 0;
    const yb = yOf(b, now);
    const ya = yOf(a, old);
    const outer =
      ((out?.n ?? 0) > 1 && (yb === out?.lo || yb === out?.hi)) ||
      ((into?.n ?? 0) > 1 && (ya === into?.lo || ya === into?.hi));
    return outer ? 1 : 2;
  };
}

/** The id under a point of the field (fractions as above), or -1: the nearest release, then the id whose line there
 *  is nearest in height, within a line and a half. */
export function idAt(layout: LineageLayout, x: number, y: number): number {
  const n = layout.releases.length;
  const k = Math.round(Math.min(1, Math.max(0, x)) * (n - 1));
  const column = layout.columns[k];
  if (!column?.length) return -1;
  const at = (j: number) => layout.y[(column[j] ?? 0) * n + k] ?? 0;
  let lo = 0;
  let hi = column.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (at(mid) < y) lo = mid + 1;
    else hi = mid;
  }
  const best = [lo - 1, lo]
    .filter((j) => j >= 0 && j < column.length)
    .sort((p, q) => Math.abs(at(p) - y) - Math.abs(at(q) - y))[0];
  if (best === undefined || Math.abs(at(best) - y) > 1.5 / layout.widest + 0.004) return -1;
  return column[best] ?? -1;
}

/** The runs of every id in two typed arrays (sent from a worker without copying thousands of small arrays). */
function flatRuns(active: number[][][]): { runs: Int32Array; runStart: Int32Array } {
  const runStart = new Int32Array(active.length + 1);
  const flat: number[] = [];
  active.forEach((list, i) => {
    runStart[i] = flat.length;
    for (const run of list) flat.push(run[0] ?? 0, run[1] ?? 0);
  });
  runStart[active.length] = flat.length;
  return { runs: Int32Array.from(flat), runStart };
}

/** The runs of one id as `[first, last]` pairs. */
export function runsOf(layout: LineageLayout, id: number): [number, number][] {
  const out: [number, number][] = [];
  for (let r = layout.runStart[id] ?? 0; r < (layout.runStart[id + 1] ?? 0); r += 2)
    out.push([layout.runs[r] ?? 0, layout.runs[r + 1] ?? 0]);
  return out;
}
