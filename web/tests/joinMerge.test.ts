// The pairs of a join as the file that merges the two tables the lists came from (lib/join/merge.ts): each pair by the
// cells and the lines of those tables, and the lines of R and Python copied with it, run where the language is here.
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { joinedFile, joinedSheets, joinFileName, pairsFile, type JoinMade } from "../src/lib/join/files";
import {
  hasColumns,
  joinedRows,
  joinedSheet,
  joinedTsv,
  mergeCode,
  PAIR_COLUMNS,
  pairsTsv,
} from "../src/lib/join/merge";
import { ownOf, type OwnList } from "../src/lib/join/own";
import type { Side } from "../src/lib/join/pairs";
import { setApartWords } from "../src/lib/join/words";
import { readList } from "../src/lib/list/read";
import { pairsOf, REPORTS } from "./joinReports";

const names = pairsOf("names");
/** The example's two lists, as tables a person has: a title, a value, blank rows, rows without a name, space around a
 *  cell. List B names its column in words. */
const queries = (side: Side) => REPORTS.names.table.filter((row) => row.side === side).map((row) => row.query);
const A = ["gene,symbol,n", ",,", ...queries("a").map((id, i) => ` ${id} ,x,${String(i)}`), ",,", ",x,99", ""].join(
  "\n",
);
const B = ["Gene name\tn", ...queries("b").map((id, i) => `${id}\t${String(i)}`), "\t98", ""].join("\n");
const own: Record<Side, OwnList> = {
  a: ownOf(readList(A, { column: 0 }), "Old list.csv"),
  b: ownOf(readList(B)),
};
const MADE: JoinMade = {
  organism: "homo_sapiens",
  read: { a: { range: { first: 74, last: 75 }, dated: true }, b: { range: null, dated: false } },
  to: 116,
  database: null,
  version: null,
  site: "https://example.org",
  unpaired: 0,
  digest: "abc",
  at: "2026-12-24T08:00:00Z",
};

const table = (text: string) =>
  text
    .trimEnd()
    .split("\n")
    .map((line) => line.split("\t"));

describe("the pairs saved", () => {
  it("name each identifier's line in its own table, its header and its blank rows counted", () => {
    const [header, ...rows] = table(pairsTsv(names, own));
    expect(header).toEqual([...PAIR_COLUMNS]);
    // Two rows stand over the first name of list A, and one over that of list B.
    expect(rows.find((r) => r[2] === "LSMD1")?.slice(2, 6)).toEqual([
      "LSMD1",
      "NAA38",
      String(queries("a").indexOf("LSMD1") + 3),
      String(queries("b").indexOf("NAA38") + 2),
    ]);
    for (const [side, text] of [
      ["a", A],
      ["b", B],
    ] as const)
      for (const row of rows) {
        const [cell, line] = side === "a" ? [row[2], row[4]] : [row[3], row[5]];
        expect(text.split("\n")[Number(line) - 1]?.split(/[,\t]/)[0]?.trim()).toBe(cell);
      }
  });

  it("hold the cell as its table has it, where the identifier is a part of it or stands in two ways", () => {
    const [one, ...rest] = queries("a");
    const wrapped = readList(
      ["gene\tn", `${one ?? ""}|7\t1`, `${one ?? ""}|8\t2`, ...rest.map((id) => `${id}|1\t3`)].join("\n"),
    );
    expect(wrapped.wrapping).toBe("number");
    const twice = pairsOf("names", {
      ...REPORTS.names,
      table: REPORTS.names.table.flatMap((row) =>
        row.side === "b"
          ? [row]
          : row.position === 0
            ? [row, { ...row, position: 1 }]
            : [{ ...row, position: row.position + 1 }],
      ),
    });
    const rows = table(pairsTsv(twice, { ...own, a: ownOf(wrapped) })).slice(1);
    expect(rows.filter((r) => r[2]?.startsWith(`${one ?? ""}|`)).map((r) => [r[2], r[4]])).toEqual([
      [`${one ?? ""}|7`, "2"],
      [`${one ?? ""}|8`, "3"],
    ]);
  });
});

describe("both tables joined", () => {
  const rows = joinedSheet(names, own).rows;
  const [titles = [], ...lines] = rows;
  const at = (title: string) => titles.indexOf(title);

  it("have every other column of each, beside the pairs, numbers as numbers", () => {
    expect(titles).toEqual([...PAIR_COLUMNS, "a_symbol", "a_n", "b_n"]);
    const met = lines.filter((line) => line[at("found_by")] !== "");
    expect(met.map((line) => [line[at("a_n")], line[at("b_n")]])).toEqual(
      names.pairs.filter((p) => p.meeting === "both" || p.meeting === "history").map((p) => [p.a.rows[0], p.b.rows[0]]),
    );
    expect(joinedRows(names, own)).toBe(lines.length);
    const text = joinedFile(names, own, MADE);
    expect(text.name).toMatch(/_joined\.tsv$/);
    expect(text.text.split("\n")[text.skip]).toBe(titles.join("\t"));
    expect(joinedTsv(names, own).trimEnd().split("\n")).toHaveLength(rows.length);
    expect(joinedSheets(names, own, MADE).map(({ name, plain }) => [name, plain])).toEqual([
      ["Joined", undefined],
      ["Record", true],
    ]);
    expect(hasColumns(own)).toBe(true);
    expect(hasColumns({ a: ownOf(readList("TP53")), b: ownOf(readList("TP53")) })).toBe(false);
  });

  it("have a row for each row of the one with each of the other where a list repeats an identifier", () => {
    const twice = pairsOf("names", {
      ...REPORTS.names,
      table: REPORTS.names.table.flatMap((row) =>
        row.side === "a" && row.position === 0
          ? [row, { ...row, position: 20 }]
          : row.side === "b" && row.position === 0
            ? [row, { ...row, position: 20 }, { ...row, position: 21 }]
            : [row],
      ),
    });
    const plain = (cells: string[]): OwnList => ({
      ...own.a,
      columns: [{ index: 1, header: "line", title: "line", cells }],
      lines: [],
      cells: [],
    });
    const both = { a: plain([]), b: plain([]) };
    expect(joinedRows(twice, both) - joinedRows(names, both)).toBe(5);
    // A title that would stand twice is counted.
    expect(joinedSheet(twice, both).rows[0]?.slice(-2)).toEqual(["a_line_2", "b_line_2"]);
  });

  it("keep what stands for no gene apart, whatever the other list holds", () => {
    const row = REPORTS.names.table[0];
    if (!row) throw new Error("no row");
    const marked = (side: Side, query: string, position: number) => ({
      ...row,
      side,
      query,
      position,
      exact_symbol: query,
    });
    const with_ = pairsOf("names", {
      ...REPORTS.names,
      table: [
        ...REPORTS.names.table,
        marked("a", "CON__P02769", 20),
        marked("a", "ERCC-00002", 21),
        marked("b", "CON__P02769", 20),
      ],
    });
    expect(with_.genes).toEqual(names.genes);
    expect(with_.pairs).toHaveLength(names.pairs.length);
    expect(setApartWords(with_)).toBe(
      "Set apart, because they are no genes: 1 contaminant, 1 spike-in of list A and 1 contaminant of list B.",
    );
    expect(setApartWords(names)).toBeNull();
    const checks = table(pairsTsv(with_, own)).filter((r) => r[7]?.endsWith("no gene"));
    expect(checks.map((r) => [r[0], `${r[2] ?? ""}${r[3] ?? ""}`, r[7]])).toEqual([
      ["", "CON__P02769", "contaminant, no gene"],
      ["", "ERCC-00002", "spike-in, no gene"],
      ["", "CON__P02769", "contaminant, no gene"],
    ]);
    expect(pairsFile(with_, own, MADE).text).toContain("# set_apart_a: 1 contaminant, 1 spike-in");
  });
});

describe("the file of the pairs", () => {
  const file = pairsFile(names, own, MADE);

  it("is named by its two lists, so that no join takes the place of another", () => {
    expect(file.name).toBe(`idtrack_Old_list_with_${String(queries("b").length)}_pasted_ensembl116_pairs.tsv`);
    expect(joinFileName({ a: own.b, b: own.a }, 116, "join.json")).toMatch(
      /_pasted_with_Old_list_ensembl116_join\.json$/,
    );
  });

  it("begins with its record, which its first line says how to skip", () => {
    const lines = file.text.split("\n");
    expect(lines[0]).toBe(
      `# To read this table: read.delim("${file.name}", skip = ${String(file.skip)}) in R, pandas.read_csv("${file.name}", sep="\\t", skiprows=${String(file.skip)}) in Python.`,
    );
    expect(lines.slice(0, file.skip).every((line) => line.startsWith("# "))).toBe(true);
    expect(lines.slice(file.skip).join("\n")).toBe(pairsTsv(names, own));
    expect(lines).toContain("# list_a: Old list.csv");
    expect(lines).toContain("# from_release_a: 74-75, found from the list");
    expect(lines).toContain("# from_release_b: each where the data has it");
    expect(lines).toContain(`# genes_in_both: ${String(names.genes.both)}`);
  });
});

const PYTHON = process.env["IDTRACK_WEB_TEST_PYTHON"] ?? "python3";
const RSCRIPT = process.env["IDTRACK_WEB_TEST_RSCRIPT"] ?? "Rscript";
const has = (command: string, ...args: string[]) => spawnSync(command, args, { stdio: "ignore" }).status === 0;

describe("the lines for R and Python", () => {
  const folder = mkdtempSync(join(tmpdir(), "merge-"));
  afterAll(() => {
    rmSync(folder, { recursive: true, force: true });
  });
  const run = (command: string, file: string, code: string) => {
    writeFileSync(join(folder, file), code);
    const { status, stdout, stderr } = spawnSync(command, [file], { cwd: folder, encoding: "utf8" });
    expect(status, stderr).toBe(0);
    return stdout.trim().split("\n");
  };
  /** A pair's two values, as the two tables have them. */
  const expected = names.pairs
    .filter((p) => p.meeting === "both" || p.meeting === "history")
    .map((p) => `${String(p.a.rows[0])} ${String(p.b.rows[0])}`)
    .sort();
  const pairs = pairsFile(names, own, MADE);
  for (const [name, text] of [
    ["a.csv", A],
    ["b.tsv", B],
    [pairs.name, pairs.text],
  ] as const)
    writeFileSync(join(folder, name), text);
  const { r, python } = mergeCode(pairs, own);

  it("name the columns as the two tables do, and say what only their reader can see to", () => {
    expect(r).toContain('A[["gene"]] <- trimws(A[["gene"]])');
    expect(r).toContain('# Read B with check.names = FALSE, or R changes the title "Gene name".');
    expect(python).toContain('B["Gene name"] = B["Gene name"].astype(str).str.strip()');
    const untitled = mergeCode(pairs, { ...own, a: ownOf(readList("TP53\nMYC")) });
    for (const code of [untitled.r, untitled.python])
      expect(code).toContain(
        '# List A has no title over its identifiers: write the name of that column of A for "gene".',
      );
    for (const code of [r, python]) expect(code).not.toContain("no title");
  });

  it.runIf(has(PYTHON, "-c", "import pandas"))(
    "merge the two tables in Python, a row a pair and none for an empty cell",
    () => {
      const code = `import pandas as pd\nA = pd.read_csv("a.csv")\nB = pd.read_csv("b.tsv", sep="\\t")\n${python}\nfor a, b in zip(joined["n_A"], joined["n_B"]):\n    print(int(a), int(b))\n`;
      expect(run(PYTHON, "merge.py", code).sort()).toEqual(expected);
    },
    90_000,
  );

  it.runIf(has(RSCRIPT, "-e", "1"))(
    "merge the two tables in R, a row a pair and none for an empty cell",
    () => {
      const code = `A <- read.csv("a.csv")\nB <- read.delim("b.tsv", check.names = FALSE)\n${r}\ncat(paste(joined$n_A, joined$n_B), sep = "\\n")\n`;
      expect(run(RSCRIPT, "merge.R", code).sort()).toEqual(expected);
    },
    90_000,
  );
});
