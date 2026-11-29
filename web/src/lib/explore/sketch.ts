// The small facts the gallery's sketches and the journey up close read from an answer (components/explore/
// CaseGallery.tsx, HistoryFigure.tsx): the releases at which a gene exists, its last, and a product of Ensembl's
// scores written for reading.

/** The releases at which a gene exists (its `active` ranges, an open end at the graph's last release) as runs. */
export function activeRuns(active: readonly [number, number | null][], last: number): [number, number][] {
  return active.map(([a, b]) => [a, b ?? last]);
}

/** The last release at which a gene exists, where it ends inside the graph (null: it is active at the graph's last
 *  release). Read from its `active` releases, as everywhere in the figures. */
export function lastRelease(active: readonly [number, number | null][]): number | null {
  if (!active.length || active.some(([, b]) => b === null)) return null;
  return Math.max(...active.map(([, b]) => b ?? 0));
}

/** A product of Ensembl's scores as the page computes it, shortened for reading: at most `decimals` decimals, the rest
 *  cut and marked with "…" (never rounded), so that the page's own product, whose last digit can differ from the
 *  engine's by the order of its multiplications, is never written as more exact than it is. */
export function shortProduct(text: string, decimals = 6): string {
  const dot = text.indexOf(".");
  if (dot < 0 || text.length - dot - 1 <= decimals || /e/i.test(text)) return text;
  return `${text.slice(0, dot + 1 + decimals)}…`;
}
