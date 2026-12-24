// The reader's place in the visit's history: how far a page was scrolled, what the page keeps of itself (a list's
// filter, its rows held open), and the link that led away, all held in the state of the page's own entry of the
// history. The browser's own memory of the scroll is of no use here, because it is spent while the page is still being
// drawn (inside a view transition, or before its data are in); so Back, Forward and a reload give the place back
// themselves: once the page is drawn, and again each time it grows, until it is tall enough. The reader's first move
// ends it. The router (lib/router.ts) says when an entry is left and when one is entered.
import { useCallback, useEffect, useSyncExternalStore } from "react";

/** What an entry of the history holds in its state. */
export interface Place {
  /** How far down the page was, in pixels. */
  y: number;
  /** What the page keeps of itself, by name (`useKept`). */
  kept?: Readonly<Record<string, unknown>>;
  /** The link pressed to leave the page. */
  link?: Link;
}

/** A link of a page: its address, and how many of the page's links to the same address stand before it. */
export interface Link {
  to: string;
  nth: number;
}

/** How long after the last scroll or change it is written into the entry (ms): browsers bound how often an entry may be
 *  changed. */
const REST_MS = 120;
/** How long a page may take to grow to the reader's place (ms), as long as the focus waits for its heading. */
const GIVE_BACK_MS = 10_000;

/** The place of the page in view. */
let place: Place = { y: 0 };
/** The browser is at another entry than the page in view (Back was pressed and the page has not turned yet). */
let between = false;
/** The reader has come back to the page in view and is being given their place in it. */
let giving = false;
/** Ends the watch over the page's height that gives a place back. */
let end: (() => void) | null = null;
let rest = 0;
const watchers = new Set<() => void>();

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null;
const isLink = (value: unknown): value is Link =>
  isRecord(value) && typeof value["to"] === "string" && typeof value["nth"] === "number";

/** The links of the page in view to one address. */
export const linksTo = (to: string): string => `a[href="${CSS.escape(to)}"]`;

/** The link of the page itself that `element` is or stands in, as an entry of the history holds it (null: none). */
export function linkOf(element: Element | null): Link | null {
  const link = element?.closest("a[href]");
  const to = link?.getAttribute("href");
  if (!link || !to) return null;
  const nth = [...document.querySelectorAll(`main ${linksTo(to)}`)].indexOf(link);
  return nth < 0 ? null : { to, nth };
}

/** The place an entry's state holds, or null for an entry that is entered for the first time. */
export function placeOf(state: unknown): Place | null {
  if (!isRecord(state) || typeof state["y"] !== "number") return null;
  const { y, kept, link } = state;
  return { y, ...(isRecord(kept) ? { kept } : {}), ...(isLink(link) ? { link } : {}) };
}

/** Whether a reader who came back is being given their place: a title or an answer that arrives is then not brought
 *  into view. */
export const givingBack = (): boolean => giving;

/** The link that led away from the page in view, where the reader has come back to it. */
export const linkLeftBy = (): Link | null => (giving ? (place.link ?? null) : null);

/** Write the page's place into its entry. While a place is being given back the entry holds the true one already. */
export function writePlace(): void {
  window.clearTimeout(rest);
  if (between) return;
  if (!giving) place = { ...place, y: Math.round(window.scrollY) };
  try {
    window.history.replaceState(place, "");
  } catch {
    // Refused by a browser that counts such changes: the entry keeps the place of a moment before.
  }
}

function writeSoon(): void {
  window.clearTimeout(rest);
  rest = window.setTimeout(writePlace, REST_MS);
}

/** The reader leaves the page in view for another entry: by a link, or in another way (null). */
export function leavePlace(link: Link | null): void {
  const { y, kept } = place;
  place = { y, ...(kept ? { kept } : {}), ...(link === null ? {} : { link }) };
  writePlace();
}

/** The browser went to another entry: the page in view writes no more, until the page of that entry is drawn. */
export function placeLeft(): void {
  window.clearTimeout(rest);
  between = true;
}

/** The page about to be drawn is the one of the entry the browser is at, with this place; `back`: a place that was left,
 *  which is given back once the page is drawn (`givePlaceBack`). */
export function enterPlace(next: Place, back = false): void {
  between = false;
  end?.();
  place = next;
  giving = back;
  for (const tell of [...watchers]) tell();
}

/** The place in hand, for an entry whose address alone changes. */
export const placeNow = (): Place => place;

/** Scroll the page in view, which is drawn, as `set` does it, and again each time the page changes its height, until the
 *  reader does something, the page turns or GIVE_BACK_MS are over; `over` is then told. The browser's own way of keeping
 *  what is in view where it was (scroll anchoring) rests meanwhile: Safari has none, and Firefox may add to a scroll the
 *  distance that the scroll itself has just gone. */
function holdScroll(set: () => void, over?: () => void): void {
  end?.();
  const observer = new ResizeObserver(set);
  const timer = window.setTimeout(() => end?.(), GIVE_BACK_MS);
  const moved = (event: Event) => {
    // The end of a sideways swipe that went back is no scroll of the page.
    if (event instanceof WheelEvent && event.deltaY === 0) return;
    end?.();
  };
  const moves = ["pointerdown", "keydown", "wheel", "touchmove"] as const;
  for (const move of moves) window.addEventListener(move, moved, { capture: true, passive: true });
  const { style } = document.documentElement;
  style.setProperty("overflow-anchor", "none");
  end = () => {
    end = null;
    observer.disconnect();
    window.clearTimeout(timer);
    for (const move of moves) window.removeEventListener(move, moved, { capture: true });
    style.removeProperty("overflow-anchor");
    over?.();
  };
  set();
  observer.observe(document.body);
}

/** Give the reader who came back their place in the page in view. */
export function givePlaceBack(): void {
  const { y } = place;
  holdScroll(
    () => {
      const at = Math.max(0, Math.min(y, document.documentElement.scrollHeight - window.innerHeight));
      if (Math.abs(window.scrollY - at) > 1) window.scrollTo({ top: at, behavior: "instant" });
    },
    () => {
      giving = false;
    },
  );
}

/** Bring the place of the page that the address names under the masthead, and keep it there while the page still grows
 *  above it. */
export function holdInView(element: Element): void {
  holdScroll(() => {
    element.scrollIntoView({ block: "start", behavior: "instant" });
  });
}

/** Take over the scroll from the browser, once, when the app first draws a page: an entry that was here before (a
 *  reload, Back from another site) has its place given back; a new one starts where the browser opened it. */
export function takePlaces(): () => void {
  window.history.scrollRestoration = "manual";
  const known = placeOf(window.history.state);
  if (known) {
    enterPlace(known, true);
    givePlaceBack();
  } else writePlace();
  const scrolled = () => {
    if (!giving) writeSoon();
  };
  const hidden = () => {
    writePlace();
  };
  window.addEventListener("scroll", scrolled, { passive: true });
  window.addEventListener("pagehide", hidden);
  return () => {
    window.removeEventListener("scroll", scrolled);
    window.removeEventListener("pagehide", hidden);
    window.clearTimeout(rest);
    end?.();
  };
}

function watch(tell: () => void): () => void {
  watchers.add(tell);
  return () => {
    watchers.delete(tell);
  };
}

/** State of a page that Back, Forward and a reload bring back with it: `useState`, kept in the page's entry of the
 *  history under `name`. A page opened anew starts with `first`; so does one whose entry holds something else under the
 *  name (`is`). What is kept is plain data (the browser copies it), and small. */
export function useKept<T>(
  name: string,
  first: T,
  is: (value: unknown) => value is T,
): [T, (next: T | ((held: T) => T)) => void] {
  const held = useSyncExternalStore(
    watch,
    () => place.kept?.[name],
    () => undefined,
  );
  const set = useCallback(
    (next: T | ((held: T) => T)) => {
      const kept = place.kept?.[name];
      const now = is(kept) ? kept : first;
      const value = typeof next === "function" ? (next as (held: T) => T)(now) : next;
      if (value === now) return;
      place = { ...place, kept: { ...place.kept, [name]: value } };
      writeSoon();
      for (const tell of [...watchers]) tell();
    },
    [name, first, is],
  );
  return [is(held) ? held : first, set];
}

const isFlag = (value: unknown): value is boolean => typeof value === "boolean";

/** What stays true of a page once it was, also for a reader who comes back to it: their place is found only where the
 *  page is as tall as they left it. */
export function useStays(name: string, now: boolean): boolean {
  const [was, keep] = useKept(name, false, isFlag);
  useEffect(() => {
    if (now && !was) keep(true);
  }, [now, was, keep]);
  return now || was;
}
