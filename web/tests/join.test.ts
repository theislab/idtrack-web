// The join of two lists as the batch page's second view reads it (lib/join.ts), on answers of the api recorded from
// the cut graph (scripts/fixtures/record_join.py, curated_join.json): each list read from its text with its column of
// counts, the request sent, the view in the address, and the report's classes, ways of joining and rows, each code by
// its title in the api's vocabulary.
import { readFileSync } from "node:fs";
import { join as joinPath } from "node:path";
import { describe, expect, it } from "vitest";
import type { JoinResponse, VocabularyResponse } from "../src/api/types";
import {
  classLines,
  countsWords,
  countText,
  filterJoinRows,
  joinBody,
  joinFileName,
  joinFrom,
  joinPieces,
  joinRows,
  listReading,
  listsViewOf,
  methodLines,
  NO_JOIN_SETTINGS,
  notJoinFrom,
  outcomeCodes,
  overJoinBound,
  readJoinList,
  reportClassMeaning,
  reportClassTitle,
} from "../src/lib/join";
import { groupedInteger } from "../src/lib/numbers";
import { NO_DATES } from "../src/lib/releaseDates";
import { readVocabulary } from "../src/lib/vocabulary";

const FIXTURES = joinPath(import.meta.dirname, "fixtures", "sus_scrofa", "join");
const read = (name: string): unknown => JSON.parse(readFileSync(joinPath(FIXTURES, name), "utf8"));
const vocabulary = readVocabulary(read("vocabulary.json") as VocabularyResponse);
const joined = read("join_json.json") as JoinResponse;
const settled = read("join_settings.json") as JoinResponse;
const index = read("index.json") as { name: string; body: Record<string, unknown> }[];
const asked = index.find((entry) => entry.name === "join_json")?.body ?? {};

describe("each list read from its text", () => {
  it("reads one identifier per line, without counts", () => {
    const list = readJoinList("TP53\nBRCA1\n\nMYC\n");
    expect(list.identifiers).toEqual(["TP53", "BRCA1", "MYC"]);
    expect(list.counts).toBeNull();
    expect(countsWords(list)).toBeNull();
  });

  it("reads the first other column whose every line holds a number as the counts, a header named", () => {
    const list = readJoinList("gene\tname\tumi\nTP53\tp53\t120\nBRCA1\tbrca\t3.5e1\nMYC\tmyc\t-2\n");
    expect(list.identifiers).toEqual(["TP53", "BRCA1", "MYC"]);
    expect(list.counts).toEqual([120, 35, -2]);
    expect(list.countsColumn).toBe(2);
    expect(countsWords(list)).toBe("Counts: column 3 (umi).");
  });

  it("reads no counts where a line of the column holds no number", () => {
    const list = readJoinList("TP53,120\nBRCA1,many\n");
    expect(list.identifiers).toEqual(["TP53", "BRCA1"]);
    expect(list.counts).toBeNull();
    expect(readJoinList("TP53,1,000\nBRCA1,2,000\n").counts).toEqual([1, 2]);
  });
});

describe("the request", () => {
  it("says a list over the server's bound of a join, with IDTrack's own command for larger lists", () => {
    expect(overJoinBound("b", 1500, 100, "homo_sapiens", 116)).toBe(
      `List B has ${groupedInteger(1500)} identifiers; this server joins at most 100 per list. Larger lists are joined ` +
        "with IDTrack itself: idtrack join homo_sapiens a.txt b.txt --to-release 116",
    );
  });

  it("takes infer, a release, a range and an empty field, as the api takes them", () => {
    expect(joinFrom("infer")).toBe("infer");
    expect(joinFrom(" 67 ")).toBe(67);
    expect(joinFrom("74 – 75")).toBe("74-75");
    expect(joinFrom("")).toBeNull();
    expect(["infer", "67", "74-75", ""].map(notJoinFrom)).toEqual([false, false, false, false]);
    expect(notJoinFrom("latest")).toBe(true);
  });

  it("sends both lists with their counts, each list's reading and the one target", () => {
    const a = readJoinList("ENSSSCG00000000058\t10\nENSSSCG00000001462\t20\n");
    const b = readJoinList("ENSSSCG00000000058\n");
    const body = joinBody(a, b, { fromA: "infer", fromB: "", toRelease: "100", toDatabase: "HGNC Symbol" });
    expect(body).toEqual({
      a: ["ENSSSCG00000000058", "ENSSSCG00000001462"],
      b: ["ENSSSCG00000000058"],
      counts_a: [10, 20],
      counts_b: null,
      from_release_a: "infer",
      from_release_b: null,
      to_release: 100,
      to_database: "HGNC Symbol",
    });
    expect(joinBody(a, b, NO_JOIN_SETTINGS)).toMatchObject({ to_release: null, to_database: null });
  });

  it("is the request the recorded answer was asked with, for the lists as a person pastes them", () => {
    const a = asked["a"] as string[];
    const counts = asked["counts_a"] as number[];
    const text = a.map((id, i) => `${id}\t${String(counts[i])}`).join("\n");
    const body = joinBody(readJoinList(text), readJoinList((asked["b"] as string[]).join("\n")), NO_JOIN_SETTINGS);
    expect(body).toEqual({
      ...asked,
      counts_b: null,
      from_release_a: "infer",
      from_release_b: "infer",
      to_release: null,
      to_database: null,
    });
  });
});

describe("the view and the setting's line", () => {
  it("is two lists where the address says lists=two, else one", () => {
    expect(listsViewOf(new URLSearchParams("lists=two&organism=sus_scrofa"))).toBe("two");
    expect(listsViewOf(new URLSearchParams("view=none"))).toBe("one");
    expect(listsViewOf(new URLSearchParams("lists=one"))).toBe("one");
  });

  it("says the target, then a list's reading only where it is not IDTrack's default", () => {
    const graph = { snapshot: 116, releases: [56, 60, 100, 116], dates: NO_DATES };
    const words = (s: typeof NO_JOIN_SETTINGS) =>
      joinPieces(s, graph).map((piece) => piece.map((part) => part.text).join(""));
    expect(words(NO_JOIN_SETTINGS)).toEqual(["to release 116", "Ensembl gene"]);
    expect(words({ fromA: "56-60", fromB: "", toRelease: "100", toDatabase: "HGNC Symbol" })).toEqual([
      "to release 100",
      "HGNC Symbol",
      "A from 56–60",
      "B where each holds",
    ]);
    expect(words({ ...NO_JOIN_SETTINGS, fromB: "300" })).toContain("B from 300, not a release");
  });
});

describe("the report read from the api's answer", () => {
  const report = joined.join;
  it("titles every class and way of joining by the vocabulary", () => {
    for (const code of Object.keys(report.summary.classes["a"] ?? {})) {
      expect(vocabulary.reportClasses.get("join")?.has(code), code).toBe(true);
      expect(reportClassTitle(vocabulary, code)).not.toBe("");
      expect(reportClassMeaning(vocabulary, code)).toBeTruthy();
    }
    expect(reportClassTitle(vocabulary, "merged_in_list")).toBe(
      vocabulary.reportClasses.get("join")?.get("merged_in_list")?.title,
    );
    for (const line of methodLines(report.summary, vocabulary))
      expect(line.title).toBe(vocabulary.joinMethods.get(line.code)?.title);
    expect(outcomeCodes(methodLines(report.summary, vocabulary), vocabulary)).toEqual([
      ...vocabulary.methodOutcomes.keys(),
    ]);
  });

  it("gives the classes either list holds, in IDTrack's order, with features and counts per list", () => {
    const lines = classLines(report.summary, vocabulary);
    const order = Object.keys(report.summary.classes["a"] ?? {});
    expect(lines.map((l) => l.code)).toEqual(order.filter((code) => lines.some((l) => l.code === code)));
    expect(lines.length).toBeGreaterThanOrEqual(4);
    expect(classLines(report.summary, vocabulary, true)).toHaveLength(order.length);
    const merged = lines.find((l) => l.code === "merged_in_list");
    expect(merged?.features.a).toBe(2);
    expect(merged?.counts).toEqual({ a: 130, b: null });
    const features = (side: "a" | "b") => lines.reduce((n, l) => n + l.features[side], 0);
    expect(features("a")).toBe(report.summary.sides["a"]?.features);
    expect(features("b")).toBe(report.summary.sides["b"]?.features);
  });

  it("says a way that does not apply to a list (lists of gene ids: no symbols to join by)", () => {
    const bySymbol = methodLines(report.summary, vocabulary).find((l) => l.code === "by_symbol");
    expect(bySymbol?.sides).toEqual({ a: null, b: null });
  });

  it("gives one row per feature in the report's order, each with its answer, partners and where it was read", () => {
    const rows = joinRows(report);
    expect(rows).toHaveLength(report.table.length);
    expect(rows.map((r) => r.side)).toEqual(report.table.map((r) => r.side));
    expect(new Set(rows.map((r) => r.key)).size).toBe(rows.length);
    const first = rows[0];
    expect(first?.query).toBe(report.table[0]?.query);
    expect(first?.counts).toBe(10);
    expect(rows.filter((r) => r.side === "b").every((r) => r.counts === null)).toBe(true);
    expect(rows.some((r) => r.partner.length > 0)).toBe(true);
    rows.forEach((row, i) => {
      const own = report.table[i]?.read_at ?? "";
      expect(row.readAt).toBe(own === "" ? report.summary.sides[row.side]?.read_at : own);
    });
    const kept = filterJoinRows(rows, { reportClass: "kept", side: null });
    expect(kept.every((r) => r.reportClass === "kept")).toBe(true);
    expect(filterJoinRows(rows, { reportClass: null, side: "b" })).toHaveLength(
      report.summary.sides["b"]?.features ?? 0,
    );
  });

  it("says each list's reading: dated by its identifiers, or the release or range asked, or each where it holds", () => {
    const a = listReading(report.summary, "a");
    expect(a?.dated).toBe(true);
    expect(a?.readAt).toBeTruthy();
    expect(a?.dating).toBeTruthy();
    const asked = settled.join.summary;
    expect(listReading(asked, "a")).toMatchObject({ readAt: "56–60", dated: false });
    expect(listReading(asked, "b")).toMatchObject({ readAt: null, dated: false });
  });

  it("names its files as the api names them, and writes counts as IDTrack does", () => {
    const digest = (report.provenance.graph_digest ?? "").slice(0, 12);
    expect(joinFileName("sus_scrofa", report, "tsv")).toBe(`idtrack_sus_scrofa_116_${digest}_join.tsv`);
    const tsv = index.find((entry) => entry.name === "join_tsv") as { content_type: string } | undefined;
    expect(tsv?.content_type).toBe("text/tab-separated-values; charset=utf-8");
    expect(countText(1234)).toBe(groupedInteger(1234));
    expect(countText(2.5)).toBe("2.5");
  });
});
