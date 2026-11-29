// One rule for a plate of several paths (DESIGN.md, "The path drawing", the elastic rule): Convert's examples and
// Explore's journeys draw each journey as a row on one rule, whose marks are the union of theirs. A page lays it out
// once in the plate's frame (`ruleSpan`), passes it to each row (`PathDrawing`'s `shared`) and draws it once under them
// (`PathRule`).
import type { Band } from "../../components/figure/releases";
import type { Elastic } from "./elastic";
import { solveRule, type PathScale } from "./layout";
import type { Lineage } from "./lineage";

/** The one rule of several lineages at a scale, over [x0, x1]. */
export function plateRule(
  lineages: readonly Lineage[],
  scale: Exclude<PathScale, "mini">,
  x0: number,
  x1: number,
  bands?: readonly Band[],
): Elastic | null {
  return lineages.length ? solveRule(lineages, scale, x0, x1, bands) : null;
}
