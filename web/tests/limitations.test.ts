// The limitations the answer's evidence cites are idtrack's own: the documentation of the commit the api is pinned to,
// at the same documentation commit as the rest of its documentation shown here (idtrack_docs.json). The generated file names the commit of
// api/uv.lock, so a re-pin fails here until `npm run limitations` has read the new documentation (and
// `npm run limitations:check`, run in CI, fails whenever the section's lead sentences differ from the file's).
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import docs from "../src/generated/idtrack_docs.json";
import limitations from "../src/generated/limitations.json";
import { sectionsOf } from "../scripts/limitations";

const lock = readFileSync(join(import.meta.dirname, "..", "..", "api", "uv.lock"), "utf8");

describe("idtrack's known limitations", () => {
  it("are those of the idtrack commit the api is pinned to", () => {
    const pinned = /source = \{ git = "https:\/\/github\.com\/theislab\/idtrack\.git\?[^"#]*#([0-9a-f]{40})" \}/.exec(
      lock,
    );
    expect(pinned?.[1]).toBe(limitations.commit);
    // One documentation: the same code commit and documentation commit as idtrack_docs.json.
    expect(limitations.commit).toBe(docs.commit);
    expect(limitations.docsCommit).toBe(docs.docsCommit);
    expect(limitations.source).toBe(
      `https://github.com/theislab/idtrack/blob/${limitations.docsCommit}/docs/limitations.rst#limitations`,
    );
  });

  it("are the lead sentences of the section's limitations, each once", () => {
    expect(limitations.items.length).toBeGreaterThan(0);
    expect(new Set(limitations.items).size).toBe(limitations.items.length);
    // Each whole, with its condition: it ends its sentence and is never cut.
    for (const item of limitations.items) {
      expect(item).toMatch(/^[A-Z].*[.?!]$/);
      expect(item).not.toContain("…");
    }
  });

  it("are read without the references that only lead on to another section", () => {
    const rst = [
      "Limitations",
      "-----------",
      "",
      "A split",
      "~~~~~~~",
      "",
      "**The answer is a tie of the successors** (:ref:`concept-ranking`,",
      "rule B), as :ref:`the ranking <concept-ranking>` says: more.",
    ].join("\n");
    expect(sectionsOf(rst)[0]?.lead).toBe("The answer is a tie of the successors, as the ranking says.");
  });
});
