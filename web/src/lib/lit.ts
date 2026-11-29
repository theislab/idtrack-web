// The identifier lit on the page (DESIGN.md, "How the page behaves"): pointing at a mark or a word that is an
// identifier lights it wherever it is drawn on the page (a lane, the gutter's name, the verdict's query or answer),
// one id at a time. Ids are compared by their stable id (an Ensembl id without its version), so a lane lights the
// versions it holds. A mark subscribes by its id (`useLit`) and carries `data-lit` while lit (`litProps`); pointing
// away clears the light 80 ms later (`UNLIT_MS`), at once on the next id pointed at.
import { useSyncExternalStore } from "react";
import { stableId } from "./pathReading";

/** Pointing away clears the light this long after (a pointer moving between two marks of one id keeps it). */
export const UNLIT_MS = 80;

let lit: string | null = null;
let timer: ReturnType<typeof setTimeout> | null = null;
const listeners = new Set<() => void>();

/** The id a mark or a word is lit by: an Ensembl id without its version, any other id as written. */
export function litKey(id: string): string {
  return stableId(id) ?? id;
}

function set(next: string | null): void {
  if (timer !== null) clearTimeout(timer);
  timer = null;
  if (next === lit) return;
  lit = next;
  for (const listener of listeners) listener();
}

/** Light `id` on the page (null: nothing). */
export function light(id: string | null): void {
  set(id === null ? null : litKey(id));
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
  onPointerEnter: () => void;
  onPointerLeave: () => void;
  onFocus: () => void;
  onBlur: () => void;
} {
  return {
    "data-lit": isLit ? "" : undefined,
    onPointerEnter: () => {
      light(id);
    },
    onPointerLeave: () => {
      unlight(id);
    },
    onFocus: () => {
      light(id);
    },
    onBlur: () => {
      unlight(id);
    },
  };
}
