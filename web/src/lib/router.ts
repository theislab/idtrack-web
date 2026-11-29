// A small router over the History api: the page's state lives in its address, so every view can be linked to,
// bookmarked and reloaded.
import { useSyncExternalStore } from "react";

const CHANGE = "idtrack:navigate";

function subscribe(callback: () => void): () => void {
  window.addEventListener("popstate", callback);
  window.addEventListener(CHANGE, callback);
  return () => {
    window.removeEventListener("popstate", callback);
    window.removeEventListener(CHANGE, callback);
  };
}

const snapshot = () => window.location.pathname + window.location.search;

export interface Location {
  path: string;
  search: URLSearchParams;
}

export function useLocation(): Location {
  const href = useSyncExternalStore(subscribe, snapshot, snapshot);
  const url = new URL(href, "http://local");
  return { path: url.pathname, search: url.searchParams };
}

/** Go to an address. Another page (another path) starts at its top, as a page that loads does, unless the address
 *  names a place on it (a fragment, brought into view once drawn); another state of the same page (its query) keeps
 *  the reader's place; Back and Forward keep the browser's own. */
export function navigate(to: string, options: { replace?: boolean } = {}): void {
  if (to === snapshot()) return;
  const before = window.location.pathname;
  if (options.replace) window.history.replaceState(null, "", to);
  else window.history.pushState(null, "", to);
  const after = new URL(to, window.location.href);
  if (after.pathname !== before && !after.hash && window.scrollY > 0) window.scrollTo({ top: 0, behavior: "instant" });
  window.dispatchEvent(new Event(CHANGE));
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
