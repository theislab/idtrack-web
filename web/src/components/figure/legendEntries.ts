// A figure's legend entries (web/DESIGN.md, the Key): one for each kind of mark the figure draws, its swatch the
// figure's own mark, named in the documentation's words, in the order a figure is read.
import type { ReactNode } from "react";

export interface LegendEntry {
  key: string;
  /** The mark as the figure draws it; none where the entry's text holds its own. */
  swatch: ReactNode;
  /** The marks this entry names in the drawing, which light while it is pointed at. */
  lights?: string;
  text: ReactNode;
}
