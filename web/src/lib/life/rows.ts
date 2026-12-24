// Texts on rows (DESIGN.md, "The life line"): each region of the drawing (the names over a gene, what stands under it,
// the words between two genes) has rows it adds as it needs them. A text takes the first row and the first of its
// places where it touches nothing that stands there: a text already placed, or a line that crosses the region.

export type Span = readonly [number, number];

export const touches = (spans: readonly Span[], [a, b]: Span, gap = 0) =>
  spans.some(([x, y]) => a < y + gap && x < b + gap);

/** What stays free between the end of a text and the mark at which a run begins. */
export const TEXT_CLEAR = 3;

export interface Placed {
  row: number;
  span: Span;
}

export class Rows {
  private readonly taken: Span[][] = [];
  /** Of them, the texts placed. */
  private readonly texts: Span[][] = [];

  constructor(
    /** What crosses the region on every row (the lines through it). */
    private readonly crossing: readonly Span[],
    private readonly bounds: Span,
    private readonly most: number,
    /** Of them, those that no text ever covers: a path that was followed. */
    private readonly whole: readonly Span[] = [],
  ) {}

  get count(): number {
    return this.taken.length;
  }

  /** Whether a row is free over a span. */
  free(row: number, span: Span, gap: number): boolean {
    return !touches(this.taken[row] ?? [], span, gap);
  }

  hold(row: number, span: Span): void {
    while (this.taken.length <= row) this.taken.push([]);
    this.taken[row]?.push(span);
  }

  /** Hold the first row that is free over a run that has no text; its place. */
  reserve(run: Span): number {
    let row = 0;
    while (!this.free(row, run, 0)) row += 1;
    this.hold(row, run);
    return row;
  }

  /** Place a text at the first of `places` that is free, on the first row that has one; with `run`, the row must be
   *  free over the run too, clear of every text that stands there, and the text and the run hold it; with `over`, the
   *  lines through the region may be crossed (they stop at the text), but for a path followed. */
  place(
    places: readonly Span[],
    { gap = 8, run, over = false }: { gap?: number; run?: Span; over?: boolean } = {},
  ): Placed | null {
    for (let row = 0; row < this.most; row++) {
      if (run && (!this.free(row, run, 0) || touches(this.texts[row] ?? [], run, TEXT_CLEAR))) continue;
      const span = places.find(
        (p) =>
          p[0] >= this.bounds[0] - 0.01 &&
          p[1] <= this.bounds[1] + 0.01 &&
          !touches(over ? this.whole : this.crossing, p, 3) &&
          this.free(row, p, gap),
      );
      if (!span) continue;
      this.hold(row, span);
      (this.texts[row] ??= []).push(span);
      if (run) this.hold(row, run);
      return { row, span };
    }
    return null;
  }
}

/** The places a text of `width` may begin at after a point: right after it, then right after each line that stands
 *  beyond it (the nearest first). */
export function after(from: number, width: number, crossing: readonly Span[], pad = 6): Span[] {
  const starts = [from, ...crossing.map(([, b]) => b + pad).filter((x) => x > from)].sort((a, b) => a - b);
  return starts.map((x) => [x, x + width] as const);
}

/** The places a text of `width` may end at before a point, the nearest first. */
export function before(to: number, width: number, crossing: readonly Span[], pad = 6): Span[] {
  const ends = [to, ...crossing.map(([a]) => a - pad).filter((x) => x < to)].sort((a, b) => b - a);
  return ends.map((x) => [x - width, x] as const);
}

/** The least part of an upright line between two texts that is still seen as one. */
const PART = 8;

/** The parts of an upright line at `x` that no text's box covers, from `y0` to `y1`. */
export function broken(
  x: number,
  [y0, y1]: Span,
  boxes: readonly { x0: number; x1: number; y0: number; y1: number }[],
): Span[] {
  let parts: Span[] = [[y0, y1]];
  for (const b of boxes) {
    if (x < b.x0 || x > b.x1) continue;
    parts = parts.flatMap(([a, z]): Span[] => {
      if (b.y1 <= a || b.y0 >= z) return [[a, z]];
      const rest: Span[] = [];
      if (b.y0 > a) rest.push([a, b.y0]);
      if (b.y1 < z) rest.push([b.y1, z]);
      return rest;
    });
  }
  return parts.filter(([a, z]) => z - a >= Math.min(PART, y1 - y0));
}
