// The order of genes that nothing ranks, those of a tie: by their names as a person counts ("F8A2" before "F8A10"), and
// those without one after them, by their IDs. The sentence, the drawing, the page and the row of a list share it.
export interface Named {
  gene: string;
  name: string | null;
}

/** Names and identifiers in natural order: their digits as a number (`.4` before `.10`). */
export const naturalCompare = (a: string, b: string): number => a.localeCompare(b, "en", { numeric: true });

export const byName = (a: Named, b: Named): number =>
  a.name !== null && b.name !== null
    ? naturalCompare(a.name, b.name) || naturalCompare(a.gene, b.gene)
    : Number(a.name === null) - Number(b.name === null) || naturalCompare(a.gene, b.gene);
