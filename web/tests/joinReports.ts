// The joins recorded from the api (scripts/fixtures/record_join.py), for the tests of the page of two lists.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { JoinResponse, VocabularyResponse } from "../src/api/types";
import { joinPairs, type JoinPairs } from "../src/lib/join/pairs";
import { readVocabulary } from "../src/lib/vocabulary";

/** IDTrack's report of a join. */
export type JoinReport = JoinResponse["join"];

const ROOT = join(import.meta.dirname, "fixtures");
const read = (organism: string, name: string): unknown =>
  JSON.parse(readFileSync(join(ROOT, organism, "join", name), "utf8"));
const answer = (organism: string, name: string) => read(organism, `${name}.json`) as JoinResponse;

export const vocabulary = readVocabulary(read("sus_scrofa", "vocabulary.json") as VocabularyResponse);

const ANSWERS = {
  /** Names of two releases, twenty genes. */
  names: answer("homo_sapiens", "names"),
  /** Names and IDs with ties, several rows of one gene, rows without an answer, and counts. */
  mixed: answer("homo_sapiens", "mixed"),
  /** IDs in one list, names in the other: nothing equal to join by. */
  ids_and_names: answer("homo_sapiens", "ids_and_names"),
  nothing_shared: answer("homo_sapiens", "nothing_shared"),
  /** Lists of gene IDs, one with counts; the same dated from themselves; and into another database. */
  ids: answer("sus_scrofa", "join_json"),
  dated: answer("sus_scrofa", "join_dated"),
  settings: answer("sus_scrofa", "join_settings"),
};
export type Recorded = keyof typeof ANSWERS;
export const RECORDED = Object.keys(ANSWERS) as Recorded[];

export const REPORTS = Object.fromEntries(RECORDED.map((name) => [name, ANSWERS[name].join])) as Record<
  Recorded,
  JoinReport
>;

/** The pairs of a recorded join, with what each identifier is to its gene; or of a report made from it. */
export const pairsOf = (name: Recorded, report = REPORTS[name]): JoinPairs =>
  joinPairs(report, ANSWERS[name].each_identifier);

/** The request a recorded answer was asked with. */
export const askedOf = (organism: string, name: string) =>
  (read(organism, "index.json") as { name: string; body: Record<string, unknown> }[]).find((e) => e.name === name)
    ?.body ?? {};

/** A report as it is where each list holds its rows so many times over. */
export function repeated(report: JoinReport, times: Record<"a" | "b", number>): JoinReport {
  const table = (["a", "b"] as const).flatMap((side) => {
    const rows = report.table.filter((row) => row.side === side);
    return Array.from({ length: times[side] }, (_, k) =>
      rows.map((row) => ({ ...row, position: row.position + k * rows.length })),
    ).flat();
  });
  return { ...report, table };
}

/** A report of two lists that name one gene by so many identifiers each, as a gene's transcripts do. */
export function oneGene(report: JoinReport, each: number): JoinReport {
  const table = (["a", "b"] as const).flatMap((side) => {
    const row = report.table.find((r) => r.side === side && r.history === "kept" && r.gene);
    if (!row) throw new Error("no row with a gene");
    return Array.from({ length: each }, (_, position) => ({
      ...row,
      position,
      query: `${side}-${String(position)}`,
      gene: "ENSG_ONE.1",
      exact_id: "",
      exact_symbol: "",
    }));
  });
  return { ...report, table };
}

/** A report so many times over, each time of other genes under other names. */
export function distinctCopies(report: JoinReport, times: number): JoinReport {
  const lists = { a: 0, b: 0 };
  for (const row of report.table) lists[row.side === "a" ? "a" : "b"] += 1;
  const table = Array.from({ length: times }, (_, k) => {
    const of = (text: string) =>
      text
        ? text
            .split(";")
            .map((t) => `${t}_${String(k)}`)
            .join(";")
        : "";
    return report.table.map((row) => ({
      ...row,
      position: row.position + k * lists[row.side === "a" ? "a" : "b"],
      query: of(row.query),
      gene: of(row.gene),
      exact_id: of(row.exact_id),
      exact_symbol: of(row.exact_symbol),
    }));
  }).flat();
  return { ...report, table };
}
