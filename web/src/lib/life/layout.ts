// The layout of a life (DESIGN.md, "The life line"): from the model to flat marks at any width. One plain rule of the
// graph's releases, always level; a lane for each gene ID; each lane has its names over its line, its answer under it,
// and between two lanes a row for the words of what joins them. Nothing is placed by eye: every text takes the first
// free place of its region (rows.ts), and a region is as high as its rows, so no width and no answer makes two texts
// touch. Pure: the page, the saved picture and the tests share it.
import { gutterOf, ruleSpan } from "../../components/figure/gutter";
import { releaseScale, type ReleaseScale } from "../../components/figure/releases";
import { assemblyLines, heightOf, placeWords, widthOf, WORDS_ROW, type RulePost } from "../../components/figure/rule";
import type { Band } from "../assemblyBands";
import { stableId } from "../path/steps";
import { STYLE, SYMBOL_SIZES, type KeyEntry, type LifeMark, type Role, type SymbolSize } from "./marks";
import {
  ABOVE,
  formsOf,
  nodeKey,
  nodesOf,
  without,
  type Form,
  type LifeLane,
  type LifeLink,
  type LifeModel,
  type LifeNode,
  type NameRun,
  type Run,
  type Side,
} from "./model";
import { TEXT_CLEAR, after, before, broken, Rows, touches, type Span } from "./rows";
import type { Note } from "../note";
import type { Press } from "./open";
import { leftOut, nodeForms } from "./words";

/** How a drawing gives the answers at the ends of its lines. */
export interface AnswerOptions {
  /** The width of their column at the rule's right; 0: each stands under the end of its line. */
  column: number;
  /** What an answer takes at the end of its line, over a drawing with words on its lines or without: its height from the
   *  line down, and its width. */
  room: (lane: LifeLane, words: boolean) => { height: number; width: number };
  /** It is drawn for a sheet of paper, where nothing is pressed: rows without words stand closer, so that many genes
   *  and their rule share one sheet. */
  paper?: boolean;
}

export interface LifeOptions {
  width: number;
  /** The rule it stands under, where that is not one of its own over the frame (`ruleSpan`): a row opened in a list. */
  on?: { gutter: number; scale: ReleaseScale } | undefined;
  releases: readonly number[];
  bands: readonly Band[];
  /** The words of the question stand over this drawing, each over its post (a row of a list of lives, whose one rule
   *  is of no one question); else the rule over it says them (`postsOf`). */
  words?: boolean;
  /** Other words stand in the gutter (a row of Explore's first page): the drawing writes no gene's ID
   *  there. */
  gutterTaken?: boolean;
  /** The most rows of names over a line, where that is not a drawing's own (`NAME_ROWS`). */
  nameRows?: number;
  /** The gene whose page it is, by its lane: its symbols are large words over its line, and its versions numbers under
   *  it, the one the page's address names (`version`) marked. */
  subject?: { lane: number; version: number | null } | undefined;
  /** The plate of an answer: the names of its genes are words as large as its height lets them be, and what is returned
   *  stands on the page at the end of its gene's line, in a column of `column` px after the rule, or under the line
   *  where there is none (0). `room`: what it takes there from the line, by whether the names are words. */
  answer?: AnswerOptions | undefined;
}

/** The box of a text, at which an upright line stops. */
export interface Box {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
}

/** What can be pointed at, and where its note stands. */
export interface LifePoint {
  key: string;
  /** What its marks belong to, where that is not its key: one name can be pointed at in several places. */
  marks?: string;
  of:
    | { type: "read"; lane: number }
    | { type: "lane"; lane: number }
    | { type: "name"; lane: number; run: NameRun }
    | { type: "link"; link: number }
    | { type: "end"; lane: number }
    | { type: "node"; lane: number; side: Side; release: number }
    | { type: "added" };
  /** The box pointed at, or the line followed by a finger's width. */
  area: { x: number; y: number; width: number; height: number } | { d: string };
  /** The note's place. */
  x: number;
  y: number;
  /** What it says, where the model of the drawing does not hold it; and what a press on it gives. */
  note?: Note | undefined;
  press?: Press | null;
  /** From where to where the words of a split or a merge may stand. */
  room?: Span | undefined;
}

/** What a step added, laid out under the drawing (lib/life/opened.ts): the lines that lead to it, which lie under the
 *  drawing's own marks, and its own. */
export interface AddedPart {
  key: string;
  /** Where it begins, from the drawing's head, and how high it is. */
  top: number;
  height: number;
  /** What lies under everything: the lines of the assemblies. */
  ground: LifeMark[];
  joins: LifeMark[];
  marks: LifeMark[];
}

export interface LifeLayout {
  width: number;
  height: number;
  scale: ReleaseScale;
  /** The room before the rule. */
  gutter: number;
  /** Whether the gene IDs stand there (else under their lines). */
  labelled: boolean;
  marks: LifeMark[];
  points: LifePoint[];
  /** The boxes of its texts. */
  boxes: Box[];
  /** The line of each lane. */
  lines: number[];
  /** Where the answer of each lane stands: at its line, or under it where no column stands beside the drawing. */
  ends: number[];
  /** The symbols of the page's gene that have no room over its line. */
  hidden: readonly NameRun[];
  /** The size of an answer's words (null: too many genes for words); whether each name of today has its place; and the
   *  genes on which the identifier asked, once their symbol, has none in its band. */
  words: SymbolSize | null;
  whole: boolean;
  missed: number;
  /** What the steps added, in their order; the genes they leave pale. */
  added: AddedPart[];
  pale: ReadonlySet<string>;
}

/** Every mark of a drawing with what was added to it, in the order drawn. */
export const marksOf = ({ marks, added }: LifeLayout): LifeMark[] => [
  ...marks.filter(isGround),
  ...added.flatMap((part) => [...part.ground, ...part.joins]),
  ...marks.filter((mark) => !isGround(mark)),
  ...added.flatMap((part) => part.marks),
];

/** The lines of the assemblies, which lie under all that is drawn. */
export const isGround = (mark: LifeMark): boolean => mark.role === "assembly";

/** The rows' heights: a name over its line, a text under it, the words between two lanes. */
const NAME_ROW = 23;
const NAME_BOX = 20;
const NAME_FOOT = 5;
const UNDER_ROW = 19;
const GAP_ROW = 22;
/** From the head of the drawing, or from the words over it, to the first lane. */
const HEAD = 12;
/** The most rows of names over a line, of texts under it, of words between two lanes. */
const NAME_ROWS = 3;
const UNDER_ROWS = 6;
const WORDS_ROWS = 8;
const RADIUS = 9;
/** Where the words of a gap's row stand in it, and a link that runs across under its words, clear of their feet. */
const WORDS_LINE = 14;
const ACROSS_WORDS = 12;
const ACROSS = 19.5;
/** The room between two lanes beside what stands in it. */
const BREATH = 18;

/** The band of a symbol written as a large word, at each of its sizes, and the room of the word in it. */
const WORD_BOX: Record<SymbolSize, number> = { display: 58, large: 40, middle: 34, small: 28, text: NAME_BOX };
const WORD_PAD = 8;

/** An answer's plate: the height its drawing shares out to what it holds, and the height from which its genes stand
 *  without words over their lines, beside a column of answers and with the answers under the lines; the band of a symbol there; the row of the identifier asked over its bands; from an
 *  answer's middle, which stands on its gene's line, to the foot of the one before, with words and without; the room
 *  between two genes, with words and without; and from a line to the answer under it, where no column stands beside the drawing. */
const ANSWER_HEIGHT = 300;
const ANSWER_MOST = 440;
const UNDER_MOST = 640;
const SLIM_BOX = 8;
const ASKED_ROW = 19;
/** A strip: its height, on bands without words too, and the height over which it can be pointed at; and by how much the
 *  words over one stand higher than in a band. */
export const STRIP = 4;
const SLIM_STRIP = 3;
const STRIP_REACH = 12;
const OVER_STRIP = 1.5;
const ANSWER_HEAD = 18;
const SLIM_HEAD = 12;
const UNDER_HEAD = 14;
const ANSWER_BREATH = 12;
const SLIM_BREATH = 7;
/** Between two gene IDs in the gutter, so that each can be read and pressed; and on paper, where they are only read. */
const GUTTER_ROW = 24;
const PAPER_ROW = 16;
/** Where the mark of an event stands in its row of a gap, and how far about it it is pressed. */
const NODE_LINE = 10;
const NODE_REACH = 12;
/** Where the letters of a row under a line stand. */
const underLine = (line: number, row: number): number => line + 6 + (row + 1) * UNDER_ROW - 5;
/** What a finger reaches of a gene ID under its line, from the foot of its letters on (life.css, `life__gene--under`). */
export const ID_REACH = 18;
const PAPER_BREATH = 2;

/** The question of a life: the release read and the release asked, each with its words; one post where they are one. */
export function postsOf({ read, asked, returned }: LifeModel): RulePost[] {
  if (!read || asked === null) return [];
  return posts(read, asked, returned ? "" : ": no gene");
}

/** The question before its answer: the release asked, and the release read where the question names it. */
export function postsAsked(read: number | null, asked: number): RulePost[] {
  return read === null
    ? [{ release: asked, words: `asked at ${String(asked)}` }]
    : posts({ release: read, label: String(read) }, asked, "");
}

function posts(read: { release: number; label: string }, asked: number, became: string): RulePost[] {
  const at = `asked at ${String(asked)}${became}`;
  return read.release === asked
    ? [{ release: asked, words: `read and ${at}` }]
    : [
        { release: read.release, words: `read at ${read.label}` },
        { release: asked, words: at },
      ];
}

const round = (n: number) => Math.round(n * 100) / 100;

/** The path of a recorded link: level out of the first gene, down between the two releases, level into the second. */
export function elbow(x0: number, y0: number, xm: number, x1: number, y1: number): string {
  const r = Math.min(RADIUS, Math.abs(y1 - y0) / 2) * Math.sign(y1 - y0);
  return (
    `M${String(round(x0))},${String(round(y0))}Q${String(round(xm))},${String(round(y0))} ${String(round(xm))},${String(round(y0 + r))}` +
    `V${String(round(y1 - r))}Q${String(round(xm))},${String(round(y1))} ${String(round(x1))},${String(round(y1))}`
  );
}

/** The stroke of what is followed, by what carries it. */
const strokeOf = (by: "recorded" | "transcripts" | "place" | "shared"): Role =>
  by === "recorded" ? "path" : by === "transcripts" ? "path-transcripts" : "path-inferred";

/** A link with where it runs: down at `xOut` out of its first lane, and, for one that crosses releases between two
 *  lanes, across to `xIn` in the row of its words. */
interface Route {
  link: LifeLink;
  index: number;
  down: boolean;
  /** Where it leaves its first lane, turns, and comes to its second. */
  x0: number;
  xm: number;
  xIn: number;
  /** The gap (between lane `zone` and the next) where it turns and its words stand. */
  zone: number;
  /** Its row of words there, and where its level part runs. */
  row: number;
}

interface Text {
  role: Role;
  text: string;
  row: number;
  x: number;
  anchor: "start" | "middle" | "end";
  span: Span;
  /** What of its row is held for it. */
  room?: Span;
  of?: string;
  entry?: readonly KeyEntry[];
  gene?: string;
  /** It stands over a line that crosses its row, on a ground of its own. */
  over?: boolean;
  /** Its link runs across under it. */
  across?: boolean;
}

/** A symbol as a large word in its band. */
interface LargeBand {
  run: NameRun;
  x0: number;
  x1: number;
  x: number;
  role: Role;
  /** It has a post of its own (none where a link comes in at its beginning). */
  post: boolean;
}

/** The sizes under a title that is no larger than they are, which stays the largest text of its page: a gene's, whose
 *  title is its name, and an answer's in a narrow window, whose title is smaller there (tokens.css). */
const GENE_SIZES = SYMBOL_SIZES.filter((size) => size !== "display");

/** A name of an answer's gene in the row of bands over its line, and its word where it has room there (`within`: whole in
 *  its band; `over`: over a line of the question). A symbol has the row; the identifier asked is a strip along the row's
 *  head where it is another name or an ID of the gene; and a second symbol at the releases of another is one at its foot.
 *  `posts`: where one of its parts begins and no link comes in. */
interface SymbolBand {
  run: NameRun;
  parts: { x0: number; x1: number; at: "row" | "head" | "foot" }[];
  word: { x: number; role: Role; within: boolean; over: boolean } | null;
  posts: number[];
}

/** The identifier asked over the bands, where it stands for the gene beside its symbol: its word, and its spans, each in
 *  the form of what it is there. */
interface AskedRow {
  run: NameRun;
  x: number | null;
  spans: AskedSpan[];
}
interface AskedSpan {
  x0: number;
  x1: number;
  form: Form;
}

/** A name over some of the releases of its run. */
interface Held {
  run: NameRun;
  from: number;
  to: number;
}

/** What a name of an answer's gene comes before: the name of today, the longest held. */
const weightOfName = ({ run, from, to }: Held) => (run.now ? 1000 : 0) + to - from;

/** The releases two names share; null where there are none. */
function sharedBy(a: Held, b: Held): Run | null {
  const [from, to] = [Math.max(a.from, b.from), Math.min(a.to, b.to)];
  return from <= to ? [from, to] : null;
}

/** The part of the releases that the large words of the smallest size name, which a larger size must name too. */
const MOST = 0.75;

/** The entry of the Key for a name in one of its forms: of the identifier asked in green, of another in grey. */
const ENTRY = {
  band: { asked: "asked", other: "name" },
  strip: { asked: "asked-strip", other: "name-strip" },
  line: { asked: "asked-line", other: "name-line" },
} as const satisfies Record<Form, { asked: KeyEntry; other: KeyEntry }>;
export const entryOfForm = (form: Form, asked: boolean): KeyEntry => ENTRY[form][asked ? "asked" : "other"];

/** A name over some releases, in the form of what it is there: standing on `foot`, a band `height` high. */
export function formMark(
  form: Form,
  asked: boolean,
  [x0, x1]: Span,
  foot: number,
  height: number,
  of: string,
): LifeMark {
  const given = { of, entry: [entryOfForm(form, asked)] };
  if (form === "line")
    return { type: "line", role: asked ? "asked-line" : "name-line", x1: x0, x2: x1, y1: foot, y2: foot, ...given };
  const own = form === "strip" ? STRIP : height;
  const role = form === "strip" ? (asked ? "asked-strip" : "name-strip") : asked ? "asked-band" : "name-band";
  return { type: "rect", role, x: x0, y: foot - own, width: x1 - x0, height: own, ...given };
}

/** The entry a name's word and its post answer to: that of what it first is of the gene. */
const firstEntry = (run: NameRun): KeyEntry => entryOfForm(formsOf(run)[0]?.form ?? "band", run.asked);

/** Whether a name is another name or an ID of its gene at some of its releases. */
const hasStrip = (run: NameRun): boolean => formsOf(run).some(({ form }) => form === "strip");

/** The words of a name over its line: strong where it was the gene's symbol and is what the drawing is about. */
const nameRole = (run: NameRun): Role => {
  const symbol = run.named.length > 0;
  return run.asked ? (symbol ? "asked" : "beside") : run.now && symbol ? "name-now" : "name";
};

/** What a name's marks belong to: its run on its lane. */
const nameKey = (lane: number, run: NameRun) => `name:${String(lane)}:${run.name}:${String(run.from)}`;

/** The part of a run beyond a link at its end that is too little to hang a name on. */
const EDGE = 6;

/** The room of the mark at a path's end, which a change of name keeps clear of. */
const CLEAR = 8;

/** The releases at which a gene took another symbol: at the one before it, the gene carried a symbol, and not this. */
function renamedAt(names: readonly NameRun[]): number[] {
  const symbols = names.flatMap((n) => n.named.map(([from, to]) => ({ name: n.name, from, to })));
  return symbols
    .filter((s) => {
      const before = symbols.filter((o) => o.from < s.from && s.from - 1 <= o.to);
      return before.length > 0 && !before.some((o) => o.name === s.name) && before.every((o) => o.to < s.from);
    })
    .map((s) => s.from);
}

/** The radius of an event's dot, and of one that a press opens or closes. */
const EVENT_RADIUS = 4.5;
export const OPEN_RADIUS = 6;
/** Half of a plus's arm. */
export const SIGN = 3;

/** The marks of an event: a dot; a ring with a plus where gene IDs of it are not drawn; and where a press closes what it
 *  opened, a dot with a minus. */
export function nodeMarks(
  state: "dot" | "open" | "opened",
  x: number,
  y: number,
  given: Pick<LifeMark, "of" | "opacity">,
): LifeMark[] {
  const r = state === "dot" ? EVENT_RADIUS : OPEN_RADIUS;
  const marks: LifeMark[] = [
    { type: "circle", role: state === "open" ? "event-open" : "event", cx: x, cy: y, r, entry: ["event"], ...given },
  ];
  if (state === "dot") return marks;
  const role = state === "open" ? "event-more" : "event-less";
  marks.push({ type: "line", role, x1: x - SIGN, x2: x + SIGN, y1: y, y2: y, entry: ["event"], ...given });
  if (state === "open")
    marks.push({ type: "line", role, x1: x, x2: x, y1: y - SIGN, y2: y + SIGN, entry: ["event"], ...given });
  return marks;
}

/** The words a link carries, or none (a plain replacement in Ensembl's record is its line). */
function linkWords(link: LifeLink): string[] {
  if (link.kind === "transcripts") {
    if (!link.content) return [`by its ${link.of}`];
    const share = `${String(link.content[0])} of ${String(link.content[1])}`;
    return [`${share} ${link.of}`, share];
  }
  if (link.kind === "place") return ["identical place"];
  if (link.kind === "shared")
    return link.through === null ? ["shared identifier"] : [`through ${link.through}`, link.through];
  return [];
}

/** Place the first of a text's forms that has room in a gap; the row it takes, or the row held for its line. */
type PutWords = (words: {
  zone: number;
  role: Role;
  forms: readonly string[];
  /** The longest it may come to say: its room is held, where there is any. */
  longest?: string | undefined;
  /** The line it stands beside, and its places there. */
  x: number;
  places: (width: number) => Span[];
  /** The part of its row that its line takes. */
  run?: Span;
  of: string;
  /** It may stand over the lines that cross the gap. */
  over?: boolean;
  /** Its line runs across under it. */
  across?: boolean;
}) => number;

class Layout {
  readonly marks: LifeMark[] = [];
  readonly points: LifePoint[] = [];
  readonly scale: ReleaseScale;
  readonly gutter: number;
  /** Whether the drawing writes in its gutter: there is one, and it is not taken. */
  private readonly labelled: boolean;
  /** The rule's two ends, which no text passes. */
  private readonly bounds: Span;
  private readonly half: number;
  private readonly routes: Route[];
  /** The lines of the question: the release read down to the last lane it is read on, the one asked to the last
   *  answer. */
  private readonly posts: { x: number; last: number }[] = [];
  private readonly readX: number | null;
  private readonly askedX: number | null;
  /** The texts of each lane's names, of what stands under it, and of the gap after it. */
  private readonly names: Text[][];
  private readonly runs: { run: NameRun; row: number; x0: number; x1: number; post: boolean }[][];
  /** The row of large words over the line of the page's gene: its height (0: none), and each word in its band. */
  private large: { box: number; bands: LargeBand[] } = {
    box: 0,
    bands: [],
  };
  private readonly under: Text[][];
  private readonly words: Text[][];
  private readonly rows: { names: number; under: number; words: number }[];
  /** A split or a merge: in the gap `zone`, on `row`. */
  private readonly nodes: { node: LifeNode; x: number; zone: number; row: number; of: string }[] = [];
  private header = 0;
  /** The names of an answer's genes: each lane's in one row of bands over its line, and over them the identifier asked
   *  where it has no room there, or is only a synonym. */
  private readonly symbols: { runs: SymbolBand[]; asked: AskedRow | null }[] = [];
  private whole = true;
  /** The genes whose symbol was the identifier asked and that have no word of it in its band. */
  private missed = 0;

  constructor(
    readonly model: LifeModel,
    readonly options: LifeOptions,
    /** The size of an answer's words; null: none of its genes is named on its line. */
    private readonly size: SymbolSize | null = null,
  ) {
    const { width, releases } = options;
    const { gutter, x0, x1 } = ruleSpan(width, releases.length, { beside: options.answer?.column });
    this.gutter = options.on?.gutter ?? gutter;
    this.labelled = this.gutter > 0 && !options.gutterTaken;
    this.scale = options.on?.scale ?? releaseScale(releases, x0, x1);
    this.bounds = [this.scale.x0, this.scale.x1];
    this.half = this.scale.step / 2;
    const { lanes, read, asked } = model;
    this.readX = read ? this.scale.x(read.release) : null;
    this.askedX = asked === null ? null : this.scale.x(asked);
    const lastOf = (test: (lane: LifeLane) => boolean) => lanes.reduce((l, lane, i) => (test(lane) ? i : l), -1);
    if (this.readX !== null)
      this.posts.push({
        x: this.readX,
        last: Math.max(
          0,
          lastOf((l) => l.read === read?.release),
        ),
      });
    if (this.askedX !== null)
      this.posts.push({
        x: this.askedX,
        last: Math.max(
          0,
          lastOf((l) => l.ends.length > 0 || !model.returned),
        ),
      });
    this.routes = model.links.map((link, index) => this.route(link, index));
    this.names = lanes.map(() => []);
    this.runs = lanes.map(() => []);
    this.under = lanes.map(() => []);
    this.words = lanes.map(() => []);
    this.rows = lanes.map(() => ({ names: 0, under: 0, words: 0 }));
  }

  private route(link: LifeLink, index: number): Route {
    const { scale } = this;
    const down = link.to > link.from;
    const x0 = scale.x(link.left);
    const x1 = scale.x(link.entered);
    // A recorded step stands between its two releases; on a rule too narrow for that its line keeps a stroke's width
    // from the release it leaves.
    const middle = Math.sign(x1 - x0) * Math.max(this.half, 3.5);
    return {
      link,
      index,
      down,
      x0,
      xm: link.kind === "recorded" ? x0 + middle : x0,
      xIn: x1,
      zone: down ? link.to - 1 : link.to,
      row: 0,
    };
  }

  /** The lines that cross a region: over lane `lane`'s line (`names`), under it, or in the gap after it; `followed`: only
   *  those of a path that was followed. */
  private crossing(region: "names" | "under" | "gap", lane: number, followed = false): Span[] {
    const spans: Span[] = [];
    const add = (x: number) => spans.push([x - 1.5, x + 1.5]);
    for (const r of this.routes) {
      if (followed && !r.link.followed) continue;
      const { from, to } = r.link;
      const lo = Math.min(from, to);
      const hi = Math.max(from, to);
      const crossed = region === "names" ? lane > lo && lane <= hi : lane >= lo && lane < hi;
      if (!crossed) continue;
      // Past its turn, a link stands at the release it comes to; until then at the one it leaves.
      const turned = r.down ? lane > r.zone : region === "gap" ? false : lane <= r.zone && region === "under";
      if (region === "gap" && lane === r.zone && r.link.kind === "shared") {
        add(r.xm);
        add(r.xIn);
      } else add(turned && r.link.kind === "shared" ? r.xIn : r.xm);
    }
    return spans;
  }

  private postsAt(lane: number): Span[] {
    return this.posts.filter((p) => lane <= p.last).map((p): Span => [p.x - 0.5, p.x + 0.5]);
  }

  /** The symbols of the page's gene as large words on one row, each in its band at the release it began: of those that
   *  overlap, the present one and the longest held. All are of one size, the largest at which every one stands: in the
   *  band, or past its end up to the next symbol. Where that would be no larger than any name, it is the largest at
   *  which the present one and those of most of its releases stand, and a shorter one gets the rows over it, as every
   *  symbol does that overlaps one. */
  private placeSymbols(sorted: readonly NameRun[], links: readonly Span[]): NameRun[] {
    const { scale, half } = this;
    const runs: NameRun[] = [];
    for (const run of sorted) if (runs.every((r) => run.to < r.from || r.to < run.from)) runs.push(run);
    runs.sort((a, b) => a.from - b.from);
    const placed = (size: SymbolSize): LargeBand[] =>
      runs.flatMap((run, i): LargeBand[] => {
        const role: Role = `symbol-${size}${run.now ? "-now" : ""}`;
        const [x0, x1] = [scale.x(run.from) - half, Math.min(scale.x(run.to) + half, this.bounds[1])];
        const next = runs[i + 1];
        const room = next ? scale.x(next.from) - half - 4 : this.bounds[1];
        const word = after(x0 + WORD_PAD, widthOf(run.name, role), links).find(
          ([a, b]) => b <= room && !touches(links, [a, b], 3),
        );
        return word ? [{ run, x0, x1, x: word[0], role, post: !touches(links, [x0, x0], 2) }] : [];
      });
    const rows = GENE_SIZES.map((size) => {
      const bands = placed(size);
      const held = bands.reduce((sum, { run }) => sum + run.to - run.from + 1, 0);
      return { size, bands, held, present: bands.some(({ run }) => run.now) };
    });
    const present = rows.some((row) => row.present);
    const most = Math.max(...rows.map(({ held }) => held));
    const { size, bands } = rows.find((row) => row.size !== "text" && row.bands.length === runs.length) ??
      rows.find((row) => row.present === present && row.held >= MOST * most) ??
      rows.find((row) => row.present === present) ?? { size: "text", bands: [] };
    this.large = { box: bands.length ? WORD_BOX[size] : 0, bands };
    return sorted.filter((run) => !bands.some((band) => band.run === run));
  }

  /** The names over a lane: each over its own run, the present name first (nearest the line), then the identifier
   *  asked, then the longest held. A name whose run is too short for it may stand before its end or run past it where
   *  nothing is, but never past a link that comes in there: it would name what is beyond it. Of the runs at which the
   *  identifier is only a synonym, one says so for all: their lines are alike, and no other line is; and a later run of
   *  a name that has no room for its words is a band alone beside the one that has them. A gene never stands without a
   *  symbol it had: where the names before it have taken every row, it is given more. */
  private placeNames(lane: LifeLane, i: number): void {
    const links = this.crossing("names", i);
    const weight = (n: NameRun) => (n.now ? 2000 : 0) + (n.asked ? 1000 : 0) + (n.to - n.from);
    const sorted = [...lane.names].sort((a, b) => weight(b) - weight(a) || a.from - b.from);
    if (this.options.answer) {
      this.placeAnswerNames(lane, links, i);
      return;
    }
    if (this.options.subject?.lane !== i) {
      const rows = this.options.nameRows ?? NAME_ROWS;
      // Beyond as many rows as it has names, one more would hold none of them.
      for (let most = rows; most <= rows + sorted.length; most++)
        if (!this.placeRuns(sorted, links, i, most).some(({ named }) => named.length)) return;
      return;
    }
    // A symbol of the page's gene stands over its line at all its releases, or in a row under it at all of them.
    let over = this.placeSymbols(sorted, links);
    const under: NameRun[] = [];
    for (;;) {
      const names = new Set(this.placeRuns(over, links, i).map(({ name }) => name));
      if (!names.size) break;
      under.push(...over.filter(({ name }) => names.has(name)));
      over = over.filter(({ name }) => !names.has(name));
    }
    this.hidden = under;
  }

  /** The names of an answer's gene in one row of bands over its line. The identifier asked has the row wherever it is the
   *  gene's symbol; where it is another name or an ID of the gene it is a strip along the row's head, and where it is only
   *  a synonym a line there, so that one name is one line. Of the other symbols that overlap, the one of today has the
   *  row, then the longest held, and what another has the row of is a strip at its foot, without a word. A word stands in
   *  its band; one that has no room there is left to the gene's note, but for the identifier asked, which then has a row
   *  of its own over the bands, unless the drawing has said it. */
  private placeAnswerNames(lane: LifeLane, links: readonly Span[], i: number): void {
    const { size } = this;
    const others = lane.names
      .filter((run) => !run.asked)
      .flatMap((run) => run.named.map(([from, to]): Held => ({ run, from, to })))
      .sort((a, b) => weightOfName(b) - weightOfName(a) || a.from - b.from);
    const names = lane.names.filter((run) => run.asked && !run.synonym);
    const synonyms = lane.names.filter((run) => run.asked && run.synonym);
    const crossing = [...links, ...this.postsAt(i)];
    const inRow = this.bandsOf(others, names, links, crossing);
    const written = inRow.some(({ run, word }) => run.asked && word);
    const worn = names.some((run) => run.named.length > 0);
    // What the drawing has said of it: on a line over a gene's bands, or as a large word in one.
    const over = this.symbols.some(({ asked }) => asked !== null && asked.x !== null);
    const known = over || this.symbols.some(({ runs }) => runs.some(({ run, word }) => run.asked && word));
    const { scale, half } = this;
    const [run] = [...names, ...synonyms];
    const spansOf = (runs: readonly NameRun[]) =>
      runs.flatMap(formsOf).map(({ form, runs: [from, to] }) => ({
        x0: scale.x(from) - half,
        x1: Math.min(scale.x(to) + half, this.bounds[1]),
        form,
      }));
    // Its word over the bands: where it has no room in them; the lines of a synonym are alike and no other line is, so the
    // first says so for all.
    const wanted = names.length ? !written && (size === null ? !over : worn || !known) : !over;
    const x =
      run && wanted ? this.overBand(run.name, spansOf(names.length ? names : synonyms), links, crossing, !known) : null;
    // Where the gene has no symbol there is no row to lie on.
    const lifted = names.length > 0 && (x !== null || (!worn && !others.length));
    const bands = lifted ? this.bandsOf(others, [], links, crossing) : inRow;
    const spans = spansOf([...(lifted ? names : []), ...synonyms]);
    this.symbols[i] = { runs: bands, asked: run && spans.length ? { run, x, spans } : null };
    if (bands.some(({ run, word, parts }) => run.now && !word && parts.some(({ at }) => at === "row")))
      this.whole = false;
    // A name that would have the row and has no word within it: a smaller size may have the room.
    if (worn && !inRow.some(({ run, word }) => run.asked && word?.within)) this.missed += 1;
    // A line of the question is better whole, too.
    if (bands.some(({ word }) => word?.over)) this.missed += 0.5;
  }

  /** Where the identifier asked begins over its bands: within the first of them that has the room, else from the
   *  beginning of one or to its end, clear of every line; where the question's own line leaves it no place, over that. Null
   *  where the lines of the genes leave it none, unless it `must` stand. */
  private overBand(
    name: string,
    spans: readonly AskedSpan[],
    links: readonly Span[],
    crossing: readonly Span[],
    must: boolean,
  ): number | null {
    const width = widthOf(name, "asked");
    const [left, right] = this.bounds;
    const inset = (form: Form) => (form === "line" ? 2 : 6);
    const at = spans.flatMap(({ x0, x1, form }) => [
      ...after(x0 + inset(form), width, crossing)
        .filter(([a]) => a < x1 - inset("band"))
        .map((span) => ({ x0, x1, span })),
      { x0, x1, span: [x1 - 4 - width, x1 - 4] as Span },
    ]);
    const free = (lines: readonly Span[]) =>
      at.filter(({ span: [a, z] }) => a >= left && z <= right && !touches(lines, [a, z], 3));
    const found =
      free(crossing).find(({ x0, x1, span: [a, z] }) => a >= x0 && z <= x1) ?? free(crossing)[0] ?? free(links)[0];
    const [first] = at;
    return found?.span[0] ?? (must && first ? Math.max(left, Math.min(first.span[0], right - width)) : null);
  }

  /** The names of a gene in one row of bands, each with its word where that has room: it begins in its band and ends
   *  before the next one, so that it never stands at releases at which the gene had another name, nor after its own. */
  private bandsOf(
    symbols: readonly Held[],
    names: readonly NameRun[],
    links: readonly Span[],
    crossing: readonly Span[],
  ): SymbolBand[] {
    const { scale, half, size } = this;
    const right = this.bounds[1];
    const spanOf = ([from, to]: Run): Span => [scale.x(from) - half, Math.min(scale.x(to) + half, right)];
    // Of the symbols held at one time the first has the row and the next its foot; a third is in the note of the line.
    const asked = names.flatMap((run) => run.named);
    const feet: Run[] = [];
    const others: Held[] = [];
    const placed = symbols.map((one) => {
      const over = others.some((other) => sharedBy(other, one));
      if (!over) others.push(one);
      const whole: Run[] = [[one.from, one.to]];
      const row = over ? [] : without(whole, asked);
      const strip = without(without(whole, row), feet);
      feet.push(...strip);
      return { run: one.run, row, strip, at: "foot" as const };
    });
    const bands = [
      ...names.map((run) => ({
        run,
        row: run.named,
        strip: without([[run.from, run.to]], run.named),
        at: "head" as const,
      })),
      ...placed.filter(({ row, strip }) => row.length || strip.length),
    ].sort((a, b) => a.run.from - b.run.from);
    const row = bands
      .flatMap(({ run, row }) => row.map((held) => ({ run, span: spanOf(held) })))
      .sort((a, b) => a.span[0] - b.span[0]);
    // The words so far: each with its name and the last pixel at which its name has the row before another has it.
    const said: { name: string; x: number; z: number; last: number }[] = [];
    const laid = bands.map(({ run, row: held, strip, at }): SymbolBand => {
      const parts = [
        ...held.map((r) => ({ x0: spanOf(r)[0], x1: spanOf(r)[1], at: "row" as const })),
        ...strip.map((r) => ({ x0: spanOf(r)[0], x1: spanOf(r)[1], at })),
      ];
      const band = { run, parts, posts: parts.map(({ x0 }) => x0).filter((x) => !touches(links, [x, x], 2)) };
      if (size === null) return { ...band, word: null };
      const role: Role = `symbol-${size}${run.asked ? "-asked" : run.now ? "-now" : "-other"}`;
      const width = widthOf(run.name, role);
      const places = held.map(spanOf).flatMap(([x0, x1]) => {
        // It may go on over releases at which the gene has no name, past its last one too; and it stands once for all the
        // releases its name has before another's.
        const next = row.find(({ run: other, span }) => span[0] >= x1 - 0.5 && other.name !== run.name)?.span[0];
        const last = Math.max(
          ...row.filter((r) => r.run.name === run.name && r.span[0] < (next ?? Infinity)).map((r) => r.span[1]),
        );
        if (said.some((word) => word.name === run.name && word.last === last)) return [];
        const limit = next === undefined ? right - 2 : next - WORD_PAD;
        // Clear of the question's lines, else over them: they stop at a word.
        return [crossing, links].flatMap((lines, over) =>
          after(x0 + WORD_PAD, width, lines)
            .filter(([a, z]) => a < x1 - WORD_PAD && z <= limit && !touches(lines, [a, z], 3))
            .map(([x, z]) => ({ x, z, last, within: z <= last, over: over > 0 })),
        );
      });
      const word =
        places.find(({ within, over }) => within && !over) ?? places.find(({ within }) => within) ?? places[0];
      if (!word) return { ...band, word: null };
      const { x, z, last, within, over } = word;
      said.push({ name: run.name, x, z, last });
      return { ...band, word: { x, role, within, over } };
    });
    return laid.map((band) => ({
      ...band,
      posts: band.posts.filter((p) => !said.some(({ x, z }) => p > x && p < z + 2)),
    }));
  }

  /** Place the names of a lane anew, those before the others that come before them; the ones no row has room for. */
  private placeRuns(sorted: readonly NameRun[], links: readonly Span[], i: number, most = NAME_ROWS): NameRun[] {
    const { scale, half } = this;
    const names: Text[] = (this.names[i] = []);
    const drawn: (typeof this.runs)[number] = (this.runs[i] = []);
    const crossing = [...links, ...this.postsAt(i)];
    const rows = new Rows(crossing, this.bounds, most);
    const hidden: NameRun[] = [];
    for (const run of sorted) {
      const x0 = scale.x(run.from) - half;
      const x1 = scale.x(run.to) + half;
      const role = nameRole(run);
      const said = run.synonym ? `${run.name}, a synonym` : run.name;
      const again = run.synonym && names.some((name) => name.text === said);
      const width = again ? 0 : widthOf(said, role);
      const inside = crossing.filter(([a, b]) => b > x0 && a < x1 + width);
      const right = Math.min(x1 - 4, this.bounds[1]);
      // A name stands at releases that had it: neither wholly past them nor behind the line that ends them.
      const places = [...after(x0 + 6, width, inside), ...before(right, width, inside)].filter(
        ([a, b]) =>
          a < x1 && b > x0 && !links.some(([l, r]) => (b <= l && r <= x0 + EDGE) || (a >= r && l >= x1 - EDGE)),
      );
      const settings = { run: [x0, x1], gap: 5 } as const;
      const worded = rows.place(places, settings);
      const alone = !worded && names.some((name) => name.text === said);
      const placed = worded ?? (alone ? rows.place([[x0 + 6, x0 + 6]], settings) : null);
      const of = nameKey(i, run);
      if (!placed) {
        hidden.push(run);
        continue;
      }
      const [a, b] = placed.span;
      // A name that begins where a link comes in needs no post of its own, and one written over its beginning hides it.
      const post = !touches(links, [x0, x0], 2) && (a > x0 + 2 || b < x0 - TEXT_CLEAR);
      drawn.push({ run, row: placed.row, x0, x1, post });
      if (again || alone) continue;
      names.push({
        role,
        text: said,
        row: placed.row,
        x: a,
        anchor: "start",
        span: placed.span,
        of,
        entry: [firstEntry(run)],
      });
    }
    const rest = this.rows[i];
    if (rest) rest.names = rows.count;
    return hidden;
  }

  /** The names of the page's gene that its line has no room for: the page says them in rows under it. A name of any other
   *  gene without room is in the note of its line, and on its page. */
  private hidden: readonly NameRun[] = [];

  /** The versions of the page's gene as numbers, each where it began, on a row of their own under its line: the one the
   *  address names, the first and the last, then the longest held; one that has no room is said in the gene's note. The
   *  one the address names always has a place: where a link leaves the line there, as near before or after it as may be. */
  private placeVersions(lane: LifeLane, i: number, rows: Rows, asked: number | null): void {
    const { scale, half } = this;
    const crossing = this.crossing("under", i);
    const first = lane.active[0]?.[0];
    const last = lane.active[lane.active.length - 1]?.[1];
    const weight = (version: number, [a, b]: readonly [number, number]) =>
      (version === asked ? 3000 : 0) + (a === first || b === last ? 1000 : 0) + b - a;
    const runs = lane.versions.flatMap(({ version, active }) => active.map((run) => ({ version, run })));
    for (const { version, run } of runs.sort((a, b) => weight(b.version, b.run) - weight(a.version, a.run))) {
      const role: Role = version === asked ? "version-asked" : "version";
      const text = String(version);
      const width = widthOf(text, role);
      const x = Math.min(scale.x(run[0]) - half + 1, this.bounds[1] - width);
      const here: Span = [x, x + width];
      const free = rows.free(0, here, 4) && !touches(crossing, here, 2);
      const beside = () =>
        [...before(here[1], width, crossing, 3), ...after(x, width, crossing, 3)].sort(
          ([a], [b]) => Math.abs(a - x) - Math.abs(b - x),
        );
      const span = free ? here : version === asked ? rows.place(beside(), { gap: 4 })?.span : undefined;
      if (!span) continue;
      rows.hold(0, span);
      this.under[i]?.push({
        role,
        text,
        row: 0,
        x: span[0],
        anchor: "start",
        span,
        of: `lane:${String(i)}`,
        entry: ["version"],
      });
    }
    rows.hold(0, this.bounds);
  }

  private placeUnder(lane: LifeLane, i: number): void {
    const crossing = this.crossing("under", i);
    // Where no gutter stands before the rule, a gene's ID may begin at the frame's edge.
    const bounds: Span = [this.gutter ? this.bounds[0] : 0, this.bounds[1]];
    const rows = new Rows(crossing, bounds, UNDER_ROWS, this.crossing("under", i, true));
    const { subject } = this.options;
    const page = subject?.lane === i;
    if (page) this.placeVersions(lane, i, rows, subject.version);
    // At what it names, else over the lines that leave it no place there: past a line it would name what is beyond it. A
    // path that was followed is covered by nothing: the text then stands beside it.
    const put = (role: Role, text: string, places: Span[], given: Partial<Text> = {}): Span | null => {
      const beside = rows.place(places);
      const placed = beside ?? rows.place(places, { over: true });
      if (!placed) return null;
      const { row, span } = placed;
      this.under[i]?.push({ role, text, row, x: span[0], anchor: "start", span, over: !beside, ...given });
      return span;
    };
    const asked = this.askedX;
    if (this.options.answer) {
      if (this.model.lanes.length < 3) this.placeVersions(lane, i, rows, null);
    } else if (asked !== null) {
      const right = Math.min(this.bounds[1], asked + 6);
      // To the end of its mark, from its mark on, else under it as far as the frame lets it stand there.
      const at = (width: number): Span[] => {
        const slid = Math.max(this.bounds[0], Math.min(asked - width / 2, this.bounds[1] - width));
        const paths = this.crossing("under", i, true);
        const beside = [...before(right, width, paths, 8).slice(1), ...after(asked - 5, width, paths, 8).slice(1)];
        return [...before(right, width, []), ...after(asked - 5, width, []), [slid, slid + width], ...beside];
      };
      const of = `end:${String(i)}`;
      const shown = lane.ends.length > 4 ? lane.ends.slice(0, 3) : lane.ends;
      let id: Span | null = null;
      for (const end of shown) id = put("end-name", end.target, at(widthOf(end.target, "end-name")), { of });
      if (lane.aside) id = put("aside-name", lane.aside.target, at(widthOf(lane.aside.target, "aside-name")), { of });
      const words = lane.aside
        ? `not taken: rank ${String(lane.aside.rank)}, ${lane.aside.evidence}`
        : lane.ends.some((end) => !end.entry)
          ? "no entry"
          : lane.ends.length > shown.length
            ? `and ${String(lane.ends.length - shown.length)} more`
            : "";
      if (words) {
        // Beside the one ID it says something of; under the IDs it counts on.
        const width = widthOf(words, "words");
        const beside = id && shown.length < 2 ? before(id[0] - 8, width, []) : [];
        put("words", words, [...beside, ...at(width)], { of });
      }
    }
    if (!this.gutter && this.called(i)) {
      const role: Role = lane.asked ? "asked-id" : "gene-id";
      // The page sets it a hundredth of its size closer than a figure's text (`.mono`).
      const width = widthOf(lane.gene, role) - lane.gene.length * (STYLE[role].size ?? 0) * 0.01;
      put(role, lane.gene, [...after(this.bounds[0], width, crossing), [0, width]], {
        gene: lane.gene,
        of: `lane:${String(i)}`,
        ...(lane.asked ? { entry: ["asked-id"] as const } : {}),
      });
    }
    const rest = this.rows[i];
    if (rest) rest.under = rows.count;
  }

  /** Whether a lane says its gene ID: the page's gene does where others stand beside it, for the page is headed by it;
   *  a gene of an answer does where its ID is not the very answer at the end of its line, or is what was asked. */
  private called(i: number): boolean {
    const lane = this.model.lanes[i];
    if (this.options.answer && lane && !lane.asked)
      return !lane.ends.some(({ target }) => stableId(target) === lane.gene);
    return this.options.subject?.lane !== i || this.model.lanes.length > 1;
  }

  /** The words between two lanes: each event once (a split where the first gene is left, a merge where the second is
   *  come to), and what else joins the two genes, beside its line. */
  private placeWords(): void {
    const zones = this.model.lanes.map(
      (_, i) => new Rows(this.crossing("gap", i), this.bounds, WORDS_ROWS, this.crossing("gap", i, true)),
    );
    // The first of a text's forms that has a place; its line has its row all the same where none has.
    const put: PutWords = ({ zone, role, forms, longest, x, places, run, of, over = false, across = false }) => {
      const rows = zones[zone];
      if (!rows || (this.options.answer && this.size === null)) return 0;
      const options = { over, ...(run ? { run } : {}) };
      // Any form of it beside its line comes before the longest farther off, where it would seem to speak of another.
      const held = longest === undefined ? [0] : [widthOf(longest, role), 0];
      for (const within of [near, (all: readonly Span[]) => all])
        for (const least of held)
          for (const text of forms) {
            const own = widthOf(text, role);
            const placed = rows.place(within(places(Math.max(own, least)), x), options);
            if (!placed) continue;
            const { row, span: room } = placed;
            // Before its line it ends at it.
            const x0 = room[0] < x ? room[1] - own : room[0];
            const span: Span = [x0, x0 + own];
            this.words[zone]?.push({ role, text, row, x: x0, anchor: "start", span, room, of, over, across });
            return row;
          }
      return run ? rows.reserve(run) : -1;
    };
    const beside = (zone: number, x: number, width: number): Span[] => {
      const crossing = this.crossing("gap", zone);
      return [...after(x + 10, width, crossing, 8), ...before(x - 10, width, crossing, 8)];
    };
    // Each split and each merge once, on a row of its own: at the gene a link leaves in the gap where it leaves it, where
    // it is left by several, and at the gene it comes to in the gap before that.
    const nodes = new Map(nodesOf(this.model).map((node) => [nodeKey(node), node]));
    for (const r of this.routes) {
      const { link } = r;
      if (link.kind !== "recorded") continue;
      const shared = this.routes.some(
        (o) =>
          o !== r &&
          o.link.kind === "recorded" &&
          o.link.from === link.from &&
          o.link.left === link.left &&
          o.down === r.down,
      );
      const release = Math.max(link.left, link.entered);
      const [leaves, comes] = link.entered < link.left ? (["merge", "split"] as const) : (["split", "merge"] as const);
      const leaving = !shared ? r.zone : r.down ? link.from : link.from - 1;
      for (const { side, lane, zone } of [
        { side: leaves, lane: link.from, zone: leaving },
        { side: comes, lane: link.to, zone: r.zone },
      ]) {
        const of = nodeKey({ side, lane, release });
        const node = nodes.get(of);
        if (!node) continue;
        nodes.delete(of);
        const row = put({
          zone,
          role: node.open ? "node-words" : "words",
          forms: nodeForms(node),
          longest: node.more === null ? nodeForms({ ...node, more: node.most, open: true })[0] : undefined,
          x: r.xm,
          places: (width) => beside(zone, r.xm, width),
          run: [r.xm - OPEN_RADIUS, r.xm + OPEN_RADIUS],
          of,
        });
        this.nodes.push({ node, x: r.xm, zone, row, of });
      }
    }
    for (const r of this.routes) {
      const forms = linkWords(r.link);
      if (!forms.length) continue;
      const of = `link:${String(r.index)}`;
      const across = Math.abs(r.xIn - r.xm) > 1;
      const run: Span = [Math.min(r.xm, r.xIn), Math.max(r.xm, r.xIn)];
      const from = across ? run[0] : r.xm;
      const { zone } = r;
      const places = (width: number) => beside(zone, from, width);
      r.row = Math.max(0, put({ zone, role: "words", forms, x: from, places, of, across, ...(across ? { run } : {}) }));
    }
    this.placeTie(put);
    zones.forEach((zone, i) => {
      const rest = this.rows[i];
      if (rest) rest.words = zone.count;
    });
  }

  /** The words of a tie of genes, beside the line that joins them: under the first of them that has room. Several entries
   *  of one gene are no tie: the lane's end names and counts them. */
  private placeTie(put: PutWords): void {
    const { lanes, more } = this.model;
    const ends = lanes.flatMap((l, i) => (l.ends.length ? [i] : []));
    const answers = lanes.reduce((n, l) => n + l.ends.filter((e) => e.entry).length, 0) + more.tied;
    const x = this.askedX;
    if (this.options.answer) return;
    if (this.model.returned < 2 || x === null || !this.model.entries) return;
    // Right beside that line: before another line that stands between, the words would seem to speak of that one, so they
    // stand there only where a path followed leaves them no other place.
    const beside = (width: number) => [...before(x - 8, width, []), ...after(x + 8, width, [])];
    const zones = ends.slice(0, Math.max(1, ends.length - 1));
    const words = { role: "tie", forms: tieWords(answers), x, of: "tie" } as const;
    const free = (zone: number) => (width: number) => {
      const paths = this.crossing("gap", zone, true);
      return [...before(x - 8, width, paths, 8), ...after(x + 8, width, paths, 8)];
    };
    if (zones.some((zone) => put({ ...words, zone, places: beside }) >= 0)) return;
    if (zones.some((zone) => put({ ...words, zone, places: beside, over: true }) >= 0)) return;
    zones.some((zone) => put({ ...words, zone, places: free(zone), over: true }) >= 0);
  }

  /** The words of the question over the first lane, where the drawing says them itself: each over its post, clear of the
   *  assemblies' lines. */
  private placeHeader(): void {
    if (!this.options.words) return;
    const { scale } = this;
    const posts = postsOf(this.model).map(({ release, words }) => ({ x: scale.x(release), words }));
    const placed = placeWords(posts, "post-words", this.bounds, assemblyLines(scale, this.options.bands));
    const rows = Math.max(0, ...placed.map(({ row }) => row + 1));
    for (const { text, span, row } of placed)
      this.marks.push({
        type: "text",
        role: "post-words",
        x: span[0],
        y: (rows - row) * WORDS_ROW - 5,
        text,
        anchor: "start",
      });
    this.header = rows * WORDS_ROW;
  }

  /** The height of everything over a lane's line, from what stands before it. */
  private rise(i: number): number {
    const names = this.rows[i]?.names ?? 0;
    const large = this.largeOver(i);
    const { answer } = this.options;
    if (answer) return this.symbolsOver(i) + this.askedOver(i);
    return names || large ? NAME_FOOT + large + names * NAME_ROW : 8;
  }

  /** What the identifier asked takes over the bands: a row where its word stands there, else the room of its spans. */
  private askedOver(i: number): number {
    const asked = this.symbols[i]?.asked;
    if (!asked) return 0;
    const height = this.askedHeight(asked);
    if (asked.x === null) return height + 3;
    return !height ? ASKED_ROW : this.size === null ? height + ASKED_ROW : NAME_ROW;
  }

  /** The height of the identifier asked over the bands: of a band, of a strip, none of a line. */
  private askedHeight({ spans }: AskedRow): number {
    const is = (form: Form) => spans.some((span) => span.form === form);
    if (is("band")) return this.size === null ? SLIM_BOX : NAME_BOX;
    return is("strip") ? STRIP : 0;
  }

  /** What the bands of an answer's symbols take over a lane's line. */
  private symbolsOver(i: number): number {
    const box = this.size === null ? SLIM_BOX : WORD_BOX[this.size];
    return this.symbols[i]?.runs.length ? NAME_FOOT + box : this.size === null ? 3 : 8;
  }

  /** What the row of large words takes over a lane's line. */
  private largeOver(i: number): number {
    const { box } = this.large;
    return this.options.subject?.lane === i && box ? box + NAME_ROW - NAME_BOX : 0;
  }

  /** The line of each lane, and where the rows of each gap begin. */
  private heights(): { lines: number[]; gaps: number[]; ends: number[]; bottom: number } {
    const lines: number[] = [];
    const ends: number[] = [];
    const gaps: number[] = [];
    const { answer } = this.options;
    const breath = !answer ? BREATH : this.size !== null ? ANSWER_BREATH : answer.paper ? PAPER_BREATH : SLIM_BREATH;
    let y = this.header + HEAD;
    const rooms = this.model.lanes.map((lane) => answer?.room(lane, this.size !== null).height ?? 0);
    // The foot of the last answer in the column beside the drawing.
    let foot = -Infinity;
    // The last line whose gene stands in the gutter.
    let named = -Infinity;
    this.model.lanes.forEach((_, i) => {
      if (i) y += breath - (this.rows[i - 1]?.words ? 6 : 0);
      y += this.rise(i);
      const room = rooms[i] ?? 0;
      if (room && answer?.column) {
        const head = this.size !== null ? ANSWER_HEAD : answer.paper ? PAPER_BREATH : SLIM_HEAD;
        y = Math.max(y, foot + head);
        foot = y + room;
      }
      if (this.gutter && this.called(i)) {
        const least = named + (answer?.paper ? PAPER_ROW : GUTTER_ROW);
        if (y < least) {
          foot += least - y;
          y = least;
        }
        named = y;
      }
      lines.push(Math.round(y));
      const under = this.rows[i]?.under ?? 0;
      y += under ? 6 + under * UNDER_ROW : answer ? 4 : 6;
      if (answer?.column) ends[i] = lines[i] ?? 0;
      else {
        ends[i] = Math.round(y) + UNDER_HEAD;
        if (room) y += room + UNDER_HEAD;
      }
      const words = this.rows[i]?.words ?? 0;
      if (words) y += 4;
      // The mark of an event right under a gene ID begins where a finger's reach of the ID ends.
      if (!answer?.paper && this.eventUnderId(i))
        y = Math.max(y, underLine(lines[i] ?? 0, under - 1) + ID_REACH + NODE_REACH - NODE_LINE);
      gaps.push(y);
      y += words * GAP_ROW;
    });
    return { lines, gaps, ends, bottom: Math.max(y, foot) };
  }

  /** Whether the mark of a split or a merge, or its words, stand right under a gene ID. */
  private eventUnderId(i: number): boolean {
    const under = this.under[i] ?? [];
    const ids = under.filter(({ gene, row }) => gene !== undefined && row === (this.rows[i]?.under ?? 0) - 1);
    return this.nodes.some(({ zone, row, x, of }) => {
      if (zone !== i || row !== 0) return false;
      const words = this.words[i]?.find((text) => text.of === of);
      const [from, to] = words?.room ?? words?.span ?? [x, x];
      const mark: Span = [Math.min(x - OPEN_RADIUS, from), Math.max(x + OPEN_RADIUS, to)];
      return ids.some(({ span }) => touches([span], mark, 0));
    });
  }

  build(): LifeLayout {
    const { lanes } = this.model;
    lanes.forEach((lane, i) => {
      this.placeNames(lane, i);
      this.placeUnder(lane, i);
    });
    this.placeWords();
    this.placeHeader();
    const headed = this.marks.splice(0);
    const { lines, gaps, ends, bottom } = this.heights();
    let height = bottom + 18;
    const texts: LifeMark[] = [];
    const boxes: Box[] = [];
    const text = (mark: Extract<LifeMark, { type: "text" }>, over = false) => {
      const width = widthOf(mark.text, mark.role);
      const { rise, fall } = heightOf(mark.role);
      if (over)
        texts.push({ type: "rect", role: "ground", x: mark.x - 3, y: mark.y - 12, width: width + 6, height: 16.5 });
      texts.push(mark);
      boxes.push({ x0: mark.x - 3, x1: mark.x + width + 3, y0: mark.y - rise, y1: mark.y + fall });
    };
    for (const mark of headed) if (mark.type === "text") text(mark);
    lanes.forEach((lane, i) => {
      const y = lines[i] ?? 0;
      const put = (t: Text, baseline: number) => {
        const { role, x, over } = t;
        const given = {
          ...(t.of ? { of: t.of } : {}),
          ...(t.entry ? { entry: t.entry } : {}),
          ...(t.gene ? { href: t.gene, ...(this.options.subject?.lane === i ? { here: true } : {}) } : {}),
        };
        text({ type: "text", role, x, y: baseline, text: t.text, anchor: "start", ...given }, over);
      };
      const names = y - this.largeOver(i);
      for (const t of this.names[i] ?? []) {
        const strip = this.runs[i]?.some(({ run }) => nameKey(i, run) === t.of && hasStrip(run));
        put(t, names - NAME_FOOT - t.row * NAME_ROW - 5.5 - (strip ? OVER_STRIP : 0));
      }
      for (const t of this.under[i] ?? []) put(t, underLine(y, t.row));
      for (const t of this.words[i] ?? [])
        put(t, (gaps[i] ?? 0) + t.row * GAP_ROW + (t.across ? ACROSS_WORDS : WORDS_LINE));
      if (this.options.subject?.lane === i) this.saySubject(lane, y, put);
      if (this.options.answer) this.saySymbols(i, y, put);
      if (this.labelled && this.called(i)) {
        const role: Role = lane.asked ? "asked-id" : "gene-id";
        put(
          {
            role,
            text: lane.gene,
            row: 0,
            x: 0,
            anchor: "start",
            span: [0, 0],
            gene: lane.gene,
            of: `lane:${String(i)}`,
            ...(lane.asked ? { entry: ["asked-id"] as const } : {}),
          },
          y + 4,
        );
      }
      if (!this.model.returned && this.model.asked !== null) this.lifeEnd(lane, y, put);
    });
    const out = leftOut(this.model);
    if (out) {
      // A row below what stands under the last line, where the gene IDs begin.
      const under = this.rows[lanes.length - 1]?.under ? 14 : 20;
      const x = this.gutter || this.scale.x0;
      text({ type: "text", role: "words", x, y: Math.round(bottom + under), text: out, anchor: "start", of: "left" });
      height += under + 4;
    }
    // An answer under its line is the page's own text, at which an upright line stops as at any other.
    const { answer, width } = this.options;
    if (answer && !answer.column)
      lanes.forEach((lane, i) => {
        const room = answer.room(lane, this.size !== null);
        const y = ends[i] ?? 0;
        if (room.height) boxes.push({ x0: width - room.width - 6, x1: width, y0: y - 14, y1: y + room.height });
      });
    this.draw(lines, gaps, height, boxes, texts);
    return {
      width: this.options.width,
      height: Math.round(height),
      scale: this.scale,
      gutter: this.gutter,
      labelled: this.labelled,
      marks: this.marks,
      points: this.points,
      boxes,
      lines,
      ends,
      hidden: this.hidden,
      words: this.size,
      whole: this.whole,
      missed: this.missed,
      added: [],
      pale: new Set(),
    };
  }

  /** The large words of the page's gene in their bands, and what its rows are, in the gutter. */
  private saySubject(lane: LifeLane, y: number, put: (t: Text, baseline: number) => void): void {
    const { box, bands } = this.large;
    const foot = y - NAME_FOOT;
    const said = (role: Role, text: string, x: number, given: Partial<Text> = {}): Text => ({
      role,
      text,
      row: 0,
      x,
      anchor: "start",
      span: [x, x],
      ...given,
    });
    // The middle of a capital letter stands in the middle of its band.
    const size = STYLE[bands[0]?.role ?? "words"].size ?? 0;
    const baseline = foot - box / 2 + size * 0.36;
    for (const { run, x, role } of bands)
      put(said(role, run.name, x, { of: nameKey(this.model.lanes.indexOf(lane), run), entry: ["name"] }), baseline);
    if (!this.labelled) return;
    // Beside other genes the lanes are told apart by their IDs, and each symbol speaks for itself.
    const symbols = this.model.lanes.length > 1 ? 0 : new Set(lane.names.map(({ name }) => name)).size;
    if (symbols) put(said("words", symbols === 1 ? "Symbol" : "Symbols", 0), baseline);
    if (lane.versions.length) put(said("words", lane.versions.length === 1 ? "Version" : "Versions", 0), y + 20);
  }

  /** The words of an answer's names: each in the middle of its band, and the identifier asked over its line. */
  private saySymbols(lane: number, y: number, put: (t: Text, baseline: number) => void): void {
    const { runs, asked } = this.symbols[lane] ?? { runs: [], asked: null };
    const said = (role: Role, run: NameRun, x: number, entry: KeyEntry): Text => ({
      role,
      text: run.name,
      row: 0,
      x,
      anchor: "start",
      span: [x, x],
      of: nameKey(lane, run),
      entry: [entry],
    });
    // A strip on a low band moves its words by half its height, so that it lies on no letter.
    const box = this.size === null ? 0 : WORD_BOX[this.size];
    const strip = (at: "head" | "foot") =>
      box <= WORD_BOX.small && runs.some(({ parts }) => parts.some((p) => p.at === at)) ? STRIP / 2 : 0;
    const middle = y - NAME_FOOT - box / 2 + strip("head") - strip("foot");
    for (const { run, word } of runs)
      if (word) put(said(word.role, run, word.x, firstEntry(run)), middle + (STYLE[word.role].size ?? 0) * 0.36);
    if (asked && asked.x !== null) {
      // Over its spans on bands without words, else within the height of a band.
      const over = this.size === null ? this.askedHeight(asked) : hasStrip(asked.run) ? OVER_STRIP : 0;
      put(said(nameRole(asked.run), asked.run, asked.x, firstEntry(asked.run)), y - this.symbolsOver(lane) - over - 7);
    }
  }

  /** Where the life of a gene without an answer ends, in words after it. */
  private lifeEnd(lane: LifeLane, y: number, put: (t: Text, baseline: number) => void): void {
    const last = lane.active[lane.active.length - 1]?.[1];
    if (last === undefined || last >= this.scale.last) return;
    const text = `last listed at ${String(last)}`;
    const width = widthOf(text, "words");
    // Past the sign at the end of the line (opened.ts).
    const x = this.scale.x(last) + this.half + 16;
    if (x + width > this.bounds[1]) return;
    put({ role: "words", text, row: 0, x, anchor: "start", span: [x, x + width] }, y + 4);
  }

  /** The marks, from the ground up: the assemblies, the bands of the names, the genes, what is followed, the question,
   *  the answers, the texts. An upright line stops where a text stands. */
  private draw(lines: number[], gaps: number[], height: number, boxes: Box[], texts: LifeMark[]): void {
    const { scale, marks } = this;
    const { lanes, asked } = this.model;
    const upright = (role: Role, x: number, y0: number, y1: number, given: Partial<LifeMark> = {}) => {
      for (const [a, z] of broken(x, [y0, y1], boxes))
        marks.push({ type: "line", role, x1: x, x2: x, y1: a, y2: z, ...given } as LifeMark);
    };
    // Under the last text that stops it an assembly's line has no more to part.
    const foot = Math.max(0, ...boxes.map(({ y1 }) => y1));
    for (const x of assemblyLines(scale, this.options.bands)) {
      const stops = boxes.some((b) => b.y1 === foot && x >= b.x0 && x <= b.x1);
      upright("assembly", x, 0, stops ? foot : height, { entry: ["assembly"] });
    }
    lanes.forEach((lane, i) => {
      const y = lines[i] ?? 0;
      if (this.options.subject?.lane === i) this.largeBands(i, y);
      if (this.options.answer) this.symbolBands(i, y);
      const over = this.largeOver(i);
      for (const { run, row, x0, x1, post } of this.runs[i] ?? []) {
        const box = y - over - NAME_FOOT - row * NAME_ROW - NAME_BOX;
        const of = nameKey(i, run);
        const entry = [firstEntry(run)];
        const right = Math.min(x1, this.bounds[1]);
        for (const { form, runs } of formsOf(run)) {
          const from = scale.x(runs[0]) - scale.step / 2;
          const to = Math.min(scale.x(runs[1]) + scale.step / 2, this.bounds[1]);
          marks.push(formMark(form, run.asked, [from, to], box + NAME_BOX, NAME_BOX, of));
        }
        if (post)
          marks.push({
            type: "line",
            role: run.asked ? "asked-post" : "name-post",
            x1: x0,
            x2: x0,
            y1: box,
            y2: row || over ? box + NAME_BOX : y - 3,
            of,
            entry,
          });
        this.points.push({
          key: of,
          of: { type: "name", lane: i, run },
          area: { x: x0, y: box - 1, width: Math.max(right - x0, 8), height: NAME_BOX + 2 },
          x: (x0 + right) / 2,
          y: box + NAME_BOX,
        });
      }
      this.gene(lane, i, y);
    });
    for (const r of this.routes) this.link(r, lines, gaps);
    for (const { node, x, zone, row, of } of this.nodes) {
      const y = (gaps[zone] ?? 0) + row * GAP_ROW + NODE_LINE;
      marks.push(...nodeMarks(node.open ? "open" : "dot", x, y, { of }));
      const words = texts.find(
        (mark): mark is Extract<LifeMark, { type: "text" }> => mark.type === "text" && mark.of === of,
      );
      const x0 = Math.min(x - NODE_REACH, words?.x ?? x);
      const x1 = Math.max(x + NODE_REACH, words ? words.x + widthOf(words.text, words.role) : x);
      this.points.push({
        key: of,
        of: { type: "node", lane: node.lane, side: node.side, release: node.release },
        area: { x: x0, y: y - NODE_REACH, width: x1 - x0, height: 2 * NODE_REACH },
        x,
        y: y + 6,
        room: this.words[zone]?.find((text) => text.of === of)?.room,
      });
    }
    for (const { x, last } of this.posts)
      upright("post", x, this.header, lines[last] ?? this.header, { entry: ["path"] });
    lanes.forEach((lane, i) => {
      const y = lines[i] ?? 0;
      const of = `end:${String(i)}`;
      if ((lane.ends.length || lane.aside) && asked !== null && this.askedX !== null) {
        const x = this.askedX;
        const hollow = lane.aside !== null || lane.ends.every((e) => !e.entry);
        marks.push({
          type: "rect",
          role: hollow ? "aside-end" : "end",
          x: x - (hollow ? 4 : 5),
          y: y - (hollow ? 4 : 5),
          width: hollow ? 8 : 10,
          height: hollow ? 8 : 10,
          of,
          entry: [lane.aside ? "aside" : hollow ? "none" : "path"],
        });
      }
      // Read and answered at one release, the circle stands in the square.
      const within = lane.read === asked && !lane.aside && lane.ends.some((e) => e.entry);
      if (lane.read !== null)
        marks.push({
          type: "circle",
          role: "read",
          cx: scale.x(lane.read),
          cy: y,
          r: within ? 2.75 : 5,
          of: `read:${String(i)}`,
          entry: ["path"],
        });
    });
    marks.push(...texts);
    this.pointsOfLanes(lines);
  }

  /** The bands of an answer's gene, each with its post at the release it began, and those of the identifier asked over
   *  them. */
  private symbolBands(lane: number, y: number): void {
    const { runs, asked } = this.symbols[lane] ?? { runs: [], asked: null };
    const box = this.size === null ? SLIM_BOX : WORD_BOX[this.size];
    const top = y - this.symbolsOver(lane);
    const area = (key: string, run: NameRun, x0: number, x1: number, y0: number, height: number) =>
      this.points.push({
        key: `${key}:${String(x0)}:${String(y0)}`,
        marks: key,
        of: { type: "name", lane, run },
        area: { x: x0, y: y0, width: Math.max(x1 - x0, 8), height },
        x: (x0 + x1) / 2,
        y: y0 + height,
      });
    const strip = this.size === null ? SLIM_STRIP : Math.max(STRIP, Math.round(box / 10));
    // Where a strip lies on the row, the band under it begins a line of paper after it.
    const heads = runs.flatMap(({ parts }) => parts.filter(({ at }) => at === "head"));
    const feet = runs.flatMap(({ parts }) => parts.filter(({ at }) => at === "foot"));
    const on = (all: readonly { x0: number; x1: number }[], x0: number, x1: number) =>
      all.filter((o) => o.x0 < x1 - 0.5 && o.x1 > x0 + 0.5).map((o): Span => [o.x0, o.x1]);
    const bandAt = (role: Role, x0: number, x1: number, y0: number, y1: number, given: Partial<LifeMark>) => {
      if (y1 - y0 > 0.5 && x1 - x0 > 0.1)
        this.marks.push({ type: "rect", role, x: x0, y: y0, width: x1 - x0, height: y1 - y0, ...given } as LifeMark);
    };
    for (const { run, parts, posts } of runs) {
      const of = nameKey(lane, run);
      for (const { x0, x1, at } of parts) {
        const entry: KeyEntry[] =
          at === "row" ? [run.asked ? "asked" : "name"] : [at === "head" ? "asked-strip" : "name-second"];
        const given = { of, entry };
        const post = posts.includes(x0) && {
          role: run.asked ? ("asked-post" as const) : ("name-post" as const),
          y1: at === "foot" ? top + box - strip : top,
        };
        if (at === "head") bandAt("asked-strip", x0, x1, top, top + strip, given);
        else if (at === "foot") bandAt("name-second", x0, x1, top + box - strip, top + box, given);
        else {
          const role = run.asked ? "asked-band" : "name-band";
          const [over, under] = [on(heads, x0, x1), on(feet, x0, x1)];
          for (const [a, b] of apart([x0, x1], [...over, ...under])) bandAt(role, a, b, top, top + box, given);
          for (const [a, b] of over) bandAt(role, Math.max(a, x0), Math.min(b, x1), top + strip + 1, top + box, given);
          for (const [a, b] of under) bandAt(role, Math.max(a, x0), Math.min(b, x1), top, top + box - strip - 1, given);
        }
        if (post && at !== "head")
          this.marks.push({ type: "line", role: post.role, x1: x0, x2: x0, y1: post.y1, y2: y - 3, ...given });
      }
    }
    // What can be pointed at: the row, then the strips on it, each with room enough for a pointer.
    for (const row of [true, false])
      for (const { run, parts } of runs)
        for (const { x0, x1, at } of parts) {
          if ((at === "row") !== row) continue;
          const reach = row ? box : Math.min(box / 2, STRIP_REACH);
          area(nameKey(lane, run), run, x0, x1, at === "foot" ? top + box - reach : top, reach);
        }
    if (!asked) return;
    const of = nameKey(lane, asked.run);
    const height = asked.x !== null && this.size !== null ? NAME_BOX : this.askedHeight(asked);
    for (const { x0, x1, form } of asked.spans) {
      const foot = form === "line" ? top : top - 2;
      this.marks.push(formMark(form, true, [x0, x1], foot, this.size === null ? SLIM_BOX : NAME_BOX, of));
      if (form !== "line") area(of, asked.run, x0, x1, top - 2 - height, height);
    }
  }

  /** The band of each large word, its post at the release it began. */
  private largeBands(lane: number, y: number): void {
    const { box, bands } = this.large;
    const top = y - NAME_FOOT - box;
    for (const { run, x0, x1, post } of bands) {
      const given = { of: nameKey(lane, run), entry: ["name"] as const };
      this.marks.push({ type: "rect", role: "name-band", x: x0, y: top, width: x1 - x0, height: box, ...given });
      if (post) this.marks.push({ type: "line", role: "post", x1: x0, x2: x0, y1: top, y2: y - 3, ...given });
      this.points.push({
        key: given.of,
        of: { type: "name", lane, run },
        area: { x: x0, y: top, width: Math.max(x1 - x0, 8), height: box },
        x: (x0 + x1) / 2,
        y: top + box,
      });
    }
  }

  /** A gene over the releases that list it, parted where a new version begins; what is followed of it lies on it. */
  private gene(lane: LifeLane, i: number, y: number): void {
    const { scale, half } = this;
    const of = `lane:${String(i)}`;
    const cuts = lane.versions.flatMap((v) => v.active.map(([a]) => a));
    const parted = (from: number, to: number, x0: number, x1: number): [number, number][] => {
      const inner = [...new Set(cuts)]
        .filter((r) => r > from && r <= to)
        .map((r) => scale.x(r) - half)
        .filter((x) => x > x0 + 2 && x < x1 - 2)
        .sort((a, b) => a - b);
      const ends = [x0, ...inner, x1];
      return ends.slice(1).map((end, k): [number, number] => {
        const start = ends[k] ?? x0;
        return [k ? start + 1 : start, k < inner.length ? end - 1 : end];
      });
    };
    // Where a path runs along the gene its line is the path's; where the answer stands, it ends in the answer's mark, and
    // where a recorded link takes it over at its first release or its last, where the link turns.
    const held = lane.followed.map((f): Span => [scale.x(f.from), scale.x(f.to)]);
    const turns = this.routes.flatMap(({ link, x0, xIn }) => {
      if (link.kind !== "recorded") return [];
      const later = xIn > x0;
      return [
        ...(link.from === i ? [{ release: link.left, end: later }] : []),
        ...(link.to === i ? [{ release: link.entered, end: !later }] : []),
      ];
    });
    const turned = (release: number, end: boolean) => turns.some((t) => t.release === release && t.end === end);
    for (const [from, to] of lane.active) {
      const answered = this.model.asked === to && lane.ends.length > 0;
      const span: Span = [
        turned(from, false) ? scale.x(from) : scale.x(from) - half,
        answered || turned(to, true) ? scale.x(to) : scale.x(to) + half,
      ];
      for (const [a, b] of apart(span, held))
        for (const [x1, x2] of parted(from, to, a, b))
          this.marks.push({ type: "line", role: "gene", x1, x2, y1: y, y2: y, of, entry: ["gene", "version"] });
    }
    for (const f of lane.followed) {
      const role = strokeOf(f.by);
      const x0 = scale.x(f.from);
      const x1 = scale.x(f.to);
      if (x1 - x0 < 1) continue;
      const parts = f.by === "recorded" ? parted(f.from, f.to, x0, x1) : [[x0, x1] as const];
      for (const [a, b] of parts)
        this.marks.push({ type: "line", role, x1: a, x2: b, y1: y, y2: y, of, entry: ["path"] });
      // Across it where the gene took another name, clear of the marks at its ends.
      for (const release of renamedAt(lane.names)) {
        const x = scale.x(release) - half;
        if (release > f.from && release <= f.to && x > x0 + CLEAR && x < x1 - CLEAR)
          this.marks.push({
            type: "line",
            role: "renamed",
            x1: x,
            x2: x,
            y1: y - 6,
            y2: y + 6,
            of,
            entry: ["renamed"],
          });
      }
    }
  }

  private link(r: Route, lines: number[], gaps: number[]): void {
    const { link, index, zone, row } = r;
    // The drawing over this one draws the line that comes from it.
    if (link.from === ABOVE || link.to === ABOVE) return;
    const y0 = lines[link.from] ?? 0;
    const y1 = lines[link.to] ?? 0;
    const of = `link:${String(index)}`;
    const level = (gaps[zone] ?? 0) + row * GAP_ROW + ACROSS;
    const d =
      link.kind === "recorded"
        ? elbow(r.x0, y0, r.xm, r.xIn, y1)
        : Math.abs(r.xIn - r.xm) < 1
          ? `M${String(round(r.x0))},${String(y0)}V${String(y1)}`
          : `M${String(round(r.x0))},${String(y0)}V${String(round(level))}H${String(round(r.xIn))}V${String(y1)}`;
    this.marks.push({
      type: "path",
      role: link.followed ? strokeOf(link.kind) : "record",
      d,
      of,
      entry: link.followed ? ["path", "link"] : ["link"],
    });
    const middle = (gaps[zone] ?? 0) + row * GAP_ROW + 10;
    this.points.push({ key: of, of: { type: "link", link: index }, area: { d }, x: r.xm, y: middle });
  }

  private pointsOfLanes(lines: number[]): void {
    const { scale, half } = this;
    this.model.lanes.forEach((lane, i) => {
      const y = lines[i] ?? 0;
      const first = lane.active[0]?.[0] ?? scale.first;
      const last = lane.active[lane.active.length - 1]?.[1] ?? scale.last;
      const x0 = scale.x(first) - half;
      const x1 = scale.x(last) + half;
      this.points.push({
        key: `lane:${String(i)}`,
        of: { type: "lane", lane: i },
        area: { x: x0, y: y - 4, width: Math.max(8, x1 - x0), height: 12 },
        x: (x0 + x1) / 2,
        y: y + 8,
      });
      if (lane.read !== null)
        this.points.push({
          key: `read:${String(i)}`,
          of: { type: "read", lane: i },
          area: { x: scale.x(lane.read) - 12, y: y - 12, width: 24, height: 24 },
          x: scale.x(lane.read),
          y: y + 10,
        });
      if ((lane.ends.length || lane.aside) && this.askedX !== null)
        this.points.push({
          key: `end:${String(i)}`,
          of: { type: "end", lane: i },
          area: { x: this.askedX - 12, y: y - 12, width: Math.min(24, scale.x1 - this.askedX + 12), height: 24 },
          x: this.askedX,
          y: y + 26,
        });
    });
  }
}

/** Of the places of a text, those within reach of the point it names. */
const REACH = 56;
const near = (places: readonly Span[], x: number): Span[] =>
  places.filter(([a, b]) => Math.min(Math.abs(a - x), Math.abs(b - x)) <= REACH);

/** A span less others that lie on it. */
function apart([from, to]: Span, others: readonly Span[]): Span[] {
  let parts: Span[] = [[from, to]];
  for (const [a, b] of others)
    parts = parts.flatMap(([x, y]): Span[] => {
      if (b <= x || a >= y) return [[x, y]];
      const rest: Span[] = [];
      if (a > x) rest.push([x, a]);
      if (b < y) rest.push([b, y]);
      return rest;
    });
  return parts.filter(([a, b]) => b - a > 0.5);
}

/** The words of a tie of `n` answers. */
export function tieWords(n: number): string[] {
  return [n === 2 ? "a tie: both returned" : `a tie: all ${String(n)} returned`, "a tie"];
}

/** The marks of a life at a width. */
export function layoutLife(model: LifeModel, options: LifeOptions): LifeLayout {
  const { answer } = options;
  if (!answer) return new Layout(model, options).build();
  // One height for every answer: what it holds shares it, so its words are the largest at which all of it stands there,
  // and genes too many for words have none. They take the sizes of the page round it, and add none of their own: that of
  // the answer's sentence, which is smaller where the frame has no gutter, and those under it.
  const sizes = SYMBOL_SIZES.filter((size) => size !== (gutterOf(options.width) ? "large" : "display"));
  const layouts = sizes.map((size) => () => new Layout(model, options, size).build());
  // The largest size at which the identifier asked has its place on the most genes whose symbol it was.
  let last: LifeLayout | null = null;
  let best: LifeLayout | null = null;
  for (const laidOut of layouts) {
    last = laidOut();
    if (last.whole && last.height <= ANSWER_HEIGHT && last.missed < (best?.missed ?? Infinity)) best = last;
    if (best?.missed === 0) break;
  }
  if (best) return best;
  const most = answer.column ? ANSWER_MOST : UNDER_MOST;
  return last && last.height <= most ? last : new Layout(model, options, null).build();
}
