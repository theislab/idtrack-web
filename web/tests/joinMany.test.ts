// More than two lists joined by gene (lib/join/many.ts): two lists have the same genes there as in the join of two, by
// history and by equal names, on every recorded join and on made lists of ties, copies and repeats; and what a table of
// three lists says of a gene, a tie and a name without a gene.
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { firstTaken } from "../src/lib/join/columns";
import { byList, comparedOf, joinMany, symbolsLeft, type ManyList } from "../src/lib/join/many";
import { identifiersFile, manyCode, manyFile, manySheets, type ManyMade } from "../src/lib/join/manyFiles";
import { manyHead, manyLoses, manyMethodsText, manyQuiet, partsOf } from "../src/lib/join/manyWords";
import { ownOf, type OwnList } from "../src/lib/join/own";
import { joinPairs, type JoinRows, type PairRow, type Side } from "../src/lib/join/pairs";
import { readList } from "../src/lib/list/read";
import { NO_DATES } from "../src/lib/releaseDates";
import { RECORDED, REPORTS } from "./joinReports";

const OWN: OwnList = { name: null, title: null, lines: [], cells: [], columns: [], decimals: "." };
const listOf = (rows: readonly PairRow[], own: Partial<OwnList> = {}): ManyList => ({
  rows,
  own: { ...OWN, cells: rows.map((r) => r.query), ...own },
});
const both = (table: readonly PairRow[]) =>
  (["a", "b"] as const).map((side) => listOf(table.filter((r) => r.side === side)));

/** A row of a list that leads to these genes. */
const row = (side: Side, position: number, query: string, genes: string[], symbol = "", notes = ""): PairRow => ({
  side,
  position,
  query,
  gene: genes.join(";"),
  symbol,
  target: genes.join(";"),
  status: genes.length > 1 ? "tie" : genes.length ? "converted" : "not_found",
  route: "",
  read_at: "",
  report_class: "",
  notes,
  exact_id: "",
  exact_symbol: query,
});
const reportOf = (table: PairRow[]): JoinRows => ({
  summary: { to_release: 116, to_database: null, sides: {}, methods: { by_symbol: { a: {} } } },
  table,
});

describe("two lists", () => {
  it.each(RECORDED)("have the genes that the join of two finds: %s", (name) => {
    const report = REPORTS[name];
    const { genes, exact } = joinPairs(report, null);
    const many = joinMany(both(report.table));
    expect([many.genes.all, many.genes.tied]).toEqual([genes.both, genes.tied]);
    if (many.exact !== null && many.exact === exact) expect(many.genes.shared - many.genes.missed).toBe(genes.exact);
  });

  it("have them with ties, copies and repeated names of every kind", () => {
    let seed = 7;
    const pick = (n: number) => {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      return Math.floor((seed / 2147483648) * n);
    };
    const references = new Map([
      ["g8", "g0"],
      ["g9", "g0"],
      ["g10", "g1"],
    ]);
    let ties = 0;
    for (let round = 0; round < 400; round++) {
      const genesOf = new Map<string, string[]>();
      const table = (["a", "b"] as const).flatMap((side) =>
        Array.from({ length: 2 + pick(9) }, (_, i) => {
          const query = `N${String(pick(12))}`;
          // A name has one answer in a list.
          const genes = genesOf.get(side + query) ?? [
            ...new Set(Array.from({ length: [0, 1, 1, 1, 2, 3][pick(6)] ?? 1 }, () => `g${String(pick(11))}`)),
          ];
          genesOf.set(side + query, genes);
          return row(side, i, query, genes);
        }),
      );
      const { genes } = joinPairs(reportOf(table), null, references);
      const many = joinMany(both(table), references);
      ties += genes.tied;
      expect([many.genes.all, many.genes.tied, many.genes.shared - many.genes.missed], JSON.stringify(table)).toEqual([
        genes.both,
        genes.tied,
        genes.exact,
      ]);
    }
    expect(ties).toBeGreaterThan(50);
  });
});

describe("three lists", () => {
  const lists = [
    listOf([
      row("a", 0, "TRAPPC2P1", ["g1"], "TRAPPC2B"),
      row("a", 1, "MYC", ["g2"], "MYC"),
      row("a", 2, "Y_RNA", ["g7", "g6"], ";"),
      row("a", 3, "GONE", []),
      row("a", 4, "CON__P02769", []),
    ]),
    listOf([
      row("b", 0, "MYC", ["g2"], "MYC"),
      row("b", 1, "TRAPPC2B", ["g1"], "TRAPPC2B"),
      row("b", 2, "Y_RNA", ["g6", "g7"], ";"),
      row("b", 3, "P53", ["g5"], "TP53"),
    ]),
    listOf([
      row("a", 0, "GONE", []),
      row("a", 1, "MYC", ["g2", "g3"], "MYC;MYCL"),
      row("a", 2, "TRAPPC2B", ["g1"], "TRAPPC2B"),
      row("a", 3, "TP53", ["g5"], "TP53"),
    ]),
  ];
  const joined = joinMany(lists);

  it("have a row for each gene, by how many lists hold it, with ties and lost names apart", () => {
    expect(
      joined.rows.map(({ kind, symbol, lists: n, by }) => [
        kind,
        symbol,
        n,
        by.map((m) => m.map((x) => x.query).join()),
      ]),
    ).toEqual([
      ["gene", "TRAPPC2B", 3, ["TRAPPC2P1", "TRAPPC2B", "TRAPPC2B"]],
      ["gene", "MYC", 3, ["MYC", "MYC", "MYC"]],
      ["gene", "TP53", 2, ["", "P53", "TP53"]],
      ["tie", ";", 2, ["Y_RNA", "Y_RNA", ""]],
      ["lost", "", 2, ["GONE", "", "GONE"]],
    ]);
    expect(joined.genes).toEqual({ all: 2, tied: 1, shared: 3, compared: 3, missed: 2 });
    expect(joined.led).toEqual([
      { one: 2, several: 1, none: 1 },
      { one: 3, several: 1, none: 0 },
      { one: 2, several: 1, none: 1 },
    ]);
    expect(joined.apart).toEqual([["CON__P02769"], [], []]);
  });

  it("stand in the order of one list where that is asked, those it lacks last", () => {
    expect(byList(joined.rows, 2).map((r) => r.by[2]?.[0]?.query ?? r.symbol)).toEqual([
      "GONE",
      "MYC",
      "TRAPPC2B",
      "TP53",
      ";",
    ]);
  });

  it("compare names with names alone, from the column beside where a list is read by its IDs", () => {
    const id = (n: number) => `ENSG0000000000${String(n)}`;
    const ids = [1, 2, 3].map((n, i) => row("a", i, id(n), [`g${String(n)}`]));
    const names = ["TRAPPC2B", "MYC", "KRAS"];
    const beside = listOf(ids, { columns: [{ index: 1, header: "name", title: "name", cells: names }] });
    expect(comparedOf([...lists, beside])).toMatchObject({ exact: "name", cells: { 3: names } });
    expect(comparedOf([...lists, listOf(ids)])).toMatchObject({ exact: "name", cells: { 3: null } });
    expect(comparedOf([...lists.slice(0, 1), listOf(ids)]).exact).toBeNull();
    expect(comparedOf([listOf(ids), listOf(ids)]).exact).toBe("id");
    // MYCL, of the tie of MYC, is a gene that this list holds alone, as KRAS.
    expect(joinMany([...lists, beside]).genes).toEqual({ all: 2, tied: 1, shared: 4, compared: 4, missed: 3 });
  });

  it("have nothing to compare in numbers and probe sets, and take the names beside them where a table has some", () => {
    const [first, second] = lists;
    if (!first || !second) throw new Error("no lists");
    const probes = ["1007_s_at", "1053_at", "117_at"].map((id, i) => row("a", i, id, [["g1", "g2", "g5"][i] ?? ""]));
    const mute = joinMany([first, second, listOf(probes)]);
    expect([mute.exact, mute.mute]).toEqual(["name", [2]]);
    expect(manyLoses(mute)).toBe(
      "A join by name would miss 1 of the 2 that lists with names share in a list that has it. List C has no gene names, so it leaves that one out.",
    );
    const numbers = ["11", "12", "13"].map((id, i) =>
      row("a", i, id, [`g${String(i + 1)}`], ["TRAPPC2B", "MYC", "X"][i]),
    );
    const column = (index: number, title: string, cells: string[]) => ({ index, header: title, title, cells });
    const columns = [column(1, "probe", ["1_at", "2_at", "3_at"]), column(2, "symbol", ["TRAPPC2B", "MYC", "X"])];
    expect(comparedOf([first, second, listOf(numbers, { columns })]).cells[2]).toEqual(["TRAPPC2B", "MYC", "X"]);
  });

  it("ask the gene on the reference sequence of a copy that some list lacks", () => {
    const more = [...lists, listOf([row("a", 0, "ENSG_ALT", ["g99"], "TP53", "outside_reference")])];
    expect(symbolsLeft(more, new Map())).toEqual(["TP53"]);
    expect(symbolsLeft(more, new Map([["g99", "g5"]]))).toEqual([]);
    expect(joinMany(more, new Map([["g99", "g5"]])).rows.find((r) => r.symbol === "TP53")?.lists).toBe(3);
  });
});

const PYTHON = process.env["IDTRACK_WEB_TEST_PYTHON"] ?? "python3";
const RSCRIPT = process.env["IDTRACK_WEB_TEST_RSCRIPT"] ?? "Rscript";
const has = (command: string, ...args: string[]) => spawnSync(command, args, { stdio: "ignore" }).status === 0;

describe("the words and the files of three lists", () => {
  const texts = [
    'gene,n\n TRAPPC2P1 ,0\nMYC,1\nY_RNA,2\nMYC,3\nCON__P02769,4\n"GO""NE",5\n',
    "Gene name\tn\tkey\nMYC\t0\tx\nTRAPPC2B\t1\ty\nY_RNA\t2\tz\nTP53\t3\t\n",
    "id\tcell\nTRAPPC2B\t0\nTP53\t1\nMYC\t2\n",
  ];
  const genes: Record<string, [string[], string]> = {
    TRAPPC2P1: [["g1"], "TRAPPC2B"],
    TRAPPC2B: [["g1"], "TRAPPC2B"],
    MYC: [["g2"], "MYC"],
    TP53: [["g5"], "TP53"],
    Y_RNA: [["g6", "g7"], ";"],
  };
  const readings = texts.map((text) => readList(text));
  const own = readings.map((reading, i) => ownOf(reading, ["old.csv", null, "new.tsv"][i]));
  const lists = own.map((one, i): ManyList => ({
    own: one,
    rows: (readings[i]?.identifiers ?? []).map((id, at) => row("a", at, id, ...(genes[id] ?? ([[], ""] as const)))),
  }));
  const joined = joinMany(lists);
  const taken = [[1], [1], [1]];
  const made: ManyMade = {
    organism: "homo_sapiens",
    read: ["74 to 75", "each where the data has it", "98"],
    to: 116,
    database: null,
    version: null,
    site: "https://example.org",
    digest: "abc",
    unpaired: 0,
    at: "2026-12-24T00:00:00.000Z",
  };

  it("say how many genes all of them hold, and set apart what is no gene and what no list settles", () => {
    expect(manyHead(joined, 3)).toBe("2 genes are in all three lists, 3 in two or more.");
    expect(manyLoses(joined)).toBe("A join by name would miss 1 of these 3 in a list that has it.");
    expect(manyQuiet(joined, 116, "")).toBe(
      "Every list is converted to release 116. 1 tie is kept apart, because no list tells which gene is meant. Set apart, because they are no genes: 1 contaminant of list A. A gene absent from a list may have been left out of it, not lost.",
    );
    expect(partsOf(joined.rows, 3)).toEqual([
      [3, 2],
      [2, 1],
      ["tie", 1],
      ["lost", 1],
    ]);
    const none = { range: null, dated: false };
    expect(
      manyMethodsText(joined, {
        ...made,
        own,
        read: [{ range: { first: 75, last: 75 }, dated: true }, none, none],
        dates: NO_DATES,
      }),
    ).toMatch(
      /^With IDTrack \[ref\], we converted three lists of Homo sapiens to Ensembl release 116 and joined them by gene: 2 genes are in all of them and 3 in two or more; a join by equal names alone would miss 1 of these in one list or more\. List A has 5 gene names, read at Ensembl release 75, the date found from the list itself; 3 led to one gene, 1 to several and 1 to none\. List B has .* List C has 3 gene names, read at release 116 or at the last one that had them; each led to one gene \(https:.*2026\)\.$/,
    );
  });

  it("say in the file and in the sentence where genes could not be paired by the reference sequence", () => {
    const some = { ...made, unpaired: 2 };
    expect(manyFile(joined, own, some, taken).text).toContain(
      "\n# identifiers_not_paired_by_the_reference_sequence: 2\n",
    );
    expect(manyFile(joined, own, made, taken).text).not.toContain("not_paired");
    const read = own.map(() => ({ range: null, dated: false }));
    expect(manyMethodsText(joined, { ...some, own, read, dates: NO_DATES })).toMatch(
      /; the gene on the reference sequence of 2 identifiers could not be asked, so a gene can be missing\. List A/,
    );
  });

  /** The table of a file, without its record. */
  const tableIn = (text: string) =>
    text
      .split("\n")
      .filter((line) => line && !line.startsWith("# "))
      .map((line) => line.split("\t"));

  it("have a row a gene in the table with the columns taken along, and a row a cell in the file of identifiers", () => {
    const { text } = manyFile(joined, own, made, taken);
    expect(tableIn(text)).toEqual([
      ["key", "symbol", "lists", "list_a", "a_n", "list_b", "b_n", "list_c", "c_cell", "check"],
      ["g1", "TRAPPC2B", "3", "TRAPPC2P1", "0", "TRAPPC2B", "1", "TRAPPC2B", "0", ""],
      ["g2", "MYC", "3", "MYC; MYC", "1; 3", "MYC", "0", "MYC", "2", "2 rows of list A"],
      ["g5", "TP53", "2", "", "", "TP53", "3", "TP53", "1", ""],
      ["g6;g7", "", "2", "Y_RNA", "2", "Y_RNA", "2", "", "", "a tie of 2 genes"],
      ["", "", "1", '"GO""NE"', "5", "", "", "", "", "no gene"],
    ]);
    const rows = text.split("\n");
    expect(rows).toContain("# set_apart_a: 1 contaminant");
    expect(rows).toContain("# genes_in_all_lists: 2");
    expect(rows).toContain("# genes_in_two_lists_or_more: 3");
    expect(rows).toContain("# identifiers_a_to_no_gene: 1");
    const each = tableIn(identifiersFile(joined, own, made).text);
    expect(each.filter(([, list, cell]) => list === "A" && cell === "MYC").map((line) => [line[0], line[3]])).toEqual([
      ["2", "3"],
      ["2", "5"],
    ]);
  });

  it("have numbers in a sheet where one stands alone in its cell", () => {
    const [genes, record] = manySheets(joined, own, made, taken);
    expect([genes?.name, record?.name]).toEqual(["Genes", "Record"]);
    expect(genes?.rows[1]).toEqual(["g1", "TRAPPC2B", 3, "TRAPPC2P1", 0, "TRAPPC2B", 1, "TRAPPC2B", 0, ""]);
    expect(genes?.rows[2]?.slice(3, 5)).toEqual(["MYC; MYC", "1; 3"]);
  });

  it("take along the fold change and the p value of a table where nobody chose", () => {
    const of = (titles: string, cells = "TP53\t1\t2\t3\t4\t5") => {
      const one = ownOf(
        readList(`${titles}\n${cells}\nMYC\t-1\t0.5\t0.1\t0.2\t0.3`, { shape: "table", column: 0, header: true }),
      );
      return firstTaken(one).map((index) => one.columns.find((column) => column.index === index)?.header);
    };
    expect(of("gene_id\tbaseMean\tlog2FoldChange\tlfcSE\tpvalue\tpadj")).toEqual(["log2FoldChange", "padj"]);
    expect(of("Gene\tlogFC\tAveExpr\tt\tP.Value\tadj.P.Val")).toEqual(["logFC", "adj.P.Val"]);
    expect(of("Gene Symbol\tFold Change (linear) (v vs. n)\tANOVA p-value (v vs. n)\ta\tb\tc")).toEqual([
      "Fold Change (linear) (v vs. n)",
      "ANOVA p-value (v vs. n)",
    ]);
    expect(of("gene\tlength\tpathways\tspeed\tcount\trank")).toEqual([]);
    expect(of("gene\tFC\tp\tx\ty\tz", "TP53\tup\t0.1\t1\t1\t1")).toEqual(["p"]);
  });

  const folder = mkdtempSync(join(tmpdir(), "many-"));
  afterAll(() => {
    rmSync(folder, { recursive: true, force: true });
  });
  const run = (command: string, file: string, code: string) => {
    writeFileSync(join(folder, file), code);
    const { status, stderr } = spawnSync(command, [file], { cwd: folder, encoding: "utf8" });
    expect(status, stderr).toBe(0);
    return tableIn(readFileSync(join(folder, "out.tsv"), "utf8"));
  };
  const file = identifiersFile(joined, own, made);
  for (const [name, text] of [
    ["a.csv", texts[0]],
    ["b.tsv", texts[1]],
    ["c.tsv", texts[2]],
    [file.name, file.text],
  ] as const)
    writeFileSync(join(folder, name), text ?? "");
  const { r, python } = manyCode(file, own, taken);
  // The file writes a quotation mark twice, as a table of quoted cells does.
  const expected = tableIn(manyFile(joined, own, made, taken).text).map((line) =>
    line.map((cell) => (cell === '"GO""NE"' ? 'GO"NE' : cell)),
  );

  it.runIf(has(PYTHON, "-c", "import pandas"))(
    "are the same table in Python",
    () => {
      const code = `import pandas as pd\nA = pd.read_csv("a.csv")\nB = pd.read_csv("b.tsv", sep="\\t")\nC = pd.read_csv("c.tsv", sep="\\t")\n${python}\njoined.fillna("").map(lambda v: int(v) if isinstance(v, float) else v).to_csv("out.tsv", sep="\\t", index=False, quoting=3)\n`;
      expect(run(PYTHON, "many.py", code)).toEqual(expected);
    },
    90_000,
  );

  it.runIf(has(RSCRIPT, "-e", "1"))(
    "are the same table in R",
    () => {
      const code = `A <- read.csv("a.csv")\nB <- read.delim("b.tsv", check.names = FALSE)\nC <- read.delim("c.tsv")\n${r}\nwrite.table(joined, "out.tsv", sep = "\\t", quote = FALSE, na = "", row.names = FALSE)\n`;
      expect(run(RSCRIPT, "many.R", code)).toEqual(expected);
    },
    90_000,
  );
});
