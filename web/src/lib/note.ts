// What a figure says of one of its marks (DESIGN.md, "The figure grammar"): a title and a few lines. The eye reads them
// in the mark's note (components/figure/FigureNote.tsx), a screen reader hears the same as the mark's name.

export interface Note {
  title: string;
  lines: readonly string[];
}

/** A note as the name of its mark; `between`: what stands between lines that are no sentences. */
export const spoken = ({ title, lines }: Note, between = " "): string =>
  lines.length ? `${title}: ${lines.join(between)}` : title;
