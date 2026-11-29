// A row of choices wider than its room (a tab list, a segmented control on a phone) scrolls sideways and says so: which
// of its edges have more beyond them (for a fade and a chevron there), and the chosen one brought into its view; and
// where the page stands when its address names a tab of a list (`addressedScroll`).
import { useLayoutEffect, useState, type RefObject } from "react";

/** The edges of `row` with more beyond them, measured again when it scrolls or changes size, or `deps` change. */
export function useOverflow(row: RefObject<HTMLElement | null>, deps: unknown[]): { start: boolean; end: boolean } {
  const [edges, setEdges] = useState({ start: false, end: false });
  useLayoutEffect(() => {
    const element = row.current;
    if (!element) return;
    const measure = () => {
      const start = element.scrollLeft > 1;
      const end = element.scrollLeft + element.clientWidth < element.scrollWidth - 1;
      setEdges((e) => (e.start === start && e.end === end ? e : { start, end }));
    };
    measure();
    element.addEventListener("scroll", measure, { passive: true });
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(measure);
    observer?.observe(element);
    return () => {
      element.removeEventListener("scroll", measure);
      observer?.disconnect();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- measured again when what the row holds changes
  }, deps);
  return edges;
}

/** Bring `item` into the view of the row that scrolls it, sideways only (the page does not scroll). */
export function revealIn(row: HTMLElement, item: HTMLElement): void {
  const pad = 32;
  const left = item.getBoundingClientRect().left - row.getBoundingClientRect().left + row.scrollLeft;
  const right = left + item.offsetWidth;
  if (left < row.scrollLeft + pad) row.scrollLeft = Math.max(0, left - pad);
  else if (right > row.scrollLeft + row.clientWidth - pad) row.scrollLeft = right - row.clientWidth + pad;
}

/** Where the tab list falls low in the window (its top below this share of the window's height, the page at its top),
 *  an address that names a tab brings the list up; else the page stays at its top, its context in view. */
const LOW = 0.6;

/** The scroll at which an address that names a tab shows it: 0 where the tab list starts in the upper 60 % of the
 *  window at the page's top; else the list's top edge under the masthead (its `scroll-margin-top`), or the line the
 *  tabs are about where it and the list fit in the window together, or less where the page is too short to scroll that
 *  far, so that no heading is cut by the masthead's edge. */
export function addressedScroll(list: HTMLElement): number {
  const top = list.getBoundingClientRect().top + window.scrollY;
  if (top <= window.innerHeight * LOW) return 0;
  const margin = Number.parseFloat(getComputedStyle(list).scrollMarginTop) || 0;
  const most = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
  let y = Math.min(Math.max(0, top - margin), most);
  // What the tabs are about (an answer's identifier line, `data-tabs-context`) stays in view with them where both fit:
  // the page then stands at that line, the tab list under it in the window.
  const context = document.querySelector<HTMLElement>("main [data-tabs-context]");
  if (context) {
    const at = Math.max(0, context.getBoundingClientRect().top + window.scrollY - margin);
    // The row of tabs itself (the element given holds its panel too).
    const row = list.querySelector('[role="tablist"]') ?? list;
    const end = top + row.getBoundingClientRect().height;
    if (at < y && end - at <= window.innerHeight - margin) y = Math.min(at, most);
  }
  // A heading that the masthead's edge would cut (it starts above the edge and ends below it) is shown whole.
  const edge = y + margin;
  for (const heading of document.querySelectorAll<HTMLElement>("main h1, main h2, main h3, main h4")) {
    const box = heading.getBoundingClientRect();
    const start = box.top + window.scrollY;
    if (box.height > 0 && start < edge && start + box.height > edge - 1) y = Math.min(y, Math.max(0, start - margin));
  }
  return y;
}
