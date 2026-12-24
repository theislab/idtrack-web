// The rule of releases as marks (DESIGN.md, "The rule"): what stands at the head of every plate, for the page
// (ReleaseRule.tsx) and for a saved picture (components/life/pictureOfLife.ts) alike. From its top: the assemblies'
// names, each a flag at the line where the assembly begins; the words of what is asked (a release, or the span a list
// fits), each over its own post; the axis with a tick a release; under it the releases that have room, each with its
// year in one column. Nothing upright passes the numbers: a line ends at the axis and goes on under them, through the
// plate. Pure.
import type { Band } from "../../lib/assemblyBands";
import { STYLE, type LifeMark, type Role } from "../../lib/life/marks";
import type { ReleaseDates } from "../../lib/releaseDates";
import { assemblyNames, FLAG } from "./assemblyNames";
import { textWidth } from "./labels";
import { labelEvery, type ReleaseScale } from "./releases";

/** A release that is asked for, with its words ("read at 84"). */
export interface RulePost {
  release: number;
  words: string;
}

/** A span of releases, washed through the plate, with the words over it. */
export interface RuleBand {
  first: number;
  last: number;
  words?: string;
  /** Shorter words, where the others are longer than the rule. */
  brief?: string | undefined;
}

type Span = readonly [number, number];

/** The rows of the head, px: the assemblies' names, the words of a post, those of a band; from the lowest of them to
 *  the axis; and the axis with its releases and their years. */
const NAMES_ROW = 16;
export const WORDS_ROW = 18;
const BAND_ROW = 26;
const GAP = 4;
const FOOT = 40;
/** The baselines of the releases and of their years, under the axis. */
const RELEASE_LINE = 20;
const YEAR_LINE = 34;
/** The least room between two labels under the axis, and between the words of two posts. */
const LABEL_GAP = 8;
const WORDS_GAP = 12;
/** The words over a band begin right of an assembly's line that would run through their first letters: how near its
 *  line is one, and the room between the two. */
const FIRST_LETTERS = 24;
const LINE_GAP = 7;

/** The width of a text in the size and the face of its role. */
export function widthOf(text: string, role: Role): number {
  const { size = 12, mono = false, serif = false, weight = 400 } = STYLE[role];
  // The monospaced face advances 0.6 of its size, which the page draws at whole sizes.
  return mono ? text.length * size * 0.602 : textWidth(text, size, serif ? "serif" : "sans", weight);
}

/** What a text takes over and under its baseline. */
export function heightOf(role: Role): { rise: number; fall: number } {
  const rise = Math.max(12, (STYLE[role].size ?? 0) * 0.8);
  return { rise, fall: rise * 0.375 };
}

const within = (x: number, width: number, [lo, hi]: Span): Span => {
  const left = Math.max(lo, Math.min(x - width / 2, hi - width));
  return [left, left + width];
};

const apart = (a: Span, b: Span, gap: number) => a[1] + gap <= b[0] || b[1] + gap <= a[0];

export interface PlacedWords {
  text: string;
  span: Span;
  /** Its row, counted from the one nearest the drawing. */
  row: number;
}

/** The words of the posts, each over its own: in the middle over it, else ending or beginning at it, clear of `lines`
 *  (the assemblies') where one of these is; all on one row where they have room side by side, else a row each, the one
 *  nearest the rule's middle lowest, so that no post passes the words of another. */
export function placeWords(
  posts: readonly { x: number; words: string }[],
  role: Role,
  bounds: Span,
  lines: readonly number[],
): PlacedWords[] {
  const sorted = [...posts].sort((a, b) => a.x - b.x);
  const placesOf = ({ x, words }: { x: number; words: string }): Span[] => {
    const width = widthOf(words, role);
    const places = [x, x + 2.5 - width / 2, x - 2.5 + width / 2].map((middle) => within(middle, width, bounds));
    const clear = places.filter(([a, b]) => !lines.some((line) => line > a - 3 && line < b + 3));
    return clear.length ? clear : places;
  };
  const together = (from: number, before: readonly Span[]): Span[] | null => {
    const post = sorted[from];
    if (!post) return [...before];
    for (const place of placesOf(post)) {
      if (!before.every((other) => apart(other, place, WORDS_GAP))) continue;
      const all = together(from + 1, [...before, place]);
      if (all) return all;
    }
    return null;
  };
  const row = together(0, []);
  if (row) return sorted.map(({ words }, i) => ({ text: words, span: row[i] ?? bounds, row: 0 }));
  const middle = (bounds[0] + bounds[1]) / 2;
  const inward = [...sorted].sort((a, b) => Math.abs(a.x - middle) - Math.abs(b.x - middle));
  return inward.map((post, i) => {
    const places = placesOf(post);
    const free = places.find(([a, b]) => !inward.slice(i + 1).some(({ x }) => x > a - 3 && x < b + 3));
    return { text: post.words, span: free ?? places[0] ?? bounds, row: i };
  });
}

/** A text on as few lines as hold it. */
export function wrapped(text: string, role: Role, room: number): string[] {
  const lines: string[] = [];
  for (const word of text.split(" ")) {
    const longer = [...lines.slice(-1), word].join(" ");
    if (lines.length && widthOf(longer, role) <= room) lines[lines.length - 1] = longer;
    else lines.push(word);
  }
  return lines;
}

/** The releases under the axis that have room, in the order of what they are for: the first and the last, those of the
 *  question, the tens, the fives; each with its year under it where the year is known, both in the middle under its
 *  tick, at the rule's two ends too, where half a year stands past the axis. */
function placeReleases(scale: ReleaseScale, dates: ReleaseDates, asked: readonly number[]) {
  const { releases, first, last } = scale;
  const every = labelEvery(scale.step);
  const order = [
    first,
    last,
    ...asked,
    ...releases.filter((r) => r % (every * 2) === 0),
    ...releases.filter((r) => r % every === 0),
  ].filter((r, i, all) => releases.includes(r) && all.indexOf(r) === i);
  const placed: { release: number; x: number; year: string | null }[] = [];
  const taken: Span[] = [];
  for (const release of order) {
    const x = scale.x(release);
    const year = dates.get(release)?.year.toString() ?? null;
    const half = Math.max(widthOf(String(release), "axis-label"), widthOf(year ?? "", "axis-year")) / 2;
    const span: Span = [x - half, x + half];
    if (!taken.every((other) => apart(other, span, LABEL_GAP))) continue;
    taken.push(span);
    placed.push({ release, x, year });
  }
  return placed;
}

export interface RuleOptions {
  scale: ReleaseScale;
  bands: readonly Band[];
  dates: ReleaseDates;
  posts?: readonly RulePost[] | undefined;
  band?: RuleBand | undefined;
  /** The height of what stands on the axis, under the words (a curve over the releases). */
  over?: number | undefined;
}

export interface RuleLayout {
  height: number;
  /** Where what stands on the axis begins and ends. */
  over: { top: number; bottom: number };
  marks: LifeMark[];
}

/** The places at which the assemblies change. */
export const assemblyLines = (scale: ReleaseScale, bands: readonly Band[]): number[] =>
  bands
    .slice(1)
    .map((band) => scale.x(band.first - 0.5))
    .filter((x) => x >= scale.x0 && x <= scale.x1);

/** The edges of a band of releases. */
export const bandEdges = (scale: ReleaseScale, { first, last }: RuleBand): Span => [
  scale.x(first) - scale.step / 2,
  scale.x(last) + scale.step / 2,
];

/** The rule's height where the width of its plate is not known yet: its words on one row. */
export const ruleHeight = ({ posts, band, over = 0 }: Omit<RuleOptions, "scale" | "bands" | "dates">): number =>
  NAMES_ROW + (posts?.length ? WORDS_ROW : 0) + (band ? (band.words ? BAND_ROW : 0) + GAP : 0) + GAP + over + FOOT;

export function layoutRule({ scale, bands, dates, posts = [], band, over = 0 }: RuleOptions): RuleLayout {
  const { x0, x1, step } = scale;
  const bounds: Span = [x0, x1];
  const marks: LifeMark[] = [];
  const lines = assemblyLines(scale, bands);
  let y = NAMES_ROW;
  const said: { x0: number; x1: number; y0: number; y1: number }[] = [];
  const say = (role: Role, text: string, span: Span, baseline: number) => {
    marks.push({ type: "text", role, x: span[0], y: baseline, text, anchor: "start" });
    const { rise, fall } = heightOf(role);
    said.push({ x0: span[0] - 3, x1: span[1] + 3, y0: baseline - rise, y1: baseline + fall });
  };
  const placed = placeWords(
    posts.map(({ release, words }) => ({ x: scale.x(release), words })),
    "post-words",
    bounds,
    lines,
  );
  const rows = Math.max(0, ...placed.map(({ row }) => row + 1));
  for (const { text, span, row } of placed) say("post-words", text, span, y + (rows - row) * WORDS_ROW - 5);
  // A post begins under its own words.
  const feet = posts.map((post) => {
    const row = placed.find(({ text }) => text === post.words)?.row ?? 0;
    return y + (rows - row) * WORDS_ROW;
  });
  y += rows * WORDS_ROW;
  let bracket: { left: number; right: number; y: number } | null = null;
  if (band) {
    const [left, right] = bandEdges(scale, band);
    const near = lines.find((x) => x > left - LINE_GAP && x < left + FIRST_LETTERS);
    const begin = Math.max(left + FLAG, near === undefined ? x0 : near + LINE_GAP);
    const { words = "", brief = words } = band;
    const wording = widthOf(words, "band-words") > x1 - x0 ? brief : words;
    for (const line of wording ? wrapped(wording, "band-words", x1 - x0) : []) {
      const width = widthOf(line, "band-words");
      say("band-words", line, within(begin + width / 2, width, bounds), y + BAND_ROW - 8);
      y += BAND_ROW;
    }
    bracket = { left, right, y };
    y += GAP;
  }
  const top = y + GAP;
  const axis = top + over;
  const height = axis + FOOT;
  const upright = (role: Role, x: number, from: number, entry: Partial<LifeMark> = {}) => {
    // A line stops where words stand that had no place beside it, and goes on under them.
    const crossed = said.filter((box) => x > box.x0 && x < box.x1 && box.y1 > from).sort((a, b) => a.y0 - b.y0);
    const breaks = [...crossed.flatMap((box) => [box.y0, box.y1]), axis];
    let begin = from;
    breaks.forEach((at, i) => {
      if (i % 2) begin = at;
      else if (at > begin) marks.push({ type: "line", role, x1: x, x2: x, y1: begin, y2: at, ...entry } as LifeMark);
    });
  };
  if (bracket) {
    const { left, right } = bracket;
    marks.unshift({
      type: "rect",
      role: "range",
      x: left,
      y: bracket.y,
      width: right - left,
      height: height - bracket.y,
      entry: ["read"],
    });
    marks.push({ type: "line", role: "post", x1: left, x2: right, y1: bracket.y, y2: bracket.y, entry: ["read"] });
    for (const x of [left, right]) upright("post", x, bracket.y, { entry: ["read"] });
  }
  for (const x of lines) upright("assembly", x, 1, { entry: ["assembly"] });
  const names = assemblyNames(bands, scale);
  bands.forEach((one, i) => {
    const label = names.get(`${String(one.assembly)}-${String(one.first)}`);
    if (!label) return;
    const role = i ? "assembly-name" : "assembly-first";
    marks.push({ type: "text", role, x: label.x, y: 10, text: label.text, anchor: "start", entry: ["assembly"] });
  });
  posts.forEach(({ release }, i) => {
    upright("post", scale.x(release), feet[i] ?? y);
  });
  marks.push({ type: "line", role: "axis", x1: x0, x2: x1, y1: axis, y2: axis });
  const asked = posts.map(({ release }) => release);
  const labels = placeReleases(scale, dates, asked);
  for (const release of scale.releases) {
    const labelled = labels.some((l) => l.release === release);
    const size = labelled ? 7 : release % 5 === 0 ? 4 : step >= 4 ? 3 : 0;
    const x = scale.x(release);
    if (size) marks.push({ type: "line", role: "axis", x1: x, x2: x, y1: axis, y2: axis + size });
  }
  for (const { release, x, year } of labels) {
    const role = asked.includes(release) ? "axis-asked" : "axis-label";
    const text = { type: "text", anchor: "middle", x } as const;
    marks.push({ ...text, role, y: axis + RELEASE_LINE, text: String(release) });
    if (year) marks.push({ ...text, role: "axis-year", y: axis + YEAR_LINE, text: year });
  }
  return { height, over: { top, bottom: axis }, marks };
}
