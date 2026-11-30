// A reference in the repository leads to a file of the repository: no comment, test or document names a design
// document that is not in it (the design is web/DESIGN.md).
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";

const ROOT = join(import.meta.dirname, "..", "..");
const FOLDERS = ["web/src", "web/tests", "web/e2e", "web/scripts", "api/idtrack_web_api", "api/tests", "scripts"];
const FILES = ["README.md", "SETUP.md", "web/DESIGN.md"];
const ABSENT = /\bDIRECTION\d*\b|\bPATH_GRAMMAR\b/;

it("names no design document outside the repository", () => {
  const paths = [
    ...FILES,
    ...FOLDERS.flatMap((folder) =>
      readdirSync(join(ROOT, folder), { recursive: true, encoding: "utf8" })
        .filter((name) => /\.(ts|tsx|css|py|md)$/.test(name) && !name.includes("node_modules"))
        .map((name) => join(folder, name)),
    ),
  ].filter((path) => path !== "web/tests/references.test.ts");
  const found = paths.filter((path) => ABSENT.test(readFileSync(join(ROOT, path), "utf8")));
  expect(found).toEqual([]);
});
