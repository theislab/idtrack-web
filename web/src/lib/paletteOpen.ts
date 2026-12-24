// The search opened from the page: the masthead holds it (components/shell/Masthead.tsx) and opens it when a page asks.

const ASKED = "idtrack:open-palette";

/** The keys that open it, as the reader's keyboard names them. */
export const PALETTE_KEYS =
  typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.userAgent) ? "⌘ K" : "Ctrl K";

/** Open the search over the page (what those keys do). */
export function openPalette(): void {
  window.dispatchEvent(new Event(ASKED));
}

/** Told when a page asks for the search. */
export function onPaletteAsked(open: () => void): () => void {
  window.addEventListener(ASKED, open);
  return () => {
    window.removeEventListener(ASKED, open);
  };
}
