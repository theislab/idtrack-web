// The width of a figure's frame, kept current, so that a figure is laid out for its real width (labels keep their
// size) and its frame never changes height when it is drawn. The first width of a frame is taken when the ref is given
// the element, in the commit's layout phase (as a layout effect is: React draws again before the paint), so the first
// frame painted is already drawn at its width; later changes come from one ResizeObserver for every figure, as an
// ordinary update (no synchronous flush in its callback).
import { useMemo, useState } from "react";
import { SHEET, usePrinting } from "./printing";

const setters = new Map<Element, (width: number) => void>();
let observer: ResizeObserver | null = null;

function watch(element: Element, set: (width: number) => void): () => void {
  if (typeof ResizeObserver === "undefined") return () => undefined;
  observer ??= new ResizeObserver((entries) => {
    for (const entry of entries) setters.get(entry.target)?.(entry.contentRect.width);
  });
  setters.set(element, set);
  observer.observe(element);
  return () => {
    setters.delete(element);
    observer?.unobserve(element);
  };
}

/** The width of the element given `ref`, kept current. `ref` is a callback ref (it also holds the element, as
 *  `ref.current`): whenever the element appears, is replaced or goes (a figure that draws nothing until its data come,
 *  a frame swapped for another), the observer follows it, so a figure always measures the element it draws in. On paper a
 *  figure is drawn for the sheet, not cut at its edge: `onPaper` wide, where it is given. */
export function useWidth<T extends HTMLElement>(fallback = 960, onPaper?: number) {
  const printing = usePrinting();
  // Until the frame is measured, never wider than the window's room (its width less the page's two 16 px edges), so
  // that a figure laid out at its fallback on a phone does not, for that moment, make the page scroll sideways.
  const [width, setWidth] = useState(() => {
    const room = typeof document === "undefined" ? 0 : document.documentElement.clientWidth;
    return room > 32 ? Math.min(fallback, room - 32) : fallback;
  });
  const ref = useMemo(() => {
    const held: { element: T | null; stop: (() => void) | null } = { element: null, stop: null };
    const take = (value: number) => {
      const next = Math.round(value);
      if (next > 0) setWidth((w) => (Math.abs(w - next) >= 1 ? next : w));
    };
    const attach = (element: T | null) => {
      held.stop?.();
      held.stop = null;
      held.element = element;
      if (!element) return;
      take(element.getBoundingClientRect().width);
      held.stop = watch(element, take);
    };
    return Object.defineProperty(attach, "current", { get: () => held.element }) as typeof attach & {
      readonly current: T | null;
    };
  }, []);
  return { ref, width: printing ? (onPaper ?? Math.min(width, SHEET.upright)) : width };
}
