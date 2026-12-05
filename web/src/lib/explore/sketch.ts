// The small facts the gallery's sketches and the journey up close read from an answer, and the box of a gallery's sketch (components/explore/
// CaseGallery.tsx, HistoryFigure.tsx): the releases at which a gene exists and its last.

/** The last release at which a gene exists, where it ends inside the graph (null: it is active at the graph's last
 *  release). Read from its `active` releases, as everywhere in the figures. */
export function lastRelease(active: readonly [number, number | null][]): number | null {
  if (!active.length || active.some(([, b]) => b === null)) return null;
  return Math.max(...active.map(([, b]) => b ?? 0));
}

/** A sketch's drawing box, px: its height (about 60 % of its card's), the most room between two lanes, the room kept
 *  at its sides, and the axis' hairline under it. */
export const CASE_SKETCH = { HEIGHT: 120, PITCH: 14, PAD: 6, RULE: 8 } as const;
