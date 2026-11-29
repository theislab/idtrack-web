// The geometry of Explore's graphs as fields (components/explore/GraphsField.tsx): each graph a band of one height on
// one release axis shared by all, its name in a gutter at the left (above the band on a phone), each change of its
// serving assembly a dashed hairline in its band with the assembly's name over it. A graph begins at its own first
// release on the shared axis, so that a graph whose releases begin later begins further right. Pure functions of the
// graphs' descriptions and the figure's width.
import type { GraphDescription } from "../../api/types";
import { assemblyBands, releaseScale, type ReleaseScale } from "../../components/figure/releases";
import { releasesOf } from "../home/links";
import { ruleSpan } from "../../components/figure/gutter";

/** A band's height, the air between two bands, the gutter of names, the room over the first band for the names of its
 *  assembly changes, and on a phone the line of a band's name over it (px). */
export const BANDS = { HEIGHT: 72, GAP: 16, HEAD: 16, NAME: 22 } as const;

/** Below this width the names stand over their bands, not in a gutter. */
const NARROW = 640;

export interface GraphBand {
  organism: string;
  releases: number[];
  /** The band's lines, top to bottom (px of the figure). */
  top: number;
  bottom: number;
  /** Where its releases begin and end on the shared axis (px). */
  x0: number;
  x1: number;
  /** The top of its name (px of the figure). */
  nameTop: number;
  /** Each change of its serving assembly: the first release of the assembly that takes over, where the change stands
   *  (between that release and the one before) and the assembly's name. */
  changes: { release: number; x: number; name: string }[];
}

export interface GraphsGeometry {
  narrow: boolean;
  /** The shared release axis, from the first release any graph holds to the last. */
  scale: ReleaseScale;
  bands: GraphBand[];
  height: number;
}

export function graphsGeometry(width: number, graphs: readonly GraphDescription[]): GraphsGeometry {
  const narrow = width < NARROW;
  // The plates' one rule (`ruleSpan`): the graphs' names in its gutter, the field from the start of the third column to
  // the column's end; a phone's from edge to edge, the names over the bands.
  const left = narrow ? 0 : ruleSpan(width).x0;
  const scale = releaseScale(releasesOf(graphs), left, Math.max(left + 1, width));
  // A phone gives each band a line of its name and a line of its assembly changes' names over it; a wide figure keeps
  // the names in the gutter, and the names of a band's changes stand in the air over it.
  const pitch = narrow ? BANDS.NAME + BANDS.HEAD + BANDS.HEIGHT + BANDS.GAP : BANDS.HEIGHT + BANDS.GAP;
  const bands = graphs.map((g, i) => {
    const top = i * pitch + BANDS.HEAD + (narrow ? BANDS.NAME : 0);
    const releases = [...g.releases].sort((a, b) => a - b);
    const first = releases[0] ?? scale.first;
    const last = releases[releases.length - 1] ?? first;
    return {
      organism: g.organism,
      releases,
      top,
      bottom: top + BANDS.HEIGHT,
      x0: scale.x(first),
      x1: scale.x(last),
      nameTop: narrow ? top - BANDS.HEAD - BANDS.NAME : top,
      changes: assemblyBands(g)
        .slice(1)
        .map((b) => ({ release: b.first, x: scale.x(b.first) - scale.step / 2, name: b.name })),
    };
  });
  const lastBand = bands[bands.length - 1];
  return { narrow, scale, bands, height: (lastBand?.bottom ?? BANDS.HEAD) + 4 };
}
