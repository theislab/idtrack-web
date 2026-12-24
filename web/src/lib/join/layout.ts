// The drawing of two lists joined (DESIGN.md, "Several lists"): every gene goes over from its identifier in the earlier list
// to that in the later one, in the marks of the life line (lib/life/marks.ts): grey while a join of equal names would
// still pair the two, blue from the release at which it no longer does, with a tick where the gene's name changed. Equal
// names of two genes are the one red line, broken, with a cross and its words over it; equal names that nothing shows to be
// one gene are broken too, in grey, because nothing is known against them. After the later date, where no release is meant,
// the rows of one gene are held by a bracket, and a line that leads to several genes parts for them. Pure: the page draws these marks knot by
// knot (components/join/BridgeRows.tsx), a saved picture all of them (components/join/pictureOfBridge.ts).
import { widthOf } from "../../components/figure/rule";
import type { RuleFrame } from "../../components/figure/ReleaseRule";
import type { JoinKeyEntry, LifeMark, Role } from "../life/marks";
import { crossingOf, isOneGene, takeoverOf, type Banks, type BridgeRow, type Knot } from "./bridge";
import type { JoinFeature, JoinPair, Tenure, Side } from "./pairs";
import { alsoWords } from "../list/words";
import { wasWords } from "./atDate";
import { KIND_WORDS, saysAlso } from "./words";

/** The height of a line; and without a gutter, where the names stand over it, on a phone and in a window wider than one,
 *  so that the plate does not halve its height where the gutter begins. */
export const ROW = 24;
export const ROW_UNDER = 44;
export const ROW_CLOSE = 36;
/** The narrowest plate that is wider than a phone's. */
const CLOSE = 609;
/** From the foot of a line to its marks and to the names over them. */
const UNDER_MARK = 8.5;
const UNDER_NAME = 22;
/** The room of the sign that a line opens, and between the names and the lines. */
export const SIGN = 16;
const GAP = 20;
/** What the wash of a list's releases stands over the rule's axis. */
export const EDGE = 8;
/** Between a name and the words beside it. */
const BESIDE = 8;
/** What a bracket or the parting of a line takes, after the later date. */
const LAND = 14;
/** Half a tick, and half the cross on a line that is wrong; where that stands on its way. */
const TICK = 5.5;
const CROSS = 5;
const CROSS_AT = 0.62;

/** A line of a knot that can be opened: its two identifiers, or a pair of equal names that crosses the lines, on the line
 *  of its words. */
export interface BridgeLine {
  key: string;
  top: number;
  height: number;
  /** Where its words stand over it, or in several lines, the base of the first, which the sign that it opens stands
   *  on; null: its words and the sign are in its middle. */
  base: number | null;
  /** Of a pair that crosses the lines: where a press is on it, though its own line of the plate is that of its words. */
  reach?: Reach;
  of: BridgeRow | { across: JoinPair };
}

/** The room of a line that crosses others, as areas: at every point of the way what lies nearer to it than to the line of
 *  a row; and the middle of its cross, where it has one. */
export interface Reach {
  band: string[];
  cross: { x: number; y: number } | null;
}

/** That of a line which goes from `x1` to `x2` over the lines of rows at these heights, from the first to the last. */
function reachOf(x1: number, x2: number, ys: readonly number[]): string[] {
  const [first = 0, last = 0] = [ys[0], ys.at(-1)];
  const xAt = (y: number) => x1 + ((x2 - x1) * (y - first)) / (last - first || 1);
  // From one row's line to the next it is bounded by the middles between it and the two.
  return ys.slice(1).map((to, i) => {
    const from = ys[i] ?? to;
    const [left, right] = [xAt(from), xAt(to)];
    const half = (from + to) / 2;
    return `M${[left, from, right, half, right, to, left, half].map((v) => v.toFixed(1)).join(" ")}Z`;
  });
}

/** The height of a line in a frame. */
const rowIn = ({ width, gutter }: RuleFrame) => (gutter ? ROW : width < CLOSE ? ROW_UNDER : ROW_CLOSE);

export interface KnotLayout {
  height: number;
  /** The lines and what stands on them, and the texts beside them, which do not grow. */
  marks: LifeMark[];
  texts: LifeMark[];
  lines: BridgeLine[];
}

/** A name of a row as it is drawn, with the words beside it. */
interface NameInRow {
  name: string;
  wide: number;
  later: boolean;
  beside: string;
  warns: boolean;
}

/** What a row says: its names, and the words that stand under one of them in lines. */
interface SaidInRow {
  names: NameInRow[];
  under: { later: boolean; text: string; has: number; lines: string[] }[];
}

/** What the lists hold, each where all of it is of one kind: this is said over them, not beside every identifier. */
export type Kinds = Record<Side, Tenure["kind"] | null>;

const PATH = { recorded: "path", transcripts: "path-transcripts", inferred: "path-inferred" } as const;

/** The ink of a pair where a join of equal names finds it, and where it does not. */
function inkOfPair({ meeting, ground }: JoinPair, found: boolean): { role: Role; entry: JoinKeyEntry } {
  if (meeting === "apart") return { role: "apart", entry: "apart" };
  if (meeting === "unsettled") return { role: "unsure", entry: "unsure" };
  return found ? { role: "gene", entry: "met" } : { role: PATH[ground], entry: "followed" };
}

/** A monospaced text that fits its room, cut at its end. */
export function fitted(text: string, room: number): string {
  if (widthOf(text, "gene-id") <= room) return text;
  const each = widthOf("0", "gene-id");
  return `${text.slice(0, Math.max(1, Math.floor(room / each) - 1))}…`;
}

/** The height of a line of words under a name. */
const NOTE = 15;

/** Words in lines, each as wide as its room holds. */
function linesIn(text: string, room: number): string[] {
  const lines: string[] = [];
  for (const word of text.split(" ")) {
    const longer = `${lines.at(-1) ?? ""} ${word}`;
    if (lines.length && widthOf(longer, "side-note") <= room) lines[lines.length - 1] = longer;
    else lines.push(word);
  }
  return lines;
}

/** What stands beside an identifier, in a word or two, the most first, where that has no room: how often its list has it, that it is a tie or has no gene, whose name it was at the
 *  date of its list, and,
 *  of the one that took over, since when. Where its list holds more than one kind, what it is. */
function besideOf(feature: JoinFeature, pair: JoinPair | null, kinds: Kinds): { texts: string[]; warns: boolean } {
  const takeover = pair && takeoverOf(pair);
  const [tenure] = feature.tenures.values();
  const parts = [
    ...(feature.rows.length > 1 ? [`×${String(feature.rows.length)}`] : []),
    ...(feature.status === "tie" ? ["tie"] : []),
    ...(feature.genes.length ? [] : ["no gene"]),
    ...(takeover?.side === feature.side
      ? [`from ${String(takeover.since)}`]
      : tenure && kinds[feature.side] === null && tenure.kind !== "name"
        ? [KIND_WORDS[tenure.kind]]
        : []),
  ];
  const { then } = feature;
  if (then === null) return { texts: [parts.join(" · ")], warns: feature.status === "tie" };
  const was = then.startsWith("ENS") ? [] : [wasWords(then)];
  return { texts: [...was.map((text) => [text, ...parts].join(" · ")), ...was, "was another’s"], warns: true };
}

export function layoutKnot(knot: Knot, banks: Banks, kinds: Kinds, frame: RuleFrame): KnotLayout {
  const { width, gutter, scale } = frame;
  const { left, right } = banks;
  const under = gutter === 0;
  const row = rowIn(frame);
  const { x0, x1, step } = scale;
  const marks: LifeMark[] = [];
  const texts: LifeMark[] = [];
  const lines: BridgeLine[] = [];
  const top = knot.across.length * row;
  /** The row of an identifier; those of the two lists have different keys. */
  const rows = new Map(knot.rows.flatMap((r, i) => [r.left, r.right].flatMap((f) => (f ? [[f.key, i] as const] : []))));
  const rowOf = ({ key }: JoinFeature) => rows.get(key) ?? 0;
  const of = (feature: JoinFeature) => knot.partners.get(feature.key) ?? [];

  /** Whether some of the pairs do not lie level: what holds them stands after the later date. */
  const leans = knot.pairs.some((p) => rowOf(p[left]) !== rowOf(p[right]));
  const bracket = leans && isOneGene(knot);
  // On a phone nothing stands beside the rule: the lines are held on the last few pixels of the page.
  const from = under && leans ? Math.min(x1, width - LAND) : x1;
  const to = from + LAND;
  const mid = from + LAND / 2;
  /** Where the later names end on a phone: before what holds the lines, which would run through them. */
  const end = leans ? from - BESIDE / 2 : width;

  /** What stands with the names of each row: beside them, and under them where that is too long for a line of it. */
  const said = knot.rows.map((line) => saidOf(line));
  const grows = said.map(({ under: words }) => NOTE * Math.max(0, ...words.map(({ lines }) => lines.length)));
  const tops = grows.map((_, i) => top + i * row + grows.slice(0, i).reduce((sum, more) => sum + more, 0));
  const topOf = (i: number) => tops[i] ?? top;
  const heightOf = (i: number) => row + (grows[i] ?? 0);
  /** The middle of a row's line: on a phone it stands under its words. */
  const yOf = (i: number) => topOf(i) + (under ? heightOf(i) - UNDER_MARK : ROW / 2);

  /** Nothing but one such pair: its words and its line are one press. */
  const alone = !knot.pairs.length && knot.rows.length === 1 && knot.across.length === 1;

  knot.rows.forEach((line, i) => {
    const y = yOf(i);
    if (!alone)
      lines.push({
        key: `${line.left?.key ?? ""}-${line.right?.key ?? ""}`,
        top: topOf(i),
        height: heightOf(i),
        base: under ? row - UNDER_NAME : grows[i] ? ROW / 2 + 4.5 : null,
        of: line,
      });
    const own = line.left ? of(line.left) : [];
    const level = own.find((p) => p[right].key === line.right?.key) ?? null;
    const drawn = level ?? own[0];
    if (drawn) {
      const { stretches, changes } = crossingOf(drawn, banks);
      const whole = [{ x1: x0, x2: from, found: drawn.meeting !== "history" }];
      const parts = stretches.length
        ? stretches.map((s) => ({
            x1: scale.x(s.first) - step / 2,
            x2: Math.min(from, scale.x(s.last) + step / 2),
            found: s.found,
          }))
        : whole;
      for (const part of parts) {
        const { role, entry } = inkOfPair(drawn, part.found);
        marks.push({ type: "line", role, x1: part.x1, x2: part.x2, y1: y, y2: y, entry: [entry] });
      }
      for (const release of changes) {
        const x = scale.x(release) - step / 2;
        marks.push({ type: "line", role: "changed", x1: x, x2: x, y1: y - TICK, y2: y + TICK, entry: ["changed"] });
      }
      if (bracket) marks.push({ type: "line", role: "gene", x1: from, x2: mid, y1: y, y2: y, entry: ["held"] });
      else if (leans)
        for (const pair of own) {
          const { role, entry } = inkOfPair(pair, pair.meeting !== "history");
          const at = yOf(rowOf(pair[right]));
          marks.push({ type: "line", role, x1: from, x2: to, y1: y, y2: at, entry: [entry] });
        }
    }
    if (bracket && line.right)
      marks.push({ type: "line", role: "gene", x1: mid, x2: to, y1: y, y2: y, entry: ["held"] });
    texts.push(...textsOf(i));
  });
  if (bracket)
    marks.push({
      type: "line",
      role: "gene",
      x1: mid,
      x2: mid,
      y1: yOf(0) - 0.75,
      y2: yOf(knot.rows.length - 1) + 0.75,
      entry: ["held"],
    });

  knot.across.forEach((pair, i) => {
    const { role, entry } = inkOfPair(pair, true);
    const wrong = pair.meeting === "apart";
    const [i1, i2] = [rowOf(pair[left]), rowOf(pair[right])];
    const [y1, y2] = [yOf(i1), yOf(i2)];
    const [x, y] = [x0 + (from - x0) * CROSS_AT, y1 + (y2 - y1) * CROSS_AT];
    marks.push({ type: "line", role, x1: x0, x2: from, y1, y2, entry: [entry] });
    for (const s of wrong ? [1, -1] : [])
      marks.push({
        type: "line",
        role: "apart-cross",
        x1: x - CROSS,
        x2: x + CROSS,
        y1: y - CROSS * s,
        y2: y + CROSS * s,
        entry: ["apart"],
      });
    const text = `${pair[left].query} and ${pair[right].query} ${wrong ? "are" : "may be"} two genes`;
    const half = widthOf(text, "apart-words") / 2;
    const [lo, hi] = under ? [SIGN, width] : [x0, x1];
    texts.push({
      type: "text",
      role: wrong ? "apart-words" : "words",
      x: Math.max(lo + half, Math.min(x, hi - half)),
      y: (i + 1) * row - 8,
      text,
      anchor: "middle",
      entry: [entry],
    });
    lines.push({
      key: `across ${pair.key}`,
      top: i * row,
      height: alone ? 2 * row : row,
      base: under ? row - 8 : null,
      // Where nothing else can be pressed, its line of the plate holds all of it.
      ...(alone
        ? {}
        : { reach: { band: reachOf(x0, from, between(i1, i2).map(yOf)), cross: wrong ? { x, y } : null } }),
      of: { across: pair },
    });
  });
  lines.sort((x, y) => x.top - y.top);
  return { height: topOf(0) + knot.rows.reduce((sum, _, i) => sum + heightOf(i), 0), marks, texts, lines };

  /** The names of a row and the words with each. */
  function saidOf(line: BridgeRow): SaidInRow {
    const own = line.left ? of(line.left) : [];
    const level = own.find((p) => p[right].key === line.right?.key) ?? null;
    const both = line.left !== null && line.right !== null;
    const room = under ? (both ? (end - SIGN - BESIDE) / 2 : end - SIGN) : gutter - GAP;
    const names: NameInRow[] = [];
    const below: SaidInRow["under"] = [];
    const put = (feature: JoinFeature, later: boolean, pair: JoinPair | null) => {
      const { texts: notes, warns } = besideOf(feature, pair, kinds);
      const has = room - (later || under ? 0 : SIGN);
      const name = fitted(feature.query, has);
      const wide = widthOf(name, "gene-id");
      const fits = (text: string) => widthOf(text, "side-note") + BESIDE + wide <= has;
      const also = saysAlso(feature, later ? line.left : null) ? alsoWords(feature) : "";
      const [most = ""] = notes;
      const together = [most, also].filter(Boolean).join(" · ");
      const beside = also && !warns && fits(together) ? together : (notes.find(fits) ?? "");
      names.push({ name, wide, later, beside, warns });
      if (also && beside !== together) below.push({ later, text: also, has, lines: [] });
    };
    if (line.left) put(line.left, false, level ?? own[0] ?? null);
    if (line.right) put(line.right, true, level ?? of(line.right)[0] ?? null);
    // On a phone the words of one of the two have the whole width.
    const wide = under && below.length === 1 ? end - SIGN : null;
    return { names, under: below.map((one) => ({ ...one, lines: linesIn(one.text, wide ?? one.has) })) };
  }

  /** The identifiers of a row and what stands with them: at the outer ends of the plate, the names against the lines;
   *  on a phone over the line, each at its end. */
  function textsOf(i: number): LifeMark[] {
    const y = topOf(i) + (under ? row - UNDER_NAME : ROW / 2 + 4.5);
    const { names, under: below } = said[i] ?? { names: [], under: [] };
    // A name stands against its line, or on a phone at its end of the page.
    const innerOf = (later: boolean) => (under ? (later ? end : SIGN) : later ? x1 + GAP : x0 - GAP);
    const anchorOf = (later: boolean) => (under !== later ? "start" : "end");
    return [
      ...names.flatMap(({ name, wide, later, beside, warns }): LifeMark[] => {
        const inner = innerOf(later);
        const own: LifeMark = { type: "text", role: "gene-id", x: inner, y, text: name, anchor: anchorOf(later) };
        if (!beside) return [own];
        const outer = under ? inner + (later ? -1 : 1) * (wide + BESIDE) : later ? width : SIGN;
        return [
          own,
          {
            type: "text",
            role: warns ? "side-tie" : "side-note",
            x: outer,
            y: y - 0.5,
            text: beside,
            anchor: later ? "end" : "start",
          },
        ];
      }),
      ...below.flatMap(({ later, lines: words }) =>
        words.map((text, k): LifeMark => ({
          type: "text",
          role: "side-note",
          x: innerOf(later),
          y: y + (k + 1) * NOTE - 0.5,
          text,
          anchor: anchorOf(later),
        })),
      ),
    ];
  }
}

/** The numbers from one to another, both among them. */
const between = (from: number, to: number): number[] =>
  Array.from({ length: Math.abs(to - from) + 1 }, (_, i) => from + i * Math.sign(to - from));

/** The line that stands for the pairs whose identifiers are equal in both lists. */
export function layoutFold(
  words: { left: string; right: string },
  frame: RuleFrame,
): KnotLayout & Pick<BridgeLine, "base"> {
  const { width, gutter, scale } = frame;
  const under = gutter === 0;
  const { x0, x1 } = scale;
  const height = rowIn(frame);
  const [y, base] = under ? [height - 10, height - UNDER_NAME] : [ROW / 2, ROW / 2 + 4.5];
  return {
    height,
    base: under ? base : null,
    marks: [-4, 0, 4].map((dy) => ({
      type: "line",
      role: "gene",
      x1: x0,
      x2: x1,
      y1: y + dy,
      y2: y + dy,
      entry: ["met"],
    })),
    texts: [
      {
        type: "text",
        role: "post-words",
        x: under ? SIGN : x0 - GAP,
        y: base,
        text: words.left,
        anchor: under ? "start" : "end",
      },
      {
        type: "text",
        role: "words",
        x: under ? width : x1 + GAP,
        y: base,
        text: words.right,
        anchor: under ? "end" : "start",
      },
    ],
    lines: [],
  };
}
