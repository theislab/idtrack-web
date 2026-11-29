// The identifier lit on the page (DESIGN.md, "How the page behaves"): pointing at a mark or a word that is an
// identifier lights it wherever it is drawn on the page (a lane, the gutter's name, the verdict's query or answer),
// one id at a time. Ids are compared by their stable id (an Ensembl id without its version), so a lane lights the
// versions it holds. A mark subscribes by its id (`useLit`) and carries `data-lit` while lit (`litProps`); pointing
// away clears the light 80 ms later (`UNLIT_MS`), at once on the next id pointed at. A page that arrives has nothing
// pointed at, so nothing lit: a page turn (lib/router.ts, `PAGE_TURN`) clears the light, and so does the element that
// lit it leaving the page while it holds the light (it can no longer be pointed away from).
import { useSyncExternalStore } from "react";
import { stableId } from "./pathReading";
import { PAGE_TURN } from "./router";

/** Pointing away clears the light this long after (a pointer moving between two marks of one id keeps it). */
export const UNLIT_MS = 80;

let lit: string | null = null;
let timer: ReturnType<typeof setTimeout> | null = null;
const listeners = new Set<() => void>();
/** The element that lit the id now lit, watched while it holds the light: once it leaves the page, the light goes. */
let holder: Element | null = null;
let watch: MutationObserver | null = null;

if (typeof window !== "undefined") {
  window.addEventListener(PAGE_TURN, () => {
    set(null);
  });
}

/** The element a light comes from: the one given, else the target of the pointing or the focus being handled (the
 *  event the browser is dispatching: a mark of a figure lights its id from its own handler). */
function sourceOf(from: Element | null | undefined): Element | null {
  if (from) return from;
  const handled = typeof window === "undefined" ? undefined : (Reflect.get(window, "event") as Event | undefined);
  return handled?.target instanceof Element ? handled.target : null;
}

function hold(element: Element | null): void {
  holder = element;
  watch?.disconnect();
  watch = null;
  if (!element || typeof MutationObserver === "undefined") return;
  watch = new MutationObserver(() => {
    if (holder && !holder.isConnected) set(null);
  });
  watch.observe(document.body, { childList: true, subtree: true });
}

/** The id a mark or a word is lit by: an Ensembl id without its version, any other id as written. */
export function litKey(id: string): string {
  return stableId(id) ?? id;
}

function set(next: string | null, from?: Element | null): void {
  if (timer !== null) clearTimeout(timer);
  timer = null;
  if (next === null) hold(null);
  else hold(sourceOf(from));
  if (next === lit) return;
  lit = next;
  for (const listener of listeners) listener();
}

/** Light `id` on the page (null: nothing), from the element pointed at or focused (`from`; else the target of the
 *  event being handled), which holds the light while it is on the page. */
export function light(id: string | null, from?: Element | null): void {
  set(id === null ? null : litKey(id), from);
}

/** Clear the light of `id` a moment after the pointer leaves it (unless another id was lit since). */
export function unlight(id: string): void {
  const key = litKey(id);
  if (timer !== null) clearTimeout(timer);
  timer = setTimeout(() => {
    timer = null;
    if (lit === key) set(null);
  }, UNLIT_MS);
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Whether `id` is lit now (null: never). */
export function useLit(id: string | null): boolean {
  return useSyncExternalStore(
    subscribe,
    () => id !== null && lit === litKey(id),
    () => false,
  );
}

/** The key lit now (`litKey` of the id), or null: for a figure that draws many ids at once (a list's strip). */
export function useLitKey(): string | null {
  return useSyncExternalStore(
    subscribe,
    () => lit,
    () => null,
  );
}

/** The attributes of an element that lights `id` on pointing and focus, and carries `data-lit` while it is lit. */
export function litProps(
  id: string,
  isLit: boolean,
): {
  "data-lit": "" | undefined;
  onPointerEnter: (event: { currentTarget: Element }) => void;
  onPointerLeave: () => void;
  onFocus: (event: { currentTarget: Element }) => void;
  onBlur: () => void;
} {
  return {
    "data-lit": isLit ? "" : undefined,
    onPointerEnter: (event) => {
      light(id, event.currentTarget);
    },
    onPointerLeave: () => {
      unlight(id);
    },
    onFocus: (event) => {
      light(id, event.currentTarget);
    },
    onBlur: () => {
      unlight(id);
    },
  };
}
