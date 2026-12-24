// The home's rings as the marks of a plate (lib/hero/rings.ts states what every mark counts and where it stands), for the
// documentation's drawing of them and for the picture that is taken from there: laid out about their centre, in the
// roles, the Key's lines and the strokes of every other drawing. Pure.
import type { History } from "../hero/histories";
import { drawnOf, onDisc, type Drawn } from "../hero/pathWords";
import {
  arcOf,
  discOf,
  lineOf,
  pathOf,
  radiusOf,
  rimOf,
  RUNS,
  runOf,
  sizeOf,
  type Disc,
  type Lettering,
  type RingLine,
  type RingsModel,
  type Run,
} from "../hero/rings";
import { widthOf } from "../../components/figure/rule";
import { ASSEMBLY_LINE } from "../life/key";
import { SMALL, STYLE, type LifeMark, type Role } from "../life/marks";
import { line, MIDDLE, WIDE, type KeyLine } from "../life/swatches";
import { plural } from "../numbers";

const RING: Record<RingLine, Role> = {
  end: "ring-end",
  index: "ring-tenth",
  assembly: "assembly",
  plain: "ring",
};
const TICK: Record<Run, Role> = { created: "tick-new", retired: "tick-retired", fans: "tick-event" };
const ENTRY = { created: "new", retired: "retired", fans: "split" } as const;

/** A letter of the disc's small words, and the room a line of them takes. */
const LETTER = { width: 0.6 * SMALL, height: SMALL + 1 };
/** The names of the history followed: how far they stand from the ends of its path, half the side of the mark at its end, their
 *  role and half the height of their letters; on a phone's disc smaller, as at home. */
const NAMES = {
  small: { inward: 13, outward: 13, end: 3, role: "path-words", half: 6 },
  page: { inward: 24, outward: 18, end: 4.5, role: "path-name", half: 8 },
} as const;
const namesOn = (disc: Disc) => NAMES[sizeOf(disc) === "small" ? "small" : "page"];

export interface DiscDrawing {
  /** From the centre to the drawing's four sides. */
  left: number;
  top: number;
  width: number;
  height: number;
  marks: LifeMark[];
}

/** The rings with all their words, `side` px wide in the middle of `width`; `history` the one followed on them, of a gene
 *  that kept its ID, straight up; `yearOf` the year of a release (null: not dated). */
export function discDrawing(
  model: RingsModel,
  history: History | null,
  side: number,
  yearOf: (release: number) => number | null,
  width = side,
): DiscDrawing {
  // The rim's longest tick is a share of the disc's own radius: the widest disc that stands within the side with it.
  let disc = discOf(model, side / 2);
  disc = discOf(model, side / 2 - rimOf(disc));
  const on = onDisc(model, disc, yearOf, LETTER);
  const { lettering } = on;
  const under = lettering.scale.some((s) => s.under) ? LETTER.height + 4 : 0;
  const reach = disc.outer + rimOf(disc);
  const { outward, half } = namesOn(disc);
  const over = history ? Math.max(rimOf(disc), outward + half + 2) : rimOf(disc);
  return {
    left: width / 2,
    top: disc.outer + over,
    width,
    height: disc.outer + over + reach + under,
    marks: [
      ...model.rings.map((_, k): LifeMark => ({
        type: "circle",
        role: RING[lineOf(model, k)],
        cx: 0,
        cy: 0,
        r: radiusOf(disc, k),
        exact: true,
        entry: [lineOf(model, k) === "assembly" ? "assembly" : "ring"],
      })),
      ...RUNS.flatMap((run): LifeMark[] => {
        const d = model.rings.map((_, k) => pathOf(runOf(model, disc, k, run))).join("");
        return d ? [{ type: "path", role: TICK[run], d, exact: true, entry: [ENTRY[run]] }] : [];
      }),
      ...wordsOn(model, disc, lettering, yearOf),
      ...(history ? pathDrawn(disc, history, drawnOf(history, on)) : []),
    ],
  };
}

/** A word about a height, on the ground that parts the rings under it. */
function word(role: Role, x: number, y: number, text: string, anchor: "start" | "middle" | "end"): LifeMark[] {
  const [wide, high] = [widthOf(text, role) + 4, (STYLE[role].size ?? SMALL) + 1];
  const left = anchor === "end" ? x - wide + 2 : anchor === "start" ? x - 2 : x - wide / 2;
  return [
    { type: "rect", role: "ground", x: left, y: y - high / 2, width: wide, height: high, exact: true },
    { type: "text", role, x, y: y + 0.36 * (high - 1), text, anchor },
  ];
}

/** The scale of releases and years straight down, from the first in the middle to the last, and the assemblies' names
 *  along their rings. */
function wordsOn(
  model: RingsModel,
  disc: Disc,
  { scale, assemblies }: Lettering,
  yearOf: (release: number) => number | null,
): LifeMark[] {
  const first = model.rings[0]?.release ?? 0;
  const year = yearOf(first);
  // In a middle too small for both lines the first release stands without its year.
  const both = disc.hub >= 26 && year !== null;
  return [
    ...scale.flatMap((s): LifeMark[] => [
      ...word("axis-label", -6, s.y, String(s.release), "end"),
      ...(s.year === null ? [] : word("axis-year", 6, s.y, String(s.year), "start")),
      ...(s.under && s.year !== null
        ? [
            {
              type: "line",
              role: "ring-end",
              x1: -3.5,
              x2: 3.5,
              y1: s.y,
              y2: s.y,
              exact: true,
              entry: ["ring"],
            } as const,
          ]
        : []),
    ]),
    ...word("axis-label", 0, 5, String(first), "middle"),
    ...(both ? word("axis-year", 0, 20, String(year), "middle") : []),
    ...assemblies.flatMap(({ name, radius, angle }): LifeMark[] => {
      const arc = arcOf(radius, angle, (name.length * LETTER.width * 1.1) / 2 + 3);
      return [
        { type: "path", role: "arc-ground", d: arc, exact: true },
        { type: "text", role: "assembly-name", x: 0, y: 0, text: name, anchor: "middle", along: arc },
      ];
    }),
  ];
}

/** The history followed, from the ring it is read at to the last, broken where a new version of its gene ID begins and
 *  crossed where its name changed; its first and its last name at the ends. */
function pathDrawn(disc: Disc, history: History, { course, words }: Drawn): LifeMark[] {
  const { inward, outward, end, role } = namesOn(disc);
  const { start, ends, versions, renames } = course;
  const [from, to] = [start.y, ends[0]?.y ?? start.y];
  // From break to break, a pixel free about each.
  const stops = [from, ...versions.flatMap(({ y }) => [y + 0.75, y - 0.75]), to];
  const pieces = stops.flatMap((y, i) => (i % 2 ? [] : [`M0 ${String(y)}V${String(stops[i + 1] ?? to)}`]));
  const post = Math.max(4.5, disc.lane - 4);
  const { happened } = words;
  return [
    { type: "path", role: "path-ground", d: `M0 ${String(from)}V${String(to)}`, exact: true },
    { type: "path", role: "path", d: pieces.join(""), exact: true, entry: ["through"] },
    { type: "circle", role: "read", cx: 0, cy: from, r: end, exact: true, entry: ["through"] },
    {
      type: "rect",
      role: "end",
      x: -end,
      y: to - end,
      width: 2 * end,
      height: 2 * end,
      exact: true,
      entry: ["through"],
    },
    ...(renames.length ? word(role, 0, from + inward, history.identifier, "middle") : []),
    ...word(role, 0, to - outward, ends[0]?.text ?? "", "middle"),
    ...renames.map(({ y }): LifeMark => ({
      type: "line",
      role: "renamed",
      x1: -post,
      x2: post,
      y1: y,
      y2: y,
      exact: true,
      entry: ["name"],
    })),
    ...(happened
      ? [
          {
            type: "text",
            role: "path-words",
            x: 0,
            y: 0,
            text: happened.text,
            anchor: "middle",
            along: arcOf(disc.outer + outward, happened.angle, happened.half + 8),
          } as const,
        ]
      : []),
  ];
}

const uprights = (role: Role): LifeMark[] =>
  [6, 11, 16, 21, 26].map((x) => ({ type: "line", role, x1: x, x2: x, y1: 4, y2: 12 }));

/** The Key's lines for the rings: what a ring, each of its marks and the line at the top are, of those drawn. */
export function discKeyOf(model: RingsModel, marks: readonly LifeMark[]): KeyLine[] {
  const drawn = new Set<string>(marks.flatMap((mark) => mark.entry ?? []));
  const lines: KeyLine[] = [
    { key: "ring", lights: "ring", marks: [line("ring-tenth")], text: "a release, the first in the middle" },
    {
      key: "new",
      lights: "new",
      marks: uprights("tick-new"),
      text: `${plural(model.unit, "gene ID")} new, to the right of the upright line`,
    },
    {
      key: "retired",
      lights: "retired",
      marks: uprights("tick-retired"),
      text: `${plural(model.unit, "gene ID")} retired, to the left`,
    },
    {
      key: "split",
      lights: "split",
      marks: uprights("tick-event"),
      text: `${plural(model.fanUnit, "split or merge", "splits and merges")}, to the right`,
    },
    {
      key: "through",
      lights: "through",
      marks: [line("path", 1, WIDE / 2 - 1), line("path", WIDE / 2 + 1, WIDE - 1)],
      text: "one gene ID through the releases, broken at a new version",
    },
    {
      key: "name",
      lights: "name",
      marks: [line("path"), { type: "line", role: "renamed", x1: WIDE / 2, x2: WIDE / 2, y1: 2, y2: 2 * MIDDLE - 2 }],
      text: "its other name begins",
    },
    ASSEMBLY_LINE,
  ];
  return lines.filter(({ lights }) => drawn.has(lights));
}
