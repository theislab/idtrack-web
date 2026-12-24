// A table as the API writes it (`format=tsv`): lines that say what made it, each beginning with `# `, then the names of
// the columns, then the rows, a cell in quotes as CSV has it. An identifier may begin as such a line does, so only the
// first run of them stands above the table.

export interface Tsv {
  made: string[];
  columns: string[];
  rows: string[][];
}

/** A cell and what ends it: in quotes (a quote in it doubled), or bare up to the next tab, line end or the text's end. */
const CELL = /(?:"((?:[^"]|"")*)"|([^\t\n]*))(\t|\n|$)/y;

export function readTsv(text: string): Tsv {
  const made: string[] = [];
  let at = 0;
  while (text.startsWith("# ", at)) {
    const end = text.indexOf("\n", at);
    made.push(text.slice(at, end < 0 ? text.length : end));
    at = end < 0 ? text.length : end + 1;
  }
  const rows: string[][] = [];
  let row: string[] = [];
  CELL.lastIndex = at;
  while (CELL.lastIndex < text.length || row.length) {
    const cell = CELL.exec(text);
    row.push(cell?.[1]?.replaceAll('""', '"') ?? cell?.[2] ?? "");
    if (cell?.[3] === "\t") continue;
    rows.push(row);
    row = [];
  }
  const [columns = [], ...held] = rows;
  return { made, columns, rows: held };
}
