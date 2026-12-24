// The Key of a list's plate (DESIGN.md, "The list"): the drawing's own marks by name, in one order, a mark it does not hold
// left out.
import type { GraphDescription } from "../../api/types";
import { assemblyBands } from "../../lib/assemblyBands";
import type { LifeMark } from "../../lib/life/marks";
import type { Noun } from "../../lib/list/date";
import { ASSEMBLY_LINE } from "../../lib/life/key";
import { band, line, MIDDLE, upright, WIDE, type KeyLine } from "../../lib/life/swatches";

const LANE: LifeMark[] = [
  { type: "rect", role: "lane", x: 4, y: 1, width: WIDE - 8, height: 14 },
  upright("asked-post", 4),
  upright("asked-post", WIDE - 4),
];
const HOLLOW: LifeMark[] = [{ type: "rect", role: "lane-other", x: 4.5, y: 1.5, width: WIDE - 9, height: 13 }];
const HAIRLINES = [2, 5, 8, 11, 14].map((y, i): LifeMark => ({
  type: "rect",
  role: "outline",
  x: 1,
  y,
  width: 10 + 4 * i,
  height: 1,
}));
const BRACKET: LifeMark[] = [
  { type: "line", role: "post", x1: 4, x2: WIDE - 4, y1: MIDDLE - 3, y2: MIDDLE - 3 },
  ...[4, WIDE - 4].map((x): LifeMark => ({ type: "line", role: "post", x1: x, x2: x, y1: MIDDLE - 3, y2: MIDDLE + 4 })),
];
const SUM: LifeMark = { type: "path", role: "sum", d: `M1,13H8V8H15V3H22V10H${String(WIDE - 1)}` };

export interface OnPlate {
  noun: Noun;
  /** It has rows, a lane each; ways lead on from them, in the words of their end ("today"). */
  lanes: boolean;
  /** Some of the lanes have releases at which the name is another gene's. */
  others: boolean;
  ways: string | null;
  /** The releases it is read at are washed; those it fits stand under a bracket. */
  band: boolean;
  fits: boolean;
  /** Its names stand as an outline of hairlines; or the line of their sum stands on the rule. */
  outline: boolean;
  sum: boolean;
}

export function listKeyOf(on: OnPlate, description: GraphDescription): KeyLine[] {
  const { one, many } = on.noun;
  const entry = (key: string, marks: LifeMark[], text: string): KeyLine => ({ key, lights: key, marks, text });
  return [
    ...(on.lanes
      ? [
          entry(
            "found",
            LANE,
            `${on.others ? `the releases at which its gene has the ${one}` : `the releases that have the ${one}`}${one === "ID" ? "" : ", in any database"}`,
          ),
        ]
      : []),
    ...(on.others ? [entry("other", HOLLOW, `the releases at which the ${one} is another gene’s`)] : []),
    ...(on.ways ? [entry("since", [line("path")], `on to its gene ${on.ways}`)] : []),
    ...(on.outline ? [entry("outline", HAIRLINES, `all ${many}, the first to end on top`)] : []),
    ...(on.sum ? [entry("sum", [SUM], `how many of the ${many} each release has`)] : []),
    ...(on.band ? [entry("read", [band("range")], "the releases the list is read at")] : []),
    ...(on.fits ? [entry("bracket", BRACKET, `the releases the ${many} fit`)] : []),
    ...(assemblyBands(description).length > 1 ? [ASSEMBLY_LINE] : []),
  ];
}
