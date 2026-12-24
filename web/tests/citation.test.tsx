// IDTrack's reference and what cites its records (lib/citation.ts): the documentation's entry with the version that
// answers, as BibTeX, one line and RIS; and the sentence of a page of records, repeatable from what it names.
import { describe, expect, it } from "vitest";
import idtrack from "../src/generated/idtrack.json" with { type: "json" };
import { citationOf, citedRecord, referenceRis, referenceText } from "../src/lib/citation";
import type { VersionResponse } from "../src/api/types";

const version = { idtrack_version: "9.8.7" } as VersionResponse;

describe("IDTrack's reference", () => {
  it("writes the version that answers, the documentation's entry otherwise unchanged", () => {
    const { bibtex } = idtrack.citation;
    expect(citationOf(version)).toBe(bibtex.replace(/version = \{[^}]*\}/, "version = {9.8.7}"));
    expect(citationOf(version)).not.toBe(bibtex);
    expect(citationOf(null)).toBe(bibtex);
  });

  it("is one line and RIS from the same fields", () => {
    const year = idtrack.citation.year;
    const line = referenceText(citationOf(version));
    expect(line).toContain(`(${year})`);
    expect(line).toContain("(version 9.8.7) [Software].");
    const ris = referenceRis(citationOf(version)).split("\n");
    expect(ris[0]).toBe("TY  - COMP");
    expect(ris).toContain(`PY  - ${year}`);
    expect(ris).toContain("ET  - 9.8.7");
  });
});

describe("the sentence that cites a page of records", () => {
  const cited = (content_digest: string | null) =>
    citedRecord({
      page: { of: "gene", asked: "A", found: "It was named B." },
      description: { organism: "homo_sapiens", releases: [48, 49, 116], content_digest },
      version,
      address: "https://example.org/names",
      day: new Date(2026, 11, 23, 12),
    });

  it("names the organism, the releases, the version, the address, the day and the graph", () => {
    expect(cited("ab".repeat(32))).toBe(
      "With IDTrack 9.8.7 [ref], we followed A (Homo sapiens) through Ensembl releases 48 to 116 (https://example.org/names; graph abababababab; 23 December 2026). It was named B.",
    );
  });

  it("says of a name what its page found", () => {
    expect(
      citedRecord({
        page: { of: "name", asked: "B", found: "B is the symbol of A." },
        description: { organism: "homo_sapiens", releases: [48, 116], content_digest: null },
        version,
        address: "https://example.org/names",
        day: new Date(2026, 11, 23, 12),
      }),
    ).toBe(
      "With IDTrack 9.8.7 [ref], we looked up the name B (Homo sapiens) in Ensembl releases 48 to 116 (https://example.org/names; 23 December 2026). B is the symbol of A.",
    );
  });

  it("names no graph where the server states no digest", () => {
    expect(cited(null)).toMatch(/names; 23 December 2026\)\. It was named B\.$/);
  });
});
