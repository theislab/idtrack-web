// The layout of the home's lineage field (`GET /organisms/{organism}/lineages`): every gene id given is a line over the
// releases at which a version of it is active. At each release the active ids stand in one fixed order (by the release
// they began at, then whole families in the order of a hash of their place), centred on the axis, so that the field's
// outline at a release is the number of ids alive there (a cohort that begins at a release opening to its room over
// its first releases) and every line bends as ids are born and retired around it. Coordinates are
// fractions: x from 0 (the graph's first release) to 1 (its last), y from -0.5 to 0.5 of the field's height, the
// widest release filling it. Nothing here draws; the renderer (components/hero/field.ts) reads the typed arrays.
import type { LineagesResponse } from "../../api/types";

/** A segment's floats: x0, y0, x1, y1, its fade (0 none, 1 in, 2 out), and its line's era plus phase: the whole part
 *  the era of the id (the assembly that served the release it began at, 0 the first), the fraction its phase (from
 *  its index). */
export const SEGMENT_FLOATS = 6;
/** An edge's floats: x0, y0, x1, y1, its kind (0 one to one, 1 a fan of Ensembl's mapping), and the era plus phase of
 *  the id it leaves (so that light travelling along that id's line follows the edge to the other id). */
export const EDGE_FLOATS = 6;
/** A dot's floats: x, y, and the era plus phase of its id's line. */
export const DOT_FLOATS = 3;
/** How a cohort (the ids that begin at one release) opens from the outline's edge to its own room: it stands on the
 *  edge of the ids already there and opens evenly over its first releases, at least `COHORT_EASE` of them (at the
 *  first, half of its room; at the second, all of it), and over as many more as keep the outline from growing by more
 *  than `MAX_OPEN` of the field's height at one release (human 113: 16 878 new ids; pig 90, the first release of
 *  Sscrofa11.1). */
export const COHORT_EASE = 2;
export const MAX_OPEN = 0.05;

/** A family's place in the order of its cohort: a hash of its index (Knuth's multiplicative hash), so that families
 *  the api gives together (the showcase's first) lie scattered through each cohort, never side by side in a band. */
const familyHash = (f: number) => Math.imul(f + 1, 2654435761) >>> 0;

export interface LineageLayout {
  releases: number[];
  /** Ids given, and all ids of the graph. */
  shown: number;
  genes: number;
  /** Per release (by index): the active ids from the top edge to the bottom (indices into `ids`). */
  columns: Int32Array[];
  /** The most ids active at one release (the field's height). */
  widest: number;
  /** Per release (by index), the y of the field's top edge there: its outermost line, half a line out (-0.5 at the
   *  widest release; 0 where no id is active). */
  top: Float32Array;
  /** Per id, the y of the id at each release index (NaN where it is not active), row-major: id * releases + k. */
  y: Float32Array;
  segments: Float32Array;
  /** Per id, its first segment (ids' segments are contiguous, in the order of the ids); length ids + 1. */
  segmentStart: Int32Array;
  edges: Float32Array;
  /** Per id, its first edge (edges stand with their family, the family's from its first id); length ids + 1. */
  edgeStart: Int32Array;
  /** The new versions: x, y and the line's era plus phase per dot (`DOT_FLOATS`). */
  dots: Float32Array;
  /** Per edge (in the order of `edges`): the release index it leaves from; its part in its fans (0 not a fan, 1 an outer
   *  curve of a fan out of its source or into its target, 2 an inner curve); and a hash of its source id in [0, 1), by
   *  which the renderer chooses the inner curves it draws where a gap holds more fans than it has pixels. */
  edgeGap: Int32Array;
  edgeRole: Uint8Array;
  edgeHash: Float32Array;
  /** Per release index, the fan curves of the gap from it to the next release. */
  fanGaps: Int32Array;
  /** Per id, its family's first and last id (inclusive). */
  familyOf: Int32Array;
  familyStarts: number[];
  /** The ids of the families of the showcase's journeys come first: those before this index. */
  focusIds: number;
  /** The eras the ids began in (the graph's assemblies). */
  eras: number;
  /** Counts of what is drawn, for the caption and the text alternative. */
  counts: { versions: number; edges: number; fans: number; families: number; singles: number };
  ids: string[];
  /** Per id, its runs of active releases, flat (`first, last` pairs), from `runStart[id]` to `runStart[id + 1]`. */
  runs: Int32Array;
  runStart: Int32Array;
  versionCounts: Int32Array;
  /** What the renderer draws: every id's line, the showcase's journeys' lines (drawn stronger) and the lines that
   *  carry the travelling light, simplified (`simplified`); the edges and the dots that light reaches on them. */
  lines: { all: Lines; focal: Lines; pulses: Lines };
  pulseEdges: Float32Array;
  pulseDots: Float32Array;
  /** The tolerance of `simplified` for this layout (a quarter of the gap between two lines). */
  tolerance: number;
}

/** What the page asks of its worker (./lineageWorker.ts): the api's answer as sent, the first releases of the
 *  graph's later assemblies, and the answers of `GET .../lineages?id=` for families to add (as sent). */
export interface LayoutAsk {
  raw: string;
  eras: number[];
  more?: string[];
}

/** An identifier as the field names its ids: its stable id, without version, in upper case. */
export function stableName(name: string): string {
  return name
    .trim()
    .replace(/\.\d+$/, "")
    .toUpperCase();
}

/** A sample of lineages with more families added after its own (each the answer of `GET .../lineages?id=`, its whole
 *  family): those whose ids the sample or an earlier one already holds are left out, so that no id is drawn twice. */
export function withFamilies(body: LineagesResponse, more: readonly LineagesResponse[]): LineagesResponse {
  const held = new Set(body.ids.map(stableName));
  const out = {
    ...body,
    ids: [...body.ids],
    family_starts: [...body.family_starts],
    active: [...body.active],
    versions: [...body.versions],
    edges: [...body.edges],
  };
  for (const family of more) {
    if (family.ids.some((id) => held.has(stableName(id)))) continue;
    const offset = out.ids.length;
    out.family_starts.push(...family.family_starts.map((f) => f + offset));
    out.ids.push(...family.ids);
    out.active.push(...family.active);
    out.versions.push(...family.versions);
    out.edges.push(...family.edges.map(([a, b, ...rest]) => [Number(a) + offset, Number(b) + offset, ...rest]));
    out.families += family.family_starts.length;
    for (const id of family.ids) held.add(stableName(id));
  }
  return out;
}

/** Segments to draw: those drawn as straight lines (two vertices each) and those drawn as curves. */
export interface Lines {
  straight: Float32Array;
  curved: Float32Array;
}

/** The ids whose lines carry the travelling light: the ids of the showcase's journeys first (the focal threads),
 *  then every id of a family with an edge (the convoluted lineages), then others spread through the field, `most` in
 *  all. */
function pulseIds(layout: Pick<LineageLayout, "focusIds" | "familyStarts" | "shown">, most: number): number[] {
  const chosen: number[] = [];
  for (let i = 0; i < layout.focusIds && chosen.length < most * 0.4; i++) chosen.push(i);
  const starts = [...layout.familyStarts, layout.shown];
  for (let f = 0; f < starts.length - 1 && chosen.length < most * 0.6; f++) {
    const first = starts[f] ?? 0;
    const last = (starts[f + 1] ?? 0) - 1;
    if (last > first) for (let i = first; i <= last && chosen.length < most * 0.6; i++) chosen.push(i);
  }
  const step = Math.max(1, Math.floor(layout.shown / Math.max(1, most - chosen.length)));
  const taken = new Set(chosen);
  for (let i = 0; i < layout.shown && chosen.length < most; i += step) if (!taken.has(i)) chosen.push(i);
  return chosen;
}

/** The segments of some ids, simplified for drawing: a run of segments of one id whose height changes by less than
 *  `tolerance` at each release (a shift of a fraction of a pixel) is one straight segment, drawn with two vertices;
 *  the others are curves. On a laptop's GPU it saves little; in software rendering it is the difference between
 *  seconds and a fraction of one. Made here, with the layout (in the page's worker), not on the page's thread. */
export function simplified(
  layout: Pick<LineageLayout, "segments" | "segmentStart">,
  ids: Iterable<number>,
  tolerance: number,
): Lines {
  const straight: number[] = [];
  const curved: number[] = [];
  const seg = layout.segments;
  for (const i of ids) {
    const a = layout.segmentStart[i] ?? 0;
    const b = layout.segmentStart[i + 1] ?? 0;
    let run: number[] | null = null;
    const flush = () => {
      if (run) straight.push(...run);
      run = null;
    };
    for (let k = a; k < b; k++) {
      const o = k * SEGMENT_FLOATS;
      const x0 = seg[o] ?? 0;
      const y0 = seg[o + 1] ?? 0;
      const x1 = seg[o + 2] ?? 0;
      const y1 = seg[o + 3] ?? 0;
      const fade = seg[o + 4] ?? 0;
      const meta = seg[o + 5] ?? 0;
      if (fade !== 0) {
        flush();
        straight.push(x0, y0, x1, y1, fade, meta);
      } else if (Math.abs(y1 - y0) < tolerance) {
        const r: number[] | null = run;
        if (r && Math.abs((r[2] ?? 0) - x0) < 1e-6) {
          r[2] = x1;
          r[3] = y1;
        } else {
          flush();
          run = [x0, y0, x1, y1, 0, meta];
        }
      } else {
        flush();
        curved.push(x0, y0, x1, y1, 0, meta);
      }
    }
    flush();
  }
  return { straight: Float32Array.from(straight), curved: Float32Array.from(curved) };
}

/** A fraction of the axis for a release index: releases evenly spaced (Ensembl's releases are consecutive numbers). */
const xOf = (k: number, n: number) => (n > 1 ? k / (n - 1) : 0.5);

/** The layout; `eras` are the first releases of the graph's assemblies after the first (an id's era is how many of
 *  them its first release has reached). */
export function layoutLineages(body: LineagesResponse, eras: readonly number[] = []): LineageLayout {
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
  // Growth rings: each family on one side of the centre line (by the parity of its place in the api's order, which
  // is a hash), and on each side, at each release, the active ids by the release they began at (the oldest nearest the
  // centre), then by a hash of their family's place (`familyHash`), then by id. The order on a side never changes, so
  // no two lines cross; an id born later enters at the edge, and lines close in where ids are retired.
  const familyFirst = new Int32Array(count);
  const fstarts = [...body.family_starts, count];
  for (let f = 0; f < fstarts.length - 1; f++)
    for (let i = fstarts[f] ?? 0; i < (fstarts[f + 1] ?? 0); i++) familyFirst[i] = f;
  const birth = new Int32Array(count).fill(n);
  for (let i = 0; i < count; i++)
    for (let k = 0; k < n; k++)
      if (on[i * n + k]) {
        birth[i] = k;
        break;
      }
  const order = Array.from({ length: count }, (_, i) => i).sort(
    (p, q) =>
      (birth[p] ?? 0) - (birth[q] ?? 0) ||
      familyHash(familyFirst[p] ?? 0) - familyHash(familyFirst[q] ?? 0) ||
      (familyFirst[p] ?? 0) - (familyFirst[q] ?? 0) ||
      p - q,
  );
  const side = (i: number) => ((familyFirst[i] ?? 0) % 2 === 0 ? -1 : 1);
  let widest = 1;
  const above = new Int32Array(n);
  const below = new Int32Array(n);
  for (let k = 0; k < n; k++)
    for (let i = 0; i < count; i++) {
      if (!on[i * n + k]) continue;
      if (side(i) < 0) above[k] = (above[k] ?? 0) + 1;
      else below[k] = (below[k] ?? 0) + 1;
    }
  for (let k = 0; k < n; k++) widest = Math.max(widest, 2 * Math.max(above[k] ?? 0, below[k] ?? 0));
  const opening = cohortOpening(count, n, birth, (i) => side(i) < 0, widest);
  const y = new Float32Array(count * n).fill(Number.NaN);
  const columns: Int32Array[] = [];
  const edgeTop = new Float32Array(n);
  for (let k = 0; k < n; k++) {
    // On each side, in the order above, each id one line further out than the last; a cohort (the ids that began at
    // one release) stands closer together over its first releases, opening on the edge of the older ids to its own
    // room (`cohortOpening`), so that the outline flares where many ids begin at once instead of stepping.
    const sides = { top: { ids: [] as number[], at: 0 }, bottom: { ids: [] as number[], at: 0 } };
    let cohort = -1;
    let ease = 1;
    const rank = { top: 0, bottom: 0 };
    for (const i of order) {
      if (!on[i * n + k]) continue;
      if ((birth[i] ?? 0) !== cohort) {
        cohort = birth[i] ?? 0;
        sides.top.at += rank.top * ease;
        sides.bottom.at += rank.bottom * ease;
        rank.top = 0;
        rank.bottom = 0;
        ease = Math.min(1, (k - cohort + 1) / (opening[cohort] ?? COHORT_EASE));
      }
      const upper = side(i) < 0;
      const s = upper ? sides.top : sides.bottom;
      const r = upper ? rank.top++ : rank.bottom++;
      y[i * n + k] = ((upper ? -1 : 1) * (s.at + r * ease + 0.5)) / widest;
      s.ids.push(i);
    }
    // The column from the top edge down: the upper side outermost first, then the lower side.
    columns.push(Int32Array.from([...sides.top.ids.reverse(), ...sides.bottom.ids]));
    const outer = sides.top.ids[0];
    edgeTop[k] = outer === undefined ? 0 : (y[outer * n + k] ?? 0) - 0.5 / widest;
  }
  // Segments: one per pair of consecutive releases an id is active at; a short lead-in where an id begins after the
  // graph's first release, a lead-out where it ends before the last (half a release, fading).
  const segments: number[] = [];
  const segmentStart = new Int32Array(count + 1);
  const half = n > 1 ? 0.5 / (n - 1) : 0;
  const metaOf = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    const firstRelease = releases[birth[i] ?? 0] ?? 0;
    const era = eras.filter((e) => firstRelease >= e).length;
    metaOf[i] = era + ((((i * 0.6180339887) % 1) + 1) % 1) * 0.999;
  }
  for (let i = 0; i < count; i++) {
    segmentStart[i] = segments.length / SEGMENT_FLOATS;
    const phase = metaOf[i] ?? 0;
    for (let k = 0; k < n; k++) {
      if (!on[i * n + k]) continue;
      const yk = y[i * n + k] ?? 0;
      const before = k > 0 && on[i * n + k - 1];
      const after = k < n - 1 && on[i * n + k + 1];
      if (!before && k > 0) segments.push(xOf(k, n) - half, yk, xOf(k, n), yk, 1, phase);
      if (after) segments.push(xOf(k, n), yk, xOf(k + 1, n), y[i * n + k + 1] ?? 0, 0, phase);
      else if (k < n - 1) segments.push(xOf(k, n), yk, xOf(k, n) + half, yk, 2, phase);
    }
  }
  segmentStart[count] = segments.length / SEGMENT_FLOATS;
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
  const edgeSources: number[] = [];
  const edgeGap: number[] = [];
  const edgeRole: number[] = [];
  const fanGaps = new Int32Array(n);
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
      if (role) {
        fans++;
        fanGaps[ka] = (fanGaps[ka] ?? 0) + 1;
      }
      drawnEdges++;
      edges.push(xOf(ka, n), ya, xOf(kb, n), yb, role ? 1 : 0, metaOf[a] ?? 0);
      edgeSources.push(a);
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
      dots.push(xOf(k, n), yk, metaOf[i] ?? 0);
      dotOwners.push(i);
    }
  });
  // Within a quarter of the gap between two lines, a run is drawn straight.
  const tolerance = 0.25 / widest;
  const range = (from: number, to: number) => Array.from({ length: Math.max(0, to - from) }, (_, i) => from + i);
  const focusIds = body.family_starts[body.focus_families] ?? count;
  const drawing = { segments: Float32Array.from(segments), segmentStart };
  const lit = pulseIds({ focusIds, familyStarts: body.family_starts, shown: count }, count > 2500 ? 420 : 200);
  const lines = {
    all: simplified(drawing, range(0, count), tolerance),
    focal: simplified(drawing, range(0, focusIds), tolerance),
    pulses: simplified(drawing, lit, tolerance),
  };
  const litSet = new Set(lit);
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
    top: edgeTop,
    y,
    segments: drawing.segments,
    segmentStart,
    edges: edgeArray,
    edgeStart,
    dots: dotArray,
    edgeGap: Int32Array.from(edgeGap),
    edgeRole: Uint8Array.from(edgeRole),
    edgeHash: Float32Array.from(edgeSources, unitHash),
    fanGaps,
    familyOf,
    familyStarts: body.family_starts,
    focusIds,
    eras: eras.length + 1,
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
    lines,
    pulseEdges: rowsOf(edgeArray, EDGE_FLOATS, (row) => litSet.has(edgeSources[row] ?? -1)),
    pulseDots: rowsOf(dotArray, DOT_FLOATS, (row) => litSet.has(dotOwners[row] ?? -1)),
    tolerance,
  };
}

/** The rows of a flat array (`stride` floats each) that `keep` keeps. */
function rowsOf(data: Float32Array, stride: number, keep: (row: number) => boolean): Float32Array {
  const out: number[] = [];
  for (let r = 0; r < data.length / stride; r++) if (keep(r)) out.push(...data.subarray(r * stride, (r + 1) * stride));
  return Float32Array.from(out);
}

/** Per release index, the releases over which the cohort that begins there opens (`COHORT_EASE`, `MAX_OPEN`): its
 *  ids at that release on the side that holds more of them, against the field's height. */
function cohortOpening(
  count: number,
  n: number,
  birth: Int32Array,
  upper: (i: number) => boolean,
  widest: number,
): Int32Array {
  const sizes = new Int32Array(2 * n);
  for (let i = 0; i < count; i++) {
    const b = birth[i] ?? n;
    if (b < n) sizes[2 * b + (upper(i) ? 0 : 1)] = (sizes[2 * b + (upper(i) ? 0 : 1)] ?? 0) + 1;
  }
  return Int32Array.from({ length: n }, (_, b) => {
    const rise = Math.max(sizes[2 * b] ?? 0, sizes[2 * b + 1] ?? 0) / widest;
    return Math.max(COHORT_EASE, Math.ceil(rise / MAX_OPEN - 1e-9));
  });
}

/** A number's hash in [0, 1) (a multiplicative hash), the same wherever the layout is made. */
const unitHash = (i: number) => (Math.imul(i + 1, 2246822519) >>> 0) / 4294967296;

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
