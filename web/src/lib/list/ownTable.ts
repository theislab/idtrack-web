// The person's own table as it comes back: a row for each of its rows, its titles and its cells as they were given, and
// directly after the column of identifiers the few columns that most readers need: the gene's name, its ID, and in a few
// words what happened. Everything else that is known of an answer stands in the file of the answers (./export.ts).
import { columnOf, idsText, inPlainSigns, moreText, namesText, safeText, separated, type Cell } from "./cells";
import { numbersOf } from "./numeric";
import {
  chosenOf,
  genesOf,
  isUntold,
  otherDatabase,
  withoutVersion,
  withoutVersions,
  type Answered,
  type Gene,
} from "./outcome";
import { isIdentifierTitle, isMissing, type Separator } from "./read";
import type { ListRun } from "./run";
import { happened, nounOf } from "./words";

/** A row of the person's table: its cells, and the identifiers read of it, in their order (none: a row without one). */
export interface OwnRow {
  cells: readonly string[];
  identifiers: readonly string[];
}

/** Every row of the list as it was given, from its first of data to its last, the blank ones too. A list without lines
 *  of its own, such as names in a sentence, or genes in sets, has a row for each identifier. */
export function ownRows({ list }: Pick<ListRun, "list">): OwnRow[] {
  const { identifiers, table, lines, nameless = [] } = list;
  const cellsAt = (place: number) => table?.rows[place] ?? [identifiers[place] ?? ""];
  if (!lines) return identifiers.map((id, place) => ({ cells: cellsAt(place), identifiers: [id] }));
  const places = new Map<number, number[]>();
  lines.of.forEach((line, place) => {
    const own = places.get(line);
    if (own) own.push(place);
    else places.set(line, [place]);
  });
  const without = new Map(nameless.map(({ line, cells }) => [line, cells]));
  return lines.all.map((line) => {
    const own = places.get(line) ?? [];
    const [first] = own;
    return {
      cells: first === undefined ? (without.get(line) ?? []) : cellsAt(first),
      identifiers: own.map((place) => identifiers[place] ?? ""),
    };
  });
}

/** The genes that the identifiers of one row lead to, each once. */
export function genesOfRow({ identifiers }: OwnRow, { answers, chosen }: Pick<ListRun, "answers" | "chosen">): Gene[] {
  const genes = identifiers.flatMap((id) => {
    const answer = answers.get(id);
    return answer ? genesOf(answer, chosen) : [];
  });
  return genes.filter((gene, i) => genes.findIndex((g) => g.gene === gene.gene) === i);
}

/** A column added beside the identifiers. */
export interface AddedColumn {
  name: string;
  width: number;
  of: (row: OwnRow) => string;
}

/** How sure an answer is, by the api's codes: `not_known` where a fault of the server kept it back, and empty where there
 *  is no gene and none to propose. */
export const certaintyCode = (row: Answered): string => row.certainty?.code ?? (isUntold(row) ? "not_known" : "");

/** How sure the genes of a row are: the least sure of its identifiers; a gene chosen by hand is `chosen`. */
function certaintyOfRow({ identifiers }: OwnRow, { answers, chosen }: Pick<ListRun, "answers" | "chosen">): string {
  const codes = identifiers.flatMap((id) => {
    const answer = answers.get(id);
    return answer ? [chosenOf(answer, chosen) ? "chosen" : certaintyCode(answer)] : [];
  });
  return ["to_decide", "not_known", "noted", "chosen", "settled"].find((code) => codes.includes(code)) ?? "";
}

/** What each row of the table is given: of a row with several identifiers, the genes of all of them. */
export function addedColumns(run: ListRun): AddedColumn[] {
  const genes = (row: OwnRow) => genesOfRow(row, run);
  const without = `no ${nounOf(run.list.identifiers).one} given`;
  const what = ({ identifiers, cells }: OwnRow) => {
    if (!identifiers.length) return cells.some((cell) => cell.trim() !== "") ? without : "";
    const said = identifiers.map((id) => {
      const answer = run.answers.get(id);
      return answer ? inPlainSigns(happened(answer, run)) : "not converted yet";
    });
    if (identifiers.length < 2) return said[0] ?? "";
    return identifiers.flatMap((id, i) => (said[i] ? [`${id}: ${said[i]}`] : [])).join("; ");
  };
  return [
    { name: "idtrack_name_today", width: 18, of: (row) => namesText(genes(row)) },
    {
      name: "idtrack_ensembl_gene",
      width: 22,
      of: (row) =>
        genes(row)
          .map((g) => (withoutVersions(run) ? withoutVersion(g.gene) : g.gene))
          .join(";"),
    },
    ...(otherDatabase(run) === null
      ? []
      : [{ name: "idtrack_answer", width: 20, of: (row: OwnRow) => idsText(genes(row)) }]),
    ...run.more.map((more) => ({
      name: `idtrack_${columnOf(more.database)}`,
      width: 20,
      of: (row: OwnRow) => moreText(genes(row), more),
    })),
    { name: "idtrack_what_happened", width: 34, of: what },
    { name: "idtrack_certainty", width: 11, of: (row) => certaintyOfRow(row, run) },
  ];
}

interface OwnColumn {
  /** Its title as it was given; an empty one stays empty. */
  title: string;
  /** Its place in the person's table; null for one that was added. */
  given: number | null;
  width: number;
  of: (row: OwnRow) => string;
}

function columnsOfOwn(run: ListRun, rows: readonly OwnRow[]): OwnColumn[] {
  const { table } = run.list;
  const width = rows.reduce((most, { cells }) => Math.max(most, cells.length), table?.header?.length ?? 1);
  const titleOf = (c: number) => {
    if (table?.header) return table.header[c] ?? "";
    return width === 1 ? "query" : `column_${String(c + 1)}`;
  };
  const own = Array.from({ length: width }, (_, c): OwnColumn => ({
    title: titleOf(c),
    given: c,
    width: 14,
    of: ({ cells }) => cells[c] ?? "",
  }));
  const taken = new Set(own.map(({ title }) => title));
  const added = addedColumns(run).map(({ name, ...column }): OwnColumn => {
    // A table that was converted before has these columns already: they stay, and today's are counted.
    let title = name;
    for (let n = 2; taken.has(title); n++) title = `${name}_${String(n)}`;
    return { ...column, title, given: null };
  });
  const after = (table?.column ?? 0) + 1;
  return [...own.slice(0, after), ...added, ...own.slice(after)];
}

/** Whether the list is a column of a table with others. */
export const isTable = ({ list: { table } }: Pick<ListRun, "list">): boolean =>
  table?.rows.some((cells) => cells.length > 1) ?? false;

/** The sign that parts the cells of the table when it comes back: the one it came with where a file of tables has it, a
 *  semicolon where a comma stands before the decimals. */
export function ownSeparator({ list: { table } }: Pick<ListRun, "list">): Extract<Separator, "\t" | "," | ";"> {
  if (table?.separator === "\t") return "\t";
  return table?.separator === ";" || table?.decimals === "," ? ";" : ",";
}

/** The ending of the file of the table. */
export const ownExtension = (run: Pick<ListRun, "list">) => (ownSeparator(run) === "\t" ? "tsv" : "csv");

/** The person's table as text, today's columns beside its identifiers. Its own cells are written as they were given; the
 *  names of a list that has no table, which an address can hold too, as `safeText` writes them. */
export function ownText(run: ListRun): string {
  const rows = ownRows(run);
  const columns = columnsOfOwn(run, rows);
  const line = separated(ownSeparator(run));
  const cell = run.list.table ? (text: string) => text : safeText;
  return [
    line(columns.map((c) => c.title)),
    ...rows.map((row) => line(columns.map((c) => (c.given === null ? c.of(row) : cell(c.of(row)))))),
    "",
  ].join("\n");
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** The first day that every spreadsheet counts alike: Excel's year 1900 has a day too many before it. */
const FIRST_DAY = Date.UTC(1900, 2, 1);

/** The day a cell writes as a workbook's dates are read (`2-Sep-2023`); null where it writes none. */
function dayOf(cell: string): Date | null {
  const [, day, name, year] = /^(\d{1,2})-([A-Z][a-z]{2})-(\d{4})$/.exec(cell) ?? [];
  const month = MONTHS.indexOf(name ?? "");
  if (month < 0) return null;
  const date = new Date(Date.UTC(Number(year), month, Number(day)));
  return date.getUTCDate() === Number(day) && date.getTime() >= FIRST_DAY ? date : null;
}

/** A column of days, as days; null for any other, and for one whose title says that it identifies something. */
export function daysOf(title: string, cells: readonly string[]): (Date | null)[] | null {
  if (isIdentifierTitle(title)) return null;
  const days = cells.map((cell) => dayOf(cell.trim()));
  return days.some((day) => day !== null) && cells.every((cell, i) => isMissing(cell.trim()) || Boolean(days[i]))
    ? days
    : null;
}

/** The person's table as the rows of a sheet. A column of numbers is one here too, so that a formula can use it, and a
 *  column of days is one of days; the identifiers, and whatever else is neither, such as an NA among numbers, stay the
 *  text they were. */
export function ownSheet(run: ListRun): { rows: Cell[][]; widths: number[] } {
  const rows = ownRows(run);
  const columns = columnsOfOwn(run, rows);
  const { table } = run.list;
  const cells = columns.map((column): readonly Cell[] => {
    const own = rows.map(column.of);
    if (!table || column.given === null || column.given === table.column) return own;
    const read = numbersOf(column.title, own, table.decimals ?? ".") ?? daysOf(column.title, own);
    return own.map((cell, r) => read?.[r] ?? cell);
  });
  return {
    widths: columns.map((c) => c.width),
    rows: [columns.map((c) => c.title), ...rows.map((_, r) => cells.map((own) => own[r] ?? null))],
  };
}
