// "Through the releases" as threads (DESIGN.md, "The batch and the names"): each identifier of the list with a path
// is one level thread from the release it is read at to its target, stacked in the order of the list; the knots of
// its best path where they step (in the figure grammar's glyphs, at the release of the step's later id, in Ensembl's
// direction); an identifier read and answered at one release is a grain there. Above `DENSE` threads the threads are
// added up on a canvas and their density mapped as the lineage fields map it (1 − e^−d), so that a thousand parallel
// threads are a field, not a tangle. Every mark is read from the batch's answer.
import { glyphOf, type Glyph } from "../components/figure/glyph";
import type { PathStep } from "../api/types";
import { readAt, type BatchRow } from "./batchTable";

/** A knot on a thread: a step of its best path. */
export interface ThreadKnot {
  release: number;
  glyph: Glyph;
  /** A handoff that is also a split or a merge (its diamond carries the dot). */
  event: boolean;
}

export interface Thread {
  /** The row's place in the list. */
  index: number;
  /** The release the identifier is read at. */
  from: number;
  /** Its target release. */
  to: number;
  /** Read and answered at one release: a grain. */
  grain: boolean;
  knots: ThreadKnot[];
  /** The releases the thread spans: from the release read to the target, and wider where its best path steps
   *  beyond them (a walk back before it goes on). */
  lo: number;
  hi: number;
}

/** Above this many threads, the figure is a field of density on a canvas. */
export const DENSE = 140;
/** The threads' pitch: 280 px over their count, between 2 and 10 px; a knot is drawn from a pitch of 6 px. */
export const PITCH = { span: 280, min: 2, max: 10, knots: 6 } as const;

export function pitchOf(count: number): number {
  return Math.max(PITCH.min, Math.min(PITCH.max, PITCH.span / Math.max(1, count)));
}

/** The height of the drawing of `count` threads: their pitch times their count, or the span for a field. */
export function threadsHeight(count: number): number {
  return count > DENSE ? PITCH.span : Math.ceil(pitchOf(count) * count);
}

/** The steps of a result's best paths: every best candidate's path, then its final path, each step once. */
function bestSteps(row: BatchRow): PathStep[] {
  const r = row.result;
  const steps = r.path?.steps;
  if (!steps) return [];
  const taken = new Set<number>();
  const out: PathStep[] = [];
  for (const candidate of r.candidates)
    if (candidate.best)
      for (const index of [...candidate.path, ...candidate.final_path]) {
        const step = steps[index];
        if (!step || taken.has(index)) continue;
        taken.add(index);
        out.push(step);
      }
  return out;
}

/** The release a step stands at on a thread: a history step at its later release, any other where it is taken. */
const stepRelease = (step: PathStep) =>
  step.kind === "history" || step.kind === "self_loop" ? (step.new_release ?? step.release) : step.release;

/** The knots of a result's best paths (every best candidate's path, then its final path, each step once): a step of
 *  Ensembl's history or a re-mapping at its later release, a bridge at the release it is taken, a reading through an
 *  external database at the release read. */
export function knotsOf(row: BatchRow, from: number): ThreadKnot[] {
  const r = row.result;
  if (!r.path) return [];
  const nodes = new Map(r.path.nodes.map((n) => [n.id, n]));
  const seen = new Set<string>();
  const out: ThreadKnot[] = [];
  const add = (release: number | null, glyph: Glyph, event = false) => {
    if (release === null) return;
    const key = `${String(release)}|${glyph}|${String(event)}`;
    if (seen.has(key)) return;
    seen.add(key);
    out.push({ release, glyph, event });
  };
  for (const step of bestSteps(row)) {
    const source = step.source === null ? undefined : nodes.get(step.source);
    const glyph = glyphOf(step, source?.kind);
    if (step.kind === "history" || step.kind === "self_loop")
      add(stepRelease(step), glyph, glyph === "handoff" && /split|merge/.test(step.reason));
    else if (glyph === "bridge") add(step.release, glyph);
    else if (glyph === "read") add(from, glyph);
  }
  return out.sort((a, b) => a.release - b.release);
}

/** The threads of a list: every row read at a release whose best answer reaches the target (it has candidates), in the
 *  order of the list. A row without one (not found, or no gene at the target) has no thread. Their knots are read
 *  only where they are drawn (`knots`: a pitch of 6 px or more); a field's threads have none, and a thread pointed at
 *  reads its own (`knotsOf`). */
export function threadsOf(rows: readonly BatchRow[], knots = true): Thread[] {
  const out: Thread[] = [];
  for (const row of rows) {
    const from = readAt(row.result);
    if (from === null || !row.result.candidates.some((c) => c.best)) continue;
    const to = row.result.to_release;
    let lo = Math.min(from, to);
    let hi = Math.max(from, to);
    for (const step of bestSteps(row)) {
      const at = stepRelease(step);
      if (at === null) continue;
      if (at < lo) lo = at;
      if (at > hi) hi = at;
    }
    out.push({ index: row.index, from, to, grain: lo === hi, knots: knots ? knotsOf(row, from) : [], lo, hi });
  }
  return out;
}

/** How many threads have room for their knots (a pitch of 6 px or more). */
export function knotsDrawn(count: number): boolean {
  return count <= DENSE && pitchOf(count) >= PITCH.knots;
}

/** The release every thread is read and answered at, where they all are one (a list that did not travel). */
export function stillAt(threads: readonly Thread[]): number | null {
  const first = threads[0];
  if (!first) return null;
  return threads.every((t) => t.grain && t.from === first.from) ? first.from : null;
}

/** The density of the threads on a grid of cells (device pixels): each thread adds one to every cell it covers on its
 *  row (a grain two cells wide at its release). Done in slices of threads by the caller (`from`, `to`). */
export interface Grid {
  density: Float32Array;
  width: number;
  height: number;
  /** A release's left (-1) or right (1) edge, in cells. */
  x: (release: number, edge: -1 | 1) => number;
  /** A thread's height, in cells. */
  thickness: number;
}

export function addThreads(grid: Grid, threads: readonly Thread[], from: number, to: number): void {
  const { density, width, height, x, thickness } = grid;
  const n = threads.length;
  for (let i = from; i < Math.min(to, n); i++) {
    const t = threads[i];
    if (!t) continue;
    const y0 = Math.min(height - thickness, Math.max(0, Math.floor(((i + 0.5) / n) * height - thickness / 2)));
    const { lo, hi } = t;
    let a = Math.max(0, Math.floor(t.grain ? x(lo, -1) + (x(lo, 1) - x(lo, -1)) / 2 - 1 : x(lo, -1)));
    let b = Math.min(width, Math.ceil(t.grain ? a + 2 : x(hi, 1)));
    if (b <= a) b = Math.min(width, a + 1);
    if (a >= width) a = width - 1;
    for (let y = y0; y < y0 + thickness; y++) {
      const row = y * width;
      for (let c = a; c < b; c++) density[row + c] = (density[row + c] ?? 0) + 1;
    }
  }
}

/** How dark one thread is in the field: 1 − e^−0.4 (a third of the ink); five over one another, seven eighths. */
export const GAIN = 0.4;

/** The ink's opacity of a density, as the lineage fields map it. */
export function inkOf(density: number, gain = GAIN): number {
  return 1 - Math.exp(-density * gain);
}

/** The ink of each whole density, as a byte (a field's densities are whole counts of threads). */
export function inkTable(max: number): Uint8Array {
  const out = new Uint8Array(max + 1);
  for (let d = 0; d <= max; d++) out[d] = Math.round(255 * inkOf(d));
  return out;
}
