// A small router over the History api: the page's state lives in its address, so every view can be linked to,
// bookmarked and reloaded.
//
// A change of page is one crossfade of the whole window (DESIGN.md, "How the page behaves"), a view transition where the
// browser has them: what stands alike on both pages, the masthead and the ways among it, stands still, and nothing is
// carried from one page to the other, since a drawing of one page is not the drawing of the next. Without the API, under
// reduced motion and in a hidden tab the page changes at once, and nothing depends on the transition. A press, Back and
// Forward are one change alike: one listener of the browser's history makes it, so the old page is the one pictured, and
// the page that comes back is drawn at the reader's place in it (lib/place.ts). Before a page turns, the cards that
// pointing opened close (a page that arrives has nothing pointed at).
//
// The page in view stands until the one asked for can be drawn, however long its code takes (asked for when a link to it
// is pointed at or focused, lib/pageParts.ts): the masthead's light runs from the press, the page being left does
// nothing by itself any more (`leaving`), and a wait that lasts is said (components/shell/TurnWait.tsx). Code that fails
// ends the wait too, and the page then says so in its own place.
import { useInsertionEffect, useSyncExternalStore } from "react";
import { flushSync } from "react-dom";
import { reducedMotion } from "./motion";
import {
  enterPlace,
  givePlaceBack,
  leavePlace,
  linkOf,
  placeLeft,
  placeNow,
  placeOf,
  takePlaces,
  writePlace,
} from "./place";
import { beginWait } from "./pending";
import { openerNow } from "./pointer";

/** The event a page turn sends first, before the old page is pictured: the notes and menus over the page close at once
 *  (components/v2/Surface.tsx). */
export const PAGE_TURN = "idtrack:page-turn";

type Transitioning = Document & { startViewTransition?: (update: () => void) => { finished: Promise<void> } };

/** What a page turn does before the old page is pictured: every card over the page closes (and, while the page turns,
 *  is not drawn: app.css), so none is carried into the old page's picture. */
function turning(): void {
  window.dispatchEvent(new Event(PAGE_TURN));
}

/** The code an address's page needs and does not hold yet, as a promise that settles when it has arrived (or failed);
 *  null where it is in hand. Set once by the pages' parts (lib/pageParts.ts), which know the routes' code. */
let pageCode: (path: string, search: string) => Promise<void> | null = () => null;

export function setPageCode(code: (path: string, search: string) => Promise<void> | null): void {
  pageCode = code;
}

/** The page turn asked for last: a turn that waits for code gives way to a later one. */
let turnAsked = 0;

/** The turn to another page that is on its way: asked for, its code or its transition still awaited. `since`: when it
 *  was asked for (`Date.now()`); `waited` ends its light. */
let coming: { since: number; waited: () => void } | null = null;
const turnViews = new Set<() => void>();

/** Another turn is on its way, or none. */
function comes(next: typeof coming): void {
  if (coming === next) return;
  coming?.waited();
  coming = next;
  for (const view of [...turnViews]) view();
}

/** When the page that is on its way was asked for (`Date.now()`), null while none is. */
export function useTurnAsked(): number | null {
  return useSyncExternalStore(
    (view) => {
      turnViews.add(view);
      return () => turnViews.delete(view);
    },
    () => coming?.since ?? null,
    () => null,
  );
}

function canTransition(): boolean {
  const view = document as Transitioning;
  return typeof view.startViewTransition === "function" && !reducedMotion() && document.visibilityState === "visible";
}

/** Change the page, and do what needs the new one drawn (`drawn`: give the reader's place in it back). */
function draw(change: () => void, drawn?: () => void): void {
  // eslint-disable-next-line @eslint-react/dom-no-flush-sync -- a transition pictures the page drawn in its update, and a place is given back in a page that is drawn
  flushSync(change);
  drawn?.();
}

/** Run a change of page: as a view transition where it can be one, at once otherwise, and only once the code of the page
 *  at `to` is in hand, so that a page is never emptied for one that cannot be drawn yet. */
function asTransition(change: () => void, to: URL, drawn?: () => void): void {
  const asked = ++turnAsked;
  const waiting = pageCode(to.pathname, to.search);
  comes({ since: Date.now(), waited: waiting ? beginWait() : () => undefined });
  const update = () => {
    draw(() => {
      // Asked for since, another page is still on its way.
      if (asked === turnAsked) comes(null);
      change();
    }, drawn);
  };
  const turn = () => {
    if (canTransition()) transitionNow(update);
    else update();
  };
  if (!waiting) {
    turn();
    return;
  }
  void waiting.then(() => {
    if (asked === turnAsked) turn();
  });
}

/** The page in view stays: a turn that was on its way does not come. */
function stay(): void {
  turnAsked++;
  comes(null);
}

/** While a page turns the root is marked (`page-turning`): its crossfade is told from the theme's, and no surface over
 *  the page is pictured (app.css). */
function transitionNow(update: () => void): void {
  const view = document as Transitioning & { startViewTransition: NonNullable<Transitioning["startViewTransition"]> };
  const root = document.documentElement;
  root.classList.add("page-turning");
  const transition = view.startViewTransition(update);
  void transition.finished.finally(() => {
    root.classList.remove("page-turning");
  });
}

/** The browser's address. */
const address = () => window.location.pathname + window.location.search;

/** The address of the page in view: Back and Forward change the browser's before the page has turned. */
let inView = typeof window === "undefined" ? "" : address();

/** The address the views follow: while a page is on its way, the one in view keeps its own. */
const snapshot = () => (coming ? inView : address());

/** The path of an address: another path is another page, another query another state of the same page. */
const pathOf = (at: string) => at.split("?", 1)[0];

/** The address the page now drawn was drawn for (`useLocation`). It follows the address a moment later: the effects the
 *  page being left still has waiting run first, inside the change itself, and only then is the next page drawn. */
let drawnFor = inView;

/** Whether the visitor has asked for another page and the one being left is still the one drawn: what that page had
 *  still to do by itself (a list that waited for its date, an address to correct) is not done any more. */
export const leaving = (): boolean => coming !== null || (views.size > 0 && pathOf(drawnFor) !== pathOf(address()));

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
 *  one listener for every view, so that no view draws the new page before the old one is pictured. An entry without a
 *  place is new: a link to a place of the page in view (`#`), which the browser itself brings into view. */
function onHistory(event: PopStateEvent): void {
  const otherPage = window.location.pathname !== pathOf(inView);
  inApp = true;
  const back = placeOf(event.state);
  placeLeft();
  turning();
  const change = () => {
    inView = address();
    enterPlace(back ?? { y: window.scrollY }, back !== null);
    tell();
  };
  const drawn = back ? givePlaceBack : writePlace;
  if (otherPage) asTransition(change, new URL(window.location.href), drawn);
  else {
    stay();
    draw(change, drawn);
  }
}

let endPlaces: (() => void) | null = null;

function subscribe(callback: () => void): () => void {
  if (views.size === 0) {
    window.addEventListener("popstate", onHistory);
    endPlaces = takePlaces();
  }
  views.add(callback);
  return () => {
    views.delete(callback);
    if (views.size > 0) return;
    window.removeEventListener("popstate", onHistory);
    endPlaces?.();
  };
}

export interface Location {
  path: string;
  search: URLSearchParams;
}

export function useLocation(): Location {
  const href = useSyncExternalStore(subscribe, snapshot, snapshot);
  // As the page is put in place, before any effect of its own: from here on it may correct its address.
  useInsertionEffect(() => {
    drawnFor = href;
  }, [href]);
  // The address's path as written: joined to an origin, never resolved against one (`//convert` is a path here, not
  // another host).
  const url = new URL(`http://local${href}`);
  return { path: url.pathname, search: url.searchParams };
}

/** Go to an address. Another page (another path) starts at its top, as a page that loads does, unless the address
 *  names a place on it (a fragment, brought into view once drawn); another state of the same page (its query) keeps
 *  the reader's place, but where the caller asks for its top (`top`: a link), and what the page keeps of itself where
 *  only a part of it opens or closes (`keep`); Back and Forward return to the place that was left (lib/place.ts).
 *  Another page arrives in a crossfade, and so does another state of the same page where the caller asks
 *  (`transition`: a question that becomes its answer). */
export function navigate(
  to: string,
  options: { replace?: boolean; transition?: boolean; top?: boolean; keep?: boolean } = {},
): void {
  const toTop = () => {
    if (window.scrollY > 0) window.scrollTo({ top: 0, behavior: "instant" });
  };
  // A page that is being left corrects its address no more.
  if (options.replace && leaving()) return;
  if (to === snapshot() && to === address()) {
    stay();
    if (options.top) toTop();
    return;
  }
  const before = pathOf(snapshot());
  const after = new URL(to, window.location.href);
  const link = linkOf(openerNow());
  const go = () => {
    inApp = true;
    const otherPage = after.pathname !== before;
    const fromTop = otherPage || options.top === true;
    // An address corrected keeps the place of its entry; any other begins its own.
    const { kept } = placeNow();
    const begun = { y: fromTop ? 0 : Math.round(window.scrollY), ...(options.keep && kept ? { kept } : {}) };
    const place = options.replace && !otherPage ? placeNow() : begun;
    if (options.replace) window.history.replaceState(place, "", to);
    else {
      leavePlace(link);
      window.history.pushState(place, "", to);
    }
    if (place !== placeNow()) enterPlace(place);
    inView = address();
    if (fromTop && !after.hash) toTop();
    tell();
  };
  // A view kept in its place (a tab: `replace`) keeps what is pointed at; any other address is a page that
  // arrives.
  if (!options.replace) turning();
  if (after.pathname !== before || options.transition) asTransition(go, after);
  else {
    stay();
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
