// The frames of the pages (src/prerender.tsx), written after the build into dist/frames.json: for each, its markup (the
// masthead and the page's head, drawn before the page's code arrives), the links the page sent with it carries in
// its head, so that the page's own code is fetched beside the entry instead of after it (`modulepreload` of the page's
// module and every module it imports that the entry does not, and its stylesheets: a preload, or the sheets themselves
// where the frame holds the page whole), and its own title,
// description, canonical address and link cards (lib/pageMeta.ts); the paths of the pages, for the sitemap; and what
// the pages ask of the api before a visitor chose anything, whose answers the server holds from its start. The server
// writes a frame into the root of index.html and its links and tags into its head, by the address it answers
// (api/idtrack_web_api/frontend.py); index.html itself stays the page without a frame.
//
// The entry's stylesheet is written into index.html, so that a page is painted as soon as it has come: nothing else is
// waited for. Scripts and the stylesheets of a page's parts are fetched after the fonts of that first paint
// (`fetchpriority`): they draw what comes after it. The entry's script is a link too, `data-entry`: index.html starts it
// once the page is drawn.
//
//   node scripts/prerender.ts            after `vite build` (npm run build runs it)
//
// The pages are drawn in Node (scripts/frames.ts), at each frame's address, as the browser draws them before the server's
// organisms are known.
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { withFrames } from "./frames.ts";

interface Chunk {
  file: string;
  imports?: string[];
  css?: string[];
  isEntry?: boolean;
}

const root = fileURLToPath(new URL("..", import.meta.url));
const dist = `${root}dist`;
const manifest = JSON.parse(readFileSync(`${dist}/.vite/manifest.json`, "utf8")) as Record<string, Chunk>;

/** A module's chunk and every chunk it imports, depth first (its own first). */
function chunksOf(key: string, seen = new Set<string>()): string[] {
  if (seen.has(key)) return [];
  seen.add(key);
  const chunk = manifest[key];
  if (!chunk) throw new Error(`The build's manifest has no ${key}.`);
  return [key, ...(chunk.imports ?? []).flatMap((k) => chunksOf(k, seen))];
}

const entry = Object.keys(manifest).find((k) => manifest[k]?.isEntry);
if (!entry) throw new Error("The build's manifest names no entry.");
const ofEntry = new Set(chunksOf(entry));

/** What a page draws after its first paint is fetched after what that paint needs. */
const LATER = 'fetchpriority="low"';

/** Write the entry's stylesheet into index.html, name its script by a link, and give the scripts it preloads their
 *  priority. The sheet's link stays, disabled (a browser does not fetch it): Vite's loader looks for it before it adds
 *  the sheet of a part's chunk, and would add this one again, after the others. */
function writePage(): void {
  const path = `${dist}/index.html`;
  const page = readFileSync(path, "utf8");
  const [sheet, ...more] = [...page.matchAll(/<link rel="stylesheet" (crossorigin href="\/(assets\/[^"]+\.css)")>/g)];
  if (!sheet?.[2] || more.length > 0) throw new Error("index.html does not name the entry's one stylesheet.");
  const [script, ...others] = [...page.matchAll(/<script type="module" (crossorigin) src="([^"]+)"><\/script>/g)];
  if (!script || others.length > 0) throw new Error("index.html does not name the entry's one script.");
  const css = readFileSync(`${dist}/${sheet[2]}`, "utf8").trim();
  if (/<\/style|@import|url\((?!["']?(?:\/|data:))/i.test(css))
    throw new Error("The entry's stylesheet cannot be written into the page.");
  const written = page
    .replace(sheet[0], () => `<style>${css}</style>\n    <link rel="stylesheet" disabled ${sheet[1] ?? ""}>`)
    .replaceAll('<link rel="modulepreload"', `<link rel="modulepreload" ${LATER}`)
    .replace(script[0], `<link rel="modulepreload" crossorigin data-entry href="${script[2] ?? ""}">`);
  writeFileSync(path, written);
  console.log(`wrote ${(css.length / 1024).toFixed(1)} KB of style into dist/index.html`);
}

/** The links of a page's modules (each module's chunk and what it imports, each once): what the entry already loads
 *  is left out. Its stylesheets stand first, because a connection that carries few files at once brings them in their
 *  order; they are only fetched ahead, but for a frame that holds the page whole, which they draw. */
function links(modules: string[], whole: boolean): string {
  const own = [...new Set(modules.flatMap((m) => chunksOf(m)))].filter((k) => !ofEntry.has(k));
  const scripts = own.map((k) => `<link rel="modulepreload" ${LATER} crossorigin href="/${manifest[k]?.file ?? ""}">`);
  const styles = [...new Set(own.flatMap((k) => manifest[k]?.css ?? []))].map(
    (css) => `<link rel="${whole ? "stylesheet" : `preload" ${LATER} as="style`}" crossorigin href="/${css}">`,
  );
  return [...styles, ...scripts].join("");
}

await withFrames(async (frames) => {
  const { PAGE_PATHS } = (await frames.load("/src/lib/routes.ts")) as { PAGE_PATHS: readonly string[] };
  const out: Record<string, { html: string; head: string; meta: string }> = {};
  for (const [name, frame] of Object.entries(frames.FRAMES)) {
    frames.at(frame.address);
    // The theme chosen is the visitor's (kept in their browser), unknown here: the frame's button names both.
    const frameHtml = frames
      .frameHtml(frame)
      .replace(
        /(<button type="button" class="mast__glyph mast__theme") aria-label="[^"]*"/,
        '$1 aria-label="Light or dark"',
      );
    if (!frameHtml.includes('aria-label="Light or dark"'))
      throw new Error(`The frame ${name} has no button of the theme.`);
    // The page's security policy allows no inline style or script: a frame that held one would be refused by the
    // browser (and said so in its console).
    if (/\sstyle="|<script/i.test(frameHtml)) throw new Error(`The frame ${name} holds an inline style or script.`);
    out[name] = { html: frameHtml, head: links(frame.modules, frame.whole === true), meta: frames.frameMeta(frame) };
  }
  writeFileSync(
    `${dist}/frames.json`,
    `${JSON.stringify({ frames: out, pages: PAGE_PATHS, asked: frames.ASKED }, null, 1)}\n`,
  );
  writePage();
  console.log(
    `wrote dist/frames.json: ${Object.entries(out)
      .map(([name, f]) => `${name} ${(f.html.length / 1024).toFixed(1)} KB`)
      .join(", ")}`,
  );
});
