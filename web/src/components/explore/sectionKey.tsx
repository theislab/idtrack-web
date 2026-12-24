// The Key of a section through an organism's gene IDs, and of the rings laid flat under it (OrganismPlate.tsx,
// OrganismRows.tsx): their marks as the drawings draw them, and what one tick counts.
import type { ReactNode } from "react";
import type { RingsModel, Run } from "../../lib/hero/rings";
import type { LifeMark } from "../../lib/life/marks";
import { plural } from "../../lib/numbers";
import { MIDDLE, WIDE, type KeyLine } from "../../lib/life/swatches";
import type { LegendEntry } from "../figure/legendEntries";
import { ASSEMBLY_KEY, legendOf } from "../life/legendOf";

const swatch = (children: ReactNode) => (
  <svg className="fig-swatch" width={30} height={16} viewBox="0 0 30 16" aria-hidden="true" focusable="false">
    {children}
  </svg>
);

const level = (role: "layer-outer" | "layer-edge", y: number): LifeMark => ({
  type: "line",
  role,
  x1: 1,
  x2: WIDE - 1,
  y1: y,
  y2: y,
});

/** The lines of the section's Key, which its picture carries too. */
export const SECTION_LINES: readonly KeyLine[] = [
  {
    key: "outer",
    lights: "outer",
    marks: [level("layer-outer", MIDDLE)],
    text: "over the line all gene IDs a release lists, under it all that are retired",
  },
  {
    key: "layer",
    lights: "layer",
    marks: [4.5, 11.5].map((y) => level("layer-edge", y)),
    text: "a layer: the gene IDs one release listed first, the oldest at the line",
  },
  {
    key: "first",
    lights: "first",
    marks: [{ type: "rect", role: "layer-first", x: 1, y: 2, width: WIDE - 2, height: 12 }],
    text: "the gene IDs of the first release, where the data begin",
  },
];

const SECTION = legendOf(SECTION_LINES);

const ticks = (key: Run, d: string, text: string): LegendEntry => ({
  key,
  lights: key,
  swatch: swatch(<path d={d} className={`flat__${key}`} />),
  text,
});

/** The entries of a section, and with a model those of its flat rings, a run left out that no release has. */
export function sectionKey(model?: RingsModel): LegendEntry[] {
  if (!model) return [...SECTION, ...ASSEMBLY_KEY];
  const has = (run: Run) => model.rings.some((ring) => (ring[run] ?? 0) > 0);
  const [created, retired, fans] = [
    plural(model.unit, "new gene ID"),
    plural(model.unit, "retired gene ID"),
    plural(model.fanUnit, "split or merge", "splits and merges"),
  ];
  return [
    ...SECTION,
    ...(has("created") ? [ticks("created", "M9,4.5H19M9,8.5H19M9,12.5H19", `${created} a tick`)] : []),
    ...(has("retired") ? [ticks("retired", "M9,4.5H19M9,8.5H19M9,12.5H19", `${retired} a tick`)] : []),
    ...(has("fans") ? [ticks("fans", "M12,4.5H17M12,8.5H17M12,12.5H17", `${fans} a tick`)] : []),
    ...(model.assemblies.length ? ASSEMBLY_KEY : []),
  ];
}
