// Identifiers as the text of a field, which is read back into the same ones: what the address of a list holds of it, and
// a list that was converted before with the table it was a column of.
import { readList, type ListChoice } from "./read";
import type { ListTaken } from "./run";
import { CARD_FROM, NO_LIST, type ListSource } from "./source";

/** A character that ends a line of the field. */
const BREAKS = /[\r\n\u2028\u2029\u0085]+/g;

/** One a line. A line that would be read as several of them, or as a title, is said to be one. */
export function sourceOfNames(identifiers: readonly string[], name: string | null): ListSource {
  const text = identifiers.map((id) => id.replace(BREAKS, " ")).join("\n");
  const { identifiers: read, question } = readList(text);
  const plain = !question && read.length === identifiers.length && read.every((id, i) => id === identifiers[i]);
  const choice: ListChoice = plain ? {} : { shape: "lines", header: false, numbers: true };
  return { ...NO_LIST, text, name, choice, card: text.length > CARD_FROM };
}

/** A cell as a table parted by tabs holds it. */
const cellOf = (text: string): string => {
  const plain = text.replace(/[\t\r\n\u2028\u2029\u0085]+/g, " ");
  return plain.includes('"') ? `"${plain.replaceAll('"', '""')}"` : plain;
};

/** A list that was converted before as the text of a field: its table with the same column read, each row on the line it
 *  had, or its identifiers alone. */
export function sourceOfTaken({ name, identifiers, table, lines, nameless = [] }: ListTaken): ListSource {
  const width = Math.max(0, table?.header?.length ?? 0, ...(table?.rows.slice(0, 1).map((row) => row.length) ?? []));
  if (!table || width < 2) return { ...sourceOfNames(identifiers, name), card: name !== null };
  const { header, column, rows } = table;
  // A row of several identifiers stands once.
  const held = new Map<number, readonly string[]>(rows.map((cells, i) => [lines?.of[i] ?? i + 2, cells]));
  for (const { line, cells } of nameless) held.set(line, cells);
  const at = [...held.keys()].sort((a, b) => a - b);
  // Its titles stand over its first row, whatever stood over them.
  const text: string[] = header ? Array<string>(Math.max(0, (at[0] ?? 2) - 2)).fill("") : [];
  if (header) text.push(header.map(cellOf).join("\t"));
  for (const line of at) {
    while (text.length < line - 1) text.push("");
    text.push((held.get(line) ?? []).map(cellOf).join("\t"));
  }
  const choice: ListChoice = { shape: "table", column, header: header !== null, numbers: true };
  return { ...NO_LIST, text: text.join("\n"), name, choice, card: true };
}
