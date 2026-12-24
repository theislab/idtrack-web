// What is taken along of more than two lists joined: the table as it stands on the page, a row a gene, with what each list
// calls it and the columns chosen of its table; and a row for each identifier with the row of that table it leads to, by
// which R and Python make the same table of the lists' own files. Each has the record of what made it.
import type { VersionResponse } from "../../api/types";
import { baseOf, type Cell } from "../list/cells";
import { noGenesIn } from "../list/noGenes";
import { numbersOf } from "../list/numeric";
import { noGeneWords } from "../list/words";
import type { SheetRows } from "../list/workbookWrite";
import { plural } from "../numbers";
import { recorded, type PairsFile } from "./files";
import { cellsAt, listTitle, rowsFor, SEVERAL, takenOf, typedCell, type Taken, type TakenColumn } from "./columns";
import { letterOf, type ManyJoined, type ManyRow } from "./many";
import { NO_TITLE, notesOnTitles, quoted } from "./merge";
import type { OwnList } from "./own";
import { countedInRow } from "./pairs";

/** One list as the record names it. */
export interface ManyMade {
  organism: string;
  /** Where each list was read, in words. */
  read: readonly string[];
  to: number;
  database: string | null;
  version: VersionResponse | null;
  site: string;
  digest: string | null;
  /** The identifiers whose gene on the reference sequence could not be asked, so that a gene of two lists can be
   *  missing. */
  unpaired: number;
  /** When the last list was answered (ISO 8601). */
  at: string;
}

type Named = Pick<OwnList, "name" | "title" | "lines" | "cells" | "columns" | "decimals">;

/** The name of a file of the join, by its first list and how many there are. */
export function manyFileName(own: readonly Named[], to: number, what: "genes.xlsx" | "genes.tsv" | "identifiers.tsv") {
  const [first] = own;
  const name = first?.name ? baseOf(first.name) : `${String(first?.cells.length ?? 0)}_pasted`;
  return `idtrack_${name}_with_${String(own.length - 1)}_lists_ensembl${String(to)}_${what}`;
}

/** "tie of 2 genes": what the table and its files call a row of several. */
export const tieWords = (row: ManyRow): string =>
  `tie of ${plural(row.genes.length, countedInRow(row.symbol, isNameless(row)))}`;

/** Whether it could not be told what the genes of a row are called. */
const isNameless = (row: ManyRow): boolean =>
  !symbolOf(row) && row.by.some((own) => own.some((member) => member.nameless));

/** What a reader weighs in a row before it is used. */
export function checkOf(row: ManyRow, own: readonly Pick<OwnList, "lines">[]): string {
  return [weighedOf(row, own), isNameless(row) ? "its name could not be told" : ""].filter(Boolean).join(SEVERAL);
}

function weighedOf(row: ManyRow, own: readonly Pick<OwnList, "lines">[]): string {
  const { kind, by } = row;
  const said = by.flatMap((held, at) => {
    const list = `list ${letterOf(at)}`;
    const rows = rowsFor(row, at, own[at] ?? { lines: [] }).length;
    return [
      ...(kind === "gene" && held.length && held.every((member) => member.genes.length > 1)
        ? [`through a tie in ${list}`]
        : []),
      ...(rows > 1 ? [`${String(rows)} rows of ${list}`] : []),
    ];
  });
  return [...(kind === "lost" ? ["no gene"] : kind === "tie" ? [`a ${tieWords(row)}`] : []), ...said].join(SEVERAL);
}

const keyOf = ({ genes }: ManyRow) => genes.join(";");
/** The symbol of a gene; those of a tie only where each has one. */
export const symbolOf = ({ symbol }: ManyRow) => (symbol.split(";").every(Boolean) ? symbol : "");

/** The table: a row a gene, the identifiers each list has for it as its own table writes them, and the columns chosen of
 *  that table. A gene on several rows of a list has them all in one cell, in the same order in each column. */
function tableOf(
  { rows }: ManyJoined,
  own: readonly Named[],
  taken: Taken,
  cellOf: (column: TakenColumn, places: readonly number[]) => Cell,
): Cell[][] {
  const columns = takenOf(own, taken);
  return [
    [
      "key",
      "symbol",
      "lists",
      ...own.flatMap((_, at) => [listTitle(at), ...(columns[at] ?? []).map((c) => c.title)]),
      "check",
    ],
    ...rows.map((row): Cell[] => [
      keyOf(row),
      symbolOf(row),
      row.lists,
      ...own.flatMap((list, at): Cell[] => {
        const places = rowsFor(row, at, list);
        return [cellsAt(list.cells, places), ...(columns[at] ?? []).map((column) => cellOf(column, places))];
      }),
      checkOf(row, own),
    ]),
  ];
}

/** The table with every cell as its list's own table writes it. */
export const manyTable = (joined: ManyJoined, own: readonly Named[], taken: Taken): Cell[][] =>
  tableOf(joined, own, taken, ({ column }, places) => cellsAt(column.cells, places));

/** The same for a sheet: a number that stands alone in its cell is one, where its whole column holds numbers. */
export function typedTable(joined: ManyJoined, own: readonly Named[], taken: Taken): Cell[][] {
  const numbers = new Map(
    takenOf(own, taken).flatMap((columns, at) =>
      columns.map(({ column }) => [column, numbersOf(column.title, column.cells, own[at]?.decimals ?? ".")] as const),
    ),
  );
  return tableOf(joined, own, taken, ({ column }, places) =>
    typedCell(column.cells, numbers.get(column) ?? null, places),
  );
}

/** Every cell of every list with the row of the table it leads to, counted from 1: what makes that table of the lists'
 *  own files. */
export function identifiersTable({ rows }: ManyJoined, own: readonly Named[]): string[][] {
  const lines: string[][] = [["row", "list", "cell", "line", "key", "symbol", "lists", "check"]];
  const said = rows.map((row, i) => ({
    row,
    before: String(i + 1),
    after: [keyOf(row), symbolOf(row), String(row.lists), checkOf(row, own)],
  }));
  own.forEach((list, at) => {
    const held = said.flatMap(({ row, before, after }) =>
      rowsFor(row, at, list).map((place): [number, string[]] => [
        place,
        [before, letterOf(at), list.cells[place] ?? "", String(list.lines[place] ?? place + 1), ...after],
      ]),
    );
    // In the order of the list, so that it is read beside it.
    for (const [, cells] of held.sort(([a], [b]) => a - b)) lines.push(cells);
  });
  return lines;
}

/** What the record calls the identifiers by how many genes they lead to. */
const LED = { one: "to_one_gene", several: "to_several_genes", none: "to_no_gene" } as const;

function recordOf(joined: ManyJoined, own: readonly Named[], made: ManyMade): string[] {
  const { organism, read, to, database, version, site, digest, unpaired, at } = made;
  const said: [string, string | number | null | undefined][] = [
    ["site", site],
    ["organism", organism],
    ...own.flatMap((list, i): [string, string | number | null][] => {
      const letter = letterOf(i).toLowerCase();
      return [
        [`list_${letter}`, list.name ?? "pasted"],
        [`identifiers_${letter}`, list.cells.length],
        [`set_apart_${letter}`, apartWords(joined.apart[i] ?? []) || null],
        [`from_release_${letter}`, read[i] ?? null],
        ...(["one", "several", "none"] as const).map((n): [string, number] => [
          `identifiers_${letter}_${LED[n]}`,
          joined.led[i]?.[n] ?? 0,
        ]),
      ];
    }),
    ["to_release", to],
    ["to_database", database ?? "ensembl_gene"],
    ["genes_in_all_lists", joined.genes.all],
    ["genes_in_two_lists_or_more", joined.genes.shared],
    [`genes_missed_by_equal_${joined.exact === "id" ? "ids" : "names"}`, joined.exact && joined.genes.missed],
    ["identifiers_not_paired_by_the_reference_sequence", unpaired || null],
    ["idtrack_version", version?.idtrack_version],
    ["idtrack_commit", version?.idtrack_commit],
    ["data content_digest", digest],
    ["answered_at", at],
  ];
  return [
    `${String(own.length)} lists of gene identifiers joined by gene in the web app of IDTrack.`,
    "A gene absent from a list may have been left out of it, not lost.",
    `A gene on several rows of a list has the cells of all of them in one, parted by "${SEVERAL.trim()}" and in the order of its table.`,
    ...said.flatMap(([key, value]) => (value === null || value === undefined ? [] : [`${key}: ${String(value)}`])),
  ];
}

export const apartWords = (apart: readonly string[]): string => noGeneWords(noGenesIn(apart)).join(", ");

const tsv = (rows: readonly (readonly Cell[])[]) =>
  `${rows.map((row) => row.map((cell) => quoted(String(cell))).join("\t")).join("\n")}\n`;

export const manyFile = (joined: ManyJoined, own: readonly Named[], made: ManyMade, taken: Taken): PairsFile =>
  recorded(manyFileName(own, made.to, "genes.tsv"), recordOf(joined, own, made), tsv(manyTable(joined, own, taken)));

export const identifiersFile = (joined: ManyJoined, own: readonly Named[], made: ManyMade): PairsFile =>
  recorded(
    manyFileName(own, made.to, "identifiers.tsv"),
    recordOf(joined, own, made),
    tsv(identifiersTable(joined, own)),
  );

/** The sheets of the workbook: the table, and the record. */
export function manySheets(joined: ManyJoined, own: readonly Named[], made: ManyMade, taken: Taken): SheetRows[] {
  const columns = takenOf(own, taken);
  const widths = [22, 14, 6, ...own.flatMap((_, at) => [18, ...(columns[at] ?? []).map(() => 14)]), 28];
  return [
    { name: "Genes", widths, rows: typedTable(joined, own, taken) },
    { name: "Record", widths: [120], plain: true, rows: recordOf(joined, own, made).map((line) => [line]) },
  ];
}

/** The table alone, to paste into a sheet. */
export const manyText = (joined: ManyJoined, own: readonly Named[], taken: Taken): string =>
  tsv(manyTable(joined, own, taken));

/** The same table made of the lists' own files, in R and in Python: `A`, `B`, `C` … are their tables as the person reads
 *  them, and other columns are taken along by their titles. */
export function manyCode(
  { name: file, skip }: Pick<PairsFile, "name" | "skip">,
  own: readonly Named[],
  taken: Taken,
): { r: string; python: string } {
  const text = (value: string) => JSON.stringify(value);
  const columns = takenOf(own, taken);
  const lists = own.map(({ title }, at) => ({
    letter: letterOf(at),
    title: text(title ?? NO_TITLE),
    keep: (columns[at] ?? []).map(({ column }) => text(column.title)).join(", "),
  }));
  const letters = lists.map(({ letter }) => letter);
  const head = [
    `# ${letters.slice(0, -1).join(", ")} and ${letters.at(-1) ?? ""}: the tables of your lists, as you read them.`,
    ...own.flatMap(({ name }, at) => (name === null ? [] : [`# ${letterOf(at)}: ${name.replace(/[\r\n]+/g, " ")}`])),
  ];
  const notes = (language: "r" | "python") =>
    own.flatMap(({ title }, at) => [
      ...notesOnTitles(title, letterOf(at), language),
      ...(columns[at] ?? []).flatMap(({ column }) =>
        column.header === null
          ? [
              `# Column ${String(column.index + 1)} of ${letterOf(at)} has no title: write its name for ${text(column.title)}.`,
            ]
          : title !== null && notesOnTitles(title, letterOf(at), language).length
            ? []
            : notesOnTitles(column.header, letterOf(at), language),
      ),
    ]);
  const each = (language: "r" | "python") => [...head, ...new Set(notes(language))];
  return {
    r: [
      ...each("r"),
      `tables <- list(${letters.map((l) => `${l} = ${l}`).join(", ")})`,
      "# The column of identifiers of each, and the columns to take along: any others by their titles.",
      `columns <- c(${lists.map(({ letter, title }) => `${letter} = ${title}`).join(", ")})`,
      `taken <- list(${lists.map(({ letter, keep }) => `${letter} = c(${keep})`).join(", ")})`,
      `ids <- read.delim(${text(file)}, skip = ${String(skip)}, colClasses = "character", na.strings = "")`,
      "ids$row <- as.integer(ids$row)",
      "genes <- ids[!duplicated(ids$row), ]",
      "genes <- genes[order(genes$row), ]",
      `joined <- genes[c("key", "symbol", "lists")]`,
      "for (name in names(tables)) {",
      "  table <- tables[[name]]",
      "  cell <- trimws(as.character(table[[columns[[name]]]]))",
      `  own <- unique(ids[ids$list == name, c("row", "cell")])`,
      "  found <- merge(own, data.frame(cell = cell, at = seq_along(cell)))",
      "  found <- found[order(found$row, found$at), ]",
      "  place <- match(genes$row, found$row)",
      "  again <- found$row %in% found$row[duplicated(found$row)]",
      '  # A gene on several rows of a table has the cells of all of them, parted by "; ".',
      "  listed <- function(values) {",
      "    values <- values[found$at]",
      "    one <- values[place]",
      "    if (!any(again)) return(one)",
      `    several <- tapply(as.character(values)[again], found$row[again], paste, collapse = "; ")`,
      "    one <- as.character(one)",
      "    one[match(as.integer(names(several)), genes$row)] <- several",
      "    one",
      "  }",
      `  joined[[paste0("list_", tolower(name))]] <- listed(cell)`,
      `  for (title in taken[[name]]) joined[[paste0(tolower(name), "_", title)]] <- listed(table[[title]])`,
      "}",
      "joined$check <- genes$check",
      "# The genes that every list has: joined[joined$lists == length(tables) & !is.na(joined$key), ]",
      "",
    ].join("\n"),
    python: [
      "import pandas as pd",
      "",
      ...each("python"),
      `tables = {${letters.map((l) => `"${l}": ${l}`).join(", ")}}`,
      "# The column of identifiers of each, and the columns to take along: any others by their titles.",
      `columns = {${lists.map(({ letter, title }) => `"${letter}": ${title}`).join(", ")}}`,
      `taken = {${lists.map(({ letter, keep }) => `"${letter}": [${keep}]`).join(", ")}}`,
      `ids = pd.read_csv(${text(file)}, sep="\\t", skiprows=${String(skip)}, dtype=str, keep_default_na=False)`,
      `ids["row"] = ids["row"].astype(int)`,
      `genes = ids.drop_duplicates("row").set_index("row").sort_index()`,
      `joined = genes[["key", "symbol", "lists"]]`,
      "",
      "",
      "def listed(values):",
      `    """A gene on several rows of a table has the cells of all of them, parted by "; "."""`,
      `    return values.iloc[0] if len(values) == 1 else "; ".join(map(str, values))`,
      "",
      "",
      "for name, table in tables.items():",
      "    small = name.lower()",
      `    own = table[taken[name]].add_prefix(f"{small}_").reset_index(drop=True)`,
      `    own.insert(0, f"list_{small}", table[columns[name]].astype(str).str.strip().to_numpy())`,
      `    rows = ids.loc[ids["list"] == name, ["row", "cell"]].drop_duplicates()`,
      `    found = rows.merge(own.assign(at=own.index), left_on="cell", right_on=f"list_{small}")`,
      `    found = found.sort_values(["row", "at"]).set_index("row")[list(own.columns)]`,
      "    again = found.index.duplicated(keep=False)",
      `    several = found[again].groupby(level="row").agg(listed)`,
      "    joined = joined.join(pd.concat([found[~again], several]) if again.any() else found)",
      `joined["check"] = genes["check"]`,
      `# The genes that every list has: joined[(joined["lists"] == str(len(tables))) & (joined["key"] != "")]`,
      "",
    ].join("\n"),
  };
}
