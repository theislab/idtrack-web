// The logarithmic axis of an organism's composition (components/explore/CountsFigure.tsx): the decades it spans.

/** The decades a logarithmic axis spans for these counts: from the power of ten at or below the smallest positive
 *  count to the one at or above the largest (at least one decade). */
export function countDecades(values: readonly number[]): [number, number] {
  const positive = values.filter((v) => v > 0);
  if (!positive.length) return [0, 1];
  const low = Math.floor(Math.log10(Math.min(...positive)));
  const high = Math.max(low + 1, Math.ceil(Math.log10(Math.max(...positive))));
  return [low, high];
}
