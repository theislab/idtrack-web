// What IDTrack publishes beside what this server serves (`/version`'s `catalogue`: the graphs of IDTrack's catalogue
// this IDTrack reads): one line on the Explore page, where the catalogue names organisms the server does not hold.
import type { VersionResponse } from "../../api/types";

export interface CatalogueLine {
  /** The organisms this server serves. */
  served: number;
  /** The organisms the catalogue publishes graphs of. */
  published: number;
  /** The catalogue's organisms this server does not serve, in the catalogue's order. */
  others: string[];
}

/** The line's counts, or null where the catalogue names no organism beyond those served (or is not known). */
export function catalogueLine(
  version: Pick<VersionResponse, "catalogue"> | null,
  served: readonly string[],
): CatalogueLine | null {
  if (!version) return null;
  const published = [...new Set(version.catalogue.map((g) => g.organism))];
  const others = published.filter((o) => !served.includes(o));
  if (!others.length) return null;
  return { served: served.length, published: new Set([...published, ...served]).size, others };
}
