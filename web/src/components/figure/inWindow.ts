// Where a figure and its notes stand in the window. Pure but for what it measures.

/** What stays over a drawing as the page scrolls: the masthead, and the head of the rule it stands under. */
export function roomOver(box: HTMLElement): number {
  const masthead = getComputedStyle(document.documentElement).getPropertyValue("--masthead-offset");
  let head = 0;
  for (let rule = box.closest(".rule"); rule; rule = rule.parentElement?.closest(".rule") ?? null)
    head = Math.max(head, rule.querySelector(":scope > .rule__head")?.clientHeight ?? 0);
  return (parseFloat(masthead) || 0) + head;
}

/** How near a note comes to an edge of the window. */
export const NOTE_EDGE = 8;

/** Where a note of a height begins, in its container's own measure; `from` and `to`: the window's edges there. */
export function noteTop(
  { over, under, above, height }: { over: number; under: number; above: boolean; height: number },
  { from, to }: { from: number; to: number },
): number {
  const [first, second] = above ? [over - height, under] : [under, over - height];
  const fits = (top: number) => top >= from && top + height <= to;
  if (fits(first)) return first;
  if (fits(second)) return second;
  // Room on neither side, or the point of a long mark out of the window: on the side with more room, up to its edge.
  return over - from > to - under
    ? Math.max(from, Math.min(over, to) - height)
    : Math.max(from, Math.min(under, to - height));
}
