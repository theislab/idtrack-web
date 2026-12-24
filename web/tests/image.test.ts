// The image builds the frontend from web/ and api/openapi.json alone (deploy/Containerfile), its types those of the
// tests too: a file that imported another part of the repository would build here and in the workflow, and not there.
// What such a file holds is read as the test runs.
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { describe, expect, it } from "vitest";

const WEB = join(import.meta.dirname, "..");
const files = readdirSync(WEB, { recursive: true, encoding: "utf8" }).filter(
  (file) => /\.[cm]?tsx?$/.test(file) && !/^(node_modules|dist)\//.test(file),
);

describe("the image of the site", () => {
  it("has every file that the frontend imports", () => {
    expect(files.length).toBeGreaterThan(300);
    const outside = files.flatMap((file) =>
      [...readFileSync(join(WEB, file), "utf8").matchAll(/(?:\bfrom|\bimport)\s*\(?\s*"(\.[^"]+)"/g)]
        .map(([, imported = ""]) => relative(WEB, resolve(WEB, dirname(file), imported)))
        .filter((path) => path.startsWith(".."))
        .map((path) => `${file} imports ${path}`),
    );
    expect(outside).toEqual([]);
  });
});
