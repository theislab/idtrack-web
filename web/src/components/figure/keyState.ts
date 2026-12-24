// Whether the figures' Keys stand open (web/DESIGN.md, the Key): once a visitor opens a Key, the Keys of the figures
// they go on to in the same visit arrive open, until they close one. Kept in the page's memory for the visit only;
// nothing is stored in the browser.
import { useSyncExternalStore } from "react";

let open = false;
const listeners = new Set<() => void>();

/** Open or close every figure's Key, from now on in this visit. */
export function setKeysOpen(value: boolean): void {
  if (value === open) return;
  open = value;
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Whether the Keys stand open. */
export function useKeysOpen(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => open,
    () => false,
  );
}
