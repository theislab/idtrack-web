// The third-party software and fonts a visitor's browser receives, generated from the production bundle itself: Vite
// builds the site in memory (nothing is written), and every package of node_modules whose code or files are in the
// bundle (its modules, its fonts) is listed with its version, its licence as its package.json declares it, and its
// licence text, copied as the package ships it to public/licences/<package>.txt, so that the site serves each text
// beside what it covers (the licences page links them). A font's copyright is the one its own file states (the font's
// name table, name ID 0, as the licence asks to keep it with the font): a font package's licence text may carry a
// notice of its own instead (a distributor's name), so a font's text is that notice, as read from the font file, then
// the licence from its first sentence on. A font of the site's own folder made from a package (src/fonts/made.json
// names it) stands under that package, by both names where it has one of its own. Nothing is listed by hand.
//
//   npm run licences          write src/generated/licences.json and public/licences/
//   npm run licences:check    fail when either is not what the current bundle gives
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { brotliDecompressSync } from "node:zlib";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { format, resolveConfig } from "prettier";
import { build, type Rolldown } from "vite";

const root = fileURLToPath(new URL("..", import.meta.url));
const target = `${root}src/generated/licences.json`;
const texts = `${root}public/licences`;
const FONTS = "src/fonts/";

export interface Licensed {
  name: string;
  version: string;
  /** The licence as the package declares it (an SPDX expression). */
  license: string;
  description: string;
  /** The package's home page or repository. */
  url: string;
  /** Every copyright line of its licence text, as written there, one a line (empty where the text names none). */
  copyright: string;
  /** Where the site serves its licence text. */
  text: string;
  /** Whether it is a font (its files are fonts, as the bundle holds them). */
  font: boolean;
  /** A font's family, as its package's metadata names it (empty for software). */
  family: string;
  /** The name of the font the site made from it, as its licence asks a modified one to have (empty where the site
   *  serves the package's own files). */
  servedAs: string;
}

/** The package a path inside node_modules belongs to (`@scope/name` or `name`), or null. */
export function packageOf(path: string): string | null {
  const parts = `/${path.replaceAll("\\", "/")}`.split("/node_modules/");
  const last = parts.length > 1 ? parts[parts.length - 1] : null;
  if (!last) return null;
  const found = /^((?:@[^/]+\/)?[^/]+)/.exec(last);
  return found?.[1] ?? null;
}

/** The file the site serves a package's licence text as. */
export function textFile(name: string): string {
  return `${name.replace(/^@/, "").replace("/", "-")}.txt`;
}

/** Every line of a licence text that states a copyright ("Copyright" then a sign or a year, or a sign then a year;
 *  never the licence's own words about copyright notices), each once and in its order, one a line. */
export function copyrightOf(text: string): string {
  const lines = text
    .split(/\r?\n/)
    .filter((l) => /^\s*copyright\s+(\(c\)|©|\d{4})/i.test(l) || /^\s*(\(c\)|©)\s*\d{4}/i.test(l))
    .map((l) => l.trim().replace(/\s+/g, " "));
  return [...new Set(lines)].join("\n");
}

function url(manifest: { homepage?: string; repository?: string | { url?: string } }, name: string): string {
  const repository = typeof manifest.repository === "string" ? manifest.repository : manifest.repository?.url;
  const raw = manifest.homepage ?? repository ?? `https://www.npmjs.com/package/${name}`;
  return raw
    .replace(/^git\+/, "")
    .replace(/^git:\/\//, "https://")
    .replace(/\.git$/, "")
    .replace(/#readme$/, "");
}

/** The tags of WOFF2's table directory by their index (WOFF2, 5.1: the known tags). */
const KNOWN_TAGS = (
  "cmap head hhea hmtx maxp name OS/2 post cvt_ fpgm glyf loca prep CFF_ VORG EBDT EBLC gasp hdmx kern LTSH PCLT VDMX " +
  "vhea vmtx BASE GDEF GPOS GSUB EBSC JSTF MATH CBDT CBLC COLR CPAL SVG_ sbix acnt avar bdat bloc bsln cvar fdsc feat " +
  "fmtx fvar gvar hsty just lcar mort morx opbd prop trak Zapf Silf Glat Gloc Feat Sill"
)
  .split(" ")
  .map((tag) => tag.replace("_", " "));

/** The copyright notice a WOFF2 font states of itself (its name table's name ID 0, in the Windows platform's
 *  encoding), or "" where it states none. */
export function fontCopyright(font: Uint8Array): string {
  const bytes = Buffer.from(font);
  if (bytes.toString("latin1", 0, 4) !== "wOF2") return "";
  const count = bytes.readUInt16BE(12);
  let at = 48;
  // A variable-length number of the table directory (WOFF2's UIntBase128).
  const base128 = () => {
    let value = 0;
    for (let i = 0; i < 5; i++) {
      const byte = bytes[at++] ?? 0;
      value = value * 128 + (byte & 0x7f);
      if (!(byte & 0x80)) return value;
    }
    return value;
  };
  const tables: { tag: string; length: number }[] = [];
  for (let i = 0; i < count; i++) {
    const flags = bytes[at++] ?? 0;
    let tag = KNOWN_TAGS[flags & 0x3f] ?? "";
    if ((flags & 0x3f) === 63) {
      tag = bytes.toString("latin1", at, at + 4);
      at += 4;
    }
    let length = base128();
    // A transformed table gives its transformed length too (glyf and loca by default, any other where asked).
    const transformed = (flags >> 6) & 3;
    if ((tag === "glyf" || tag === "loca") === (transformed === 0)) length = base128();
    tables.push({ tag, length });
  }
  const data = brotliDecompressSync(bytes.subarray(at, at + bytes.readUInt32BE(20)));
  let offset = 0;
  for (const table of tables) {
    if (table.tag === "name") return nameOf(data.subarray(offset, offset + table.length), 0);
    offset += table.length;
  }
  return "";
}

/** A record of a font's name table, in the Windows platform's encoding (UTF-16, big-endian). */
function nameOf(table: Buffer, id: number): string {
  const records = table.readUInt16BE(2);
  const strings = table.readUInt16BE(4);
  for (let i = 0; i < records; i++) {
    const r = 6 + i * 12;
    if (table.readUInt16BE(r) !== 3 || table.readUInt16BE(r + 6) !== id) continue;
    const start = strings + table.readUInt16BE(r + 10);
    return table
      .subarray(start, start + table.readUInt16BE(r + 8))
      .swap16()
      .toString("utf16le")
      .trim();
  }
  return "";
}

/** A font's licence text as the site serves it: the notice its file states, then the licence from its own first
 *  sentence on (in place of whatever notice the package put before it). */
export function fontText(notice: string, file: string, text: string): string {
  const start = text.search(/^This Font Software is licensed/m);
  return `${notice}\n(the copyright notice as the font file ${file} states it)\n\n${start >= 0 ? text.slice(start) : text}`;
}

/** A font package's family, from its metadata (Fontsource's `metadata.json`), else its name. */
function familyOf(folder: string): string {
  try {
    const meta = JSON.parse(readFileSync(`${folder}/metadata.json`, "utf8")) as { family?: unknown };
    if (typeof meta.family === "string") return meta.family;
  } catch {
    // No metadata: the package's name stands for the family.
  }
  return folder.split("/").pop() ?? "";
}

/** The package a font file of the site's own was made from, and its family (scripts/fonts.ts). */
function madeFrom(file: string): { package: string; family: string } {
  const { fonts } = JSON.parse(readFileSync(`${root}${FONTS}made.json`, "utf8")) as {
    fonts: { package: string; family: string; files: Record<string, string> }[];
  };
  const own = fonts.find(({ files }) => (file.split("/").pop() ?? "") in files);
  if (!own) throw new Error(`${file} is not a font that scripts/fonts.ts made`);
  return own;
}

const ownFirst = (a: string, b: string) => Number(b.includes(FONTS)) - Number(a.includes(FONTS)) || (a < b ? -1 : 1);

/** The packages whose code or files the production bundle holds, and the font file each gave the bundle (null: none). */
async function bundled(): Promise<Map<string, string | null>> {
  const result = await build({ root, logLevel: "silent", build: { write: false, sourcemap: false, manifest: false } });
  const outputs = (Array.isArray(result) ? result : [result as Rolldown.RolldownOutput]).flatMap((o) => o.output);
  const found = new Map<string, string | null>();
  for (const item of outputs) {
    if (item.type === "chunk") {
      for (const id of item.moduleIds) {
        const name = packageOf(id);
        if (name && !found.has(name)) found.set(name, null);
      }
    } else {
      for (const file of item.originalFileNames) {
        const own = file.includes(FONTS);
        const name = own ? madeFrom(file).package : packageOf(file);
        // The font file of a package its notice is read from: the site's own cut where the bundle holds one beside the
        // package's face (a picture's, components/life/png.ts), else the first in a stable order.
        const font = file.endsWith(".woff2")
          ? `${root}${file.slice(file.indexOf(own ? FONTS : "node_modules/"))}`
          : null;
        const known = found.get(name ?? "");
        if (name) found.set(name, [font, known].flatMap((f) => f ?? []).sort(ownFirst)[0] ?? null);
      }
    }
  }
  return found;
}

/** Each package's entry and its licence text. */
async function described(): Promise<{ list: Licensed[]; files: Map<string, string> }> {
  const list: Licensed[] = [];
  const files = new Map<string, string>();
  for (const [name, font] of [...(await bundled())].sort(([a], [b]) => a.localeCompare(b))) {
    const folder = `${root}node_modules/${name}`;
    const manifest = JSON.parse(readFileSync(`${folder}/package.json`, "utf8")) as {
      version: string;
      license?: string;
      description?: string;
      homepage?: string;
      repository?: string | { url?: string };
    };
    const licenceFile = readdirSync(folder).find((f) => /^licen[cs]e(\.(md|txt))?$/i.test(f));
    if (!licenceFile) throw new Error(`${name} ships no licence text`);
    if (!manifest.license) throw new Error(`${name} declares no licence`);
    const shipped = readFileSync(`${folder}/${licenceFile}`, "utf8");
    const notice = font ? fontCopyright(readFileSync(font)) : "";
    if (font && !notice) throw new Error(`${font} states no copyright notice`);
    const text = font ? fontText(notice, font.split("/").pop() ?? "", shipped) : shipped;
    files.set(textFile(name), text);
    const family = font ? familyOf(folder) : "";
    const servedAs = font?.includes(FONTS) ? madeFrom(font).family : "";
    list.push({
      name,
      version: manifest.version,
      license: manifest.license,
      description: (manifest.description ?? "").trim(),
      url: url(manifest, name),
      copyright: font ? notice : copyrightOf(text),
      text: `/licences/${textFile(name)}`,
      font: font !== null,
      family,
      servedAs: servedAs === family ? "" : servedAs,
    });
  }
  return { list, files };
}

async function document(list: Licensed[]): Promise<string> {
  const value = {
    about: "Generated by scripts/licences.ts from the production bundle: do not edit.",
    packages: list,
  };
  return format(JSON.stringify(value), { ...(await resolveConfig(target)), filepath: target });
}

async function main(): Promise<void> {
  const check = process.argv.includes("--check");
  const { list, files } = await described();
  const json = await document(list);
  if (check) {
    const stale: string[] = [];
    if (!existsSync(target) || (await readFile(target, "utf8")) !== json) stale.push("src/generated/licences.json");
    const present = existsSync(texts) ? readdirSync(texts) : [];
    for (const [file, text] of files)
      if (!present.includes(file) || readFileSync(`${texts}/${file}`, "utf8") !== text)
        stale.push(`public/licences/${file}`);
    for (const file of present) if (!files.has(file)) stale.push(`public/licences/${file} (no longer in the bundle)`);
    if (stale.length) {
      console.error(`Not what the bundle gives (npm run licences): ${stale.join(", ")}`);
      process.exit(1);
    }
    console.log(`licences: ${String(list.length)} packages, current`);
    return;
  }
  await writeFile(target, json);
  await rm(texts, { recursive: true, force: true });
  await mkdir(texts, { recursive: true });
  for (const [file, text] of files) await writeFile(`${texts}/${file}`, text);
  console.log(`wrote src/generated/licences.json and public/licences/: ${String(list.length)} packages`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
