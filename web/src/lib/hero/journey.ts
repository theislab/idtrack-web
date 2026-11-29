// What a picture of the home marks for the journey a visit follows is the path its words count: the steps of the best
// answer (`journeySteps`, lib/path/steps.ts), the same steps "n steps" counts in the caption and in the sentence for
// screen readers. Every candidate's other steps are not the journey's.
import type { ConversionResult, PathStep, ShowcaseResponse } from "../../api/types";
import { byConvolution, journeySteps } from "../path/steps";

/** The most journeys a visit chooses among: the showcase's most convoluted. */
export const JOURNEYS = 18;

/** The answers of a showcase whose paths are the most convoluted (lib/path/steps.ts, `convolution`: the one measure
 *  of every page), at most `most`, each once. */
export function convolutedAnswers(showcase: ShowcaseResponse, most: number): ConversionResult[] {
  const unique = new Map<string, ConversionResult>();
  for (const item of [...showcase.cases, ...showcase.journeys]) {
    const r = item.result;
    if (r?.path?.steps.length && !unique.has(r.query_id)) unique.set(r.query_id, r);
  }
  return byConvolution([...unique.values()], (r) => r).slice(0, most);
}

/** The release a step is taken at: its new release, else its own, else its old. */
const stepRelease = (s: PathStep): number | null => s.new_release ?? s.release ?? s.old_release;

/** The steps a journey takes from one id to another (a step with no source, the query's own reading, is none). */
const takenSteps = (r: ConversionResult) => journeySteps(r).filter((s) => s.source !== null);

/** The releases at which a journey takes the steps its words count, each once, in order. */
export function journeyReleases(r: ConversionResult): number[] {
  const out = new Set<number>();
  for (const s of takenSteps(r)) {
    const release = stepRelease(s);
    if (release !== null) out.add(release);
  }
  return [...out].sort((a, b) => a - b);
}
