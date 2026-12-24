// The measures of a list's plate, which its parts share (DESIGN.md, "The list"); list.css holds the same.
import type { Silhouette } from "../../lib/list/silhouette";

/** A list of more different names than this has a silhouette. */
export const LONG_FROM = 60;

/** A row's height, which is that of a line of the form's field, and the field's inset over its first. */
export const ROW = 24;
export const PAD = 9;
/** A line of a row's words, and the room over its first and under its last, which together are a row; and on a phone the
 *  lane under them. */
export const LINE = 18;
export const LINE_PAD = 3;
export const LANE_ROW = 20;
/** The names of an example that are drawn, and the least lines of a field: theirs, and one to go on in. */
export const DRAWN = 12;
export const LEAST = DRAWN + 1;
/** The height of the green, px, and of that under its names where the plate has no gutter. */
export const LANE = 14;
export const LANE_UNDER = 10;

/** The gutter of a printed list: a sheet is as narrow as a frame without one, and its rows are read by their names. */
export const SHEET_GUTTER = 160;

/** The columns after the rule by the frame's width: the gene's name now, after its room, and the ID asked for, the
 *  longest of which is a mouse's with its version; none where the frame has no gutter, and the names stand over their
 *  lane. */
export function columnsOf({ width, gutter }: { width: number; gutter: number }): { name: number; id: number } {
  if (!gutter) return { name: 0, id: 0 };
  return width < 960 ? { name: 128, id: 148 } : { name: 144, id: 176 };
}
export const NAME_PAD = 24;

/** In a silhouette: between the hairlines and the line of the names that stand at every release; that line's height; the
 *  room under it; and that of the words in the gutter, two lines each. */
export const APART = 12;
export const ALWAYS = 4;
const FOOT = 20;
const WORDS = 44;

/** The room a silhouette takes, px; `measured`: with its height said among its words. */
export function silhouetteHeight({ height, always, drawn }: Silhouette, measured = false): number {
  const lines = height + (always ? (height ? APART : 0) + ALWAYS : 0);
  return Math.max(lines, (drawn ? WORDS : 0) + (measured ? WORDS : 0) + (always ? WORDS : 0)) + FOOT;
}
