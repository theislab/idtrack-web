// The size of the production build (dist/): every file, raw and gzip-compressed; what every page loads before its own
// scripts (index.html with its style in it, its script and the scripts it preloads; and the Latin faces of the
// three fonts at their normal style, which a page in English uses); and the scripts loaded only when a page needs them
// (each page's own, the figures). What one visit transfers is that first part, the scripts of the page visited and the
// api's answers it asks, measured in a browser (SETUP.md, 14.4).
//
// It fails where a page's first code holds a figure, and where the home or an answer opened by its address asks for
// more files, or the home for more code, than stated below (BOUNDS).
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";

const dist = fileURLToPath(new URL("../dist", import.meta.url));
const files: string[] = [];
const walk = (folder: string): void => {
  for (const name of readdirSync(folder)) {
    const path = join(folder, name);
    if (statSync(path).isDirectory()) walk(path);
    else if (!name.endsWith(".map")) files.push(path);
  }
};
walk(dist);
interface Row {
  file: string;
  raw: number;
  gzip: number;
}
const rows = files
  .map((path): Row => {
    const bytes = readFileSync(path);
    return { file: relative(dist, path), raw: bytes.length, gzip: gzipSync(bytes, { level: 9 }).length };
  })
  .sort((a, b) => b.raw - a.raw);
const kb = (n: number): string => (n / 1024).toFixed(1).padStart(8);
for (const row of rows) console.log(`${kb(row.raw)} KiB ${kb(row.gzip)} KiB gzip  ${row.file}`);
const page = readFileSync(join(dist, "index.html"), "utf8");

// What the home and an answer opened by its address fetch of the site's own code, scripts and stylesheets: the entry, the
// parts drawn, and the search, which every page fetches once it is there. How the code is cut into files is
// scripts/chunks.ts's.
interface Chunk {
  file: string;
  imports?: string[];
  css?: string[];
  isEntry?: boolean;
}
const manifest = JSON.parse(readFileSync(join(dist, ".vite/manifest.json"), "utf8")) as Record<string, Chunk>;
const entry = Object.keys(manifest).filter((key) => manifest[key]?.isEntry);
function withImports(keys: string[], seen = new Set<string>()): Set<string> {
  for (const key of keys) {
    if (seen.has(key)) continue;
    seen.add(key);
    const chunk = manifest[key];
    if (!chunk) throw new Error(`The build's manifest has no ${key}.`);
    withImports(chunk.imports ?? [], seen);
  }
  return seen;
}
const ofEntry = withImports(entry);
/** The files of the entry and of these parts; the entry's stylesheet is written into the page. */
const filesOf = (parts: string[]): string[] => [
  ...new Set(
    [...withImports([...entry, ...parts])].flatMap((key) => {
      const { file = "", css = [] } = manifest[key] ?? {};
      return [file, ...(ofEntry.has(key) ? [] : css)];
    }),
  ),
];
const SEARCH = "src/components/v2/CommandPalette.tsx";
/** The most files; and for the home, which every visit begins with, the most KiB of them (gzip). It is all but reached:
 *  what is added to the home takes the place of something. The histories that its rings follow are 10 of them, and what
 *  their path says when it is taken in hand 2, in the rings' own files, which come after the page's.
 *  Beside its files an answer is ten requests: the page, its faces, the vocabulary and what it asks of the api. */
const BOUNDS: { name: string; parts: string[]; files: number; kib?: number }[] = [
  { name: "the home", parts: ["src/components/hero/Rings.tsx", SEARCH], files: 7, kib: 160 },
  {
    name: "an answer opened by its address",
    parts: ["src/pages/ConvertPage.tsx", "src/components/answer/AnswerView.tsx", SEARCH],
    files: 15,
  },
];

const named = new Set(
  [...page.matchAll(/(?:src|href)="\/(assets\/[^"]+)"/g)].map((m) => m[1] ?? "").filter((f) => f.endsWith(".js")),
);
const first = rows.filter(
  (r) =>
    r.file === "index.html" || named.has(r.file) || /^assets\/[a-z-]+-latin-wght-normal-[^/]+\.woff2$/.test(r.file),
);
const later = rows.filter((r) => r.file.endsWith(".js") && !named.has(r.file));
const sum = (list: Row[], key: "raw" | "gzip"): number => list.reduce((n, r) => n + r[key], 0);
console.log(
  `${kb(sum(rows, "raw"))} KiB ${kb(sum(rows, "gzip"))} KiB gzip  all files (${rows.length}, source maps left out)`,
);
console.log(
  `${kb(sum(first, "raw"))} KiB ${kb(sum(first, "gzip"))} KiB gzip  loaded by every page before its own scripts (${first.length} files: the page, its scripts, the Latin faces of its fonts)`,
);
console.log(
  `${kb(sum(later, "raw"))} KiB ${kb(sum(later, "gzip"))} KiB gzip  scripts loaded when a page needs them (${later.length}; the largest ${kb(later[0]?.raw ?? 0).trim()} KiB)`,
);

const over = BOUNDS.filter(({ name, parts, files: most, kib }) => {
  const own = filesOf(parts);
  const weight = sum(
    rows.filter((r) => own.includes(r.file)),
    "gzip",
  );
  console.log(
    `${" ".repeat(13)}${kb(weight)} KiB gzip  ${name}: ${own.length} scripts and stylesheets (at most ${most}${kib ? `, and ${kib} KiB` : ""})`,
  );
  return own.length > most || weight > (kib ?? Infinity) * 1024;
});
for (const { name } of over) console.error(`${name} is more files, or more code, than it may be (scripts/chunks.ts)`);

// What every page loads before its own scripts holds no figure: no source of the figures, the path drawings, the
// home's picture, Explore's fields or the 404's drawing is in a script that index.html names (read from their source
// maps). A figure's code arrives with the page that draws it.
const FIGURE_SOURCE = /(^|\/)src\/(components\/(figure|path|hero|explore)\/|components\/NotFound\.tsx)/;
const inEntry = [...named]
  .filter((f) => f.endsWith(".js"))
  .flatMap((f) => {
    const map = join(dist, `${f}.map`);
    try {
      return (JSON.parse(readFileSync(map, "utf8")) as { sources: string[] }).sources.map((s) => `${f}: ${s}`);
    } catch {
      return [];
    }
  })
  .filter((s) => FIGURE_SOURCE.test(s));
for (const s of inEntry) console.error(`a figure's source in what every page loads: ${s}`);
if (inEntry.length || over.length) process.exit(1);
