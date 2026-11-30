// Every citation of IDTrack the site prints writes the version of the IDTrack that answers (`idtrack_version` of
// `GET /version`), the documentation's entry giving the rest: the licences page's as an answer's, a list's and
// Method's (lib/answerProvenance.ts `citationOf`).
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import docs from "../src/generated/idtrack_docs.json" with { type: "json" };

vi.mock("../src/lib/organisms", () => ({ useOrganisms: () => ({ version: { idtrack_version: "9.8.7" } }) }));

describe("the licences page's citation", () => {
  it("writes the version that answers, the documentation's entry otherwise unchanged", async () => {
    const { LicencesPage } = await import("../src/pages/site/LicencesPage");
    const text = renderToStaticMarkup(<LicencesPage />);
    expect(text).toContain("version = {9.8.7}");
    const author = /author = \{[^}]*\}/.exec(docs.citation.bibtex)?.[0] ?? "";
    expect(author).not.toBe("");
    expect(text).toContain(author);
  });
});
