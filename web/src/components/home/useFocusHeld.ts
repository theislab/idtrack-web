import { useLayoutEffect, type RefObject } from "react";

const FOCUSED = "a[href], button, input";
let at = -1;

/** Hands the focus from one drawing of the home's second plate to the next, at the same place among its controls. */
export function useFocusHeld(plate: RefObject<HTMLElement | null>): void {
  useLayoutEffect(() => {
    const element = plate.current;
    const all = () => [...(element?.querySelectorAll<HTMLElement>(FOCUSED) ?? [])];
    if (at >= 0) all()[at]?.focus({ preventScroll: true });
    at = -1;
    return () => {
      at = all().indexOf(document.activeElement as HTMLElement);
    };
  }, [plate]);
}
