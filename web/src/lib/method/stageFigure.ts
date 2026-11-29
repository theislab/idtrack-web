// The window of releases Method's stage plate is drawn over (lib/method/stagePlate.ts), and the bridges an answer's
// best path takes, by the two genes each joins (the bridges considered, BridgeChecks.tsx).
//
// - **The window** holds the path's releases with two releases of margin on each side, widened about its middle to at
//   least `MIN_WIDTH` releases (and kept inside the graph's releases), so that a path of a few releases is drawn at a
//   scale where it can be read.
import type { ConversionResult } from "../../api/types";
import { journeySteps } from "../path/steps";

const MIN_WIDTH = 14;
const MARGIN = 2;

/** The releases of the window: the path's span with a margin, at least `MIN_WIDTH` wide, inside the graph's releases. */
export function windowOf(span: readonly [number, number], releases: readonly number[]): number[] {
  const sorted = [...releases].sort((a, b) => a - b);
  const first = sorted[0] ?? span[0];
  const last = sorted[sorted.length - 1] ?? span[1];
  let lo = Math.max(first, span[0] - MARGIN);
  let hi = Math.min(last, span[1] + MARGIN);
  while (hi - lo + 1 < MIN_WIDTH && (lo > first || hi < last)) {
    if (lo > first) lo -= 1;
    if (hi - lo + 1 < MIN_WIDTH && hi < last) hi += 1;
  }
  lo = Math.max(first, lo);
  hi = Math.min(last, hi);
  return sorted.filter((r) => r >= lo && r <= hi);
}

/** The bridges an answer's best path takes: each `bridge_near` step and the `bridge_far` steps that follow it from the id
 *  it reached (through the gene's translation and transcript where the id is attached to one) to the gene it enters,
 *  as the two genes the bridge joins and the id it passes through (`path.bridges` names a bridge by its two genes). */
export function pathBridges(result: ConversionResult): { source: string; target: string; through: string }[] {
  const steps = journeySteps(result);
  return steps.flatMap((near, i) => {
    if (near.kind !== "bridge_near" || near.source === null) return [];
    let end = near.target;
    for (const s of steps.slice(i + 1)) {
      if (s.kind !== "bridge_far" || s.source !== end) break;
      end = s.target;
    }
    return end === near.target ? [] : [{ source: near.source, target: end, through: near.target }];
  });
}
