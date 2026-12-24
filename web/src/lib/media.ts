// The window's ranges as the stylesheets name them (styles/media.css; DESIGN.md, "Windows"), for the few things the
// code decides by the window: what is drawn at all, never where it stands. tests/media.test.ts keeps the two alike.
import { useSyncExternalStore } from "react";

export const PHONE = "(max-width: 640px)";
export const TO_SLIM = "(max-width: 767px)";
export const TO_SPLIT = "(max-width: 1023px)";
export const MASTHEAD_STAYS = "(min-width: 641px) and (min-height: 600px)";

/** The window's list for a range; null where there is no window to ask (a page drawn to text, a test's DOM). */
export function windowList(range: string): MediaQueryList | null {
  const matchMedia = typeof window === "undefined" ? undefined : (window as Partial<Window>).matchMedia;
  return typeof matchMedia === "function" ? matchMedia.call(window, range) : null;
}

/** Whether the window is in a range now. */
export const windowIs = (range: string): boolean => windowList(range)?.matches ?? false;

/** The same for a component, which is drawn again when the window goes into the range or out of it. */
export const useWindowIs = (range: string): boolean =>
  useSyncExternalStore(
    (listener) => {
      const list = windowList(range);
      list?.addEventListener("change", listener);
      return () => list?.removeEventListener("change", listener);
    },
    () => windowIs(range),
    () => false,
  );
