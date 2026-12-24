// @vitest-environment jsdom
// The one row under every form of Convert (web/DESIGN.md, "One of each control"): when an identifier was written as a
// reader can say it, the target's release and database, and what few conversions need. The releases and their months
// are the api's, recorded.
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { WrittenAt } from "../src/components/form/ReleasePicker";
import { MoreSettings, ReadingRow, type Reading } from "../src/components/form/ReadingRow";
import { databaseGroups, symbolDatabase } from "../src/lib/databaseMenu";
import { databaseLabel } from "../src/lib/databases";
import { OrganismsProvider } from "../src/lib/organisms";
import { filterGroups } from "../src/lib/pick";
import { datesOf, longMonthYear, monthYear } from "../src/lib/releaseDates";
import { moreWords } from "../src/lib/settingWords";
import {
  askedFrom,
  currentIn,
  graphReleases,
  inUse,
  readingWords,
  readWritten,
  writtenGroups,
  writtenNone,
} from "../src/lib/writtenAt";
import { description, releasesResponse } from "./fixtures";

afterEach(cleanup);

const response = releasesResponse();
const dates = datesOf(response);
const human = description("homo_sapiens");
const graph = graphReleases(
  human,
  [
    { name: "GRCh37", first: human.releases[0] ?? 0, last: 75 },
    { name: "GRCh38", first: 76, last: human.snapshot_release },
  ],
  dates,
);
const month = (release: number) => {
  const date = dates.get(release);
  if (!date) throw new Error(`the api dates no release ${String(release)}`);
  return date;
};
/** The releases of the graph Ensembl published in a year. */
const published = (year: number) => human.releases.filter((r) => dates.get(r)?.year === year);
const values = (typed: string, find = false) =>
  writtenGroups(typed, graph, { read: "as it means today", find }).map((g) => g.options.map((o) => o.value));

describe("when an identifier was written", () => {
  it("is nothing, a release the graph holds, a range of them, found from the list, or none of these", () => {
    expect(readWritten("", graph)).toEqual({ kind: "unknown" });
    expect(readWritten(" 75 ", graph)).toEqual({ kind: "release", release: 75 });
    for (const range of ["74-75", "74 – 75", "74 to 75"])
      expect(readWritten(range, graph), range).toEqual({ kind: "range", first: 74, last: 75 });
    expect(readWritten("infer", graph)).toEqual({ kind: "found" });
    // A range may reach past the graph's ends; one that lies outside is none, and so is one written backwards.
    expect(readWritten("1-60", graph)).toEqual({ kind: "range", first: 1, last: 60 });
    expect(readWritten("300-400", graph).kind).toBe("none");
    expect(readWritten("75-74", graph).kind).toBe("none");
    for (const text of ["300", "2014", "latest"]) expect(readWritten(text, graph).kind, text).toBe("none");
  });

  it("takes a year for the releases current in it, the one that stood when it began among them", () => {
    const of2014 = published(2014);
    const before = Math.max(...human.releases.filter((r) => month(r).year < 2014));
    expect(currentIn({ year: 2014, month: null }, graph)).toEqual({ first: before, last: Math.max(...of2014) });
    // A month: the one release that stood in it, where none came out.
    const [first] = of2014;
    if (first === undefined) throw new Error("no release of 2014");
    const next = month(first).month + 1;
    expect(currentIn({ year: 2014, month: next }, graph)).toEqual({ first, last: first });
    // Before the graph's first release there is none.
    expect(currentIn({ year: 2003, month: null }, graph)).toBeNull();
  });

  it("offers a year as the releases current in it, then as those a list of that time can be at, up to four years older", () => {
    const [ranges, single] = writtenGroups("2014", graph, { read: "", find: false });
    const current = currentIn({ year: 2014, month: null }, graph);
    const older = inUse({ year: 2014, month: null }, graph);
    if (!current || !older) throw new Error("the graph holds releases of 2014");
    expect(older.first).toBe(Math.min(...human.releases.filter((r) => month(r).year >= 2010)));
    expect(ranges?.options.map((o) => [o.value, o.detail])).toEqual([
      [`${String(current.first)}-${String(current.last)}`, "current in 2014"],
      [`${String(older.first)}-${String(older.last)}`, "or up to four years older"],
    ]);
    // Then each of the releases current in it, for a reader who knows which.
    expect(single?.title).toBe("Current in 2014");
    expect(single?.options.map((o) => o.value)).toEqual(
      human.releases
        .filter((r) => r >= current.first && r <= current.last)
        .sort((a, b) => b - a)
        .map(String),
    );
  });

  it("turns a year of an address into the releases current in it, and leaves every other text as it is", () => {
    const current = currentIn({ year: 2014, month: null }, graph);
    expect(askedFrom("2014", graph)).toBe(`${String(current?.first)}-${String(current?.last)}`);
    for (const text of ["", "75", "74-75", "infer", "latest", "1999"]) expect(askedFrom(text, graph)).toBe(text);
  });

  it("lists every release, newest first, by assembly, and finds one by its number or its month", () => {
    const [own, ...assemblies] = values("");
    expect(own).toEqual([""]);
    expect(assemblies.flat()).toEqual([...human.releases].sort((a, b) => b - a).map(String));
    expect(writtenGroups("", graph, { read: "", find: false })[1]?.title).toMatch(/^GRCh38, releases 76 to /);
    expect(values("75").flat()).toContain("75");
    expect(values("74-75")).toEqual([["74-75"]]);
    // Only a list can be dated from its identifiers.
    expect(values("", true)[0]).toEqual(["", "infer"]);
  });

  it("says what the site holds where nothing holds what is typed", () => {
    const [first, last] = [human.releases[0], human.releases.at(-1)];
    const held = `This site has human data from release ${String(first)} to ${String(last)}.`;
    expect(values("latest")).toEqual([]);
    expect(writtenNone("latest", graph)).toBe(`Give a release, a range, a year or a month. ${held}`);
    expect(values("2003")).toEqual([]);
    expect(writtenNone("2003", graph)).toBe(`${held} The first is of ${longMonthYear(month(first ?? 0))}.`);
  });

  it("says how an identifier is read where the choice leaves it open", () => {
    expect(readingWords("", "", graph, false)).toBe("Read as it means today or, if it is gone, at its last release.");
    expect(readingWords("", "98", graph, true)).toBe(
      "Each name is read with its meaning at release 98 or, if it is not there, at its last release.",
    );
    expect(readingWords("74-75", "", graph, false)).toMatch(/the answer is a tie\.$/);
    expect(readingWords("75", "", graph, false)).toBeNull();
  });

  it("is refused in words where an address gives a text that is no release", () => {
    render(<WrittenAt graph={graph} value="latest" onChange={() => undefined} />);
    expect(screen.queryByRole("alert")).toBeNull();
    const refused = screen.getByText(/is no release of this data/);
    expect(refused.textContent).toContain("latest is no release of this data.");
    expect(screen.getByRole("button", { name: /^Written at/ }).getAttribute("aria-describedby")).toBe(refused.id);
  });
});

describe("a database's choice", () => {
  const databases = ["ensembl_gene", ...human.external_databases.filter((d) => d !== "ensembl_gene")];

  it("puts the most used first, then every other once, and says of each what it is", () => {
    const groups = databaseGroups(databases, { defaultTo: "ensembl_gene" });
    expect(groups.map((g) => g.title)).toEqual(["Most used", "All others"]);
    // The default is the empty value, as an address without the setting has it.
    expect(groups[0]?.options[0]).toMatchObject({ value: "", label: databaseLabel("ensembl_gene") });
    const listed = groups.flatMap((g) => g.options.map((o) => o.value || "ensembl_gene"));
    expect([...listed].sort()).toEqual([...new Set(databases)].sort());
    for (const option of groups[0]?.options ?? []) expect(option.detail, option.label).toBeTruthy();
  });

  it("knows an organism's own symbols from the human ones written on its genes", () => {
    expect(symbolDatabase(["HGNC Symbol", "MGI Symbol"])).toBe("MGI Symbol");
    expect(symbolDatabase(["HGNC Symbol"])).toBe("HGNC Symbol");
    expect(symbolDatabase(["RefSeq_mRNA"])).toBeNull();
    const [used, others] = databaseGroups(["HGNC Symbol", "MGI Symbol"], {});
    expect(used?.options.map((o) => o.detail)).toEqual(["approved gene symbol"]);
    expect(others?.options.map((o) => o.detail)).toEqual(["human symbol, where Ensembl gives one"]);
  });

  it("is found by the starts of its words, of what it is and of its name in the api, once", () => {
    const all = databaseGroups(databases, {});
    const found = (typed: string) => filterGroups(all, typed).flatMap((g) => g.options.map((o) => o.value));
    expect(found("ncbi gene id")).toEqual(["EntrezGene"]);
    expect(found("refseq_m")).toContain("RefSeq_mRNA");
    expect(found("ntrez")).toEqual([]);
    // The most used of what a word finds comes first, so Enter takes it: NCBI's numbers, not its symbols.
    expect(found("ncbi")[0]).toBe("EntrezGene");
    expect(found("transcript")[0]).toBe("RefSeq_mRNA");
    expect(filterGroups(all, "")).toEqual(all);
  });
});

describe("a conversion's settings in words", () => {
  it("are what is not the default", () => {
    expect(moreWords(null, true)).toEqual([]);
    expect(moreWords("RefSeq_mRNA", false)).toEqual(["from RefSeq_mRNA", "inferred links off"]);
  });
});

describe("the row under a form", () => {
  function Row({ many = false, onFind }: { many?: boolean; onFind?: () => void }) {
    const [reading, setReading] = useState<Reading>({ written: "", to: "", database: "" });
    return (
      <OrganismsProvider>
        <ReadingRow
          description={human}
          graph={graph}
          reading={reading}
          many={many}
          onChange={(name, value) => {
            setReading((r) => ({ ...r, [name]: value }));
          }}
          {...(onFind ? { onFind } : {})}
        />
        <output>{JSON.stringify(reading)}</output>
      </OrganismsProvider>
    );
  }
  const set = () => JSON.parse(screen.getByRole("status").textContent) as Reading;
  const choose = (button: RegExp, typed: string) => {
    fireEvent.click(screen.getByRole("button", { name: button }), { detail: 1 });
    const field = screen.getByRole("combobox");
    fireEvent.change(field, { target: { value: typed } });
    fireEvent.keyDown(field, { key: "Enter" });
  };

  it("is one sentence whose words are its choices, with their defaults said", () => {
    render(<Row />);
    const row = screen.getByRole("group", { name: "How it is read and what comes back" });
    expect(within(row).getByRole("button", { name: /^Written at not known/ })).toBeTruthy();
    expect(
      within(row).getByRole("button", {
        name: `Convert to release ${String(graph.last)}${monthYear(month(graph.last))}`,
      }),
    ).toBeTruthy();
    expect(
      within(row).getByRole("button", { name: `What you get back ${databaseLabel("ensembl_gene")}` }),
    ).toBeTruthy();
    // Each choice has its (i), outside its button.
    expect(within(row).getAllByRole("button", { name: /^About: / })).toHaveLength(2);
  });

  it("takes a release, a year and a database, and says what the choice leaves open", () => {
    render(<Row />);
    choose(/^Written at/, "2014");
    const current = currentIn({ year: 2014, month: null }, graph);
    expect(set().written).toBe(`${String(current?.first)}-${String(current?.last)}`);
    expect(screen.getByText(/the answer is a tie\.$/)).toBeTruthy();
    choose(/^Written at/, "75");
    expect(set().written).toBe("75");
    expect(screen.queryByText(/the answer is a tie\.$/)).toBeNull();
    choose(/^What you get back/, "refseq_mrna");
    expect(set().database).toBe("RefSeq_mRNA");
    choose(/^Convert to/, String(graph.last));
    expect(set().to).toBe("");
  });

  it("lets a list be dated from its identifiers, by the page", () => {
    const onFind = vi.fn();
    render(<Row many onFind={onFind} />);
    choose(/^Written at/, "find it");
    expect(onFind).toHaveBeenCalledOnce();
    expect(set().written).toBe("");
  });
});

describe("more settings", () => {
  function More({ flat = false }: { flat?: boolean }) {
    const [source, setSource] = useState("");
    const [inference, setInference] = useState(true);
    return (
      <MoreSettings
        databases={human.external_databases}
        source={source}
        inference={inference}
        onSource={setSource}
        onInference={setInference}
        flat={flat}
      />
    );
  }
  it("fold the source database and the inferred links, and their line says what of them is not the default", () => {
    render(<More />);
    const fold = screen.getByRole("button", { name: "More settings" });
    expect(screen.queryByRole("switch")).toBeNull();
    fireEvent.click(fold);
    fireEvent.click(screen.getByRole("switch", { name: "Inferred links" }));
    expect(fold.textContent).toContain("inferred links off");
    expect(screen.getByRole("button", { name: "Source database Any database" })).toBeTruthy();
    expect(screen.getAllByRole("button", { name: /^About: / })).toHaveLength(2);
  });
  it("stand open in a form that a press opened", () => {
    render(<More flat />);
    expect(screen.getByRole("switch", { name: "Inferred links" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "More settings" })).toBeNull();
  });
});
