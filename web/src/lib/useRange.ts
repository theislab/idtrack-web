// The window is in a range of styles/media.css now, and the part that asks is drawn again when that changes.
import { useSyncExternalStore } from "react";
import { PHONE, TO_SPLIT, windowList } from "./media";

function useRange(range: string): boolean {
  const media = windowList(range);
  return useSyncExternalStore(
    (listener) => {
      media?.addEventListener("change", listener);
      return () => media?.removeEventListener("change", listener);
    },
    () => media?.matches ?? false,
    // Drawn ahead of any browser (the build's frames of the pages): the wide layout.
    () => false,
  );
}

/** A phone's window: the answer's tables turn into cards, its actions follow it, its lists show fewer rows at first. */
export const usePhone = (): boolean => useRange(PHONE);

/** A window with one column of figures: the organism in view stands in its short form in the masthead. */
export const useNarrow = (): boolean => useRange(TO_SPLIT);
