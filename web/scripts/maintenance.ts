// The page Caddy answers while the API cannot (deploy/maintenance.html) in the site's own faces and figure: no file can
// be fetched then, so the latin file of Inter and the site's serif are written into its one style,
// and that style's hash into the policy of every Caddy file (`style-src 'sha256-...'`), with the hash of the page's one
// script (which loads it again once the server answers), so that the policy allows the two and nothing else
// (api/tests/test_deploy.py keeps them equal); the site's one figure of an ended line
// (src/lib/site/motif.ts) is written in as inline SVG, the line coming back after its gap.
//
//   npm run maintenance          write the faces into the page and its hash into the Caddy files
//   npm run maintenance:check    fail when either is not what the current faces and page give
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { motifSvg } from "../src/lib/site/motif.ts";

const root = fileURLToPath(new URL("../..", import.meta.url));
const web = fileURLToPath(new URL("..", import.meta.url));
const PAGE = `${root}deploy/maintenance.html`;
const CADDYFILES = ["deploy/Caddyfile", "deploy/vm/Caddyfile.institute-cert", "deploy/vm/Caddyfile.behind-proxy"].map(
  (path) => `${root}${path}`,
);
const START = "/* faces: the site's own (Inter and IDTrack Serif, latin), written in by web/scripts/maintenance.ts */";
const END = "/* end of faces */";
const LINE = "<!-- line: the site's one figure of an ended line, written in by web/scripts/maintenance.ts -->";
const LINE_END = "<!-- end of line -->";

/** A face of the site, its latin file written in. */
function face(family: string, file: string, weights: string): string {
  const data = readFileSync(`${web}${file}`).toString("base64");
  return [
    "@font-face {",
    `  font-family: "${family}";`,
    "  font-style: normal;",
    "  font-display: swap;",
    `  font-weight: ${weights};`,
    `  src: url(data:font/woff2;base64,${data}) format("woff2");`,
    "}",
  ]
    .map((line) => `      ${line}`)
    .join("\n");
}

/** The page with the current faces written between the two markers of its style. */
function pageWithFaces(page: string): string {
  const start = page.indexOf(START);
  const end = page.indexOf(END);
  if (start < 0 || end < start) throw new Error(`${PAGE}: the markers of the faces are missing.`);
  const faces = [
    face("Inter Variable", "node_modules/@fontsource-variable/inter/files/inter-latin-wght-normal.woff2", "100 900"),
    face("IDTrack Serif", "src/fonts/idtrack-serif.woff2", "400"),
  ].join("\n");
  return `${page.slice(0, start + START.length)}\n${faces}\n      ${page.slice(end)}`;
}

/** The page with the figure written between its two markers. */
function pageWithLine(page: string): string {
  const start = page.indexOf(LINE);
  const end = page.indexOf(LINE_END);
  if (start < 0 || end < start) throw new Error(`${PAGE}: the markers of the line are missing.`);
  const svg = motifSvg({ ink: "currentColor", returns: true, attributes: 'class="line" aria-hidden="true"' });
  return `${page.slice(0, start + LINE.length)}\n      ${svg}\n      ${page.slice(end)}`;
}

/** The hash of the page's one style or script, as a Content-Security-Policy names it. */
function hashOf(page: string, element: "style" | "script"): string {
  const found = [...page.matchAll(new RegExp(`<${element}>([\\s\\S]*?)</${element}>`, "g"))];
  if (found.length !== 1) throw new Error(`${PAGE}: one ${element} expected, ${String(found.length)} found.`);
  return `'sha256-${createHash("sha256")
    .update(found[0]?.[1] ?? "")
    .digest("base64")}'`;
}

const check = process.argv.includes("--check");
const page = readFileSync(PAGE, "utf8");
const wanted = pageWithLine(pageWithFaces(page));
const allowed = `script-src ${hashOf(wanted, "script")}; style-src ${hashOf(wanted, "style")}`;
const files: [string, string, string][] = [[PAGE, page, wanted]];
for (const path of CADDYFILES) {
  const text = readFileSync(path, "utf8");
  files.push([path, text, text.replace(/script-src '[^']*'; style-src '[^']*'/, allowed)]);
}
const stale = files.filter(([, now, then]) => now !== then).map(([path]) => path.slice(root.length));
if (check) {
  if (stale.length) {
    console.error(`Not what the faces and the page give: ${stale.join(", ")}. Run \`npm run maintenance\`.`);
    process.exit(1);
  }
  console.log("deploy/maintenance.html and its hashes in the Caddy files are current.");
} else {
  for (const [path, now, then] of files) if (now !== then) writeFileSync(path, then);
  console.log(stale.length ? `wrote ${stale.join(", ")}` : "nothing to write");
}
