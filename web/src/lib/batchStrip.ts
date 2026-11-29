// The list's strip (DESIGN.md, "The batch and the names"): the table's map, one cell for each identifier in the order
// of the list. A cell says only what a reader needs to look for: an answer is a quiet line of ink on the baseline, an
// answer with a caution rises in the warning ink, a tie is that rise as an outline, an identifier with no answer at the
// target is an open dot in the danger ink. A cell is the strip's width over the count, never under one device pixel:
// a list longer than the strip's device pixels wraps onto more rows, so that every identifier keeps a cell of its own.
import type { BatchRow } from "./batchTable";
import { groupedInteger } from "./numbers";
import { statusTitle } from "./vocabulary";

/** What a cell draws. */
export type CellKind = "answer" | "care" | "tie" | "none";

/** The kind of a row's cell: no answer at the target (none of the targets asked for: `answers` is empty), a tie, an
 *  answer with a caution in its evidence, an answer. */
export function stripKind(row: Pick<BatchRow, "answers" | "care" | "result">): CellKind {
  if (!row.answers.length) return "none";
  if (row.result.status === "tie") return "tie";
  return row.care ? "care" : "answer";
}

/** The strip's rows: each 12 px tall, 4 px apart. */
export const STRIP_ROW = 12;
export const STRIP_ROW_GAP = 4;
/** Cells this wide or wider stand 1 px apart. */
const GAP_FROM = 4;

export interface StripLayout {
  /** The width of one cell, in css px (never under one device pixel). */
  cell: number;
  /** The space between two cells (1 px from 4 px wide, else none). */
  gap: number;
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
    gap: cell >= GAP_FROM ? 1 : 0,
    perRow,
    rows,
    height: rows * STRIP_ROW + (rows - 1) * STRIP_ROW_GAP,
  };
}

/** A run of cells of one kind on one row, drawn as one mark where the cells stand without a gap. */
export interface StripRun {
  kind: CellKind;
  /** The first and last index of the list it holds. */
  from: number;
  to: number;
  row: number;
  x: number;
  width: number;
}

/** The cells as runs: neighbours of one kind on one row are one run where cells have no gap between them (the same
 *  pixels as the cells one by one), each cell its own run where they do. Every index of the list is in one run. */
export function stripRuns(kinds: readonly CellKind[], layout: StripLayout): StripRun[] {
  const runs: StripRun[] = [];
  kinds.forEach((kind, i) => {
    const row = Math.floor(i / layout.perRow);
    const col = i % layout.perRow;
    const last = runs[runs.length - 1];
    if (layout.gap === 0 && last?.kind === kind && last.row === row && last.to === i - 1) {
      last.to = i;
      last.width += layout.cell;
      return;
    }
    runs.push({ kind, from: i, to: i, row, x: col * layout.cell, width: layout.cell - layout.gap });
  });
  return runs;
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
    width: Math.max(layout.cell - layout.gap, 1 / 4),
  };
}

/** The words of each kind, for the Key and a screen reader. */
export const CELL_WORDS: Record<CellKind, string> = {
  answer: "an answer",
  care: "an answer with a caution",
  tie: "a tie",
  none: "no answer at the target",
};


/** A cell in words: its place and identifier, its status, its answer, its cautions. */
export function cellText(row: BatchRow, symbolOf: (gene: string) => string | undefined): string {
  const answer = answerWords(row, symbolOf);
  const cautions = row.evidence.filter((m) => m.tone === "caution").map((m) => m.label);
  return [
    `#${String(row.index + 1)} ${row.result.query_id}`,
    statusTitle(row.result.status),
    answer || CELL_WORDS.none,
    ...cautions.map((c) => `caution: ${c}`),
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

