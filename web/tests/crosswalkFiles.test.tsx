// @vitest-environment jsdom
// The crosswalk files of an organism's page: the view of `GET /organisms/{organism}/crosswalks` (recorded from a server
// on the cut graph published with the api tests' crosswalks, `tests/fixtures/crosswalks/sus_scrofa.json`) and what it draws.
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import type { CrosswalksResponse } from "../src/api/types";
import { Crosswalks } from "../src/components/CrosswalkFiles";
import { crosswalkView, wholeReleasesWords } from "../src/lib/crosswalkFiles";
import recorded from "./fixtures/crosswalks/sus_scrofa.json";

afterEach(() => {
  cleanup();
});

const { files } = recorded as CrosswalksResponse;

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

  it("takes the whole releases apart, the latest first, each with a file for each of its formats", () => {
    const [every] = files.filter((f) => f.all_ids);
    if (!every) throw new Error("no whole release");
    const later = { ...every, file: "later.tsv", from_release: every.from_release + 20 };
    const parquet = { ...every, file: "same.parquet", format: "parquet" as const };
    const whole = crosswalkView([...files, later, parquet])?.whole ?? [];
    expect(whole.map(({ from, files: own }) => [from, own.map((f) => f.format)])).toEqual([
      [later.from_release, ["tsv"]],
      [every.from_release, ["tsv", "parquet"]],
    ]);
    expect(whole.every(({ rows }) => rows === every.rows)).toBe(true);
    expect(crosswalkView(files.filter((f) => !f.all_ids))?.whole).toEqual([]);
  });

  it("writes the list as sha256sum reads it, and the commands that check a copy", () => {
    const view = crosswalkView(files);
    expect(view?.sums.split("\n")).toEqual([...(view?.rows ?? []).map((r) => `${r.sha256}  ${r.file}`), ""]);
    expect(view?.commands).toBe(
      "sha256sum -c --ignore-missing SHA256SUMS\nsha256sum crosswalk_sus_scrofa_56_57_all_ids.tsv",
    );
  });

  it("is nothing where the graph has none, or where the server offers no download", () => {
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

describe("an organism's converted releases", () => {
  it("are the whole ones first, open, a line each with its files", () => {
    render(<Crosswalks files={files} />);
    const table = screen.getByRole("region", { name: "Whole releases, converted" });
    const whole = crosswalkView(files)?.whole ?? [];
    expect(
      within(table)
        .getAllByRole("rowheader")
        .map((h) => h.textContent.split(" ")[0]),
    ).toEqual(whole.map(({ from }) => String(from)));
    expect(
      within(table)
        .getAllByRole("link")
        .map((a) => a.getAttribute("href")),
    ).toEqual(whole.flatMap((one) => one.files.map((f) => f.download)));
  });

  it("and every file in one row that is closed at first, with its link, its sum and the commands", () => {
    render(<Crosswalks files={files} />);
    const row = screen.getByRole("button", { name: /^Every file/ });
    expect(row.getAttribute("aria-expanded")).toBe("false");
    expect(row.textContent).toContain("4 files · 115.6 KiB");
    fireEvent.click(row);
    for (const f of files) {
      expect(screen.getByRole("link", { name: f.file }).getAttribute("href")).toBe(f.download);
      expect(screen.getByText(f.sha256)).toBeTruthy();
    }
    expect(screen.getByText("every gene ID")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Copy the list as SHA256SUMS" })).toBeTruthy();
    expect(screen.getByLabelText("The commands that check the files").textContent).toBe(crosswalkView(files)?.commands);
  });

  it("are not drawn where the graph has none", () => {
    const { container } = render(<Crosswalks files={[]} />);
    expect(container.innerHTML).toBe("");
  });
});

describe("the releases that a file holds whole", () => {
  const [some] = files;
  if (!some) throw new Error("no file");
  const whole = (releases: number[], download: string | null = "https://files.example/a") =>
    wholeReleasesWords([
      { ...some, from_release: 48, all_ids: false, download },
      ...releases.map((from_release) => ({ ...some, from_release, all_ids: true, download })),
    ]);

  it("are counted, and never those of which a file holds only the IDs that ended", () => {
    expect(whole([])).toBeNull();
    expect(whole([84], null)).toBeNull();
    expect(whole([84, 84])).toBe("Every gene ID of release 84 is converted already");
    expect(whole([84, 93])).toBe("Every gene ID of releases 84 and 93 is converted already");
    expect(whole([84, 114, 93])).toBe("Every gene ID of 3 releases between 84 and 114 is converted already");
  });
});
