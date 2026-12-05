// @vitest-environment jsdom
// The crosswalk files of the Build tab: the view of `crosswalks` of `/version` (recorded from a server on the cut graph
// published with the api tests' crosswalks, `tests/fixtures/crosswalks/version.json`) and the row it draws.
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import type { GraphVersion, VersionResponse } from "../src/api/types";
import { CrosswalkFiles } from "../src/components/CrosswalkFiles";
import docs from "../src/generated/idtrack_docs.json";
import { crosswalkView } from "../src/lib/crosswalkFiles";
import recorded from "./fixtures/crosswalks/version.json";

afterEach(() => {
  cleanup();
});

const version = recorded as VersionResponse;
const found = version.graphs.find((g) => g.organism === "sus_scrofa");
if (!found) throw new Error("no pig graph in the recorded versions");
const graph: GraphVersion = found;
const files = graph.crosswalks ?? [];

describe("the view of a graph's crosswalk files", () => {
  it("lists every file of the manifest by its pair, an every-gene-id file after the other of its pair", () => {
    const view = crosswalkView(files);
    if (!view) throw new Error("the recorded graph has crosswalk files");
    expect(view.rows.map((r) => r.file).sort()).toEqual(files.map((f) => f.file).sort());
    expect(view.rows.map((r) => r.pair)).toEqual(["56 → 57", "97 → 98", "106 → 107", "115 → 116"]);
    expect(view.rows.map((r) => r.every)).toEqual([true, false, false, false]);
    // Each value as the api sent it.
    for (const r of view.rows) {
      const sent = files.find((f) => f.file === r.file);
      expect([r.rows, r.bytes, r.sha256, r.download, r.format]).toEqual([
        sent?.rows,
        sent?.bytes,
        sent?.sha256,
        sent?.download,
        sent?.format,
      ]);
    }
    const total = files.reduce((sum, f) => sum + f.bytes, 0);
    expect(total).toBe(118372);
    expect(view.meta).toBe("4 files · 115.6 KiB");
  });

  it("writes the list as sha256sum reads it, and the commands that check a copy", () => {
    const view = crosswalkView(files);
    expect(view?.sums.split("\n")).toEqual([...(view?.rows ?? []).map((r) => `${r.sha256}  ${r.file}`), ""]);
    expect(view?.commands).toBe(
      "sha256sum -c --ignore-missing SHA256SUMS\nsha256sum crosswalk_sus_scrofa_56_57_all_ids.tsv",
    );
  });

  it("is nothing where the graph has none, or where the server offers no download", () => {
    expect(crosswalkView(null)).toBeNull();
    expect(crosswalkView(undefined)).toBeNull();
    expect(crosswalkView([])).toBeNull();
    expect(crosswalkView(files.map((f) => ({ ...f, download: null })))).toBeNull();
  });

  it("orders a pair's formats as IDTrack's manifest lists them", () => {
    const [first] = files;
    if (!first) throw new Error("no file");
    const parquet = { ...first, file: first.file.replace(/\.tsv$/, ".parquet"), format: "parquet" as const };
    expect(crosswalkView([first, parquet])?.rows.map((r) => r.format)).toEqual(["tsv", "parquet"]);
    expect(crosswalkView([parquet, first])?.rows.map((r) => r.format)).toEqual(["parquet", "tsv"]);
  });
});

describe("the Build tab's row of crosswalk files", () => {
  it("is closed at first, and opens to IDTrack's sentence, the files with their links and sums, and the commands", () => {
    render(<CrosswalkFiles graph={graph} />);
    const row = screen.getByRole("button", { name: /^Crosswalk files/ });
    expect(row.getAttribute("aria-expanded")).toBe("false");
    expect(row.textContent).toContain("4 files · 115.6 KiB");
    fireEvent.click(row);
    expect(screen.getByText(docs.crosswalks.text).tagName).toBe("Q");
    expect(screen.getByRole("link", { name: new RegExp(`^${docs.crosswalks.title}`) }).getAttribute("href")).toMatch(
      /crosswalks\.html$/,
    );
    for (const f of files) {
      expect(screen.getByRole("link", { name: f.file }).getAttribute("href")).toBe(f.download);
      expect(screen.getByText(f.sha256)).toBeTruthy();
    }
    expect(screen.getByText("every gene id")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Copy the list as SHA256SUMS" })).toBeTruthy();
    expect(screen.getByLabelText("The commands that check the crosswalk files").textContent).toBe(
      crosswalkView(files)?.commands,
    );
  });

  it("is not drawn where the graph has no crosswalk files", () => {
    const { container } = render(<CrosswalkFiles graph={{ ...graph, crosswalks: null }} />);
    expect(container.innerHTML).toBe("");
  });
});
