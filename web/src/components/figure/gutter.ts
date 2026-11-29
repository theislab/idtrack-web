// The one place of the release rule on every inner plate (DESIGN.md, "The figure grammar", the plate): so that between
// two pages the rule is the line that continues, every plate with a time axis draws it from the start of the grid's
// third column to the column's right edge (x 313.3 to 1336 at 1440 px), and edge to edge on a phone (16 to 374 at
// 390 px). The two columns before it and their gaps are the plate's gutter: lane ids, organism names, group labels,
// Method's typed string, an organism's name stand there. A page may draw another span of releases on it; its place
// does not change.

/** The grid's gap and columns (tokens.css `--grid-gap`, `--grid-columns`), and the frame of a phone's plate (a window
 *  below 641 px, `usePhone`, less the page's two 16 px edges), whose rule runs edge to edge. */
const GAP = 24;
const COLUMNS = 12;
const PHONE_FRAME = 641 - 32;

/** The release rule's span in a plate's frame `width` (its x0 and x1 in the frame's own pixels), and the gutter before
 *  it. */
export function ruleSpan(width: number): { gutter: number; x0: number; x1: number } {
  if (width < PHONE_FRAME) return { gutter: 0, x0: 0, x1: width };
  const column = (width - (COLUMNS - 1) * GAP) / COLUMNS;
  const gutter = 2 * (column + GAP);
  return { gutter, x0: gutter, x1: width };
}
