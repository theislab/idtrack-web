// The site's icons and its card, rendered from the mark as the site draws it (src/components/logoPaths.ts, IDTrack's
// mark): the favicon, the mark's own nodes and bonds at their own sizes with only its edges heavier, as far as a
// browser's tab of 16 px needs (cropped to its ink), as public/favicon.svg (its ink following the system's scheme) and as
// public/favicon.ico (16, 32 and 48 px on paper, for the clients that ask for that address); the touch icon (180 px),
// the web manifest's icons (192 and 512 px) and the card a link to the site shows (1200 x 630 px: the home's sheet,
// with its title, the disc of the human graph's releases and the site's name; the disc by the home's own geometry,
// src/lib/hero/rings.ts, from the api's recorded answers), each a PNG in public/, drawn by Chromium (Playwright's) from
// SVG.
// scripts/icons.lock.json records the digest of what they are made from and of each file, so that the check needs no
// browser: it fails when the mark, a face, the disc's geometry, a recorded answer or this script changed since the files
// were made, or a file was changed by hand.
//
//   npm run icons          render the files (needs Playwright's Chromium: `npx playwright install chromium`)
//   npm run icons:check    fail when the files are not what the current logo and script give
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { historyOfGene } from "../src/lib/hero/histories.ts";
import { discOf, ringsOf } from "../src/lib/hero/rings.ts";
import examples from "../src/generated/examples.json" with { type: "json" };
import { discSvg } from "./disc-svg.ts";

const web = fileURLToPath(new URL("..", import.meta.url));
const lockFile = `${web}scripts/icons.lock.json`;
const FACE = `${web}src/fonts/idtrack-serif.woff2`;
const SANS = `${web}node_modules/@fontsource-variable/inter/files/inter-latin-wght-normal.woff2`;
const MONO = `${web}node_modules/@fontsource-variable/jetbrains-mono/files/jetbrains-mono-latin-wght-normal.woff2`;
const LOGO = `${web}src/components/logoPaths.ts`;
/** The organism whose disc the card shows, and the answers it is drawn from (scripts/fixtures/record_fixtures.py). */
const ORGANISM = "homo_sapiens";
const ANSWERS = Object.fromEntries(
  (["history", "organism", "gene_renamed", "releases"] as const).map((name) => [
    name,
    `${web}tests/fixtures/${ORGANISM}/${name}.json`,
  ]),
);
/** The gene the disc follows, as on the home (lib/examples.ts), and the databases its name is read from. */
const FOLLOWED = examples.organisms[ORGANISM].followed;
/** The code the card's disc is made by. */
const DISC = [
  ...["rings", "histories", "course", "pathWords"].map((name) => `${web}src/lib/hero/${name}.ts`),
  `${web}scripts/disc-svg.ts`,
];

const PAPER = "#fafaf8";
const INK = "#0e1116";
/** The light theme's inks of the disc (styles/tokens.css). */
const DISC_INKS = {
  paper: PAPER,
  ink: INK,
  year: "#484e58",
  assembly: "#c0399a",
  path: "#2f5fd0",
  created: INK,
  retired: "#7f858c",
  fans: "#c34a00",
};

interface Logo {
  markWidth: number;
  markHeight: number;
  edges: string;
  stroke: number;
  nodes: (readonly [number, number, number])[];
}

/** The mark's paths, read from the module the site draws it from. */
export function readLogo(source: string): Logo {
  const text = (name: string) => {
    const found = new RegExp(`export const ${name} =\\s*"([^"]+)"`).exec(source)?.[1];
    if (found === undefined) throw new Error(`logoPaths.ts holds no ${name}`);
    return found;
  };
  const number = (name: string) => Number(new RegExp(`export const ${name} = (\\d+(?:\\.\\d+)?);`).exec(source)?.[1]);
  const nodes = [
    ...(/MARK_NODES[^=]*=\s*\[([\s\S]*?)\];/.exec(source)?.[1] ?? "").matchAll(/\[(\d+), (\d+), (\d+)\]/g),
  ].map((m) => [Number(m[1]), Number(m[2]), Number(m[3])] as const);
  if (!nodes.length) throw new Error("logoPaths.ts holds no MARK_NODES");
  return {
    markWidth: number("MARK_WIDTH"),
    markHeight: number("MARK_HEIGHT"),
    edges: text("MARK_EDGES"),
    stroke: number("MARK_STROKE"),
    nodes,
  };
}

function markShapes(logo: Logo, colour: string): string {
  const circles = logo.nodes
    .map(([x, y, r]) => `<circle cx="${String(x)}" cy="${String(y)}" r="${String(r)}"/>`)
    .join("");
  return (
    `<path d="${logo.edges}" fill="none" stroke="${colour}" stroke-width="${String(logo.stroke)}" stroke-linecap="round"/>` +
    `<g fill="${colour}">${circles}</g>`
  );
}

/** The favicon's edges, in the mark's units (the mark's own: 17): at 16 px an edge is then about 0.9 px, one pixel of
 *  a tab, and every node keeps the mark's own radius, so that the favicon is the mark itself, its five sizes of node
 *  apart. */
const FAVICON_STROKE = 44;
/** The favicon's ink in the light and the dark scheme (the site's ink 1). */
const FAVICON_INK = "#14171b";
const FAVICON_INK_DARK = "#eceef1";
/** The sizes of /favicon.ico. */
const ICO_SIZES = [16, 32, 48] as const;

/** The favicon's drawing: the mark at its optical size on a square cropped to its ink (4 % to spare), in `ink` (a
 *  colour, or `currentColor` with a style that sets it). */
export function faviconSvg(logo: Logo, ink: string, style = "", size?: number): string {
  const nodes = logo.nodes;
  const left = Math.min(...nodes.map(([x, , r]) => x - r));
  const right = Math.max(...nodes.map(([x, , r]) => x + r));
  const top = Math.min(...nodes.map(([, y, r]) => y - r));
  const bottom = Math.max(...nodes.map(([, y, r]) => y + r));
  const side = Math.max(right - left, bottom - top) * 1.04;
  const x = (left + right - side) / 2;
  const y = (top + bottom - side) / 2;
  const box = [x, y, side, side].map((v) => String(Math.round(v * 10) / 10)).join(" ");
  const dims = size === undefined ? "" : ` width="${String(size)}" height="${String(size)}"`;
  const circles = nodes
    .map(([cx, cy, r]) => `<circle cx="${String(cx)}" cy="${String(cy)}" r="${String(r)}"/>`)
    .join("");
  return (
    `<svg xmlns="http://www.w3.org/2000/svg"${dims} viewBox="${box}">${style}<g${ink === "currentColor" ? "" : ` color="${ink}"`}>` +
    `<path d="${logo.edges}" fill="none" stroke="currentColor" stroke-width="${String(FAVICON_STROKE)}" stroke-linecap="round"/>` +
    `<g fill="currentColor">${circles}</g></g></svg>`
  );
}

/** public/favicon.svg: the favicon's drawing, its ink the site's in the system's scheme. */
export function faviconFile(logo: Logo): string {
  const style = `<style>g{color:${FAVICON_INK}}@media (prefers-color-scheme:dark){g{color:${FAVICON_INK_DARK}}}</style>`;
  return `${faviconSvg(logo, "currentColor", style)}\n`;
}

/** One size of /favicon.ico: the favicon's drawing on paper with rounded corners (a tab of any colour shows it). */
function icoSvg(logo: Logo, size: number): string {
  const inner = faviconSvg(logo, FAVICON_INK, "", size - 2).replace("<svg ", `<svg x="1" y="1" `);
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${String(size)}" height="${String(size)}">` +
    `<rect width="100%" height="100%" rx="${String(size * 0.18)}" fill="${PAPER}"/>${inner}</svg>`
  );
}

/** An ICO file of PNG images (each entry: its size, 0 for 256, and the PNG's bytes as they are). */
export function icoFile(images: { size: number; png: Buffer }[]): Buffer {
  const head = Buffer.alloc(6 + 16 * images.length);
  head.writeUInt16LE(0, 0);
  head.writeUInt16LE(1, 2);
  head.writeUInt16LE(images.length, 4);
  let offset = head.length;
  images.forEach(({ size, png }, i) => {
    const at = 6 + 16 * i;
    head.writeUInt8(size >= 256 ? 0 : size, at);
    head.writeUInt8(size >= 256 ? 0 : size, at + 1);
    head.writeUInt8(0, at + 2);
    head.writeUInt8(0, at + 3);
    head.writeUInt16LE(1, at + 4);
    head.writeUInt16LE(32, at + 6);
    head.writeUInt32LE(png.length, at + 8);
    head.writeUInt32LE(offset, at + 12);
    offset += png.length;
  });
  return Buffer.concat([head, ...images.map((image) => image.png)]);
}

/** A square icon: the mark on paper, inside the middle 64 % (the safe zone of a maskable icon is the middle 80 %). */
export function iconSvg(logo: Logo, size: number): string {
  const inner = size * 0.64;
  const scale = inner / Math.max(logo.markWidth, logo.markHeight);
  const x = (size - logo.markWidth * scale) / 2;
  const y = (size - logo.markHeight * scale) / 2;
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${String(size)}" height="${String(size)}" viewBox="0 0 ${String(size)} ${String(size)}">` +
    `<rect width="100%" height="100%" fill="${PAPER}"/>` +
    `<g transform="translate(${x.toFixed(2)} ${y.toFixed(2)}) scale(${scale.toFixed(5)})">${markShapes(logo, INK)}</g></svg>`
  );
}

/** The home's disc of the releases, its last ring `outer` px from the middle, from the recorded answers. */
function recordedDisc(outer: number): string {
  const read = (name: string): unknown => JSON.parse(readFileSync(ANSWERS[name] ?? "", "utf8"));
  const model = ringsOf(
    read("history") as Parameters<typeof ringsOf>[0],
    read("organism") as Parameters<typeof ringsOf>[1],
  );
  const history = historyOfGene(
    read("gene_renamed") as Parameters<typeof historyOfGene>[0],
    FOLLOWED.databases,
    model.rings.map((r) => r.release),
  );
  if (!history) throw new Error("the gene of the card is not on its rings");
  const { releases } = read("releases") as { releases: { release: number; year: number }[] };
  const years = new Map(releases.map((r) => [r.release, r.year]));
  return discSvg(model, discOf(model, outer), history, (release) => years.get(release) ?? null, DISC_INKS);
}

/** The card (1200 x 630): the home's sheet as it stands at a card's size. The title upper left, the disc whole at the
 *  right, the mark and the name lower left. */
export function cardSvg(logo: Logo): string {
  const edge = 56;
  const outer = 262;
  const scale = 52 / logo.markHeight;
  const foot = 630 - edge;
  const title = (y: number, words: string) =>
    `<text x="${String(edge - 3)}" y="${String(y)}" font-family="IDTrack Serif" font-size="96" letter-spacing="-2.1" fill="${INK}">${words}</text>`;
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">` +
    `<style>@font-face{font-family:"IDTrack Serif";src:url("face.woff2") format("woff2")}` +
    `@font-face{font-family:"Inter";src:url("sans.woff2") format("woff2");font-weight:100 900}` +
    `@font-face{font-family:"JetBrains Mono";src:url("mono.woff2") format("woff2");font-weight:100 800}</style>` +
    `<rect width="1200" height="630" fill="${PAPER}"/>` +
    title(122, "Every gene ID") +
    title(216, "has a history.") +
    `<g transform="translate(${String(edge)} ${String(foot - 48)}) scale(${scale.toFixed(5)})">${markShapes(logo, INK)}</g>` +
    `<text x="${(edge + logo.markWidth * scale + 16).toFixed(1)}" y="${String(foot - 6)}" font-family="Inter" font-size="46" font-weight="640" letter-spacing="-0.5" fill="${INK}">IDTrack</text>` +
    `<g transform="translate(${String(1200 - edge - outer)} ${String(foot - outer)})" font-family="JetBrains Mono">${recordedDisc(outer)}</g></svg>`
  );
}

/** The files and the SVG each is drawn from. */
function files(logo: Logo): [string, string, number, number][] {
  return [
    ...ICO_SIZES.map((size): [string, string, number, number] => [
      `favicon-${String(size)}`,
      icoSvg(logo, size),
      size,
      size,
    ]),
    ["apple-touch-icon.png", iconSvg(logo, 180), 180, 180],
    ["icon-192.png", iconSvg(logo, 192), 192, 192],
    ["icon-512.png", iconSvg(logo, 512), 512, 512],
    ["social-card.png", cardSvg(logo), 1200, 630],
  ];
}

const sha256 = (data: Buffer | string) => createHash("sha256").update(data).digest("hex");

/** The digest of everything the files are made from: the mark's module, the faces, the disc's code and data (its
 *  gene among them, and not the other examples of its file), this script. */
function sourceDigest(): string {
  const sources = [LOGO, FACE, SANS, MONO, ...DISC, ...Object.values(ANSWERS), fileURLToPath(import.meta.url)];
  return sha256([...sources.map((path) => sha256(readFileSync(path))), JSON.stringify(FOLLOWED)].join(""));
}

async function render(): Promise<void> {
  const { chromium } = await import("@playwright/test");
  const logo = readLogo(readFileSync(LOGO, "utf8"));
  const browser = await chromium.launch();
  const face = readFileSync(FACE);
  const sans = readFileSync(SANS);
  const mono = readFileSync(MONO);
  const record: Record<string, string> = {};
  const ico: { size: number; png: Buffer }[] = [];
  try {
    for (const [name, svg, width, height] of files(logo)) {
      const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 });
      await page.route("**/face.woff2", (route) => route.fulfill({ body: face, contentType: "font/woff2" }));
      await page.route("**/sans.woff2", (route) => route.fulfill({ body: sans, contentType: "font/woff2" }));
      await page.route("**/mono.woff2", (route) => route.fulfill({ body: mono, contentType: "font/woff2" }));
      await page.route("http://icons.local/", (route) =>
        route.fulfill({
          body: `<!doctype html><html><head><meta charset="utf-8"></head><body style="margin:0">${svg}</body></html>`,
          contentType: "text/html; charset=utf-8",
        }),
      );
      await page.goto("http://icons.local/");
      await page.evaluate("document.fonts.ready.then(() => true)");
      const png = await page.screenshot({ clip: { x: 0, y: 0, width, height }, type: "png", omitBackground: true });
      await page.close();
      // The favicon's sizes go into one file.
      if (name.startsWith("favicon-")) {
        ico.push({ size: width, png });
        continue;
      }
      writeFileSync(`${web}public/${name}`, png);
      record[name] = sha256(png);
    }
  } finally {
    await browser.close();
  }
  const icoBytes = icoFile(ico);
  writeFileSync(`${web}public/favicon.ico`, icoBytes);
  record["favicon.ico"] = sha256(icoBytes);
  const svg = faviconFile(logo);
  writeFileSync(`${web}public/favicon.svg`, svg);
  record["favicon.svg"] = sha256(svg);
  writeFileSync(
    lockFile,
    `${JSON.stringify({ about: "Written by scripts/icons.ts: do not edit.", source: sourceDigest(), files: record }, null, 2)}\n`,
  );
  console.log(`wrote ${Object.keys(record).join(", ")} in public/`);
}

function check(): void {
  const lock = JSON.parse(readFileSync(lockFile, "utf8")) as { source: string; files: Record<string, string> };
  const problems: string[] = [];
  if (lock.source !== sourceDigest())
    problems.push("the mark, a face, the disc or scripts/icons.ts changed since the files were made");
  for (const [name, digest] of Object.entries(lock.files)) {
    let found = "";
    try {
      found = sha256(readFileSync(`${web}public/${name}`));
    } catch {
      found = "missing";
    }
    if (found !== digest) problems.push(`public/${name} is not the file scripts/icons.ts made`);
  }
  if (problems.length) {
    console.error(`${problems.join("; ")} (npm run icons)`);
    process.exit(1);
  }
  console.log(`icons: ${String(Object.keys(lock.files).length)} files, current`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  if (process.argv.includes("--check")) check();
  else await render();
}
