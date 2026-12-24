// What the page of a list says of it (lib/list/words.ts, lib/list/date.ts): the title, the sentences under it, and the
// words of a row, for every way a list can be dated, read and answered.
import { describe, expect, it } from "vitest";
import type { ConversionResult, DatingResponse } from "../src/api/types";
import {
  datedWords,
  dateWords,
  listDateOf,
  otherRange,
  spansOf,
  yearsWords,
  type ListDate,
} from "../src/lib/list/date";
import { answeredOf, copiedBy, countsOf } from "../src/lib/list/outcome";
import { happened, ledeOf, lookWords, nowOf, titleOf } from "../src/lib/list/words";
import { datesOf } from "../src/lib/releaseDates";
import { releasesResponse } from "./fixtures";
import { certainty, listed, result } from "./listResults";

const dates = datesOf(releasesResponse());
const NAMES = { one: "name", many: "names" };
const TODAY = { to: 116, last: 116 };
const AT = { to: 116, last: 116, dates };

const gene = (id: string, name: string | null = id) => result(id, [["ENSG00000204628.14", name]]);
const COUNTS = countsOf([], {});
const counts = (over: Partial<typeof COUNTS>, kinds: Partial<typeof COUNTS.kinds> = {}) => ({
  ...COUNTS,
  ...over,
  kinds: { ...COUNTS.kinds, ...kinds },
});

const dated = (over: Partial<ListDate>): ListDate => ({
  range: { first: 76, last: 90 },
  assembly: null,
  readAt: "76-90",
  datable: true,
  sentence: "",
  sampled: null,
  allInUse: false,
  requestId: null,
  ...over,
});

function run(size: number, { date = null, from = null, repeats = 0, ids = false }: Partial<Case> = {}) {
  const names = Array.from({ length: size }, (_, i) =>
    ids ? `ENSG${String(i).padStart(11, "0")}.1` : `NAME${String(i)}`,
  );
  return {
    organism: "homo_sapiens",
    list: { name: null, identifiers: [...names, ...names.slice(0, repeats)], table: null, lines: null },
    ask: { from, to: null, database: null, source: null, inference: true },
    date,
    chosen: {},
    state: "done" as const,
    answered: size,
    different: size,
    waiting: null,
  };
}
interface Case {
  date: ListDate | null;
  from: number | string | null;
  repeats: number;
  ids: boolean;
}

describe("the title of a list", () => {
  const all = counts({ all: 30, one: 30 });

  it("says when it was written, and how much of it has one gene", () => {
    expect(titleOf(run(30, { date: dated({}) }), all, AT)).toBe(
      "A list from 2014 to 2017. Today each of the 30 names leads to one gene.",
    );
    const early = dated({ range: { first: 74, last: 75 }, assembly: "GRCh37", readAt: "74-75" });
    expect(titleOf(run(25, { date: early, ids: true }), counts({ all: 25, one: 24 }), AT)).toBe(
      "A list from 2013 to 2014. Today 24 of 25 IDs lead to one gene each.",
    );
    expect(titleOf(run(30, { from: 75 }), all, AT)).toBe(
      "A list from 2014. Today each of the 30 names leads to one gene.",
    );
  });

  it("gives no date to a list that has none", () => {
    const wide = dated({ range: { first: 51, last: 92 }, datable: false, readAt: null });
    expect(titleOf(run(12, { date: wide }), counts({ all: 12, one: 10 }), AT)).toBe(
      "An old list. Today 10 of 12 names lead to one gene each.",
    );
    expect(titleOf(run(1), counts({ all: 1, one: 1 }), AT)).toBe("Today this name leads to one gene.");
    expect(titleOf(run(1), counts({ all: 1 }), AT)).toBe("Today this name leads to no gene.");
    expect(titleOf(run(10), counts({ all: 10 }), AT)).toBe("Today none of the 10 names leads to one gene.");
    expect(titleOf(run(10), counts({ all: 10, one: 1 }), AT)).toBe("Today 1 of 10 names leads to one gene.");
  });

  it("names the release asked where the data has later ones, and the releases where they have no dates", () => {
    expect(titleOf(run(10), counts({ all: 10, one: 9 }), { ...AT, to: 100 })).toBe(
      "At Ensembl 100, 9 of 10 names lead to one gene each.",
    );
    expect(yearsWords({ first: 76, last: 90 }, new Map())).toBe("releases 76 to 90");
    expect(yearsWords({ first: 76, last: 76 }, new Map())).toBe("release 76");
  });

  it("says how far a list on its way is", () => {
    expect(titleOf({ ...run(1000), state: "running", answered: 200 }, COUNTS, AT)).toBe("Converting 1\u202f000 names…");
    const waiting = {
      why: "gone" as const,
      said: "The server does not answer.",
      seconds: 5,
      until: null,
      again: false,
    };
    expect(titleOf({ ...run(1000), state: "running", waiting }, COUNTS, AT)).toBe(
      "Waiting to convert 1\u202f000 names…",
    );
    expect(titleOf({ ...run(1000), state: "stopped", answered: 200 }, COUNTS, AT)).toBe(
      "200 of 1\u202f000 names are converted.",
    );
  });
});

describe("the sentences under it", () => {
  const of = (of: Parameters<typeof ledeOf>[0], counted: typeof COUNTS, at = AT) => ledeOf(of, counted, at).join(" ");

  it("say what became of the names, what waits for a person, and how they were read", () => {
    const some = counts(
      { all: 40, one: 30, open: 3, decide: 10, ties: 6, lost: 3, proposed: 1 },
      { renamed: 20, moved: 1 },
    );
    expect(of(run(40, { date: dated({ assembly: "GRCh38" }), repeats: 2 }), some)).toBe(
      "Ten are for you to decide. Two more have no gene. Two repeats are drawn once. Some of these names occur only in Ensembl’s own annotation, so each is read as it was then, on GRCh38.",
    );
    const said = (all: number, kinds: Partial<typeof COUNTS.kinds>) =>
      of(run(all, { from: "80" }), counts({ all }, kinds));
    expect(said(20, { renamed: 10, other: 2 })).toMatch(/^Ten of them have another name now\. /);
    expect(said(20, { other: 2 })).toMatch(/^Two of them are other names of their genes\. /);
    expect(said(20, { other: 1 })).toMatch(/^One of them is another name of its gene\. /);
    expect(said(1, { other: 1 })).toMatch(/^It is another name of its gene\. /);
    // Of a list of another organism's IDs there is nothing more to say: none has a gene or a date here.
    const mouse = { ...run(3), list: { name: null, identifiers: ["ENSMUSG00000059552"], table: null, lines: null } };
    expect(of(mouse, counts({ all: 1, lost: 1 }))).toBe("This is a mouse ID.");
    expect(lookWords(counts({ all: 12, decide: 12, ties: 12 }), [], {})).toBe("All are for you to decide.");
    expect(lookWords(counts({ all: 30, lost: 1 }), [], {})).toBe("One has no gene.");
    expect(lookWords(counts({}), [], {})).toBe("");
  });

  it("name what is left to decide and what has no gene while they are few, and say of more their number", () => {
    const best = (name: string, gene = `ENSG_${name}.1`) => [gene, name] as [string, string];
    const rows = [
      result("GENE.1", [best("GENE")], {
        certainty: certainty("to_decide", ["copy"], { "ENSG00000000009.2": ["copy"] }),
        symbols: { "ENSG_GENE.1": "GENE", "ENSG00000000009.2": "GENEBP" },
      }),
      result("TWO", [best("B"), best("A")]),
      ...["2-Sep", "1-Mar"].map((date) =>
        result(date, [], {
          status: "not_found",
          certainty: certainty("to_decide", ["spreadsheet_date"]),
          other_readings: [
            {
              graph_id: "SEPT2",
              match: "synonym:exact",
              reason: "spreadsheet_date" as const,
              genes: ["ENSG00000000003.1"],
              releases: [],
            },
          ],
        }),
      ),
      result("NOTHING", [], { status: "not_found" }),
      result("NOBODY", [], { status: "not_found" }),
      result("ENSMUSG00000059552", [], { status: "not_found", other_organism: "mus_musculus" }),
    ].map((r) => answeredOf(r));
    const said = (some: typeof rows) => lookWords(countsOf(some, {}), some, {});
    expect(said(rows)).toBe(
      "Four are for you to decide: GENE.1 can mean GENE or GENEBP, TWO can mean A or B, and 2-Sep and 1-Mar look like gene names that a spreadsheet turned into dates. NOTHING and NOBODY were not found, and ENSMUSG00000059552 is a mouse ID.",
    );
    expect(said(rows.slice(1, 3))).toBe(
      "All are for you to decide: TWO can mean A or B, and 2-Sep looks like a gene name that a spreadsheet turned into a date.",
    );
    // A list of one is told so by its title.
    expect(said(rows.slice(1, 2))).toBe("TWO can mean A or B.");
    const many = Array.from({ length: 6 }, (_, i) =>
      [`T${String(i)}`, `L${String(i)}`].map((id) =>
        answeredOf(id.startsWith("T") ? result(id, [best("A"), best("B")]) : result(id, [], { status: "not_found" })),
      ),
    ).flat();
    expect(said(many)).toBe("Six are for you to decide. Six have no gene.");
  });

  it("say of an older release asked that the names are those of that release", () => {
    const counted = counts({ all: 30, one: 30 }, { renamed: 19, moved: 1 });
    expect(ledeOf(run(30, { from: "80" }), counted, { ...AT, to: 100 })[0]).toBe(
      "19 of them have another name at Ensembl 100, and one has another gene ID.",
    );
  });

  it("say how old a list without a date is, and why it has none", () => {
    const wide = dated({ range: { first: 51, last: 92 }, datable: false, readAt: null });
    expect(of(run(12, { date: wide }), COUNTS)).toBe(
      "The list’s names fit releases up to April 2018, and each is read as it means today.",
    );
    expect(titleOf(run(12, { date: wide }), counts({ all: 12, one: 11 }), AT)).toBe(
      "An old list. Today 11 of 12 names lead to one gene each.",
    );
    const late = dated({ range: { first: 89, last: 116 }, datable: false, readAt: null });
    expect(of(run(12, { date: late }), COUNTS)).toBe(
      "The list’s names fit releases up to today, so each is read as it means today.",
    );
    expect(titleOf(run(12, { date: late }), counts({ all: 12, one: 12 }), AT)).toBe(
      "Today each of the 12 names leads to one gene.",
    );
    const held = dated({ range: { first: 98, last: 101 }, readAt: null });
    expect(of(run(12, { date: held }), COUNTS, { ...AT, to: 100 })).toBe(
      "The list’s names fit the release asked, so each is read with its meaning at Ensembl 100.",
    );
    expect(of(run(9), COUNTS)).toBe("Fewer than ten names cannot date a list, so each is read as it means today.");
    expect(of(run(1), COUNTS)).toBe("Fewer than ten names cannot date a list, so it is read as it means today.");
    expect(of(run(12, { date: dated({ range: null, datable: false, readAt: null }) }), COUNTS)).toBe(
      "No release has any of these names, so each is read as it means today.",
    );
  });

  it("say who said how it is read, and of how much of it the date is", () => {
    expect(of(run(30, { from: "74-75" }), COUNTS)).toBe("Each name is read at Ensembl 74 or 75, as you said.");
    expect(of(run(30), COUNTS)).toBe("Each name is read as it means today.");
    expect(
      of(run(30, { date: dated({ range: { first: 114, last: 116 }, readAt: null, allInUse: true }) }), COUNTS),
    ).toBe("The list is up to date, so each is read as it means today.");
    expect(of(run(12000, { date: dated({ sampled: 10000 }) }), COUNTS)).toBe(
      "Some of these names occur only in Ensembl’s own annotation, so each is read as it was then. Its date is that of 10\u202f000 of them, taken evenly.",
    );
  });
});

describe("the date in the form", () => {
  it("says when the list was written before it is converted", () => {
    expect(dateWords(dated({ range: { first: 74, last: 75 }, assembly: "GRCh37" }), dates, NAMES, TODAY)).toEqual({
      found: "Its names fit Ensembl 74 or 75 (December 2013 to February 2014) best.",
      read: "Some of these names occur only in Ensembl’s own annotation, so each is read as it was then, on GRCh37.",
    });
    expect(dateWords(dated({}), dates, { one: "ID", many: "IDs" }, TODAY).read).toBe("Each ID is read as it was then.");
    // The date of names that are read as today is said too, and so is the release they are read at.
    const today = dated({ range: { first: 74, last: 75 }, readAt: null });
    expect(dateWords(today, dates, NAMES, TODAY)).toEqual({
      found: "Its names fit Ensembl 74 or 75 (December 2013 to February 2014).",
      read: "Each name is read as it means today.",
    });
    expect(dateWords(today, dates, NAMES, { to: 100, last: 116 }).read).toBe(
      "Each name is read with its meaning at release 100.",
    );
    expect(dateWords(dated({ range: null, readAt: null, datable: false }), dates, NAMES, TODAY).found).toBe(
      "No release has any of these names.",
    );
  });

  it("says that a list is old, or up to date only where every name is in use", () => {
    const old = { range: { first: 48, last: 89 }, readAt: null, datable: false };
    expect(dateWords(dated(old), dates, NAMES, TODAY)).toEqual({
      found: "An old list: its names fit releases up to May 2017.",
      read: "Each name is read as it means today.",
    });
    expect(datedWords(dated(old), dates, NAMES, 116)).toBe("An old list.");
    // Where the data itself ends there, the list is not old.
    expect(datedWords(dated(old), dates, NAMES, 89)).toBe("");
    const late = { range: { first: 89, last: 116 }, readAt: null, datable: false };
    expect(datedWords(dated(late), dates, NAMES, 116)).toBe("");
    expect(dateWords(dated({ ...late, allInUse: true }), dates, NAMES, TODAY).found).toBe(
      "Up to date: every name is in use today.",
    );
    expect(dateWords(dated(late), dates, NAMES, TODAY).found).toBe("Its names fit releases up to today.");
    // Read as at an older release that the list fits.
    const held = { range: { first: 98, last: 101 }, readAt: null };
    expect(dateWords(dated(held), dates, NAMES, TODAY).found).toMatch(/^Its names fit Ensembl 98 to 101 \(.*\)\.$/);
  });

  it("knows from the names found whether all are in use at the last release", () => {
    const of = (each: [string, number[][]][], asked = each.length) =>
      listDateOf(
        {
          dating: { range: null, assembly: null, datable: false, sentence: "" },
          read_at: null,
          each_identifier: each.map(([id, releases]) => ({ identifiers: [id], releases })),
        } as unknown as DatingResponse,
        { asked, all: each.length, last: 116 },
      ).allInUse;
    const now: [string, number[][]] = ["TP53", [[48, 116]]];
    const gone: [string, number[][]] = ["GNB2L1", [[48, 87]]];
    const never: [string, number[][]] = ["CD45", []];
    expect(of([now])).toBe(true);
    expect(of([now, gone])).toBe(false);
    expect(of([now, never])).toBe(false);
    // A sample does not say it of the whole list.
    expect(of([now, now], 1)).toBe(false);
  });

  it("offers the releases a list fits where it is read as at another", () => {
    const range = { first: 74, last: 75 };
    expect(otherRange({ range, readAt: null }, 116)).toEqual(range);
    expect(otherRange({ range, readAt: null }, 60)).toEqual(range);
    // It is read there, or fits the release asked, or has no date.
    expect(otherRange({ range, readAt: "74-75" }, 116)).toBeNull();
    expect(otherRange({ range, readAt: null }, 75)).toBeNull();
    expect(otherRange({ range: null, readAt: null }, 116)).toBeNull();
    expect(datedWords(dated({ range, readAt: null }), dates, NAMES, 116)).toBe("Names of 2013 to 2014.");
    expect(datedWords(dated({ range }), dates, NAMES, 116)).toBe("A list from 2013 to 2014.");
  });

  it("stands over the rule as a band where the list is read, else as a bracket, with fewer words for a narrow plate", () => {
    const wide = dated({ range: { first: 51, last: 92 }, readAt: null, datable: false });
    expect(spansOf(null, wide, dates, NAMES, 116)).toEqual({
      band: null,
      fits: { first: 51, last: 92, words: "These names fit releases up to April 2018", brief: "up to April 2018" },
    });
    const late = dated({ range: { first: 89, last: 116 }, readAt: null, datable: false });
    const years = yearsWords({ first: 89, last: 116 }, dates);
    expect(spansOf(null, late, dates, NAMES, 116).fits).toMatchObject({
      words: `These names fit ${years}`,
      brief: years,
    });
    const read = spansOf({ first: 74, last: 75 }, wide, dates, NAMES, 116);
    expect(read).toEqual({
      band: { first: 74, last: 75, words: "December 2013 to February 2014", brief: "2013 to 2014" },
      fits: null,
    });
    expect(spansOf(null, null, dates, NAMES, 116)).toEqual({ band: null, fits: null });
  });
});

describe("the words of a row", () => {
  const { ask } = run(1);
  const state = { chosen: {}, ask, to: 116 };
  const tie = (...names: (string | null)[]) =>
    answeredOf(
      result(
        "OLD",
        names.map((name, i) => [`ENSG0000000000${String(i)}.1`, name]),
      ),
    );

  it("are the gene, the genes of a tie, or why there is none", () => {
    expect(nowOf(answeredOf(gene("GNB2L1", "RACK1")), state)).toMatchObject({ gene: { name: "RACK1" }, note: null });
    expect(nowOf(tie("A", "B"), state)).toEqual({ words: "tie: A or B", note: null, waits: true });
    expect(nowOf(tie("A", "B", "C"), state)).toEqual({ words: "tie: A, B or C", note: null, waits: true });
    expect(nowOf(tie("A", "B", "C", "D", "E"), state)).toEqual({
      words: "tie: A, B or 3 more",
      note: null,
      waits: true,
    });
    expect(nowOf(tie("A", "A"), state)).toEqual({ words: "tie: 2 gene IDs of A", note: null, waits: true });
    const date = (...names: string[]) =>
      answeredOf(
        result("1-Mar", [], {
          status: "not_found",
          other_readings: names.map((name, i) => ({
            graph_id: name,
            match: "synonym:exact",
            reason: "spreadsheet_date" as const,
            genes: [`ENSG0000000000${String(i)}.1`],
            releases: [],
          })),
        }),
      );
    expect(nowOf(date("MARCH1"), state)).toEqual({ words: "a date: MARCH1?", note: null, waits: true });
    expect(nowOf(date("MARCH1", "MARC1", "MART1"), state)).toEqual({
      words: "a date: MARCH1, MARC1 or MART1?",
      note: null,
      waits: true,
    });
    expect(nowOf(tie(null, null), state)).toEqual({
      words: "tie: 2 genes without an official symbol",
      note: null,
      waits: true,
    });
    expect(nowOf(tie("A", null), state)).toEqual({ words: "tie: A or ENSG00000000001", note: null, waits: true });
    expect(nowOf(answeredOf(result("GONE", [], { path: listed("ENSG00000236882", 48, 87) })), state)).toEqual({
      words: "no gene; its ID ended at 87",
      note: null,
      waits: true,
    });
    expect(nowOf(answeredOf(result("NA", [], { status: "not_found" })), state)).toEqual({
      words: "not found",
      note: null,
      waits: true,
    });
  });

  it("say of a gene without an official symbol that it has none, and give the name Ensembl shows as that", () => {
    const shown = (name: string, database: string, id = "OLD") =>
      answeredOf(
        result(id, [["ENSG00000283117.2", null]], {
          from_databases: ["Clone_based_vega_gene"],
          display_names: { "ENSG00000283117.2": { name, database } },
        }),
      );
    const none = answeredOf(
      result("OLD", [["ENSG00000283117.2", null]], { from_databases: ["Clone_based_vega_gene"] }),
    );
    expect(none).toMatchObject({ kind: "unnamed", best: [{ name: null, official: false }] });
    expect(nowOf(none, state)).toMatchObject({ note: null });
    expect(happened(none, state)).toBe("no official symbol");
    const row = shown("MGC4859", "NCBI gene (formerly Entrezgene)");
    expect(row).toMatchObject({ kind: "unnamed", best: [{ name: "MGC4859", official: false }] });
    expect(nowOf(row, state)).toMatchObject({ note: "Ensembl’s name, no official symbol", warned: false });
    expect(happened(row, state)).toBe("Ensembl’s name, no official symbol");
    // The name given is the one Ensembl shows: it has not changed.
    expect(shown("OLD", "NCBI gene (formerly Entrezgene)").kind).toBe("same");
    // A gene of a sequence beside the reference is shown by a symbol of the name authority.
    expect(shown("KIR2DL3", "HGNC Symbol")).toMatchObject({ kind: "other", best: [{ official: true }] });
  });

  it("call another name of a gene a synonym where a database records it as one", () => {
    const named = (over: Partial<ConversionResult>) =>
      answeredOf(result("OLD", [["ENSG00000204628.14", "NEW"]], { read_at: null, ...over }));
    const [synonym, name] = [named({ match: "synonym:exact" }), named({ match: "exact" })];
    expect([synonym.kind, name.kind]).toEqual(["other", "other"]);
    expect([happened(synonym, state), happened(name, state)]).toEqual(["a synonym", "another name"]);
  });

  it("say of a copy that it is one, and of what", () => {
    const copy = answeredOf(
      result("TBCE-1", [["ENSG00000284770.4", "TBCE"]], { graph_id: "TBCE", match: "copy:exact" }),
    );
    expect(copiedBy(copy)).toBe("TBCE");
    expect(copiedBy(answeredOf(gene("GNB2L1", "RACK1")))).toBeNull();
    expect(nowOf(copy, state)).toMatchObject({ gene: { name: "TBCE" }, note: "read as a copy of TBCE" });
    expect(happened(copy, state)).toBe("read as a copy of TBCE");
  });

  it("hold the first warning, and the person's own choice", () => {
    const contested = answeredOf(
      result("RBM27", [["ENSG00000091009.10", "RBM27"]], { agreement: "contested", certainty: certainty("noted") }),
    );
    expect(nowOf(contested, state)).toMatchObject({ note: "evidence names another gene", warned: false });
    const chosen = { ...state, chosen: { OLD: "ENSG00000000001.1" } };
    expect(nowOf(tie("A", "B"), chosen)).toMatchObject({
      gene: { name: "B" },
      note: "your choice, of 2",
      warned: false,
    });
  });

  it("say where the ID of a lost name's own gene ended, or began, and never that of a gene it is a synonym of", () => {
    const life = (gene: string, active: number[][], asked = active) => ({ gene, active, asked });
    const row = (lives: ReturnType<typeof life>[] | null, more: object = {}) =>
      answeredOf(
        result("GONE", [], {
          graph_id: "GONE",
          path: lives && { lives },
          ...more,
        } as unknown as Partial<ConversionResult>),
      );
    const near = (...of: Parameters<typeof row>) => row(...of).nearest;
    const own = life("ENSG00000268538", [
      [60, 66],
      [70, 75],
    ]);
    const synonymOf = life("ENSG00000100003", [[48, 116]]);
    const notes = [{ code: "other_reading", text: "", genes: ["ENSG00000100003.13"], releases: [116] }];
    expect(near([synonymOf, own], { notes })).toBe(75);
    // A gene that had the name at other releases than the one read is another gene.
    expect(near([own, life("ENSG00000000001", [[48, 90]], [[80, 90]])])).toBe(75);
    // Converted back: the gene's ID did not exist yet.
    const later = { read_at: { first: 116, last: 116 }, to_release: 75 };
    expect(near([life("ENSG00000274847", [[91, 116]])], later)).toBe(91);
    expect([near([]), near(null)]).toEqual([null, null]);
    expect(happened(row([own]), { ...state, to: 116 })).toBe("no gene; its ID ended at 75");
    const begun = row([life("ENSG00000274847", [[91, 116]])], later);
    expect(happened(begun, { ...state, to: 75 })).toBe("no gene; its ID began at 91");
  });
});
