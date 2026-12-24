import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { API_BASE, queryString } from "../src/api/client";
import { conversionQuery, readParameters, releaseOf, RELEASE_MAX, withTarget } from "../src/lib/convertParameters";
import early from "./fixtures/early_conversions.json";
import { DEFAULT_DOCS, docsPage, setDocsRoot } from "../src/lib/links";

describe("the documentation's address", () => {
  it("is Read the Docs until the server names another, and every page of it is resolved under that root", () => {
    expect(docsPage()).toBe(DEFAULT_DOCS);
    expect(docsPage("concepts.html#concept-history")).toBe(`${DEFAULT_DOCS}concepts.html#concept-history`);
    setDocsRoot("https://docs.example.org");
    expect(docsPage()).toBe("https://docs.example.org/");
    expect(docsPage("/cli.html")).toBe("https://docs.example.org/cli.html");
    setDocsRoot("javascript:alert(1)");
    expect(docsPage()).toBe("https://docs.example.org/");
    setDocsRoot(DEFAULT_DOCS);
  });

  it("is written in one place: no page or component names the documentation's host itself", () => {
    const root = join(import.meta.dirname, "..", "src");
    const files: string[] = [];
    const walk = (dir: string) => {
      for (const name of readdirSync(dir)) {
        const path = join(dir, name);
        if (statSync(path).isDirectory()) {
          if (name !== "generated") walk(path);
        } else if (
          /\.(ts|tsx)$/.test(name) &&
          !path.endsWith(join("lib", "links.ts")) &&
          // Generated from the api's document, which states the default address in its descriptions.
          !path.endsWith(join("api", "schema.ts")) &&
          !path.endsWith(join("api", "shapes.ts"))
        )
          files.push(path);
      }
    };
    walk(root);
    const naming = files.filter((f) => readFileSync(f, "utf8").includes("readthedocs.io"));
    expect(naming).toEqual([]);
  });
});

describe("a release in the address of a conversion", () => {
  it("is a number only where the api's bound holds it exactly; any other text is sent as typed", () => {
    expect(releaseOf("48")).toBe(48);
    expect(releaseOf(" 115 ")).toBe(115);
    expect(releaseOf(String(RELEASE_MAX))).toBe(RELEASE_MAX);
    expect(releaseOf("")).toBeNull();
    expect(releaseOf(null)).toBeNull();
    // Past the bound, or past what a number holds exactly, the digits are kept: the refusal quotes what was asked.
    expect(releaseOf("1000000000")).toBe("1000000000");
    expect(releaseOf("99999999999999999")).toBe("99999999999999999");
    expect(readParameters(new URLSearchParams("id=TP53&to=99999999999999999")).toRelease).toBe("99999999999999999");
    expect(releaseOf("latest")).toBe("latest");
  });
});

describe("an answer's conversion", () => {
  it("is asked exactly as the server writes it into the answer's page (the list both read)", () => {
    for (const { query, request } of early.answers) {
      const written = readParameters(new URLSearchParams(query));
      const asked = conversionQuery(withTarget(written, { snapshot_release: early.last_release }));
      const address = asked
        ? `${API_BASE}/organisms/${encodeURIComponent(early.organism)}/convert${queryString(asked)}`
        : null;
      expect(address, query).toBe(request);
    }
  });
});
