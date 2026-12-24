// What a sample shows of an answer: the fields or the columns named, as the API wrote them, with "…" where something is
// left out. The build cuts the recorded answers so (scripts/docs-answers.ts), and the tests a server's.

import { readTsv } from "./tsv.ts";

/** An answer cut to what matters. */
export type Shown =
  | { kind: "json"; text: string }
  | { kind: "table"; columns: string[]; rows: string[][]; /** How many columns the whole table has. */ of: number };

/** How long an object or a list may be to stand on one line. */
const ONE_LINE = 64;

/** `room`: the characters a line may take, where the frame it stands in is known; `before`: those its line has already. */
function written(value: unknown, paths: readonly string[][], depth: number, room = Infinity, before = 0): string {
  // A path that ends here names the value whole.
  if (typeof value !== "object" || value === null) return JSON.stringify(value);
  const whole = paths.some((p) => p.length === 0);
  const entries = Object.entries(value);
  const kept = whole ? entries : entries.filter(([key]) => paths.some((p) => p[0] === key));
  const list = Array.isArray(value);
  const parts = kept.map(([key, held]) => {
    const under = whole ? [[]] : paths.filter((p) => p[0] === key).map((p) => p.slice(1));
    const name = list ? "" : `${JSON.stringify(key)}: `;
    return name + written(held, under, depth + 1, room, 2 * (depth + 1) + name.length);
  });
  if (kept.length < entries.length) parts.push("…");
  const [open, close] = list ? ["[", "]"] : ["{ ", " }"];
  const flat = `${open}${parts.join(", ")}${close}`;
  // A comma may follow.
  if (depth > 0 && flat.length <= Math.min(ONE_LINE, room - before - 1) && !flat.includes("\n")) return flat;
  const pad = "  ".repeat(depth + 1);
  return `${open.trim()}\n${parts.map((p) => pad + p).join(",\n")}\n${"  ".repeat(depth)}${close.trim()}`;
}

/** The first rows of a table (tab-separated values), its lines of provenance left out. */
function tableOf(text: string, columns: readonly string[]): Shown {
  const { columns: all, rows } = readTsv(text);
  const at = columns.map((c) => all.indexOf(c));
  const missing = columns.filter((_, i) => at[i] === -1);
  if (missing.length) throw new Error(`the table has no column ${missing.join(", ")}`);
  return { kind: "table", columns: [...columns], rows: rows.map((r) => at.map((i) => r[i] ?? "")), of: all.length };
}

/** Whether a value holds the path (`candidates.0.target`). */
function holds(value: unknown, path: readonly string[]): boolean {
  const [key, ...rest] = path;
  if (key === undefined) return true;
  if (typeof value !== "object" || value === null || !Object.hasOwn(value, key)) return false;
  return holds((value as Record<string, unknown>)[key], rest);
}

/** An answer cut to `shows`: the fields of its JSON by their paths, or the columns of its table; its lines at most
 *  `room` characters long, where its values allow it. */
export function cutAnswer(answer: { type: string; text: string }, shows: readonly string[], room?: number): Shown {
  if (answer.type.startsWith("text/tab-separated-values")) return tableOf(answer.text, shows);
  const value = JSON.parse(answer.text) as unknown;
  const paths = shows.map((s) => s.split("."));
  const missing = paths.filter((p) => !holds(value, p));
  if (missing.length) throw new Error(`the answer has no ${missing.map((p) => p.join(".")).join(", ")}`);
  return { kind: "json", text: written(value, paths, 0, room) };
}
