// The files of a join: how each is named, and the pairs with the record of what made them.
import type { VersionResponse } from "../../api/types";
import { rangeArgument } from "../list/date";
import { baseOf } from "../list/cells";
import type { ReadAt } from "./methods";
import type { SheetRows } from "../list/workbookWrite";
import { joinedSheet, joinedTsv, pairsTsv } from "./merge";
import type { OwnList } from "./own";
import { SIDES, type JoinPairs, type Side } from "./pairs";
import { apartWords } from "./words";

/** A list by its file's name, or by its length where it was pasted. */
const listName = ({ name, cells }: OwnList) => (name === null ? `${String(cells.length)}_pasted` : baseOf(name));

/** The name of a file of a join: the two lists, the release both are converted to, and what the file holds. Two joins of
 *  one day are then two files, and the lines of R and Python read the right one. */
export const joinFileName = (
  own: Record<Side, OwnList>,
  to: number,
  what: "join.json" | "join.tsv" | "join.html" | "pairs.tsv" | "joined.tsv" | "joined.xlsx",
) => `idtrack_${listName(own.a)}_with_${listName(own.b)}_ensembl${String(to)}_${what}`;

/** What a join was asked and what answered. */
export interface JoinMade {
  organism: string;
  read: Record<Side, ReadAt>;
  to: number;
  database: string | null;
  version: VersionResponse | null;
  site: string;
  digest: string | null | undefined;
  /** The identifiers whose gene on the reference sequence could not be asked, so that a pair can be missing. */
  unpaired: number;
  /** When it was answered (ISO 8601). */
  at: string;
}

function recordLines(made: JoinMade, own: Record<Side, OwnList>, { genes, pairs, apart }: JoinPairs): string[] {
  const { organism, read, to, database, version, site, digest, unpaired, at } = made;
  const met = pairs.filter((p) => p.meeting === "both" || p.meeting === "history");
  const said: [string, string | number | null | undefined][] = [
    ["site", site],
    ["organism", organism],
    ...SIDES.flatMap((side): [string, string | number | null][] => {
      const { range, dated } = read[side];
      return [
        [`list_${side}`, own[side].name ?? "pasted"],
        [`identifiers_${side}`, own[side].cells.length],
        [`set_apart_${side}`, apartWords(apart[side]) || null],
        [
          `from_release_${side}`,
          range
            ? `${String(rangeArgument(range))}${dated ? ", found from the list" : ""}`
            : "each where the data has it",
        ],
      ];
    }),
    ["to_release", to],
    ["to_database", database ?? "ensembl_gene"],
    ["genes_in_both", genes.both],
    ["pairs", met.length],
    ["pairs_by_history_alone", met.filter((p) => p.meeting === "history").length],
    ["identifiers_not_paired_by_the_reference_sequence", unpaired || null],
    ["idtrack_version", version?.idtrack_version],
    ["idtrack_commit", version?.idtrack_commit],
    ["data content_digest", digest],
    ["answered_at", at],
  ];
  return [
    "Two lists of gene identifiers joined by gene in the web app of IDTrack.",
    ...said.flatMap(([key, value]) => (value === null || value === undefined ? [] : [`${key}: ${String(value)}`])),
  ];
}

export interface PairsFile {
  name: string;
  text: string;
  /** The lines that stand over its titles. */
  skip: number;
}

/** A table of a join as a file, begun by its record as lines of `#`; the first says how many lines to skip. */
export function recorded(name: string, record: readonly string[], table: string): PairsFile {
  const skip = record.length + 1;
  const call = JSON.stringify(name);
  const lines = [
    `To read this table: read.delim(${call}, skip = ${String(skip)}) in R, pandas.read_csv(${call}, sep="\\t", skiprows=${String(skip)}) in Python.`,
    ...record,
  ];
  return { name, skip, text: `${lines.map((l) => `# ${l.replace(/[\r\n]+/g, " ")}\n`).join("")}${table}` };
}

export const pairsFile = (joined: JoinPairs, own: Record<Side, OwnList>, made: JoinMade): PairsFile =>
  recorded(joinFileName(own, made.to, "pairs.tsv"), recordLines(made, own, joined), pairsTsv(joined, own));

/** Both tables joined, with every column of each. */
export const joinedFile = (joined: JoinPairs, own: Record<Side, OwnList>, made: JoinMade): PairsFile =>
  recorded(joinFileName(own, made.to, "joined.tsv"), recordLines(made, own, joined), joinedTsv(joined, own));

/** The sheets of the workbook: both tables joined, and the record. */
export const joinedSheets = (joined: JoinPairs, own: Record<Side, OwnList>, made: JoinMade): SheetRows[] => [
  { name: "Joined", ...joinedSheet(joined, own) },
  { name: "Record", widths: [120], plain: true, rows: recordLines(made, own, joined).map((line) => [line]) },
];
