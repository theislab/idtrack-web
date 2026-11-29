// The logarithmic axis of an organism's composition (components/explore/CountsFigure.tsx): the decades it spans, and
// the names its rows are read by.
import { spaced } from "../vocabulary";

/** The decades a logarithmic axis spans for these counts: from the power of ten at or below the smallest positive
 *  count to the one at or above the largest (at least one decade). */
export function countDecades(values: readonly number[]): [number, number] {
  const positive = values.filter((v) => v > 0);
  if (!positive.length) return [0, 1];
  const low = Math.floor(Math.log10(Math.min(...positive)));
  const high = Math.max(low + 1, Math.ceil(Math.log10(Math.max(...positive))));
  return [low, high];
}

/** The names of the counts a graph file records (`counts` of `GET /organisms/{organism}`), as a reader reads them: the
 *  key's words where they read as English, written out where the key's spelling would show (a compound's hyphen). The
 *  key itself is said beside its meaning, as sent. */
const COUNT_NAMES: Record<string, string> = {
  cross_reference_edges: "cross-reference edges",
  non_reference_genes: "non-reference genes",
};

/** A count's name: its entry above, else its key's words. */
export function countName(key: string): string {
  return COUNT_NAMES[key] ?? spaced(key);
}
