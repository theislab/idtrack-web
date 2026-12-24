// The one place of the release rule on every inner plate (DESIGN.md, "The figure grammar", the plate): so that between
// two pages the rule is the line that continues, every plate with a time axis draws it from the start of the grid's
// third column to the column's right edge, where its last label ends (x 313.3 to 1336 at 1440 px), and from edge to edge
// under 768 px (16 to 374 at 390 px). The two columns before it and their gaps are the plate's gutter: lane ids,
// organism names, group labels, an organism's name stand there. A page may draw another span of releases on it; its
// place does not change.
import { widthOf } from "./rule";

/** The grid's gap and columns (tokens.css `--grid-gap`, `--grid-columns`); the least gutter, which holds the longest
 *  gene ID of the graphs in the monospaced face; and the narrowest frame that has a gutter (a window of 768 px less the
 *  page's edges): under it a label stands on a line of its own with its lane, and the rule runs edge to edge. */
const GAP = 24;
const COLUMNS = 12;
const LEAST = 200;
const NARROW = 768 - 2 * 32;

/** The gutter before the rule in a plate's frame `width` (none in a narrow one). */
export const gutterOf = (width: number): number =>
  width < NARROW ? 0 : Math.max(LEAST, 2 * ((width - (COLUMNS - 1) * GAP) / COLUMNS + GAP));

/** Half of the widest label under the rule, a year, its letters on whole pixels as a browser sets them: the first and the
 *  last release's stand in the middle under their ticks. */
const HALF = Math.ceil(widthOf("2026", "axis-year") / 2);

/** The span of a rule of `releases` releases in a plate's frame `width` (its x0 and x1 in the frame's own pixels), and
 *  the gutter before it. `gutter`, `beside`: what stands before the rule and after it, where that is not the plate's own
 *  gutter and nothing. An end with nothing beside it stands in from the frame's edge by what half its label needs, so
 *  that the label, and not the axis, ends on the edge. */
export function ruleSpan(
  width: number,
  releases: number,
  { gutter = gutterOf(width), beside = 0 }: { gutter?: number | undefined; beside?: number | undefined } = {},
): { gutter: number; x0: number; x1: number } {
  const ends = [gutter, beside].filter((room) => !room).length;
  const halves = 2 * Math.max(1, releases);
  const room = Math.max(0, Math.ceil((HALF - (width - gutter - beside) / halves) / (1 - ends / halves || 1)));
  return { gutter, x0: gutter || room, x1: Math.max(gutter || room, width - (beside || room)) };
}
