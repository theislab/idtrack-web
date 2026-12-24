// What the drawing of a life is made of (DESIGN.md, "The life line"): flat marks, each with a role, in the order drawn.
// The roles' strokes, sizes and faces are written here once; the page paints them with the theme's inks (the class of
// the role's tone, life.css), a saved picture with the light theme's (lib/life/picture.ts), so that the two are one
// drawing.

import { snap } from "../path/geometry";

/** The inks of a life, each a colour token of the page. */
export type Tone =
  | "ink"
  | "quiet"
  | "gene"
  | "history"
  | "event"
  | "asked"
  | "asked-text"
  | "assembly"
  | "paper"
  | "band"
  | "wash"
  | "strip"
  | "trace"
  | "lane"
  | "range"
  | "tie"
  | "apart";

/** The sizes of a symbol as a large word, the largest first. */
export const SYMBOL_SIZES = ["display", "large", "middle", "small", "text"] as const;
export type SymbolSize = (typeof SYMBOL_SIZES)[number];
type SymbolRole =
  `symbol-${SymbolSize}` | `symbol-${SymbolSize}-now` | `symbol-${SymbolSize}-asked` | `symbol-${SymbolSize}-other`;

export type Role =
  /** The change of assembly: a hairline, and its name; the first assembly's name has no line. */
  | "assembly"
  | "assembly-name"
  | "assembly-first"
  /** A gene where Ensembl lists it. */
  | "gene"
  /** What IDTrack followed: a gene's own history or a recorded link; a successor by transcripts; an inferred link. */
  | "path"
  | "path-transcripts"
  | "path-inferred"
  /** A change of name of the gene followed: a stroke across the path. */
  | "renamed"
  /** An event of a gene's page, where nothing is followed. */
  | "record"
  | "event"
  /** An event with gene IDs that are not drawn, and its plus; one whose genes a press closes again, its minus; and what
   *  is written beside an event that can be pressed. */
  | "event-open"
  | "event-more"
  | "event-less"
  | "node-words"
  /** The sign of a mark that a press opens more of: a plus. */
  | "more"
  /** The cross that closes what a step added. */
  | "close"
  /** A name of a gene over the releases it holds at, by what it is of the gene (model.ts, `Form`): a full band where it is
   *  the symbol, a strip where it is another name or an ID, a hairline where it is only a synonym; a second symbol at the
   *  releases of another, at the foot of that one's band. */
  | "name-band"
  | "name-strip"
  | "name-line"
  | "name-second"
  | "name-post"
  | "name"
  | "name-now"
  /** The same of the identifier asked. */
  | "asked-band"
  | "asked-strip"
  | "asked-line"
  | "asked-post"
  | "asked"
  | "asked-id"
  /** The identifier asked in words, where it was never the gene's symbol. */
  | "beside"
  /** The question: the release read and the release asked. */
  | "post"
  | "post-words"
  | "read"
  | "end"
  | "end-name"
  /** An answer at the end of its line in a saved picture (components/answer/ends.ts): the only one, one of a few and
   *  one of many; and the gene it is of. */
  | "answer-only"
  | "answer-id"
  | "answer-row"
  | "answer-of"
  | "tie"
  /** The ground a text stands on where it has no place beside the lines: they pass behind it. */
  | "ground"
  /** A candidate not taken. */
  | "aside-end"
  | "aside-name"
  /** The gene ID a lane is called by, and the drawing's quiet words. */
  | "gene-id"
  | "words"
  /** A gene's page (lib/gene/): its symbols as large words, at one of four sizes, the one of its last release strong;
   *  the versions of its ID as numbers, the one the address names; and its place on each assembly. */
  | SymbolRole
  | "version"
  | "version-asked"
  | "place"
  | "place-label"
  /** Its rows: a name over its releases, which begin at a tick; a synonym; and the database that gives it. */
  | "row-name"
  | "row-synonym"
  | "row-database"
  | "row-tick"
  /** Two lists joined (lib/join/layout.ts): the release at which a gene's name changed, a tick; equal names of two genes,
   *  the cross on their line and its words; equal names of which one has no gene; and what stands beside a name. */
  | "changed"
  | "apart"
  | "apart-cross"
  | "apart-words"
  | "unsure"
  | "side-note"
  | "side-tie"
  /** The names of a list (components/batch/laneMarks.ts, headMarks.ts): the releases that have a name, those at
   *  which it is another gene's, the many names of a long list as hairlines, and the line of how many each release has. */
  | "lane"
  | "lane-other"
  | "outline"
  | "sum"
  /** An organism's gene IDs (components/explore/pictureOfOrganism.ts): the layer the data begin with, an edge between two
   *  layers, the outer edges, the words on a layer, a count, and the ticks of what a release changed. */
  | "layer-first"
  | "layer-edge"
  | "layer-outer"
  | "layer-words"
  | "count"
  | "tick-new"
  | "tick-retired"
  | "tick-event"
  /** The home's rings (lib/explore/disc.ts): a release, every tenth, the first and the last; the followed gene's names at
   *  the ends of its path and the words of its change of name; and the ground of what stands over the rings. */
  | "ring"
  | "ring-tenth"
  | "ring-end"
  | "path-name"
  | "path-words"
  | "path-ground"
  | "arc-ground"
  /** The rule (components/figure/rule.ts): its axis, the releases under it, those of the question, and their years; the
   *  span of releases asked for, and its words. */
  | "axis"
  | "axis-label"
  | "axis-asked"
  | "axis-year"
  | "range"
  | "band-words";

export interface Style {
  fill?: Tone;
  stroke?: Tone;
  /** The share of its ink a stroke has (none: all of it). */
  alpha?: number;
  width?: number;
  dash?: string;
  round?: boolean;
  size?: number;
  mono?: boolean;
  serif?: boolean;
  weight?: number;
}

/** The drawing's three strokes: a hairline, a gene, what is followed (tokens.css `--thread-1` … `--thread-3`). */
const HAIR = 1;
const GENE = 1.5;
const PATH = 3;

/** The two sizes of the drawing's text (tokens.css `--text-2xs`, `--text-sm`): the axis and the assemblies, and all
 *  that names or says something. */
export const SMALL = 11;
const TEXT = 13.5;
/** A date that a plate answers with, in the face of the titles, and a sum (tokens.css `--text-xl`). */
const DATE = 22;
/** The followed gene's names on the rings (tokens.css `--text-md`). */
const NAME = 15;
/** A gene's symbol as a large word (tokens.css `--text-2xl`, `--text-xl`, `--text-lg`, `--text-sm`). */
const WORD: Record<SymbolSize, number> = { display: 40, large: 28, middle: 22, small: 17, text: TEXT };

/** Its weights (tokens.css): what is said, the question, and what is answered or asked. */
const MEDIUM = 520;
const STRONG = 640;

/** A name as a large word: a symbol, the present one, the identifier asked, and any other of an answer. */
const WORDS = Object.fromEntries(
  SYMBOL_SIZES.flatMap((size): [SymbolRole, Style][] => [
    [`symbol-${size}`, { fill: "ink", size: WORD[size] }],
    [`symbol-${size}-now`, { fill: "ink", size: WORD[size], weight: STRONG }],
    [`symbol-${size}-asked`, { fill: "asked-text", size: WORD[size] }],
    [`symbol-${size}-other`, { fill: "quiet", size: WORD[size] }],
  ]),
) as Record<SymbolRole, Style>;

export const STYLE: Record<Role, Style> = {
  assembly: { stroke: "assembly", width: HAIR },
  "assembly-name": { fill: "assembly", size: SMALL, mono: true },
  "assembly-first": { fill: "quiet", size: SMALL, mono: true },
  gene: { stroke: "gene", width: GENE },
  path: { stroke: "history", width: PATH },
  "path-transcripts": { stroke: "history", width: PATH, dash: "7 4" },
  "path-inferred": { stroke: "history", width: PATH, dash: "0.1 5", round: true },
  renamed: { stroke: "history", width: GENE },
  record: { stroke: "gene", width: GENE },
  event: { fill: "event" },
  "event-open": { fill: "paper", stroke: "event", width: GENE },
  "event-more": { stroke: "event", width: GENE },
  "event-less": { stroke: "paper", width: GENE },
  more: { stroke: "quiet", width: HAIR },
  "node-words": { fill: "ink", size: TEXT, weight: MEDIUM },
  close: { stroke: "quiet", width: GENE },
  "name-band": { fill: "band" },
  "name-strip": { fill: "trace" },
  "name-line": { stroke: "quiet", width: HAIR },
  "name-second": { fill: "trace" },
  "name-post": { stroke: "quiet", width: HAIR },
  name: { fill: "quiet", size: TEXT },
  "name-now": { fill: "ink", size: TEXT, weight: STRONG },
  "asked-band": { fill: "wash" },
  "asked-strip": { fill: "strip" },
  "asked-post": { stroke: "asked", width: HAIR },
  asked: { fill: "asked-text", size: TEXT, weight: STRONG },
  beside: { fill: "asked-text", size: TEXT },
  "asked-line": { stroke: "asked", width: HAIR },
  "asked-id": { fill: "asked-text", size: TEXT, mono: true, weight: STRONG },
  post: { stroke: "ink", width: HAIR },
  "post-words": { fill: "ink", size: TEXT, weight: MEDIUM },
  read: { fill: "paper", stroke: "history", width: GENE },
  end: { fill: "history" },
  "end-name": { fill: "ink", size: TEXT, mono: true, weight: STRONG },
  "answer-only": { fill: "ink", size: WORD.middle, mono: true, weight: MEDIUM },
  "answer-id": { fill: "ink", size: WORD.small, mono: true, weight: MEDIUM },
  "answer-row": { fill: "ink", size: TEXT, mono: true, weight: MEDIUM },
  "answer-of": { fill: "ink", size: 15 },
  tie: { fill: "tie", size: TEXT, weight: MEDIUM },
  ground: { fill: "paper" },
  "aside-end": { fill: "paper", stroke: "quiet", width: GENE },
  "aside-name": { fill: "quiet", size: TEXT, mono: true },
  "gene-id": { fill: "ink", size: TEXT, mono: true },
  words: { fill: "quiet", size: TEXT },
  ...WORDS,
  version: { fill: "quiet", size: SMALL, mono: true },
  "version-asked": { fill: "asked-text", size: SMALL, mono: true, weight: STRONG },
  place: { fill: "ink", size: SMALL, mono: true },
  "place-label": { fill: "quiet", size: SMALL },
  "row-name": { fill: "ink", size: TEXT, mono: true, weight: MEDIUM },
  "row-synonym": { fill: "ink", size: TEXT, mono: true },
  "row-database": { fill: "quiet", size: SMALL },
  "row-tick": { stroke: "ink", width: HAIR },
  changed: { stroke: "ink", width: GENE },
  apart: { stroke: "apart", width: GENE, dash: "4 3" },
  "apart-cross": { stroke: "apart", width: GENE },
  "apart-words": { fill: "apart", size: TEXT, weight: MEDIUM },
  unsure: { stroke: "gene", width: GENE, dash: "4 3" },
  "side-note": { fill: "quiet", size: SMALL },
  "side-tie": { fill: "tie", size: SMALL, weight: MEDIUM },
  lane: { fill: "lane" },
  "lane-other": { stroke: "asked", width: HAIR },
  outline: { fill: "asked" },
  sum: { stroke: "ink", width: GENE },
  "layer-first": { fill: "band" },
  "layer-edge": { stroke: "gene", width: HAIR },
  "layer-outer": { stroke: "ink", width: GENE },
  "layer-words": { fill: "ink", size: TEXT },
  count: { fill: "ink", size: DATE, weight: MEDIUM, mono: true },
  "tick-new": { stroke: "ink", width: HAIR },
  "tick-retired": { stroke: "quiet", width: HAIR },
  "tick-event": { stroke: "event", width: HAIR },
  ring: { stroke: "ink", width: HAIR, alpha: 0.17 },
  "ring-tenth": { stroke: "ink", width: HAIR, alpha: 0.42 },
  "ring-end": { stroke: "ink", width: HAIR, alpha: 0.7 },
  "path-name": { fill: "history", size: NAME, mono: true, weight: STRONG },
  "path-words": { fill: "history", size: SMALL, mono: true },
  "path-ground": { stroke: "paper", width: PATH + 4 },
  "arc-ground": { stroke: "paper", width: SMALL + 1 },
  axis: { stroke: "ink", width: HAIR },
  "axis-label": { fill: "quiet", size: SMALL, mono: true },
  "axis-asked": { fill: "ink", size: SMALL, mono: true, weight: STRONG },
  "axis-year": { fill: "quiet", size: SMALL, mono: true },
  range: { fill: "range" },
  "band-words": { fill: "ink", size: DATE, serif: true },
};

/** The entries of the Key, in its one order; a mark belongs to the entries that name it, and no line, band or dot is
 *  drawn without one (tests/figureKeys.test.tsx). */
export const KEY_ORDER = [
  "path",
  "link",
  "asked",
  "asked-strip",
  "asked-line",
  "asked-id",
  "name",
  "name-second",
  "name-strip",
  "name-line",
  "renamed",
  "gene",
  "version",
  "event",
  "aside",
  "none",
  "more",
  "assembly",
] as const;
export type KeyEntry = (typeof KEY_ORDER)[number];
/** The entries of the Key of two lists joined, in its order. */
export const JOIN_KEY_ORDER = ["met", "followed", "changed", "held", "apart", "unsure", "fits"] as const;
export type JoinKeyEntry = (typeof JOIN_KEY_ORDER)[number];
/** The entries of the Key of a list, in its order. */
export const LIST_KEY_ORDER = ["found", "other", "since", "outline", "sum", "read", "bracket"] as const;
export type ListKeyEntry = (typeof LIST_KEY_ORDER)[number];

/** The entries of the Key of the rings, in its order; those they share with a life are a life's. */
export const RINGS_KEY_ORDER = ["ring", "new", "retired", "split", "through"] as const;
export type RingsKeyEntry = (typeof RINGS_KEY_ORDER)[number];

interface Drawn {
  role: Role;
  /** The point it belongs to (its key), which lights it. */
  of?: string;
  /** The entries of the Key that name it. */
  entry?: readonly (KeyEntry | JoinKeyEntry | ListKeyEntry | RingsKeyEntry)[];
  /** The share of its ink, where one line stands for several of which not all are there. */
  opacity?: number;
  /** It stands where it is laid out, on no whole pixels: a mark about a centre. */
  exact?: boolean;
}

/** A text with `href` is a lane's gene ID, which leads to its gene's page; with `here`, the ID of the page it is on. */
export type LifeMark = Drawn &
  (
    | { type: "line"; x1: number; y1: number; x2: number; y2: number }
    | { type: "path"; d: string }
    | { type: "rect"; x: number; y: number; width: number; height: number }
    | { type: "circle"; cx: number; cy: number; r: number }
    | {
        type: "text";
        x: number;
        y: number;
        text: string;
        anchor: "start" | "middle" | "end";
        href?: string;
        /** What the link leads to, where that is not the page of a gene ID: the page of a name, or the databases of a gene. */
        page?: "name" | "databases";
        here?: boolean;
        /** The arc its middle line follows, its middle at the arc's. */
        along?: string;
      }
  );

/** The width of a role's stroke in whole device pixels at the screen's ratio (tokens.css gives `--thread-2` the same),
 *  or none: the three weights stay three, and each is crisp. */
export function weightOf(role: Role, dpr: number): number | undefined {
  const width = STYLE[role].width;
  return width === undefined ? undefined : Math.max(1, Math.round(width * dpr)) / dpr;
}

/** A mark with its lines and edges on whole device pixels at the screen's ratio, so that none is soft: a level or an
 *  upright stroke's centre by its weight, the end of a stroke and the side of a box on a whole pixel. A link's path holds
 *  coordinates alone (`M`, `H`, `V`, `Q`), each placed as its stroke's centre is. */
export function crisp(mark: LifeMark, dpr: number): LifeMark {
  if (mark.exact) return mark;
  const width = STYLE[mark.role].width ?? HAIR;
  const centre = (v: number) => snap(v, width, dpr);
  const edge = (v: number) => Math.round(v * dpr) / dpr;
  switch (mark.type) {
    case "line": {
      const [x, y] = [mark.x1 === mark.x2 ? centre : edge, mark.y1 === mark.y2 ? centre : edge];
      return { ...mark, x1: x(mark.x1), x2: x(mark.x2), y1: y(mark.y1), y2: y(mark.y2) };
    }
    case "path":
      return { ...mark, d: mark.d.replace(/-?\d+(?:\.\d+)?/g, (v) => String(centre(Number(v)))) };
    case "rect": {
      // A filled one ends on a pixel's edge, an outline's stroke lies on whole pixels.
      const at = STYLE[mark.role].stroke ? centre : edge;
      const [x, y] = [at(mark.x), at(mark.y)];
      return { ...mark, x, y, width: at(mark.x + mark.width) - x, height: at(mark.y + mark.height) - y };
    }
    case "circle":
      // It stands on the path, its middle on the path's.
      return { ...mark, cx: snap(mark.cx, HAIR, dpr), cy: snap(mark.cy, PATH, dpr) };
    case "text":
      return mark;
  }
}

/** A mark `by` px lower: a part of a picture at its place under another. */
export function lowered(mark: LifeMark, by: number): LifeMark {
  switch (mark.type) {
    case "line":
      return { ...mark, y1: mark.y1 + by, y2: mark.y2 + by };
    case "circle":
      return { ...mark, cy: mark.cy + by };
    case "path":
      // The second number of a point, and that of an upright step.
      return {
        ...mark,
        d: mark.d.replace(/([V,])(-?[\d.]+)/g, (_, sign: string, y: string) => sign + String(Number(y) + by)),
      };
    default:
      return { ...mark, y: mark.y + by };
  }
}

export type TextMark = Extract<LifeMark, { type: "text" }>;

/** A gene ID of a lane, which the page sets over the drawing as a link. */
export const isId = (mark: LifeMark): mark is TextMark => mark.type === "text" && mark.href !== undefined;
