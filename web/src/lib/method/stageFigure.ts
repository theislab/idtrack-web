// The bridges an answer's best path takes, by the two genes each joins (the bridges considered, BridgeChecks.tsx).
import type { ConversionResult } from "../../api/types";
import { journeySteps } from "../path/steps";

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
