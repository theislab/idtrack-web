// The rows under a gene's line (DESIGN.md, "A gene's page"): each name over its releases, in the form of what it is
// there (lib/life/model.ts, `Form`), the two beginning at the release at which the name did, with the database that gives it beside it. Names that leave each other room share
// a row, so a gene's names stand in the order they came. A group of many folds to the rows of the names held longest.
// Pure: the page and the saved picture draw the same marks.
import type { ReleaseScale } from "../../components/figure/releases";
import { assemblyLines, widthOf } from "../../components/figure/rule";
import type { Band } from "../assemblyBands";
import { entryOfForm, formMark } from "../life/layout";
import type { LifeMark, Role } from "../life/marks";
import { broken, touches, type Span } from "../life/rows";
import { SIGN_PAST, SIGN_ROOM } from "../life/sign";
import { FORM_OF, type KindRun } from "../nameRows";
import { groupedInteger } from "../numbers";
import { heldFor, type GeneGroup, type GeneRow, type GroupKey } from "./model";

/** The rows of a folded group, and how many more are shown with them rather than behind a press. */
export const ROWS = 12;
export const FEW = 2;

/** A rule narrower than this is a phone's: a row is as high as a finger's press, and the note alone names its database. */
const PHONE = 560;
/** A row's height on a phone and elsewhere; in it the words' baseline, the foot of its forms and the height of a band. */
const PITCH = { wide: 32, phone: 44 };
const BASELINE = 15;
const LINE = 22;
const BAND = 20;
/** From the edge of a band to its words. */
const WITHIN = 6;
/** The room over a group's first row: a breath, or without a gutter the line of its title. */
const HEAD = { wide: 12, narrow: 44 };
const FOOT = 10;
/** The room of the press that opens a group, at the end of its title's line. */
const PRESS = 84;
/** Between a name and its database, and between two names on one row. */
const BESIDE = 8;
const APART = 20;

export interface RowPoint {
  key: string;
  row: GeneRow;
  area: { x: number; y: number; width: number; height: number };
  /** Its note's place. */
  x: number;
  y: number;
  /** Where the sign of what a press opens stands: after its words. */
  sign: { x: number; y: number };
}

export interface GroupLayout {
  key: GroupKey;
  /** Its title, and beside it what a folded group shows of what it holds. */
  words: string;
  count: string;
  /** The names it holds, and those shown; `folds`: a press shows the rest, or folds them again. */
  total: number;
  shown: number;
  folds: boolean;
  height: number;
  marks: LifeMark[];
  points: RowPoint[];
  /** The baseline of its title: the first row's in the gutter, else its own line's. */
  title: number;
}

export interface RowsOptions {
  scale: ReleaseScale;
  gutter: number;
  bands: readonly Band[];
  /** The rows of a folded group, where that is not a page's own (`ROWS`). */
  rows?: number;
}

interface Item {
  row: GeneRow;
  /** Its words: where they begin, the name as far as it fits, its database where that has room. */
  x: number;
  name: string;
  database: string | null;
  words: Span;
  /** What it takes of its row: its words and its line. */
  span: Span;
  at: number;
}

/** The groups as the page and its picture head them. */
const TITLES: Record<GroupKey, string> = {
  symbols: "More symbols",
  names: "Other names",
  synonyms: "Synonyms",
  ids: "In other databases",
};

const roleOf = (row: GeneRow): Role => (row.runs.every(({ kind }) => kind === "synonym") ? "row-synonym" : "row-name");

/** A row laid out at the release its name began, or as far before it as the frame's edge makes it stand. */
function itemOf(row: GeneRow, { scale }: RowsOptions): Item {
  const half = scale.step / 2;
  const role = roleOf(row);
  const from = scale.x(row.runs[0]?.from ?? scale.first) - half;
  const to = Math.max(...row.runs.map((run) => scale.x(run.to) + half));
  const room = scale.x1 - scale.x0;
  let name = row.name;
  while (name.length > 1 && widthOf(name, role) > room) name = `${name.slice(0, name.endsWith("…") ? -2 : -1)}…`;
  const beside = widthOf(name, role) + BESIDE + widthOf(row.database, "row-database");
  const database = room >= PHONE && beside <= room ? row.database : null;
  const width = (database === null ? widthOf(name, role) : beside) + SIGN_ROOM;
  const begins = from + (row.runs[0]?.kind === "symbol" ? WITHIN : 0);
  const x = Math.max(scale.x0, Math.min(begins, scale.x1 - width));
  return {
    row,
    x,
    name,
    database,
    words: [x, x + width],
    span: [Math.min(x, from), Math.max(x + width, Math.min(to, scale.x1))],
    at: 0,
  };
}

/** The items each on the first row with room for it; how many rows they take. */
function packed(items: readonly Item[]): number {
  const taken: Span[][] = [];
  for (const item of items) {
    let at = 0;
    while (touches(taken[at] ?? [], item.span, APART)) at += 1;
    (taken[at] ??= []).push(item.span);
    item.at = at;
  }
  return taken.length;
}

/** The items a folded group shows: those held longest, as many as its rows take, in the order they began. */
function longest(items: readonly Item[], most: number): Item[] {
  const ranked = [...items].sort((a, b) => heldFor(b.row) - heldFor(a.row));
  const first = (n: number) => {
    const kept = new Set(ranked.slice(0, n));
    return items.filter((item) => kept.has(item));
  };
  let n = Math.min(most, items.length);
  while (n < items.length && packed(first(n + 1)) <= most) n += 1;
  return first(n);
}

/** A group of rows on the scale of the rule: folded to `ROWS` rows where it has more, unless it is `open`. */
export function layoutGroup(group: GeneGroup, open: boolean, options: RowsOptions): GroupLayout {
  const { scale, gutter, bands, rows: most = ROWS } = options;
  const pitch = scale.x1 - scale.x0 < PHONE ? PITCH.phone : PITCH.wide;
  const head = gutter ? HEAD.wide : HEAD.narrow;
  const all = group.rows.map((row) => itemOf(row, options));
  const folds = packed(all) > most + FEW;
  const items = folds && !open ? longest(all, most) : all;
  const rows = packed(items);
  const height = head + rows * pitch + FOOT;
  const half = scale.step / 2;
  const said = TITLES[group.key];
  const count =
    items.length < all.length
      ? `the ${groupedInteger(items.length)} held longest, of ${groupedInteger(all.length)}`
      : "";
  const lines: LifeMark[] = [];
  const texts: LifeMark[] = [];
  // Where its title stands on a line of its own, no line of an assembly passes through it, nor through its press.
  const boxes: { x0: number; x1: number; y0: number; y1: number }[] = gutter
    ? []
    : [
        { x0: 0, x1: widthOf(said, "words") + (count ? 12 + widthOf(count, "place-label") : 0) + 4, y0: 10, y1: 34 },
        ...(folds ? [{ x0: scale.x1 - PRESS, x1: scale.x1, y0: 10, y1: 34 }] : []),
      ];
  const points: RowPoint[] = [];
  for (const { row, x, name, database, words, span, at } of items) {
    const top = head + at * pitch;
    const y = top + LINE;
    const role = roleOf(row);
    const of = `${group.key}:${row.name}`;
    const [first] = row.runs;
    if (!first) continue;
    const begins = scale.x(first.from) - half;
    const given = (kind: KindRun["kind"]) => ({ of, entry: [entryOfForm(FORM_OF[kind], false)] });
    lines.push({
      type: "line",
      role: "row-tick",
      x1: begins,
      x2: begins,
      y1: y - (first.kind === "symbol" ? BAND : 4),
      y2: y,
      ...given(first.kind),
    });
    for (const { from, to, kind } of row.runs)
      lines.push(
        formMark(FORM_OF[kind], false, [scale.x(from) - half, Math.min(scale.x(to) + half, scale.x1)], y, BAND, of),
      );
    const strongest = given(
      role === "row-synonym" ? "synonym" : (row.runs.find((r) => r.kind !== "synonym") ?? first).kind,
    );
    texts.push({ type: "text", role, x, y: top + BASELINE, text: name, anchor: "start", ...strongest });
    if (database !== null)
      texts.push({
        type: "text",
        role: "row-database",
        x: x + widthOf(name, role) + BESIDE,
        y: top + BASELINE,
        text: database,
        anchor: "start",
        ...strongest,
      });
    boxes.push({ x0: words[0] - 2, x1: words[1], y0: top + BASELINE - 13, y1: top + BASELINE + 4 });
    points.push({
      key: of,
      row,
      area: { x: span[0], y: top, width: Math.max(span[1] - span[0], 24), height: pitch },
      x: (span[0] + span[1]) / 2,
      y: top + pitch,
      sign: { x: words[1] - SIGN_ROOM + SIGN_PAST, y: top + BASELINE - 4 },
    });
  }
  const through = assemblyLines(scale, bands).flatMap((x) =>
    broken(x, [0, height], boxes).map(([y1, y2]): LifeMark => ({
      type: "line",
      role: "assembly",
      x1: x,
      x2: x,
      y1,
      y2,
      entry: ["assembly"],
    })),
  );
  return {
    key: group.key,
    words: said,
    count,
    total: all.length,
    shown: items.length,
    folds,
    height,
    marks: [...through, ...lines, ...texts],
    points: points.sort((a, b) => a.area.y - b.area.y || a.area.x - b.area.x),
    title: gutter ? head + BASELINE : 24,
  };
}
