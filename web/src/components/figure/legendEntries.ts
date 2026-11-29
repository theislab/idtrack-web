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
  /** The hue of a glyph whose own depends on the answer (the answer's mark: `answerHue`), as the figure draws it. */
  hue?: Hue;
  /** The marks this entry names in the drawing (their `data-glyph`), which light while it is pointed at: the glyph's
   *  own by default; a figure that draws its marks with its own swatch (the path drawing's `Mark`) names them here. */
  lights?: string;
  text: ReactNode;
}

/** The entries whose marks light in the drawing while the entry is pointed at (a step's glyph; a thread is everywhere). */
const LIT = new Set<string>(["version", "event", "loop", "handoff", "read", "bridge", "final", "identity", "form"]);

/** The marks an entry names (`data-glyph`), or none. */
export function lightsOf(e: LegendEntry): string | undefined {
  return e.lights ?? (e.glyph && LIT.has(e.glyph) ? e.glyph : undefined);
}

/** The documentation's names of the glyphs, in the order a path is read (DESIGN.md, the glyph table). */
const GLYPH_NAMES: [Glyph, string][] = [
  ["form", "The release the identifier is read at, or an Ensembl form of it read as its gene"],
  ["read", "An identifier read through an external database"],
  ["version", "A new version or a replacement in Ensembl's history"],
  ["event", "A split, a merge, or both"],
  ["loop", "A re-mapping of a gene to itself"],
  ["handoff", "A history step between two assemblies"],
  ["bridge", "An id a bridge passes through (two genes carry it)"],
  ["final", "The answer's id in the database asked"],
  ["identity", "A gene that is its own answer"],
];

/** A Key's entries for the glyphs a figure draws (`drawn`: the kinds of its marks), in the order a path is read, each
 *  named in the documentation's words: generated from the marks, never a list kept by hand. */
export function glyphEntries(drawn: Iterable<Glyph>, hue?: Partial<Record<Glyph, Hue>>): LegendEntry[] {
  const present = new Set(drawn);
  return GLYPH_NAMES.filter(([g]) => present.has(g)).map(([glyph, text]) => ({
    key: glyph,
    glyph,
    text,
    ...(hue?.[glyph] ? { hue: hue[glyph] } : {}),
  }));
}
