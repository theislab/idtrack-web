// The site's one sign of a wait (DESIGN.md, "How the page behaves"): what a visitor started and the page has not yet
// answered, a request of a view (lib/useRequest.ts) or a page whose code or answer is on its way (a held place,
// `Skeleton` of components/ui.tsx). A wait shows once it is older than 150 ms (a quicker answer shows none) and for
// as long as it lasts; the masthead draws it as the pen on its lower hairline (`useWaiting`). Nothing else waits on
// the page: no shimmer, no spinner, no skeleton that pulses.
import { useEffect, useSyncExternalStore } from "react";

/** A wait shows once it is this old. */
export const WAIT_SHOWN_MS = 150;

/** The start of each wait in hand. */
const waits = new Map<number, number>();
let next = 0;
let shown = false;
let timer: ReturnType<typeof setTimeout> | null = null;
const listeners = new Set<() => void>();

function update(): void {
  if (timer !== null) clearTimeout(timer);
  timer = null;
  const now = Date.now();
  let oldest = Number.POSITIVE_INFINITY;
  for (const start of waits.values()) oldest = Math.min(oldest, start);
  const age = now - oldest;
  const show = waits.size > 0 && age >= WAIT_SHOWN_MS;
  if (waits.size > 0 && !show) timer = setTimeout(update, WAIT_SHOWN_MS - age);
  if (show === shown) return;
  shown = show;
  for (const listener of listeners) listener();
}

/** Begin a wait; the function returned ends it (once, however often it is called). */
export function beginWait(): () => void {
  const id = next++;
  waits.set(id, Date.now());
  update();
  return () => {
    if (!waits.delete(id)) return;
    update();
  };
}

/** How many waits are in hand (for a test).
 *  @internal */
export function waitsInHand(): number {
  return waits.size;
}

/** A wait for as long as the calling component is drawn and `active`. */
export function useWait(active = true): void {
  useEffect(() => (active ? beginWait() : undefined), [active]);
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

const snapshot = () => shown;

/** Whether the page is waiting, by the rule above (a wait in hand for 150 ms or more). */
export function useWaiting(): boolean {
  return useSyncExternalStore(subscribe, snapshot, () => false);
}
