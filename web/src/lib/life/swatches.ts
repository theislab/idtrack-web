// The marks of the drawing on a stretch of its line, for the Key's swatches (on the page and in a saved picture) and for a
// table's rows: a word beside one of them names what the drawing shows.
import type { LifeMark, Role } from "./marks";

/** A line of a plate's Key: what of the drawing it names, as the drawing draws it, and its words. */
export interface KeyLine {
  key: string;
  /** The marks it names, which light while it is pointed at (their entry). */
  lights: string;
  marks: readonly LifeMark[];
  text: string;
  /** What the mark is called in a caption ("green strip"), where a caption names it. */
  called?: string | undefined;
}

export const WIDE = 30;
export const MIDDLE = 8;

export const line = (role: Role, x1 = 1, x2 = WIDE - 1): LifeMark => ({
  type: "line",
  role,
  x1,
  x2,
  y1: MIDDLE,
  y2: MIDDLE,
});
/** A recorded link steps from one gene to the other, as in the drawing. */
export const step = (role: Role): LifeMark => ({ type: "path", role, d: `M1,3H9Q15,3 15,8T21,13H${String(WIDE - 1)}` });
export const upright = (role: Role, x: number): LifeMark => ({ type: "line", role, x1: x, x2: x, y1: 1, y2: 15 });
export const band = (role: Role): LifeMark => ({ type: "rect", role, x: 1, y: 1, width: WIDE - 2, height: 14 });
/** The height of a strip in a swatch, as in a drawing. */
const STRIP = 4;
export const strip = (role: Role, y = MIDDLE - STRIP / 2, x = 1, width = WIDE - 2): LifeMark => ({
  type: "rect",
  role,
  x,
  y,
  width,
  height: STRIP,
});
/** A line with a new version's notch. */
export const notched = (role: Role): LifeMark[] => [line(role, 1, WIDE / 2 - 1), line(role, WIDE / 2 + 1, WIDE - 1)];
