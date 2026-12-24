// Whether the page is being set for paper (DESIGN.md, "Print"): from the browser's `beforeprint` to its `afterprint`,
// or while the print medium is in force. What the page draws by measure (a figure laid out for its frame's width, a Key
// that opens on a press) is drawn again for the sheet before the browser takes it, and as it was once it is printed.
//
// A browser does not say what paper it prints on. It counts its sheets on the page as it stands after `beforeprint`, and
// takes no other number of them whatever is drawn later. So a figure stands on the page twice by then, for an upright
// sheet and for one held across (components/figure/ReleaseRule.tsx), and the stylesheet shows the one the paper asks for.
import { useSyncExternalStore } from "react";

/** The width of the page on a sheet, in CSS pixels, that of the narrower of the usual papers inside the margins of
 *  styles/print.css: an upright A4 sheet (182 mm), and US Letter held across (251.4 mm). */
export const SHEET = { upright: 688, across: 950 } as const;
export type Held = keyof typeof SHEET;

/** Between the browser's `beforeprint` and its `afterprint`. The print medium goes off and on again in between while the
 *  browser counts the sheets, so each is held by itself: a page set back for the screen there would lose its last. */
let between = false;
/** The print medium is in force. */
let inked = false;
const listeners = new Set<() => void>();
const printing = () => between || inked;

function set(change: () => void): void {
  const was = printing();
  change();
  if (printing() === was) return;
  // A store's change is drawn before the browser goes on from the event (React draws it in the event's microtasks), so
  // the sheet is taken of the page as it is set for paper.
  for (const listener of listeners) listener();
}

const before = () => {
  set(() => {
    between = true;
  });
};
const after = () => {
  set(() => {
    between = false;
  });
};
const onMedia = (event: MediaQueryListEvent) => {
  set(() => {
    inked = event.matches;
  });
};
let media: MediaQueryList | null = null;

function subscribe(listener: () => void): () => void {
  if (listeners.size === 0) {
    window.addEventListener("beforeprint", before);
    window.addEventListener("afterprint", after);
    media = typeof (window as Partial<Window>).matchMedia === "function" ? window.matchMedia("print") : null;
    media?.addEventListener("change", onMedia);
    inked = media?.matches ?? false;
  }
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
    if (listeners.size > 0) return;
    window.removeEventListener("beforeprint", before);
    window.removeEventListener("afterprint", after);
    media?.removeEventListener("change", onMedia);
  };
}

export function usePrinting(): boolean {
  return useSyncExternalStore(subscribe, printing, () => false);
}
