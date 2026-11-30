// The geometry of an organism's strip (components/explore/OrganismStrip.tsx): its height, and the release scale of the
// strip and of the rule under it.
import { ruleSpan } from "../../components/figure/gutter";
import { releaseScale } from "../../components/figure/releases";

/** The strip's height and the room kept at its sides (px). */
export const STRIP = { HEIGHT: 160, PAD: 6, INSET: 6 } as const;

/** The release scale of the strip and its rule: one column a release from where every inner plate's rule begins (the
 *  plates' gutter, `ruleSpan`; the strip's left edge on a phone) to its right edge. */
export function stripScale(releases: readonly number[], width: number) {
  const span = ruleSpan(width);
  const x0 = span.gutter ? span.x0 : STRIP.PAD;
  return releaseScale(releases, x0, Math.max(x0 + 1, width - STRIP.PAD));
}
