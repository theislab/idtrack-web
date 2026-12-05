// The steps of a journey counted in words, for the figure's text alternative: each reason of the api's path steps by
// its title (`/vocabulary` `step_reasons`), with its count where it occurs more than once.
import type { PathStep } from "../../api/types";
import { plural } from "../numbers";
import { titleOf, type Vocabulary } from "../vocabulary";

/** The steps of a path in words, by reason in the order they first occur ("18 steps: reading of the identifier, new
 *  version (13), split, …"). */
export function stepsInWords(steps: readonly PathStep[], vocabulary: Vocabulary): string {
  const counts = new Map<string, number>();
  for (const s of steps) counts.set(s.reason, (counts.get(s.reason) ?? 0) + 1);
  const parts = [...counts.entries()].map(
    ([reason, n]) => `${titleOf(vocabulary, "stepReasons", reason)}${n > 1 ? ` (${String(n)})` : ""}`,
  );
  return `${plural(steps.length, "step")}${parts.length ? `: ${parts.join(", ")}` : ""}`;
}
