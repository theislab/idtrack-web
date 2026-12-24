// What stands on the axis of a list's rule (DESIGN.md, "The list"), as marks for the page and for the picture: the bracket
// of the releases the list fits, the line of how many of its names each release has with its two readings, and the heads
// of the columns on the line of the releases' numbers. The axis lies at `height`.
import type { LifeMark, Role } from "../../lib/life/marks";
import type { Said } from "../../lib/list/date";
import { groupedInteger } from "../../lib/numbers";
import type { RuleFrame } from "../figure/ReleaseRule";
import { widthOf } from "../figure/rule";
import { columnsOf, NAME_PAD } from "./measures";

/** The line of the sum: its height, and the room over it. */
export const CURVE = 44;
export const OVER = 8;
/** The room of a bracket and its words, which is that of a band's. */
export const BRACKET = 30;
/** Two readings of the line nearer than this are written as one, px. */
const TOUCH = 14;
/** The width of the reading at the line's end, px. */
const READING = 64;

export interface Heads {
  given: string | null;
  name: string | null;
  id: string | null;
}

export interface OnAxis {
  height: number;
  fits: Said | null;
  curve: { sum: readonly number[]; of: number } | null;
  /** The readings of a silhouette, which has no line of its own to read them from. */
  heights: readonly string[];
  heads: Heads | null;
  releases: readonly number[];
}

/** A text from `x`, on a ground of its own: the line of an assembly passes behind it. */
function grounded(role: Role, text: string, x: number, y: number): LifeMark[] {
  return [
    { type: "rect", role: "ground", x: x - 3, y: y - 12, width: widthOf(text, role) + 6, height: 16 },
    { type: "text", role, x, y, text, anchor: "start" },
  ];
}

export function headMarks({ width, gutter, scale }: RuleFrame, on: OnAxis): LifeMark[] {
  const { height, fits, curve, heights, heads, releases } = on;
  const { x1 } = scale;
  const columns = heads ? columnsOf({ width, gutter }) : { name: 0, id: 0 };
  const beside = x1 + NAME_PAD;
  const numbers = height + 20;
  const text = (role: Role, words: string, x: number, y: number): LifeMark => ({
    type: "text",
    role,
    x,
    y,
    text: words,
    anchor: "start",
  });
  return [
    ...(fits ? bracketMarks(fits, scale) : []),
    ...(curve ? sumMarks(curve, releases, height, columns.name > 0, scale) : []),
    ...(columns.name
      ? heights.map((words, i) => text("axis-year", words, beside, numbers - 22 - 16 * (heights.length - 1 - i)))
      : []),
    ...(gutter && heads?.given ? [text("words", heads.given, 0, numbers)] : []),
    ...(columns.name && heads?.name ? [text("words", heads.name, beside, numbers)] : []),
    ...(columns.id && heads?.id ? [text("words", heads.id, x1 + columns.name, numbers)] : []),
  ];
}

function bracketMarks(
  { first, last, words, brief = words }: Said,
  { x, x0, x1, step }: RuleFrame["scale"],
): LifeMark[] {
  const [left, right] = [x(first) - step / 2, x(last) + step / 2];
  const said = widthOf(words, "post-words") <= x1 - x0 ? words : brief;
  const wide = widthOf(said, "post-words");
  const at = Math.max(x0, Math.min((left + right) / 2 - wide / 2, x1 - wide));
  const line = (a: number, b: number, c: number, d: number): LifeMark => ({
    type: "line",
    role: "post",
    x1: a,
    y1: b,
    x2: c,
    y2: d,
    entry: ["bracket"],
  });
  return [
    ...grounded("post-words", said, at, 12),
    line(left, 22, right, 22),
    line(left, 22, left, 28.5),
    line(right, 22, right, 28.5),
  ];
}

/** `apart`: the columns' room after the rule: the two readings of the line stand over them; where there is none, the last
 *  over the line's own end. */
function sumMarks(
  { sum, of }: { sum: readonly number[]; of: number },
  releases: readonly number[],
  axis: number,
  apart: boolean,
  { x, x1, step }: RuleFrame["scale"],
): LifeMark[] {
  const y = (n: number) => Math.round(axis - (n / of) * CURVE) - 0.5;
  const d = releases
    .map((release, i) => {
      const [left, at] = [x(release) - step / 2, String(y(sum[i] ?? 0))];
      return `${i ? `V${at}` : `M${left.toFixed(1)},${at}`}H${(left + step).toFixed(1)}`;
    })
    .join("");
  const line: LifeMark = { type: "path", role: "sum", d, entry: ["sum"] };
  const last = sum.at(-1) ?? 0;
  const now = `at ${String(releases.at(-1) ?? 0)}`;
  const all = `all ${groupedInteger(of)}`;
  // Two readings that would touch are one.
  const close = y(last) - y(of) < TOUCH;
  if (apart) {
    const beside = x1 + NAME_PAD;
    const reading =
      last === of ? all : close ? `${groupedInteger(last)} of ${groupedInteger(of)}` : groupedInteger(last);
    return [
      line,
      ...(close
        ? []
        : [
            { type: "line", role: "name-post", x1: x1 + 3, x2: x1 + 18, y1: y(of), y2: y(of) } satisfies LifeMark,
            { type: "text", role: "axis-year", x: beside, y: y(of) + 4, text: all, anchor: "start" } satisfies LifeMark,
          ]),
      { type: "text", role: "axis-year", x: beside, y: y(last) + 4, text: `${reading} ${now}`, anchor: "start" },
    ];
  }
  // In a narrow frame the reading stands in the drawing, over the line where there is room, else under it.
  const ends = sum.filter((_, i) => x(releases[i] ?? 0) > x1 - READING);
  const over = y(Math.max(...ends));
  const reading = `${groupedInteger(last)} ${now}`;
  const at = over >= axis - CURVE + OVER ? over - 5 : y(Math.min(...ends)) + 14;
  return [line, ...grounded("axis-year", reading, x1 - 2 - widthOf(reading, "axis-year"), at)];
}
