// A small router over the History api: the page's state lives in its address, so every view can be linked to,
// bookmarked and reloaded.
//
// A change of page is one view transition where the browser has the View Transitions API (DESIGN.md, "How the page
// behaves"): the page that leaves fades out (120 ms) under the new one fading in (200 ms), and at most two elements are
// carried from the old page to the new by their names, besides the root: the release rule of a page's first plate
// (`release-rule`, the line that continues: time stays, the view of it changes) and the drawing a press opened (`path`:
// a sketch that grows into the answer's drawing; `field`: a strip that becomes its field), 320 ms. One helper gives the
// names (`useViewName`, `nameView`), to one element each; a name whose partner the new page does not hold leaves with
// the old page, in its 120 ms (app.css). A press, Back and Forward are one transition alike: one listener of the
// browser's history changes the page inside it, so the old page is the one pictured. Before a page turns, the cards
// that pointing opened close and the identifier lit goes out (a page that arrives has nothing pointed at). Without the
// API, under reduced motion, or in a hidden tab, the page changes at once, and nothing depends on the transition. A
// transition pictures the page it leads to, never the page's stand-in while its code is on its way: it starts once the
// destination's code is in hand (asked for when a link to it is pointed at or focused, lib/pageParts.ts), after a
// short wait at most; where the code takes longer, the page changes at once, without a transition.
import { useCallback, useSyncExternalStore } from "react";
import { flushSync } from "react-dom";
import { reducedMotion } from "./motion";

/** The event a page turn sends first, before the old page is pictured: the identifier lit goes out (lib/lit.ts) and
 *  the notes and menus over the page close at once (components/v2/HoverCard.tsx, Menu.tsx). */
export const PAGE_TURN = "idtrack:page-turn";

/** The names a view transition carries from one page to the next. */
export type ViewName = "release-rule" | "path" | "field";

/** The element that holds each name now (one each: a name held twice would void the transition). */
const holders = new Map<ViewName, HTMLElement | SVGElement>();

function setName(element: HTMLElement | SVGElement, name: ViewName | null): void {
  // Set through the element's style object (never a style attribute written in the page, which its policy forbids).
  if (name) element.style.setProperty("view-transition-name", name);
  else element.style.removeProperty("view-transition-name");
}

/** Give `name` to `element` for the next transition (a press on a sketch, just before it navigates): whoever held
 *  it gives it up. */
export function nameView(element: HTMLElement | SVGElement | null, name: ViewName): void {
  if (!element) return;
  const held = holders.get(name);
  if (held && held !== element) setName(held, null);
  holders.set(name, element);
  setName(element, name);
}

/** A ref that holds `name` for its element while it is on the page and `active`; the first element to ask keeps it
 *  until it goes (a page's first plate keeps `release-rule`). */
export function useViewName(name: ViewName, active = true): (element: HTMLElement | SVGElement | null) => () => void {
  return useCallback(
    (element: HTMLElement | SVGElement | null) => {
      const held = holders.get(name);
      if (element && active && !held?.isConnected) {
        holders.set(name, element);
        setName(element, name);
      }
      return () => {
        if (element && holders.get(name) === element) {
          holders.delete(name);
          setName(element, null);
        }
      };
    },
    [name, active],
  );
}

type Transitioning = Document & { startViewTransition?: (update: () => void) => { finished: Promise<void> } };

/** What a page turn does before the old page is pictured: the identifier lit goes out, and every card over the page
 *  closes (and, while the page turns, is not drawn: app.css), so neither is carried into the old page's picture. */
function turning(): void {
  window.dispatchEvent(new Event(PAGE_TURN));
}

/** How long a page turn waits for its destination's code before it gives up its transition (ms). */
export const CODE_WAIT_MS = 300;

/** The code an address's page needs and does not hold yet, as a promise that settles when it has arrived (or failed);
 *  null where it is in hand. Set once by the pages' parts (lib/pageParts.ts), which know the routes' code. */
let pageCode: (path: string, search: string) => Promise<void> | null = () => null;

export function setPageCode(code: (path: string, search: string) => Promise<void> | null): void {
  pageCode = code;
}

/** The page turn asked for last: a turn that waits for code gives way to a later one. */
let turnAsked = 0;

function canTransition(): boolean {
  const view = document as Transitioning;
  return typeof view.startViewTransition === "function" && !reducedMotion() && document.visibilityState === "visible";
}

/** Run a change of page as a view transition where it can be one; at once otherwise. While it runs the root is
 *  marked (`page-turning`), so the page's own crossfade (app.css) is told from the theme's (masthead.css). Where the
 *  destination's code (`to`) is not in hand, the transition waits for it at most `CODE_WAIT_MS`, so that the page it
 *  pictures is the page itself; after that the page changes at once. */
function asTransition(update: () => void, to?: URL): void {
  const asked = ++turnAsked;
  if (!canTransition()) {
    update();
    return;
  }
  const waiting = to ? pageCode(to.pathname, to.search) : null;
  if (!waiting) {
    transitionNow(update);
    return;
  }
  let timer = 0;
  const late = new Promise<boolean>((resolve) => {
    timer = window.setTimeout(() => {
      resolve(false);
    }, CODE_WAIT_MS);
  });
  void Promise.race([waiting.then(() => true), late]).then((arrived) => {
    window.clearTimeout(timer);
    if (asked !== turnAsked) return;
    if (arrived && canTransition()) transitionNow(update);
    else update();
  });
}

function transitionNow(update: () => void): void {
  const view = document as Transitioning & { startViewTransition: NonNullable<Transitioning["startViewTransition"]> };
  const root = document.documentElement;
  root.classList.add("page-turning");
  const transition = view.startViewTransition(() => {
    // The new page must be in the document when the transition's update returns: React draws it at once here.
    // eslint-disable-next-line @eslint-react/dom-no-flush-sync -- the transition pictures the page drawn in its update
    flushSync(update);
  });
  void transition.finished.finally(() => {
    root.classList.remove("page-turning");
  });
}

/** Whether a change of address is another page (its path), not another state of the same page. */
let pathBefore = typeof window === "undefined" ? "" : window.location.pathname;

/** Whether the page in view was reached inside the app (a press, Back or Forward), not by loading the address. */
let inApp = false;

/** Whether the page in view was reached inside the app since the document loaded: a page then follows what it was
 *  opened for (an answer is announced and focused), where a page loaded from its address is left as it arrives. */
export function reachedInApp(): boolean {
  return inApp;
}

/** Every view that follows the address (`useLocation`): told together, inside the page's one transition. */
const views = new Set<() => void>();

function tell(): void {
  for (const view of [...views]) view();
}

/** Back and Forward: the browser has changed the address; the page follows it in the same transition as a press, by
 *  one listener for every view, so that no view draws the new page before the old one is pictured. */
function onHistory(): void {
  const now = window.location.pathname;
  const otherPage = now !== pathBefore;
  pathBefore = now;
  inApp = true;
  turning();
  if (otherPage) asTransition(tell, new URL(window.location.href));
  else {
    turnAsked++;
    tell();
  }
}

function subscribe(callback: () => void): () => void {
  if (views.size === 0) window.addEventListener("popstate", onHistory);
  views.add(callback);
  return () => {
    views.delete(callback);
    if (views.size === 0) window.removeEventListener("popstate", onHistory);
  };
}

const snapshot = () => window.location.pathname + window.location.search;

export interface Location {
  path: string;
  search: URLSearchParams;
}

export function useLocation(): Location {
  const href = useSyncExternalStore(subscribe, snapshot, snapshot);
  // The address's path as written: joined to an origin, never resolved against one (`//convert` is a path here, not
  // another host).
  const url = new URL(`http://local${href}`);
  return { path: url.pathname, search: url.searchParams };
}

/** Go to an address. Another page (another path) starts at its top, as a page that loads does, unless the address
 *  names a place on it (a fragment, brought into view once drawn); another state of the same page (its query) keeps
 *  the reader's place; Back and Forward keep the browser's own. Another page arrives in a view transition, and so does
 *  another state of the same page where the caller asks (`transition`: a press that opens a thread, an example that
 *  becomes its answer, after `nameView(sketch, "path")`). */
export function navigate(to: string, options: { replace?: boolean; transition?: boolean } = {}): void {
  if (to === snapshot()) return;
  const before = window.location.pathname;
  const after = new URL(to, window.location.href);
  const go = () => {
    inApp = true;
    if (options.replace) window.history.replaceState(null, "", to);
    else window.history.pushState(null, "", to);
    pathBefore = after.pathname;
    if (after.pathname !== before && !after.hash && window.scrollY > 0)
      window.scrollTo({ top: 0, behavior: "instant" });
    tell();
  };
  // A view kept in its place (a tab, an act: `replace`) keeps what is pointed at; any other address is a page that
  // arrives.
  if (!options.replace) turning();
  if (after.pathname !== before || options.transition) asTransition(go, after);
  else {
    turnAsked++;
    go();
  }
}

/** An address from a path and parameters; empty values are left out. */
export function href(path: string, parameters: Record<string, string | number | boolean | null | undefined> = {}) {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(parameters)) {
    if (value === null || value === undefined || value === "") continue;
    search.set(key, String(value));
  }
  const text = search.toString();
  return text ? `${path}?${text}` : path;
}
