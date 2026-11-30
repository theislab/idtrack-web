// @vitest-environment jsdom
// The words an organism's page writes where a code key or a command could stand: the count names a reader reads, the
// first assembly's empty cell, and the Build tab's "Rebuild it" commands made from the graph's description.
import { render } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { GraphDescription } from "../src/api/types";
import { AssemblyFactsList } from "../src/components/explore/OrganismAssemblies";
import { BENCHMARKS } from "../src/lib/benchmarks";
import { countName } from "../src/lib/explore/countAxis";
import { RebuildIt } from "../src/pages/OrganismPage";

const description = JSON.parse(
  readFileSync(join(import.meta.dirname, "fixtures", "homo_sapiens", "organism.json"), "utf8"),
) as GraphDescription;

describe("an organism's page in words", () => {
  it("names a count by a reader's words, never its key's underscores", () => {
    expect(countName("cross_reference_edges")).toBe("cross-reference edges");
    expect(countName("non_reference_genes")).toBe("non-reference genes");
    expect(countName("history_edges")).not.toContain("_");
  });

  it("says of the first assembly that none stands before it, once", () => {
    const { container } = render(
      <AssemblyFactsList description={description} assemblies={description.assemblies} handoffs={[]} />,
    );
    // An absent value is a dash, its meaning in words for a screen reader (no tooltip).
    const said = [...container.querySelectorAll(".absent .visually-hidden")].map((e) => e.textContent);
    expect(said.filter((t) => t === "The graph's first assembly: none before it.")).toHaveLength(1);
  });

  it("builds the graph again with the release the benchmarks measured, from the graph's own description", () => {
    const { container } = render(<RebuildIt description={description} />);
    const commands = container.querySelector("pre")?.textContent ?? "";
    const first = description.releases[0] ?? 0;
    expect(commands.split("\n")).toEqual([
      `pip install idtrack==${BENCHMARKS.tree.answers.release}`,
      `idtrack build ${description.organism} ${String(description.snapshot_release)} --first-release ${String(first)}`,
      `idtrack verify idtrack_cache/graph_${description.organism}_assembly${String(description.primary_assembly)}_min${String(first)}_max${String(description.snapshot_release)}.npz`,
    ]);
    expect(container.textContent).toContain("content digest: ok");
  });
});
