// The list's strip (DESIGN.md, "The batch and the names"): the table's map, one cell for each identifier in the order
// of the list, drawn as one thread with marks. The answered cells are one continuous 1 px line of ink on the baseline;
// an answer with a warning is a 2 px tick rising 9 px at its cell's centre in the warning ink, a tie that tick open;
// an identifier with no answer at the target breaks the thread with a 1 px tick of the cell's full height in the danger
// ink under an open ring 9 px across. A cell is the strip's width over the count, never under one device pixel: a list
// longer than the strip's device pixels wraps onto more rows, so that every identifier keeps a cell of its own.
import type { BatchRow } from "./batchTable";
import { groupedInteger } from "./numbers";
import { capitalized, NO_VOCABULARY, titleOf, type Vocabulary } from "./vocabulary";

/** What a cell draws. */
export type CellKind = "answer" | "care" | "tie" | "none";

/** The kind of a row's cell: no answer at the target (none of the targets asked for: `answers` is empty), a tie, an
 *  answer with a warning among its notes, an answer. */
export function stripKind(row: Pick<BatchRow, "answers" | "care" | "result">): CellKind {
  if (!row.answers.length) return "none";
  if (row.result.status === "tie") return "tie";
  return row.care ? "care" : "answer";
}

/** The strip's rows: each 12 px tall, 4 px apart. */
export const STRIP_ROW = 12;
const STRIP_ROW_GAP = 4;

export interface StripLayout {
  /** The width of one cell, in css px (never under one device pixel); cells stand without a gap. */
  cell: number;
  /** Cells on a row. */
  perRow: number;
  rows: number;
  height: number;
}

/** How `count` cells stand on a strip `width` css px wide at `dpr` device pixels per css px. */
export function stripLayout(count: number, width: number, dpr = 1): StripLayout {
  const device = 1 / Math.max(1, dpr);
  const n = Math.max(1, count);
  const w = Math.max(1, width);
  const fits = w / n >= device;
  const cell = fits ? w / n : device;
  const perRow = fits ? n : Math.max(1, Math.floor(w / device));
  const rows = Math.ceil(n / perRow);
  return {
    cell,
    perRow,
    rows,
    height: rows * STRIP_ROW + (rows - 1) * STRIP_ROW_GAP,
  };
}

/** The width of a warning's tick, and of a tie's open tick (css px). */
export const TICK_WIDTH = 2;
const TIE_WIDTH = 3;
/** The rise of a warning's tick and the ring of no answer (css px). */
export const TICK_RISE = 9;

/** The marks of the strip: the thread (a path through every answered cell, on each row of cells), the ticks of the
 *  cells that rise from it or break it, each a run of neighbours whose ticks would touch drawn as one mark (the same
 *  pixels), and a ring over each run of cells with no answer. Every index of the list is in the thread or one tick. */
export interface StripMarks {
  /** The thread's path (`M x y H x`), on whole device pixels. */
  thread: string;
  ticks: { kind: Exclude<CellKind, "answer">; from: number; to: number; x: number; width: number; row: number }[];
}

/** `value` on the device-pixel grid. */
const snap = (value: number, dpr: number) => Math.round(value * dpr) / dpr;

export function stripMarks(kinds: readonly CellKind[], layout: StripLayout, dpr = 1): StripMarks {
  const d: string[] = [];
  const ticks: StripMarks["ticks"] = [];
  const device = 1 / Math.max(1, dpr);
  let open: { row: number; x0: number; x1: number } | null = null;
  const close = () => {
    if (!open) return;
    // The 1 px thread stands on the row's last device-pixel row: its centre half a device pixel above the baseline.
    const y = open.row * (STRIP_ROW + STRIP_ROW_GAP) + STRIP_ROW - device / 2;
    d.push(`M${String(open.x0)} ${String(y)}H${String(open.x1)}`);
    open = null;
  };
  kinds.forEach((kind, i) => {
    const row = Math.floor(i / layout.perRow);
    const col = i % layout.perRow;
    const left = col * layout.cell;
    const right = left + layout.cell;
    if (open && open.row !== row) close();
    if (kind !== "none") {
      // Every answered cell (with or without a warning, a tie) carries the thread; neighbours join it without a gap.
      if (open && open.x1 >= snap(left, dpr) - 1e-9) open.x1 = snap(right, dpr);
      else {
        close();
        open = { row, x0: snap(left, dpr), x1: snap(right, dpr) };
      }
    } else close();
    if (kind === "answer") return;
    const width = kind === "none" ? device : kind === "tie" ? TIE_WIDTH : TICK_WIDTH;
    const x = snap(left + layout.cell / 2 - width / 2, dpr);
    const last = ticks[ticks.length - 1];
    if (last?.kind === kind && last.row === row && last.to === i - 1 && x <= last.x + last.width + 1e-9) {
      last.to = i;
      last.width = Math.max(last.width, x + width - last.x);
      return;
    }
    ticks.push({ kind, from: i, to: i, x, width, row });
  });
  close();
  return { thread: d.join(""), ticks };
}

/** The index of the cell at (x, y) of the strip, or null outside it. */
export function cellAt(layout: StripLayout, count: number, x: number, y: number): number | null {
  if (x < 0 || y < 0) return null;
  const row = Math.floor(y / (STRIP_ROW + STRIP_ROW_GAP));
  if (row >= layout.rows) return null;
  const col = Math.floor(x / layout.cell);
  if (col >= layout.perRow) return null;
  const index = row * layout.perRow + col;
  return index < count ? index : null;
}

/** The place of a cell on the strip: its left edge, its row's top, its width. */
export function cellBox(layout: StripLayout, index: number): { x: number; y: number; width: number } {
  const row = Math.floor(index / layout.perRow);
  return {
    x: (index % layout.perRow) * layout.cell,
    y: row * (STRIP_ROW + STRIP_ROW_GAP),
    width: layout.cell,
  };
}

/** The words of each kind, for the Key and a screen reader. */
export const CELL_WORDS: Record<CellKind, string> = {
  answer: "an answer",
  care: "an answer with a warning",
  tie: "a tie",
  none: "no answer at the target",
};

/** A cell in words: its place and identifier, its status, its answer, its warnings (each by its title). */
export function cellText(
  row: BatchRow,
  symbolOf: (gene: string) => string | undefined,
  vocabulary: Vocabulary = NO_VOCABULARY,
): string {
  const answer = answerWords(row, symbolOf);
  const warnings = row.notes.filter((n) => n.tone === "warning").map((n) => titleOf(vocabulary, "notes", n.code));
  return [
    `#${String(row.index + 1)} ${row.result.query_id}`,
    capitalized(titleOf(vocabulary, "statuses", row.result.status)),
    answer || CELL_WORDS.none,
    ...warnings.map((w) => `${titleOf(vocabulary, "noteTones", "warning")}: ${w}`),
  ].join(", ");
}

/** A cell's answer in words: its first target, the name beside its gene, how many more. */
export function answerWords(row: BatchRow, symbolOf: (gene: string) => string | undefined): string {
  const first = row.answers[0];
  if (first === undefined) return "";
  const gene = row.genes[0];
  const symbol = gene === undefined ? undefined : symbolOf(gene);
  const more = row.answers.length > 1 ? ` and ${groupedInteger(row.answers.length - 1)} more` : "";
  return `${first}${symbol && symbol !== first ? ` ${symbol}` : ""}${more}`;
}
