// What a picture of the home marks for the journey a visit follows is the path its words count: the steps of the best
// answer (`journeySteps`, lib/path/steps.ts), the same steps "n steps" counts in the caption and in the sentence for
// screen readers. Every candidate's other steps are not the journey's.
import type { ConversionResult, PathStep } from "../../api/types";
import { journeySteps } from "../path/steps";

/** The release a step is taken at: its new release, else its own, else its old. */
export const stepRelease = (s: PathStep): number | null => s.new_release ?? s.release ?? s.old_release;

/** The releases at which a journey takes the steps its words count, each once, in order (a step with no source, the
 *  query's own reading, is no step from one id to another). */
export function journeyReleases(r: ConversionResult): number[] {
  const out = new Set<number>();
  for (const s of journeySteps(r)) {
    const release = stepRelease(s);
    if (release !== null && s.source !== null) out.add(release);
  }
  return [...out].sort((a, b) => a - b);
}
