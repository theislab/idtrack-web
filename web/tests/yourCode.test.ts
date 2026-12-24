// The code under the home's second plate: at every release each way of working is a request of the API's document, given
// in every language, which all ask for the same release; and what is shown of an answer is in it.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { readsFile } from "../src/lib/api/code";
import { DRAWN, type Way } from "../src/lib/ways/drawn";
import { oneAsked, requestAt, showsAt, yourCode } from "../src/lib/ways/requests";

const DOCUMENT = JSON.parse(readFileSync(join(import.meta.dirname, "..", "..", "api", "openapi.json"), "utf8")) as {
  paths: Record<string, Record<string, { operationId: string; parameters?: { name: string }[] }>>;
};
const WAYS: Way[] = ["one", "list", "two", "name", "organism", "change"];
const ORIGIN = "https://example.org";

describe.each(WAYS)("the example of %s", (way) => {
  it.each([...DRAWN.releases])("asks what the document has, at release %i", (release) => {
    const request = requestAt(way, release);
    const endpoint = DOCUMENT.paths[request.path]?.[request.method.toLowerCase()];
    expect(endpoint?.operationId).toBe(request.operation);
    const known = (endpoint?.parameters ?? []).map(({ name }) => name);
    for (const name of Object.keys(request.values)) expect(known).toContain(name);
    // The code holds its lists: nothing has to be saved before it runs.
    expect(readsFile(request)).toBe(false);
    const code = yourCode(ORIGIN, way, release);
    expect(code.map(({ key }) => key)).toEqual(
      way === "list" ? ["curl", "python", "r", "nextflow", "package"] : ["curl", "python", "r", "package"],
    );
    // The history of an organism is of all its releases.
    for (const { key, text } of code)
      if (way !== "organism") expect(text, key).toMatch(new RegExp(`\\b${String(release)}\\b`));
  });
});

it("names the gene as the release does", () => {
  expect(oneAsked(84).identifier).toBe("GNB2L1");
  expect(oneAsked(100).identifier).toBe("RACK1");
});

it("shows each row and each gene of an answer", () => {
  const joined = JSON.stringify({ join: { table: [{ side: "a" }, { side: "a" }, { side: "b" }] } });
  expect(showsAt("two", 84, joined)).toEqual([
    "join.table.0.query",
    "join.table.0.partner",
    "join.table.1.query",
    "join.table.1.partner",
  ]);
  const named = JSON.stringify({ genes: [{ genes: [{}] }, { genes: [] }] });
  expect(showsAt("name", 84, named)).toEqual(["genes.0.gene", "genes.0.genes.0.symbol", "genes.1.gene"]);
  expect(showsAt("organism", 84, "{}")).toEqual(["releases.36"]);
});
