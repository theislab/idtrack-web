// A conversion that gives its identifier alone (lib/convertParameters.ts): what the home page, the palette, the names and
// the genes lead to. It leaves everything else at the api's defaults, and its address says no more than it asks.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { conversionQuery, convertHref, plainConversion, readParameters } from "../src/lib/convertParameters";
import { endpoints, type OpenApiDocument } from "../src/lib/openapi";

const DOCUMENT = JSON.parse(
  readFileSync(join(import.meta.dirname, "..", "..", "api", "openapi.json"), "utf8"),
) as OpenApiDocument;

describe("a conversion of an identifier alone", () => {
  const plain = plainConversion("TP53");

  it("has the address of its organism and its identifier, which reads back as itself", () => {
    const address = convertHref("homo_sapiens", plain);
    const search = new URL(address, "https://idtrack.app").searchParams;
    expect(Object.fromEntries(search)).toEqual({ organism: "homo_sapiens", id: "TP53" });
    expect(readParameters(search)).toEqual(plain);
  });

  it("asks the api for what the api does by itself, with inferred links", () => {
    const query = conversionQuery(plain);
    expect(query).toMatchObject({ identifier: "TP53", inference: true });
    const { parameters } = endpoints(DOCUMENT).find((e) => e.path.endsWith("/convert")) ?? { parameters: [] };
    const defaults = new Map(parameters.map((p) => [p.name, p.default ?? null]));
    // `explain` is the page's own: it draws the way of the answer.
    const { identifier, explain, ...rest } = query ?? {};
    expect([identifier, explain]).toEqual(["TP53", true]);
    for (const [name, value] of Object.entries(rest)) {
      expect(defaults.has(name), name).toBe(true);
      expect(value, name).toBe(defaults.get(name));
    }
  });

  it("says in its address that inferred links are off, and only then", () => {
    const without = { ...plain, inference: false };
    const search = new URL(convertHref("homo_sapiens", without), "https://idtrack.app").searchParams;
    expect(search.get("inference")).toBe("false");
    expect(readParameters(search)).toEqual(without);
    expect(conversionQuery(without)?.inference).toBe(false);
  });
});
