// The lines that make a table again: the graph by the characters both programs take, the release by its number.
import { describe, expect, it } from "vitest";
import { pinnedCode } from "../src/lib/api/pinned";

describe("the lines that make a table again", () => {
  const made = pinnedCode({ version: "1.2.3", digest: `${"ab".repeat(6)}${"0".repeat(52)}`, release: 100 });

  it("name the version, the graph and the release", () => {
    expect(made.program).toContain("--to-release 100 \\\n  --graph abababababab");
    expect(made.package.split("\n").slice(0, 3)).toEqual([
      "pip install idtrack==1.2.3",
      "idtrack fetch --digest abababababab",
      "idtrack convert abababababab -f genes.txt -o converted.tsv \\",
    ]);
  });
});
