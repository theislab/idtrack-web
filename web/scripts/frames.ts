// The app's pages drawn to text in Node by Vite's own module loader, as src/prerender.tsx draws them: for the frames the
// server sends (scripts/prerender.ts) and for what the search reads of the site's own pages (scripts/docs/site.ts).
import { fileURLToPath } from "node:url";
import { createServer } from "vite";

/** What src/prerender.tsx gives. */
export interface FramesModule {
  ASKED: readonly string[];
  FRAMES: Record<string, { address: string; modules: string[]; meta: string; whole?: true }>;
  frameHtml: (frame: unknown) => string;
  frameMeta: (frame: unknown) => string;
}

export interface Frames extends FramesModule {
  /** Another module of the app, by its path from web/. */
  load: (path: string) => Promise<Record<string, unknown>>;
  /** Draw what follows at this address (`at`). */
  at: (address: string) => void;
}

/** Put what the pages' modules read of the browser where they look for it, for a document at `address`: its location
 *  (the router reads the address), no stored choice (storage that holds nothing: the default theme), no element
 *  the server writes (no block of answers: the organisms are not known yet) and no width (a figure waits for its own).
 *  Nothing else of a browser is read while
 *  a page is drawn to text (effects do not run). */
function at(address: string): void {
  const { href, pathname, search, hash } = new URL(address, "http://localhost");
  // The server writes its own address where a page shows it (frontend.py, ORIGIN_SLOT).
  const location = { href, pathname, search, hash, origin: "%ORIGIN%" };
  const storage = {
    getItem: () => null,
    setItem: () => undefined,
    removeItem: () => undefined,
  };
  const listeners = { addEventListener: () => undefined, removeEventListener: () => undefined };
  const window = { location, localStorage: storage, sessionStorage: storage, ...listeners };
  const document = {
    getElementById: () => null,
    documentElement: { clientWidth: 0 },
    visibilityState: "visible",
    ...listeners,
  };
  for (const [name, value] of Object.entries({ window, document, localStorage: storage, sessionStorage: storage }))
    Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
}

/** Give `read` the pages, with the loader open as long as it reads. */
export async function withFrames<T>(read: (frames: Frames) => T | Promise<T>): Promise<T> {
  at("/");
  const vite = await createServer({
    root: fileURLToPath(new URL("..", import.meta.url)),
    logLevel: "error",
    server: { middlewareMode: true, hmr: false },
    appType: "custom",
  });
  try {
    const module = (await vite.ssrLoadModule("/src/prerender.tsx")) as FramesModule;
    // `await`: the loader stays open until everything is read.
    return await read({ ...module, load: (path) => vite.ssrLoadModule(path), at });
  } finally {
    await vite.close();
  }
}
