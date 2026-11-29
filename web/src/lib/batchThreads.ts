// "Through the releases" as threads (DESIGN.md, "The batch and the names"; the path grammar, a figure of lives): each
// identifier of the list with an answer is one level thread on the plain linear rule over the graph's releases, from
// the release it is read at to its target (wider where its best path steps beyond them), stacked in the order of the
// list. Where the rows have room (`KNOTS_FROM` px), the thread carries its lineage folded flat: the marks of
// `lineageOf` (the release read, each step at the boundary it stands at, a bridge's ends, the answer), each the
// engine's `Mark` at the miniature's size; under that pitch the threads are lines alone. Above `DENSE` threads they are
// added up on a canvas, each thread spread over its own row, and their density mapped as the lineage fields map it
// (1 − e^−d): a thousand identifiers are a field, and a field of threads that all share their two ends is one bundle.
// Every mark is read from the batch's answer.
import { lineageOf, type KnotKind } from "./path/lineage";
import { readAt, type BatchRow, type BatchSummary } from "./batchTable";
import { groupedInteger } from "./numbers";

/** A mark on a thread: its kind, and its place along time (release `r`, at `at` of its column: 0 the centre, 0.5 the
 *  boundary with the next release). */
export interface ThreadMark {
  kind: KnotKind;
  r: number;
  at: number;
}

export interface Thread {
  /** The row's place in the list. */
  index: number;
  /** The release the identifier is read at, and its target. */
  from: number;
  to: number;
  /** In the order of the walk: the release read first, the answer last. */
  marks: ThreadMark[];
  /** The thread's two ends along time, in releases (a mark's place: `r + at`). */
  lo: number;
  hi: number;
}

/** Above this many threads, the figure is a field of density on a canvas. */
export const DENSE = 140;
/** The threads' pitch: 280 px over their count, between 2 and 12 px; from `KNOTS_FROM` px a row has room for the
 *  marks of the miniature (its tallest, a re-mapping's arc, stays inside its row), and a list of up to `ROOMY` rows
 *  takes that pitch whatever its height. */
export const PITCH = { span: 280, min: 2, max: 12 } as const;
export const KNOTS_FROM = 10;
const ROOMY = 40;

export function pitchOf(count: number): number {
  const n = Math.max(1, count);
  if (n <= ROOMY) return Math.max(KNOTS_FROM, Math.min(PITCH.max, PITCH.span / n));
  return Math.max(PITCH.min, Math.min(PITCH.max, PITCH.span / n));
}

/** Whether the threads carry their marks (their pitch leaves the room), or are lines alone. */
export function marksDrawn(count: number): boolean {
  return count <= DENSE && pitchOf(count) >= KNOTS_FROM;
}

/** The height of the drawing of `count` threads: their pitch times their count, or the span for a field (a bundle's
 *  `BUNDLE` px where every thread shares its two ends). */
export const BUNDLE = 24;
export function threadsHeight(count: number, bundle = false): number {
  if (count > DENSE) return bundle ? BUNDLE : PITCH.span;
  return Math.ceil(pitchOf(count) * count);
}

/** The marks of a row: its lineage folded flat where it has a path; else its two ends, the release read (an open
 *  ring, or an open square where it was read through another database) and the answer (a filled square, or one in the
 *  external hue for an answer in another database). */
export function marksOf(row: BatchRow, from: number): ThreadMark[] {
  const lineage = row.result.path ? lineageOf(row.result) : null;
  if (lineage) return lineage.knots.map((k) => ({ kind: k.kind, r: k.place.r, at: k.place.at }));
  const r = row.result;
  const external = r.final_database !== null && r.final_database !== "ensembl_gene";
  const read: KnotKind = r.from_databases.length ? "read-external" : "read";
  const answer: KnotKind = external ? "answer-external" : "answer";
  // Read and answered at one release: the two marks share the column, as the lineage places them.
  if (from === r.to_release)
    return [
      { kind: read, r: from, at: -0.25 },
      { kind: answer, r: from, at: 0.25 },
    ];
  return [
    { kind: read, r: from, at: 0 },
    { kind: answer, r: r.to_release, at: 0 },
  ];
}

/** The threads of a list: every row read at a release whose best answer reaches the target (it has candidates), in the
 *  order of the list. A row without one (not found, or no gene at the target) has no thread. */
export function threadsOf(rows: readonly BatchRow[]): Thread[] {
  const out: Thread[] = [];
  for (const row of rows) {
    const from = readAt(row.result);
    if (from === null || !row.result.candidates.some((c) => c.best)) continue;
    const to = row.result.to_release;
    const marks = marksOf(row, from);
    let lo = Math.min(from, to);
    let hi = Math.max(from, to);
    for (const m of marks) {
      lo = Math.min(lo, m.r + m.at);
      hi = Math.max(hi, m.r + m.at);
    }
    out.push({ index: row.index, from, to, marks, lo, hi });
  }
  return out;
}

/** The kinds of mark the threads hold (the Key's entries), in the order a path is read. */
const ORDER: KnotKind[] = [
  "read",
  "read-external",
  "version",
  "replacement",
  "event",
  "loop",
  "bridge",
  "answer",
  "answer-external",
  "no-answer",
];
export function kindsOf(threads: readonly Thread[]): KnotKind[] {
  const held = new Set(threads.flatMap((t) => t.marks.map((m) => m.kind)));
  return ORDER.filter((k) => held.has(k));
}

/** The release every thread is read and answered at, where they all are one (a list that did not travel). */
export function stillAt(threads: readonly Thread[]): number | null {
  const first = threads[0];
  if (!first) return null;
  const r = first.from;
  return threads.every((t) => t.from === r && t.to === r && t.marks.every((m) => m.r === r)) ? r : null;
}

/** Every thread shares its two ends: the field is one bundle. */
export function oneBundle(threads: readonly Thread[]): boolean {
  const first = threads[0];
  return first !== undefined && threads.every((t) => t.lo === first.lo && t.hi === first.hi);
}

/** The density of the threads on a grid of cells (device pixels). Each thread is spread over its own row of the field
 *  (`height / n` cells tall), adding to each cell the part of the cell its row covers: a field of threads that all
 *  span the same releases is the same in every row (no rounding of rows onto cells, no moiré), and a cell's density is
 *  the number of threads over it. Done in slices of threads by the caller (`from`, `to`). */
export interface Grid {
  density: Float32Array;
  width: number;
  height: number;
  /** A place along time (a release, fractional at a boundary), in cells. */
  x: (place: number) => number;
}

export function addThreads(grid: Grid, threads: readonly Thread[], from: number, to: number): void {
  const { density, width, height, x } = grid;
  const n = threads.length;
  const band = height / Math.max(1, n);
  for (let i = from; i < Math.min(to, n); i++) {
    const t = threads[i];
    if (!t) continue;
    const a = Math.max(0, Math.min(width - 1, Math.floor(x(t.lo))));
    const b = Math.max(a + 1, Math.min(width, Math.ceil(x(t.hi))));
    const top = i * band;
    const bottom = top + band;
    for (let y = Math.floor(top); y < Math.min(height, Math.ceil(bottom)); y++) {
      const cover = Math.min(bottom, y + 1) - Math.max(top, y);
      if (cover <= 0) continue;
      // A thread covers its row at the weight of one thread over a cell: a row of `band` cells holds one thread.
      const add = cover / Math.min(1, band);
      const row = y * width;
      for (let c = a; c < b; c++) density[row + c] = (density[row + c] ?? 0) + add;
    }
  }
}

/** How dark one thread is in the field: 1 − e^−0.4 (a third of the ink); five over one another, seven eighths. */
export const GAIN = 0.4;

/** The ink's opacity of a density, as the lineage fields map it. */
export function inkOf(density: number, gain = GAIN): number {
  return 1 - Math.exp(-density * gain);
}

/** How the field is drawn, in words (the plate's More). */
export function fieldWords(count: number, bundle: boolean): string {
  return bundle
    ? `The ${groupedInteger(count)} threads share their two ends: one bundle ${String(BUNDLE)} px tall.`
    : `Above ${String(DENSE)} identifiers the threads are added up, each over its own row of the field (${String(PITCH.span)} px): the ink is as dark as the threads over it are many (1 − e^−${String(GAIN)}d for d threads).`;
}

/** The step families on a stem's cap, from the cap up, each drawn as the engine's mark (a step across an assembly
 *  change in the frame it carries on a path). */
export const STEM_FAMILIES: { kinds: readonly string[]; mark: KnotKind; framed?: boolean }[] = [
  { kinds: ["handoff"], mark: "event", framed: true },
  { kinds: ["split", "merge"], mark: "event" },
  { kinds: ["replaced", "version"], mark: "version" },
  { kinds: ["remap"], mark: "loop" },
];

/** The families whose marks the stems draw (each family once, in the order of the caps), for the plate's Key. */
export function stemFamilies(summary: BatchSummary): { mark: KnotKind; framed: boolean }[] {
  const held = new Set(
    [...summary.events.values()].flatMap((kinds) =>
      [...kinds.entries()].filter(([, n]) => n > 0).map(([k]) => k as string),
    ),
  );
  return STEM_FAMILIES.filter((f) => f.kinds.some((k) => held.has(k))).map((f) => ({
    mark: f.mark,
    framed: f.framed ?? false,
  }));
}
