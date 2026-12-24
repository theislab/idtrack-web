// A reference in the repository leads to what is there: no comment, test or document names a design document that is not
// in the repository (the design is web/DESIGN.md), and a section of it that one names is in it.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";

const ROOT = join(import.meta.dirname, "..", "..");
const FOLDERS = ["web/src", "web/tests", "web/e2e", "web/scripts", "api/idtrack_web_api", "api/tests", "scripts"];
const FILES = ["README.md", "SETUP.md", "web/DESIGN.md"];
const ABSENT = /\bDIRECTION\d*\b|\bPATH_GRAMMAR\b/;

const paths = [
  ...FILES,
  ...FOLDERS.flatMap((folder) =>
    readdirSync(join(ROOT, folder), { recursive: true, encoding: "utf8" })
      .filter((name) => /\.(ts|tsx|css|py|md)$/.test(name) && !name.includes("node_modules"))
      .map((name) => join(folder, name)),
  ),
].filter((path) => path !== "web/tests/references.test.ts");

it("names no design document outside the repository", () => {
  const found = paths.filter((path) => ABSENT.test(readFileSync(join(ROOT, path), "utf8")));
  expect(found).toEqual([]);
});

const design = readFileSync(join(ROOT, "web/DESIGN.md"), "utf8");
/** The document's name as a text writes it (bare, as code, as a link), up to the first title it points at. */
const NAMED = /DESIGN\.md(?:`|\]\([^)]*\))?(?:,|'s)? (?:its )?"([^"]+?),?"(?:(?:,| and) "([^"]+?),?")*/g;

it("names only sections web/DESIGN.md has: a heading, or the words a rule begins with", () => {
  const sections = new Set([
    ...[...design.matchAll(/^#+ (.+)$/gm)].map((m) => m[1]),
    ...[...design.matchAll(/^\*\*(.+?)\.?\*\*|^- \*\*(.+?)\.?\*\*/gm)].map((m) => m[1] ?? m[2]),
  ]);
  const missing = paths.flatMap((path) => {
    // A comment's lines are one text.
    const text = readFileSync(join(ROOT, path), "utf8").replace(/\s*\n\s*(?:\/\/|\*|#)?\s*/g, " ");
    return [...text.matchAll(NAMED)]
      .flatMap((m) => [...m[0].matchAll(/"([^"]+?),?"/g)].map((q) => q[1] ?? ""))
      .filter((name) => !sections.has(name))
      .map((name) => `${path}: "${name}"`);
  });
  expect(missing).toEqual([]);
});

it("names in web/DESIGN.md only files the repository has, by the end of their path", () => {
  const files = ["web/src", "web/tests", "web/e2e", "web/scripts", "api", "scripts", "deploy"].flatMap((folder) =>
    readdirSync(join(ROOT, folder), { recursive: true, encoding: "utf8" })
      .filter((name) => !/node_modules|\.venv/.test(name))
      .map((name) => `/${folder}/${name}`),
  );
  files.push(...["web", ""].flatMap((folder) => readdirSync(join(ROOT, folder)).map((name) => `/${folder}/${name}`)));
  // A file by its extension, or a folder by the slash it ends in; an address of the site or of the API is neither.
  const named = [...design.matchAll(/`(\w[\w./-]*(?:\.(?:tsx?|css|js|py|md|json|html)|\/))`/g)].map((m) => m[1] ?? "");
  expect(named.length).toBeGreaterThan(80);
  const missing = named.filter((name) => !files.some((file) => file.endsWith(`/${name.replace(/\/$/, "")}`)));
  expect([...new Set(missing)]).toEqual([]);
});

it("names in web/DESIGN.md only components and types the pages have", () => {
  const code = paths
    .filter((path) => path.startsWith("web/src/") && /\.tsx?$/.test(path))
    .map((path) => readFileSync(join(ROOT, path), "utf8"))
    .join("\n");
  const named = new Set([...design.matchAll(/`([A-Z][a-z]+(?:[A-Z][A-Za-z]*)?)`/g)].map((m) => m[1] ?? ""));
  expect(named.size).toBeGreaterThan(10);
  const missing = [...named].filter(
    (name) => !new RegExp(`(?:function|const|interface|type|class) ${name}\\b`).test(code),
  );
  expect(missing).toEqual([]);
});

it("quotes in SETUP.md no count of the site's texts, which the next text changes", () => {
  const setup = readFileSync(join(ROOT, "SETUP.md"), "utf8");
  const said = /^The documentation is what src\/docs\/ gives: .*$/m.exec(setup)?.[0];
  expect(said).toBeDefined();
  expect(said).not.toMatch(/\d/);
});
