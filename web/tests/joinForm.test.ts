// The form of two lists (lib/join/form.ts): each list read from its text with its column of counts, where it will stand
// on the plate, what a join by equal names pairs before anything is asked, and the request.
import { describe, expect, it } from "vitest";
import {
  countsBy,
  datesWaiting,
  equalPlaces,
  equalPlacesWords,
  formBank,
  joinBody,
  joinFrom,
  joinListOf,
  NO_JOIN_SETTINGS,
  refusalOf,
} from "../src/lib/join/form";
import { UnreachableError } from "../src/api/client";
import type { JoinRequest } from "../src/api/types";
import { readList, type ListChoice } from "../src/lib/list/read";
import type { Dating } from "../src/lib/list/useListDate";
import type { ReleaseDates } from "../src/lib/releaseDates";
import type { ReleaseRange } from "../src/lib/values";
import { readRequest } from "../src/lib/join/report";
import { planOf } from "../src/lib/recovery";
import { askedOf, REPORTS } from "./joinReports";

const readJoinList = (text: string, choice: ListChoice = {}) => joinListOf(readList(text, choice), choice);

describe("a list read from its text", () => {
  it("is one identifier a line, without counts", () => {
    const list = readJoinList("TP53\nBRCA1\n\nMYC\n");
    expect(list.identifiers).toEqual(["TP53", "BRCA1", "MYC"]);
    expect(list.counts).toBeNull();
    expect(list.countable).toEqual([]);
  });
  it("takes the column its title calls counts, whatever stands before it", () => {
    const list = readJoinList("gene\tlength\ttotal_counts\nTP53\t19149\t120\nBRCA1\t81189\t3.5e1\n");
    expect(list.identifiers).toEqual(["TP53", "BRCA1"]);
    expect(list.counts).toEqual([120, 35]);
    expect(list.countsColumn).toBe(2);
  });
  it("takes for counts what its title calls so, or whole numbers whose title does not deny it", () => {
    for (const title of [
      "count",
      "nCount_RNA",
      "n_counts",
      "total_counts",
      "UMIs",
      "numReads",
      "TPM",
      "baseMean",
      "sum",
    ])
      expect(countsBy(title), title).toBe(true);
    for (const title of [
      "logCPM",
      "log2FoldChange",
      "logFC",
      "P.Value",
      "pvalue",
      "padj",
      "adj.P.Val",
      "FDR",
      "AveExpr",
    ])
      expect(countsBy(title), title).toBe(false);
    for (const title of ["rank", "line", "given_padj", "length", "chrom_start", "Total ratio"])
      expect(countsBy(title), title).toBe(false);
    for (const title of [null, "", "n", "cells", "control"]) expect(countsBy(title), String(title)).toBeNull();
    // Statistics alone: no column of them is added up.
    const statistics = readJoinList("symbol\tlogFC\tlogCPM\tFDR\nTP53\t1.5\t7.25\t0.01\nMYC\t2.5\t6.5\t0.5\n");
    expect([statistics.countsColumn, statistics.countable]).toEqual([null, [1, 2, 3]]);
    expect(readJoinList("gene\tx\tn\nTP53\t0.5\t12\nMYC\t2.5\t30\n").countsColumn).toBe(2);
    expect(readJoinList("gene;n\nTP53;12,5\nMYC;1,234\n").countable).toEqual([1]);
    expect(readJoinList("gene\tentrez\nTP53\t7157\nMYC\t4609\n").countable).toEqual([]);
  });
  it("takes the column its reader names, or none, and keeps that beside another column of identifiers", () => {
    const text = "gene\tn\tq\nTP53\t12\t0.5\nMYC\t30\t0.25\n";
    expect(readJoinList(text, { counts: null }).counts).toBeNull();
    expect(readJoinList(text, { counts: 2 }).counts).toEqual([0.5, 0.25]);
    // A column that holds no numbers for this list is no answer to the question.
    expect(readJoinList(text, { counts: 0 }).countsColumn).toBe(1);
  });
  it("takes no column that holds a text, a value below zero or the rows' own numbers for counts", () => {
    expect(readJoinList("TP53\t120\nBRCA1\tmany\n").counts).toBeNull();
    expect(readJoinList("TP53\t1.5\nBRCA1\t-0.2\n").counts).toBeNull();
    expect(readJoinList("\tgene\n0\tTP53\n1\tBRCA1\n2\tMYC\n").counts).toBeNull();
  });
  it("is not sent while the reader asks what only the person can say", () => {
    const list = readJoinList("7157\n672\n4609\n");
    expect(list.reading.question).toEqual({ kind: "numbers" });
    const refused = (at: number, read: ReturnType<typeof joinListOf>) => refusalOf(at, read, read.identifiers.length);
    expect(refused(0, list)).toBe("Say first how list A is to be read.");
    expect(refused(0, readJoinList("7157\n672\n4609\n", { numbers: true }))).toBeNull();
    expect(refused(1, readJoinList(""))).toBe("Paste list B, or open a file.");
    expect(refusalOf(1, readJoinList("TP53\nMYC\n"), 15_000)).toBeNull();
    expect(refusalOf(1, readJoinList("TP53\nMYC\n"), 100_001)).toBe("List B is longer than this page joins.");
  });
});

describe("the names equal in both lists", () => {
  it.each([
    ["homo_sapiens", "names", "names"],
    ["homo_sapiens", "mixed", "mixed"],
    ["homo_sapiens", "ids_and_names", "ids_and_names"],
    ["sus_scrofa", "join_json", "ids"],
    ["sus_scrofa", "join_settings", "settings"],
  ] as const)("are those a join of equal names pairs in the report (%s, %s)", (organism, asked, name) => {
    const { a, b } = askedOf(organism, asked) as { a: string[]; b: string[] };
    const { table } = REPORTS[name];
    const keys = (side: "a" | "b", of: "exact_id" | "exact_symbol") =>
      new Set(table.filter((row) => row.side === side).flatMap((row) => row[of] || []));
    const both = (["exact_id", "exact_symbol"] as const).flatMap((of) =>
      [...keys("a", of)].filter((key) => keys("b", of).has(key)),
    );
    expect(equalPlaces(a, b)).toHaveLength(both.length);
  });
  it("are found by their first places, an Ensembl ID in any of its versions", () => {
    expect(equalPlaces(["LYZ", "CD3E", "CD3E"], ["CD3E", "TP53", "CD3E"])).toEqual([[1, 0]]);
    expect(equalPlaces(["ENSG00000198851.9"], ["LYZ", "ENSG00000198851"])).toEqual([[0, 1]]);
    // Upper and lower case are two names to a join of equal names.
    expect(equalPlaces(["Cd3e"], ["CD3E"])).toEqual([]);
  });
  it("are said with what their history may add", () => {
    const names = { one: "name", many: "names" };
    expect(equalPlacesWords(5, names)).toBe(
      "5 names are equal in both lists, and a join by name pairs only these. Their history may join more.",
    );
    expect(equalPlacesWords(1, names)).toContain(
      "1 name is equal in both lists, and a join by name pairs only this one.",
    );
    expect(equalPlacesWords(0, names)).toContain("so a join by name pairs nothing");
    expect(equalPlacesWords(3, { one: "ID", many: "IDs" })).toContain("a join by gene ID pairs only these");
  });
});

describe("where a list will stand", () => {
  const dates = new Map([
    [74, { release: 74, year: 2013, month: 12 }],
    [75, { release: 75, year: 2014, month: 2 }],
  ]) as unknown as ReleaseDates;
  const place = { target: 116, last: 116, dates };
  const found = (range: ReleaseRange | null, readAt: string | null) =>
    ({ state: "found", date: { range, readAt } }) as unknown as Dating;
  const of = (written: string, dating: Dating = { state: "none" }) =>
    formBank({ written, dating, empty: false }, place);
  it("is said by its choice, whatever its names say", () => {
    expect(of("74-75", found({ first: 80, last: 81 }, "80-81"))).toMatchObject({
      bank: { range: { first: 74, last: 75 } },
      date: { words: "Dec 2013 to Feb 2014", read: "" },
      settled: true,
    });
    expect(of("").date).toEqual({ words: "No date", read: "" });
  });
  it("is found from the list, and said with where it is read", () => {
    expect(of("infer", found({ first: 75, last: 75 }, "75"))).toMatchObject({
      bank: { range: { first: 75, last: 75 }, by: "read" },
      date: { words: "February 2014", read: "read at release 75" },
      hint: null,
    });
  });
  it("is the release both are converted to where the list fits that one", () => {
    expect(of("infer", found({ first: 60, last: 116 }, null))).toMatchObject({
      bank: { range: { first: 116, last: 116 }, by: "target" },
      date: { words: "Fits today", read: "read as today" },
    });
    // A target before the releases the list fits is not among them.
    const before = { written: "infer", dating: found({ first: 79, last: 116 }, null), empty: false };
    expect(formBank(before, { ...place, target: 60 }).bank).toEqual({ range: { first: 79, last: 116 }, by: "fits" });
  });
  it("is the releases a list fits where it is read as today", () => {
    expect(of("infer", found({ first: 74, last: 75 }, null))).toEqual({
      bank: { range: { first: 74, last: 75 }, by: "fits" },
      settled: true,
      date: { words: "Dec 2013 to Feb 2014", read: "read as today" },
      hint: null,
    });
  });
  it("is nowhere for a list without a date, which says what helps", () => {
    const none = of("infer", found(null, null));
    expect([none.bank.range, none.settled, none.date.words]).toEqual([null, true, "No date"]);
    expect(none.hint).toContain("do not say when it was written");
  });
  it("is open while the list is empty, or its date still sought", () => {
    const finding = { state: "finding", since: null, waiting: null } as const;
    expect(of("infer", finding)).toMatchObject({ settled: false, date: { words: "Finding its date…" } });
    const waiting = planOf(new UnreachableError("offline", null, true), 0);
    expect(of("infer", { ...finding, waiting }).date.words).toBe("Waiting for the connection…");
    const [sought, chosen] = [
      { written: "infer", dating: { ...finding, waiting } },
      { written: "75", dating: { ...finding, waiting } },
    ];
    expect(datesWaiting([chosen, sought])).toBe(waiting);
    expect(datesWaiting([chosen, chosen])).toBeNull();
    expect(formBank({ written: "75", dating: { state: "none" }, empty: true }, place).settled).toBe(false);
  });
});

describe("the request", () => {
  it("that gives a join again asks each list where it was read, not to be dated anew", () => {
    const asked = askedOf("sus_scrofa", "join_dated") as unknown as JoinRequest;
    // Left out, a list's release is found from the list itself.
    expect(asked).not.toHaveProperty("from_release_a");
    expect(readRequest(asked, REPORTS.dated.summary)).toEqual({
      ...asked,
      from_release_a: "56-66",
      from_release_b: null,
      to_release: 116,
    });
  });
  it("takes infer, a release, a range and an empty field, as the api takes them", () => {
    expect(["infer", " 67 ", "74 – 75", ""].map(joinFrom)).toEqual(["infer", 67, "74-75", null]);
  });
  it("is the one a recorded answer was asked with, for the lists as a person pastes them", () => {
    const asked = askedOf("sus_scrofa", "join_json");
    const counts = asked["counts_a"] as number[];
    const text = (asked["a"] as string[]).map((id, i) => `${id}\t${String(counts[i])}`).join("\n");
    const b = (asked["b"] as string[]).join("\n");
    expect(joinBody(readJoinList(text), readJoinList(b), NO_JOIN_SETTINGS)).toEqual({
      ...asked,
      counts_b: null,
      from_release_a: "infer",
      from_release_b: "infer",
      to_release: null,
      to_database: null,
    });
  });
});
