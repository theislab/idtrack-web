// The geometry of an organism's strip (components/explore/OrganismStrip.tsx): its height, and the release scale of the
// strip and of the rule under it.
import { releaseScale } from "../../components/figure/releases";

/** The strip's height and the room kept at its sides (px). */
export const STRIP = { HEIGHT: 160, PAD: 6, INSET: 6 } as const;

/** The release scale of the strip and its rule: one column a release from the strip's left edge to its right. */
export function stripScale(releases: readonly number[], width: number) {
  return releaseScale(releases, STRIP.PAD, Math.max(STRIP.PAD + 1, width - STRIP.PAD));
}
