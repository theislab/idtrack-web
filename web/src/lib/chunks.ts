// The page's code arrives in parts (a part per page, the answer's view, the figures), fetched when
// first needed. A part can fail to arrive: the browser is offline, the connection broke, the server is down, or the
// site was updated since the page was opened (its parts then have new names, and the old ones are gone). This module
// tells such a failure from a fault of the page, asks for the files that failed again, and tells a new deployment from
// a failure that passes. A part can also neither arrive nor fail, where its connection died without a word: the browser
// waits for its file as long as the page lives, so only a new page asks for it again (`SilentPart`). The page is reloaded (once) only when the site's page, asked again, names another entry script
// than the one running, and says so after the reload, or when a part fails although its files arrive (a failure the
// browser keeps); any other failure leaves the visitor where they are, with the part's own statement
// (components/ErrorBoundary.tsx). What a person typed survives a reload (lib/drafts.ts).

const FAILED_LINKS = new WeakSet<Element>();
const CHUNK_ERRORS = new WeakSet<object>();
const RELOAD_KEY = "idtrack:reloaded-for-code";
/** A second reload for missing code within this time is not made: the part is missing on the server, not renamed. */
const RELOAD_GUARD_MS = 5 * 60 * 1000;
/** How long the site's page, asked again to see whether the site was updated, is waited for. */
const PAGE_TIMEOUT_MS = 5000;

const MESSAGES = [
  "Failed to fetch dynamically imported module", // Chromium
  "error loading dynamically imported module", // Firefox
  "Importing a module script failed", // Safari
  "Unable to preload CSS", // Vite, a stylesheet of a part
  "Outdated Optimize Dep", // Vite's development server
];

/** How long a part may wait for its code while no file of the page arrives, before its line counts as dead (ms). */
export const PART_SILENT_MS = 20_000;

/** A part whose code neither arrives nor fails. `came` settles if it arrives after all; `arrived` says whether it has. */
export class SilentPart extends Error {
  arrived = false;
  readonly came: Promise<void>;
  constructor(asked: Promise<unknown>) {
    super("The code of this part has not come.");
    this.name = "SilentPart";
    this.came = asked.then(() => {
      this.arrived = true;
    });
    this.came.catch(() => undefined);
  }
}

/** When the last file of the page's code, styles or faces arrived (`performance.now()`), 0 before any. A line that brings
 *  one is slow and not dead. */
const lastFile = () =>
  (performance.getEntriesByType("resource") as PerformanceResourceTiming[]).reduce(
    (at, { name, responseEnd }) => (/\.(js|css|woff2)$/.test(name) ? Math.max(at, responseEnd) : at),
    0,
  );

/** The code of a part asked for at `since` (`performance.now()`), or a SilentPart where nothing is heard of it. */
export function heardPart<T>(asked: Promise<T>, since: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const left = () => Math.max(0, Math.max(since, lastFile()) + PART_SILENT_MS - performance.now());
    const listen = () => {
      const more = left();
      if (more) timer = window.setTimeout(listen, more);
      else reject(new SilentPart(asked));
    };
    // Never at once: code that is there by now says so first.
    let timer = window.setTimeout(listen, left());
    asked.then(resolve, reject).finally(() => {
      window.clearTimeout(timer);
    });
  });
}

/** The failure is code that did not arrive, not a fault of the page. */
export function isChunkError(error: unknown): boolean {
  if (typeof error !== "object" || error === null) return false;
  if (error instanceof SilentPart) return true;
  if (CHUNK_ERRORS.has(error)) return true;
  const message = error instanceof Error ? error.message : "";
  return MESSAGES.some((m) => message.includes(m));
}

/** The path of the script a page starts with (index.html, `data-entry`), or null: the development server's names none. */
export function entryOf(html: string, base: string): string | null {
  const link = /<link\b[^>]*\bdata-entry\b[^>]*>/i.exec(html)?.[0] ?? "";
  const href = /\bhref="([^"]+)"/i.exec(link)?.[1];
  return href === undefined ? null : new URL(href, base).pathname;
}

/** The entry script of the page as it was opened (read at start). */
let opened: string | null = null;

/** Whether the site was updated since this page was opened: its page, asked again past the browser's cache (within
 *  PAGE_TIMEOUT_MS), answers 200 and names an entry script that the running page does not. Anything else (no answer,
 *  another status, the same entry) is not an update. */
async function siteUpdated(): Promise<boolean> {
  try {
    const response = await fetch("/", {
      cache: "no-cache",
      headers: { Accept: "text/html" },
      signal: AbortSignal.timeout(PAGE_TIMEOUT_MS),
    });
    if (response.status !== 200) return false;
    const served = entryOf(await response.text(), window.location.href);
    return served !== null && opened !== null && served !== opened;
  } catch {
    return false;
  }
}

/** Watch for parts that fail to arrive (once, at start): Vite reports them as `vite:preloadError`, and a stylesheet
 *  that fails is remembered so that it can be fetched again. The page's entry script is read for `siteUpdated`. */
export function installChunkWatch(): void {
  opened = entryOf(document.documentElement.outerHTML, window.location.href);
  window.addEventListener("vite:preloadError", (event) => {
    const payload = (event as Event & { payload?: unknown }).payload;
    if (typeof payload === "object" && payload !== null) CHUNK_ERRORS.add(payload);
  });
  document.addEventListener(
    "error",
    (event) => {
      const target = event.target;
      if (target instanceof HTMLLinkElement && target.rel === "stylesheet") FAILED_LINKS.add(target);
    },
    true,
  );
}

/** Ask once more, by itself, for every file of the page's parts that may not have arrived: a stylesheet that failed by a
 *  fresh element (the browser does not retry a failed one), and every module the page asked for ahead of its use
 *  (`modulepreload`). A browser may keep the failure of such a module and give it to every later use of it, without
 *  asking the server again (WebKit does): the file fetched takes its place, and one that had arrived comes from the
 *  browser's own store. Resolves to whether all of them arrived. */
export async function refetchParts(): Promise<boolean> {
  const failed = [...document.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"]')].filter((link) =>
    FAILED_LINKS.has(link),
  );
  const styles = failed.map(
    (link) =>
      new Promise<boolean>((resolve) => {
        const fresh = document.createElement("link");
        fresh.rel = "stylesheet";
        fresh.href = link.href;
        if (link.crossOrigin !== null) fresh.crossOrigin = link.crossOrigin;
        fresh.addEventListener("load", () => {
          link.remove();
          resolve(true);
        });
        fresh.addEventListener("error", () => {
          FAILED_LINKS.add(fresh);
          fresh.remove();
          resolve(false);
        });
        link.after(fresh);
      }),
  );
  const addresses = new Set(
    [...document.querySelectorAll<HTMLLinkElement>('link[rel="modulepreload"]')].map((link) => link.href),
  );
  const modules = [...addresses].map(async (address) => {
    try {
      const response = await fetch(address);
      await response.arrayBuffer();
      return response.ok;
    } catch {
      return false;
    }
  });
  return (await Promise.all([...styles, ...modules])).every(Boolean);
}

function readFlag(): { at: number; path: string } | null {
  try {
    const text = window.sessionStorage.getItem(RELOAD_KEY);
    if (!text) return null;
    const value = JSON.parse(text) as { at?: unknown; path?: unknown };
    return typeof value.at === "number" && typeof value.path === "string" ? { at: value.at, path: value.path } : null;
  } catch {
    return null;
  }
}

/** Reload the page once to fetch the site's current code where the site was updated since the page was opened (the
 *  browser online, no such reload in the last minutes). Resolves to whether the page is being reloaded. */
export async function reloadIfUpdated(): Promise<boolean> {
  if (!mayReload() || !(await siteUpdated())) return false;
  return reloadOnce(false);
}

/** Reload the page once for a part that only a new page can ask for again: one that fails although every file of it
 *  arrives (`refetchParts`), since the browser keeps the failure of a module that others import for as long as the page
 *  lives (WebKit), and one that is silent. Nothing is said after it: the page that was asked for is there. */
export function reloadForKeptFailure(): boolean {
  return mayReload() && reloadOnce(true);
}

/** Whether a reload for code may be made: the browser online, and none made in the last minutes. */
export function mayReload(): boolean {
  const flag = readFlag();
  return navigator.onLine && !(flag && Date.now() - flag.at < RELOAD_GUARD_MS);
}

/** Reload the page, noting when (the guard) and whether anything is left to say of it (`reloadToSay`). */
function reloadOnce(said: boolean): boolean {
  try {
    window.sessionStorage.setItem(
      RELOAD_KEY,
      JSON.stringify({ at: Date.now(), path: window.location.pathname + window.location.search, said }),
    );
  } catch {
    // Without the browser's storage the guard cannot hold: do not risk reloading again and again.
    return false;
  }
  window.location.reload();
  return true;
}

/** The reload for code that is still to be said (the guard itself stays, so that no second reload follows). */
function unsaidReload(): { at: number } | null {
  try {
    const text = window.sessionStorage.getItem(RELOAD_KEY);
    if (!text) return null;
    const value = JSON.parse(text) as { at?: number; said?: boolean };
    if (value.said || typeof value.at !== "number" || Date.now() - value.at > RELOAD_GUARD_MS) return null;
    return { ...value, at: value.at };
  } catch {
    return null;
  }
}

/** Whether the page was reloaded for code and has not said so yet. Asking changes nothing: a page may be drawn, dropped
 *  and drawn again before it stands. */
export const reloadToSay = () => unsaidReload() !== null;

/** The notice of the reload stands on the page: it is not said a second time. */
export function reloadSaid(): void {
  const value = unsaidReload();
  if (!value) return;
  try {
    window.sessionStorage.setItem(RELOAD_KEY, JSON.stringify({ ...value, said: true }));
  } catch {
    // Without the browser's storage there was no reload to say.
  }
}
