// The one sign of a mark that a press opens more of (DESIGN.md, "The opened drawing"): a small plus after its words or
// at the end of its line, gone once what it opens is drawn. Pure.
import type { LifeMark } from "./marks";

/** Half the width of the sign, and its middle from what it stands after. */
const REACH = 3;
export const SIGN_PAST = 8;
/** The room the sign takes after its words. */
export const SIGN_ROOM = SIGN_PAST + REACH + 1;

/** The sign with its middle at a point; `of`: the mark it belongs to. */
export function signMarks(x: number, y: number, of?: string): LifeMark[] {
  const given = { type: "line", role: "more", entry: ["more"], ...(of === undefined ? {} : { of }) } as const;
  return [
    { ...given, x1: x - REACH, x2: x + REACH, y1: y, y2: y },
    { ...given, x1: x, x2: x, y1: y - REACH, y2: y + REACH },
  ];
}
