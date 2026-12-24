// The columns of the files that the site's own pages save, for *Every code* (scripts/docs.ts): from the code that
// writes them, so that no column is left out. The api's tables have others (`x-columns` of its document).
import { columnsOf } from "../list/export";
import type { ListRun } from "../list/run";
import type { PAIR_COLUMNS } from "../join/merge";

export interface FileColumn {
  name: string;
  description: string;
}

const PAIRS: Record<(typeof PAIR_COLUMNS)[number], string> = {
  key: "the Ensembl ID, with its version, of the gene that both identifiers lead to (a tie: each gene they share, parted by a semicolon)",
  symbol: "the gene’s name at the target release",
  list_a: "the identifier in list A, as its own table writes it; empty where only list B has the gene",
  list_b: "the identifier in list B, as its own table writes it; empty where only list A has the gene",
  a_line: "the lines of list A that have the identifier, counted from 1 and parted by a semicolon",
  b_line: "the lines of list B that have it",
  found_by:
    "history: the two have different names or IDs; exact match and history: they are also equal; empty: a row without a partner",
  check: "what to weigh before using the row, such as a tie",
};

/** A meaning as a sentence of a table: "yes: a tie, …" keeps its small `yes`, a value of the column. */
const said = (means: string) => `${/^\w+:/.test(means) ? means : means.charAt(0).toUpperCase() + means.slice(1)}.`;

/** The columns that hold a code of IDTrack, each with the table of the package that states its values (a link to them:
 *  ./codes.ts). */
const FAMILY: Partial<Record<string, string>> = {
  status: "STATUSES",
  change: "CHANGES",
  route: "ROUTES",
  decided_by: "DECIDED_BY",
  agreement: "AGREEMENTS",
};

/** What a column of a list's file holds; of a code, where its values stand. */
function meaningOf(name: string, means: string): string {
  const family = FAMILY[name];
  return family ? `${means.replace(" (GET /api/v1/vocabulary)", "")}, one of \`${family}\`` : means;
}

const described = (columns: readonly { name: string; means: string }[]): FileColumn[] =>
  columns.map(({ name, means }) => ({ name, description: said(meaningOf(name, means)) }));

/** A list as the page has it when it is converted to a database, its text in lines: with every column a file of the
 *  answers can have. */
const RUN = {
  list: { identifiers: [], table: null, lines: { of: [], all: [] } },
  ask: { database: "the database asked" },
  chosen: {},
  more: [],
} as unknown as ListRun;

export const SITE_FILES: Record<"list-file" | "pairs-file", FileColumn[]> = {
  "list-file": described(columnsOf({ run: RUN })),
  "pairs-file": described(Object.entries(PAIRS).map(([name, means]) => ({ name, means }))),
};
