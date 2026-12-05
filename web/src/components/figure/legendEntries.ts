// A figure's legend entries (web/DESIGN.md, the Key): one for each kind of mark the figure draws, generated from its
// marks and named in the documentation's words, in the order a path is read.
import type { ReactNode } from "react";
import type { Glyph, Hue } from "./glyph";

export interface LegendEntry {
  key: string;
  glyph?: Glyph | "gene" | "gene-thin" | "cross";
  /** A swatch of the figure's own, where no glyph of the grammar fits (a lane's fill, a hatch). */
  swatch?: ReactNode;
  event?: boolean;
  /** The hue of a glyph whose own depends on the answer (the answer's mark: in the external hue where it is another database's, lib/path/lineage.ts), as the figure draws it. */
  hue?: Hue;
  /** The marks this entry names in the drawing (their `data-glyph`), which light while it is pointed at: the glyph's
   *  own by default; a figure that draws its marks with its own swatch (the path drawing's `Mark`) names them here. */
  lights?: string;
  text: ReactNode;
}

/** The entries whose marks light in the drawing while the entry is pointed at (a step's glyph; a thread is everywhere). */
const LIT = new Set<string>([
  "version",
  "event",
  "loop",
  "handoff",
  "read",
  "bridge",
  "content",
  "place",
  "final",
  "identity",
  "form",
]);

/** The marks an entry names (`data-glyph`), or none. */
export function lightsOf(e: LegendEntry): string | undefined {
  return e.lights ?? (e.glyph && LIT.has(e.glyph) ? e.glyph : undefined);
}
