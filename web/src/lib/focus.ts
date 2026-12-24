import { useCallback, useEffect, useRef, type FocusEvent, type RefObject } from "react";
import { givingBack, holdInView } from "./place";
import type { RequestState } from "./useRequest";

// Focus moved on purpose: after a route change to the new page's heading, after a request a person made to its
// result's heading (or the statement of its failure), brought into view. An element that is not focusable by itself
// is made focusable by script only (tabindex -1), so it never becomes a stop of the Tab key.

/** Where an element will stand in the window once what folds away above it (components/v2/fold.ts, a form over its answer)
 *  has given its room back: a scroll to where it stands meanwhile would run past it. */
function placeAtRest(element: HTMLElement): { top: number; bottom: number } {
  const { top, bottom } = element.getBoundingClientRect();
  const rises = [...document.querySelectorAll(".fold__frame.is-closing")]
    .filter((fold) => fold.compareDocumentPosition(element) === Node.DOCUMENT_POSITION_FOLLOWING)
    .reduce((sum, fold) => sum + fold.getBoundingClientRect().height, 0);
  return { top: top - rises, bottom: bottom - rises };
}

/** What of the window's head the masthead that stays covers. */
const underMasthead = () => parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) || 0;

/** Bring an element, whose place at rest is `top`, to the window's head, under the masthead. */
function scrollUnderMasthead(element: HTMLElement, top: number): void {
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const margin = parseFloat(getComputedStyle(element).scrollMarginTop) || 0;
  window.scrollTo({ top: window.scrollY + top - underMasthead() - margin, behavior: reduced ? "auto" : "smooth" });
}

/** Focus `element` and bring it into view (the masthead's height is kept free by `scroll-padding-top`). The place the
 *  address names always comes under the masthead, at once, as the browser itself brings it: a page is not scrolled
 *  through on the way to it. A page the reader came back to stays at their place in it. */
function focusInView(element: HTMLElement): void {
  if (!element.matches("a[href], button, input, select, textarea, [tabindex]")) element.tabIndex = -1;
  element.focus({ preventScroll: true });
  if (givingBack()) return;
  if (element.id && fragmentTarget() === `#${CSS.escape(element.id)}`) {
    holdInView(element);
    return;
  }
  // What lies under the masthead is as little in view as what lies over the window.
  const { top, bottom } = placeAtRest(element);
  if (top < underMasthead() || bottom > window.innerHeight) scrollUnderMasthead(element, top);
}

/** Focus the element of `root` that matches `selector` as soon as it is there and shown (a part of the page may still be
 *  loading): the first, or the one that `nth` others stand before. Gives up after `timeout` ms, for the first where it
 *  sought a later one, then for what is focused in its place (`otherwise`), or when cancelled (the returned function). */
export function focusWhenThere(
  root: () => HTMLElement | null,
  selector: string,
  { nth = 0, timeout = 10_000, otherwise }: { nth?: number; timeout?: number; otherwise?: string } = {},
): () => void {
  let observer: MutationObserver | null = null;
  let timer = 0;
  let next: (() => void) | null = null;
  const stop = () => {
    observer?.disconnect();
    observer = null;
    window.clearTimeout(timer);
    next?.();
  };
  // An element drawn but not yet shown (a page whose code came for the first time is held hidden by React until its
  // stylesheet has loaded) cannot take the focus: it is waited for until it is shown and the focus has really moved.
  const tryNow = () => {
    const element = root()?.querySelectorAll<HTMLElement>(selector)[nth];
    if (!element || (typeof element.checkVisibility === "function" && !element.checkVisibility())) return false;
    focusInView(element);
    if (document.activeElement !== element) return false;
    stop();
    return true;
  };
  if (!tryNow()) {
    observer = new MutationObserver(() => {
      tryNow();
    });
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["aria-busy", "style", "hidden"],
    });
    timer = window.setTimeout(() => {
      stop();
      if (nth && root()?.querySelector(selector))
        next = focusWhenThere(root, selector, { timeout, ...(otherwise ? { otherwise } : {}) });
      else if (otherwise) next = focusWhenThere(root, otherwise);
    }, timeout);
  }
  return stop;
}

/** The selector of the element the address's fragment names (`#history` -> the element of id `history`), or null. */
export function fragmentTarget(hash = window.location.hash): string | null {
  const id = decodeURIComponent(hash.replace(/^#/, ""));
  return id ? `#${CSS.escape(id)}` : null;
}

/** Bring a result area into view as soon as a request starts (a person sees that something happens). */
export function revealArea(area: HTMLElement | null): void {
  if (!area || givingBack()) return;
  const { top } = placeAtRest(area);
  if (top > window.innerHeight * 0.75 || top < 0) scrollUnderMasthead(area, top);
}

/** One pending move of focus for a view: a new one replaces the one before; the view's going cancels it (a render
 *  in between does not, unlike an effect's cleanup). The function is the same at every render, so that an effect
 *  that lists it runs only when its other dependencies change. */
export function useFocusMove(): (root: () => HTMLElement | null, selector: string) => void {
  const pending = useRef<(() => void) | null>(null);
  useEffect(
    () => () => {
      pending.current?.();
    },
    [],
  );
  return useCallback((root: () => HTMLElement | null, selector: string) => {
    pending.current?.();
    pending.current = focusWhenThere(root, selector);
  }, []);
}

/** What stood in `area` and had the focus may give way to an answer that came by itself (a notice with its "Try again"):
 *  the focus, which went with it, moves to `selector`; a reader who has gone elsewhere is left there. Returned: the
 *  handlers of the area's element. `state`: of the request the area draws. */
export function useFocusKept(
  area: RefObject<HTMLElement | null>,
  selector: string,
  state: RequestState<unknown>["state"],
) {
  const held = useRef<Element | null>(null);
  const moveFocus = useFocusMove();
  useEffect(() => {
    const gone = held.current !== null && !held.current.isConnected && document.activeElement === document.body;
    if (!gone || state === "loading") return;
    held.current = null;
    moveFocus(() => area.current, selector);
  }, [state, area, selector, moveFocus]);
  return {
    onFocus: ({ target }: FocusEvent) => {
      held.current = target;
    },
    onBlur: () => {
      held.current = null;
    },
  };
}
