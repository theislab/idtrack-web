// Where a surface over the page goes (Surface.tsx: an (i)'s panel, a menu's list, a choice's list): below what it stands
// under where it fits, else above, else on the side with more room with its own scroll; aligned with its left, else its
// right; at least 16 px inside every edge of the window and 8 px below the masthead where the masthead stands over the
// page, 8 px from it. Once open it keeps its side, whatever its list comes to hold; a
// text that arrives after it opened, and a window of another size, choose the side anew.

/** The least room between a card and every edge of the window, and between a card and its trigger. */
export const EDGE = 16;
const GAP = 8;
/** A side of the trigger with less room than this is no place for a card: it then covers the window's height. */
const LEAST_ROOM = 120;

/** The room a card has: the window's size, and the least top a card may take (`top`, from the window's top edge). */
export interface Room {
  width: number;
  height: number;
  /** The least top of a card (default EDGE): below the masthead where it stands over the page. */
  top?: number;
}

/** Where a card goes, by the trigger's box and the card's size, in the window's coordinates (the rule above); `side`: the
 *  side it stands on already. */
export function placeCard(
  trigger: { left: number; right: number; top: number; bottom: number },
  card: { width: number; height: number },
  window: Room,
  side?: "above" | "below",
): { left: number; top: number; maxHeight: number | null; above: boolean } {
  const least = Math.max(EDGE, window.top ?? EDGE);
  const below = window.height - trigger.bottom - GAP - EDGE;
  const above = trigger.top - GAP - least;
  let top: number;
  let maxHeight: number | null = null;
  let up = false;
  if (side === "below" && below >= LEAST_ROOM) {
    top = trigger.bottom + GAP;
    if (card.height > below) maxHeight = below;
  } else if (side === "above" && above >= LEAST_ROOM) {
    maxHeight = card.height > above ? above : null;
    top = trigger.top - GAP - (maxHeight ?? card.height);
    up = true;
  } else if (card.height <= below) top = trigger.bottom + GAP;
  else if (card.height <= above) {
    top = trigger.top - GAP - card.height;
    up = true;
  } else if (Math.max(below, above) < LEAST_ROOM) {
    top = least;
    maxHeight = window.height - least - EDGE;
  } else if (below >= above) {
    top = trigger.bottom + GAP;
    maxHeight = below;
  } else {
    top = least;
    maxHeight = above;
    up = true;
  }
  // Aligned with the trigger's left; else with its right; then held inside the window's edges.
  let left = trigger.left;
  if (left + card.width > window.width - EDGE) left = trigger.right - card.width;
  left = Math.max(EDGE, Math.min(left, window.width - EDGE - card.width));
  return { left, top, maxHeight, above: up };
}

/** The room of a card whose trigger is `anchor`: the window less its scroll bar, and below the masthead while the
 *  masthead stands in view over the page (not for a trigger inside a dialog, which stands over the masthead). */
export function roomOf(anchor: Element): Room {
  const width = document.documentElement.clientWidth;
  const height = window.innerHeight;
  if (anchor.closest("dialog")) return { width, height };
  const mast = document.querySelector(".mast")?.getBoundingClientRect();
  return { width, height, top: mast && mast.bottom > 0 ? mast.bottom + GAP : EDGE };
}
