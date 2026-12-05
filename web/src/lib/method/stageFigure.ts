// The links through a shared identifier (bridges) an answer's best path takes, by the two genes each joins (the links
// considered, BridgeChecks.tsx).
import type { ConversionResult } from "../../api/types";
import { journeySteps } from "../path/steps";

/** The bridges an answer's best path takes: each `shared_identifier_out` step and the `shared_identifier_in` steps that
 *  follow it from the id it reached (through the gene's translation and transcript where the id is attached to one) to
 *  the gene it enters, as the two genes the link joins and the id it passes through (`path.shared_identifiers` names a
 *  link by its two genes). */
export function pathBridges(result: ConversionResult): { source: string; target: string; through: string }[] {
  const steps = journeySteps(result);
  return steps.flatMap((near, i) => {
    if (near.reason !== "shared_identifier_out" || near.source === null) return [];
    let end = near.target;
    for (const s of steps.slice(i + 1)) {
      if (s.reason !== "shared_identifier_in" || s.source !== end) break;
      end = s.target;
    }
    return end === near.target ? [] : [{ source: near.source, target: end, through: near.target }];
  });
}
