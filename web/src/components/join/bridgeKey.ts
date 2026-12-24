// The Key of two lists joined (DESIGN.md, "Several lists"): the drawing's own marks by name, in one order, a mark it does not
// hold left out.
import type { Exact } from "../../lib/join/pairs";
import { byExact, GROUND_WORDS } from "../../lib/join/words";
import { JOIN_KEY_ORDER, type JoinKeyEntry, type LifeMark } from "../../lib/life/marks";
import { band, line, MIDDLE, WIDE, type KeyLine } from "../../lib/life/swatches";

const CROSS: LifeMark[] = [1, -1].map((s) => ({
  type: "line",
  role: "apart-cross",
  x1: WIDE / 2 - 4,
  x2: WIDE / 2 + 4,
  y1: MIDDLE - 4 * s,
  y2: MIDDLE + 4 * s,
}));
const BRACKET: LifeMark[] = [
  ...[3, 13].map((y): LifeMark => ({ type: "line", role: "gene", x1: 4, x2: WIDE - 4, y1: y, y2: y })),
  { type: "line", role: "gene", x1: WIDE / 2, x2: WIDE / 2, y1: 2.25, y2: 13.75 },
];
const TICK: LifeMark = { type: "line", role: "changed", x1: WIDE / 2, x2: WIDE / 2, y1: 2, y2: 14 };

/** The lines of what only history finds, by the kind of its links. */
const FOLLOWED = [
  ["path", "recorded"],
  ["path-transcripts", "transcripts"],
  ["path-inferred", "inferred"],
] as const;

/** The Key's lines for the marks of a join. */
export function bridgeKeyOf(marks: readonly LifeMark[], exact: Exact | null): KeyLine[] {
  const held = new Set(marks.flatMap((m) => m.entry ?? []));
  const roles = new Set(marks.map((m) => m.role));
  const kinds = FOLLOWED.filter(([role]) => roles.has(role));
  const entries: Record<JoinKeyEntry, { swatch: LifeMark[]; text: string }[]> = {
    met: [{ swatch: [line("gene")], text: `a join ${byExact(exact)} pairs them` }],
    followed: kinds.map(([role, ground]) => ({
      swatch: [line(role)],
      text: `only their history pairs them${kinds.length > 1 || ground !== "recorded" ? `: ${GROUND_WORDS[ground]}` : ""}`,
    })),
    changed: [
      {
        swatch: [line("gene", 1, WIDE / 2), line("path", WIDE / 2), TICK],
        text: `the gene has another ${exact === "id" ? "ID" : "name"} from here`,
      },
    ],
    held: [{ swatch: BRACKET, text: "rows of one gene" }],
    apart: [{ swatch: [line("apart"), ...CROSS], text: "equal names, two genes" }],
    unsure: [{ swatch: [line("unsure")], text: "equal names, not shown to be one gene" }],
    fits: [{ swatch: [band("range")], text: "the releases its list fits" }],
  };
  return JOIN_KEY_ORDER.filter((entry) => held.has(entry)).flatMap((entry) =>
    entries[entry].map(({ swatch, text }) => ({ key: text, lights: entry, marks: swatch, text })),
  );
}
