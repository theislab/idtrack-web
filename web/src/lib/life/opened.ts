// The layout of an opened drawing (DESIGN.md, "The opened drawing"): the drawing as it stands closed, not one mark of it
// moved, and under it, in the order of the steps, what each step added, on the same scale. The lines of Ensembl's record
// lead there from the genes they join, each down between the two releases of its event, under everything the drawing
// itself holds and parted at its words. Pure: the page, the picture and the tests share it.
import { assemblyLines, heightOf, widthOf } from "../../components/figure/rule";
import type { Band } from "../assemblyBands";
import type { GeneRow } from "../gene/model";
import { layoutGroup } from "../gene/rows";
import { attachedLines } from "../nameRows";
import type { Note } from "../note";
import {
  elbow,
  isGround,
  layoutLife,
  nodeMarks,
  OPEN_RADIUS,
  SIGN,
  type AddedPart,
  type Box,
  type LifeLayout,
  type LifePoint,
} from "./layout";
import { isId, lowered, STYLE, type LifeMark, type TextMark } from "./marks";
import { ABOVE, covers, nodeKey, nodesOf, type LifeLane, type LifeLink, type LifeModel, type Side } from "./model";
import {
  nodeSentence,
  nodesOn,
  notDrawn,
  othersOf,
  pressesOn,
  type Join,
  type Press,
  type Opened,
  type OpenNode,
  type Part,
} from "./open";
import { broken } from "./rows";
import { SIGN_PAST, signMarks } from "./sign";
import { isEvent, stepText } from "./steps";
import { nodeForms, nodeWords, noteOf } from "./words";

/** The room of a part's own words over it: their baseline, and from the part's head to what it holds. */
const WORDS_LINE = 24;
const WORDS_ROOM = 24;
/** A part that only draws a line between two genes that stand already, or has nothing but its words. */
const WORDS_ONLY = 40;
/** The rows of IDs a part shows. */
const ID_ROWS = 6;
/** The most rows of names over the line of a gene that was added: its other names are in the note of its line. */
const NAME_ROWS = 2;
/** How far beside a line that leads to another gene the next one of the same two releases runs, where the scale has the
 *  room, and the least room between two marks on one line. */
const BESIDE = 4;
const BESIDE_ROOM = 4;
const CLEAR = 2 * OPEN_RADIUS + 3;
/** From the end of a line that a link takes over to the mark of a further event there. */
const PAST = 5;
/** From the middle of a mark to its words, and from the words of a part to the cross that closes it. */
const WORDS_PAST = 12;
const CROSS_PAST = 12;
/** The reach of that cross to each side. */
const CROSS_REACH = 8;
/** From that cross to the link after it, and the row the link takes where it has no room there. */
const LINK_PAST = 20;
const LINK_ROW = 24;
/** From the end of a line to the sign of its gene, and the reach of the pointer round a sign. */
const LINE_PAST = 6;
const SIGN_REACH = 6;

/** What the rest of a drawing keeps of its ink where a part of it is set apart: its lines, and its words, which stay
 *  legible, for they can still be read and pressed. */
const PALE = 0.3;
export const PALE_WORDS = 0.6;

interface Frame {
  releases: readonly number[];
  bands: readonly Band[];
  /** It can be pressed, and shows what closes what was opened; else, as in a saved picture, it says what is drawn. */
  live?: boolean;
}

/** The lane a mark's key names, by its place in the model. */
const lanesOf = (of: string, { lanes, links }: LifeModel): (string | undefined)[] => {
  const [type, at] = of.split(":");
  const place = Number(at);
  if (type === "node") return [lanes[Number(of.split(":")[2])]?.gene];
  if (type !== "link") return [lanes[place]?.gene];
  const link = links[place];
  return [lanes[link?.from ?? -1]?.gene, lanes[link?.to ?? -1]?.gene];
};

/** The middle of a sign, from the line that every sign has. */
const middleOf = (mark: LifeMark): { x: number; y: number }[] =>
  mark.type === "line" && mark.y1 === mark.y2 ? [{ x: (mark.x1 + mark.x2) / 2, y: mark.y1 }] : [];

const fade = <T extends LifeMark>(mark: T): T => ({
  ...mark,
  opacity: (mark.opacity ?? 1) * (mark.type === "text" ? PALE_WORDS : PALE),
});

const paled = (marks: readonly LifeMark[], model: LifeModel, pale: ReadonlySet<string>): LifeMark[] =>
  pale.size
    ? marks.map((mark) =>
        mark.of !== undefined && lanesOf(mark.of, model).some((gene) => gene !== undefined && pale.has(gene))
          ? fade(mark)
          : mark,
      )
    : [...marks];

const boxOf = (mark: Extract<LifeMark, { type: "text" }>): Box => {
  const { rise, fall } = heightOf(mark.role);
  return { x0: mark.x - 3, x1: mark.x + widthOf(mark.text, mark.role) + 3, y0: mark.y - rise, y1: mark.y + fall };
};

/** The lane model of a part, its links coming from the drawing over it. */
function modelOf(part: Part, life: LifeModel): LifeModel {
  const place = new Map(part.lanes.map((lane, i) => [lane.gene, i]));
  const links = part.joins.flatMap(({ from, to, left, entered }): LifeLink[] => {
    const [a, b] = [place.get(from) ?? ABOVE, place.get(to) ?? ABOVE];
    if (a === ABOVE && b === ABOVE) return [];
    return [
      {
        kind: "recorded",
        from: a,
        to: b,
        left,
        entered,
        splits: 0,
        merges: 0,
        through: null,
        content: null,
        of: "transcripts",
        steps: [],
        followed: false,
      },
    ];
  });
  return {
    query: life.query,
    identifier: life.identifier,
    read: null,
    asked: null,
    database: null,
    lanes: part.lanes,
    links,
    returned: 0,
    entries: 0,
    more: { tied: 0, aside: 0, kin: part.left },
    walks: [],
  };
}

class OpenedLayout {
  private readonly points: LifePoint[];
  private readonly marks: LifeMark[];
  private readonly boxes: Box[];
  private readonly added: AddedPart[] = [];
  /** The line of each gene drawn. */
  private readonly lines = new Map<string, number>();
  private readonly lanes = new Map<string, LifeLane>();
  private readonly half: number;
  private readonly press: ReturnType<typeof pressesOn>;
  private readonly nodesOf: ReturnType<typeof nodesOn>;
  /** The gene a split between two lines names, as the drawing under the steps does. */
  private readonly whose: ReadonlyMap<string, string | null>;
  /** Where the lines that lead to what was added go down. */
  private readonly trunks: number[];
  /** The room before the rule where a part writes its gene IDs; 0: they stand under their lines. */
  private readonly gutter: number;
  private height: number;

  constructor(
    private readonly base: LifeLayout,
    private readonly opened: Opened,
    private readonly frame: Frame,
  ) {
    const { life, pale } = opened;
    this.half = base.scale.step / 2;
    this.height = base.height;
    this.gutter = base.labelled ? base.gutter : 0;
    this.boxes = [...base.boxes];
    this.press = pressesOn(opened);
    this.nodesOf = nodesOn(opened);
    this.whose = new Map(nodesOf(life).map((node) => [nodeKey(node), node.whose]));
    this.trunks = opened.parts.flatMap((part) => part.joins).map((join) => base.scale.x(join.left) + this.half);
    life.lanes.forEach((lane, i) => {
      this.lines.set(lane.gene, base.lines[i] ?? 0);
      this.lanes.set(lane.gene, lane);
    });
    this.marks = paled(base.marks, life, pale);
    this.points = base.points.map((point) => ({
      ...point,
      press: this.pressOf(point.of, life),
      note: this.noteOfName(point.of, life),
    }));
    this.points.push(...this.leftPoint(base.marks, "left", this.pressOf({ type: "left" }, life)));
  }

  private pressOf(of: LifePoint["of"] | { type: "left" }, { lanes, links }: LifeModel) {
    switch (of.type) {
      case "link": {
        const link = links[of.link];
        const [from, to] = [lanes[link?.from ?? -1]?.gene, lanes[link?.to ?? -1]?.gene];
        return link && from !== undefined && to !== undefined ? this.press({ to }) : null;
      }
      case "name":
        return this.press({ name: of.run.name });
      case "left": {
        // The genes of a name looked up, beyond those that the drawing began with.
        const name = this.opened.life.read === null ? namedBy(this.opened.life) : null;
        return name === null ? null : this.press({ name });
      }
      case "lane":
      case "end": {
        const gene = lanes[of.lane]?.gene;
        return gene === undefined ? null : this.press({ gene });
      }
      case "node": {
        const gene = lanes[of.lane]?.gene;
        return gene === undefined ? null : this.press({ node: gene, side: of.side, release: of.release });
      }
      default:
        return null;
    }
  }

  /** The note of a name with what is known of its other genes, where a press on it opens none. */
  private noteOfName(of: LifePoint["of"], model: LifeModel): Note | undefined {
    const others = of.type === "name" ? othersOf(this.opened, of.run.name) : "";
    if (!others) return undefined;
    const note = noteOf(model, of);
    return { ...note, lines: [...note.lines, others] };
  }

  /** The words of what a drawing leaves out, where a press adds it. */
  private leftPoint(marks: readonly LifeMark[], of: string, press: Press | null): LifePoint[] {
    const words = marks.find((mark): mark is TextMark => mark.type === "text" && mark.of === of);
    if (!words || !press) return [];
    const { x0, x1, y0, y1 } = boxOf(words);
    const area = { x: x0, y: y0 - 5, width: x1 - x0 + SIGN_PAST + SIGN_REACH, height: y1 - y0 + 10 };
    const note = { title: capital(words.text.replace(/^and /, "")), lines: [] };
    return [{ key: of, of: { type: "added" }, area, x: (x0 + x1) / 2, y: y1 + 4, note, press }];
  }

  /** The signs of what a press opens more of: after the words of a name, at the end of the line of a gene. A split or a
   *  merge has its own, and what a press only sets apart from the rest has none. */
  private signs(marks: readonly LifeMark[], points: LifePoint[]): LifeMark[] {
    if (!this.frame.live) return [];
    return points.flatMap((point) => {
      const { of, key, press } = point;
      if (!press || !("add" in press) || (of.type !== "name" && of.type !== "lane" && key !== "left")) return [];
      if (press.add.kind === "path" || press.add.kind === "named") return [];
      const mine = point.marks ?? key;
      if (of.type === "lane") {
        if (!("width" in point.area)) return [];
        const { x, y, width } = point.area;
        const middle = y + 4;
        const free = (at: number) =>
          at >= SIGN_REACH / 2 &&
          at <= this.base.width - SIGN_REACH / 2 &&
          !this.boxes.some((b) => b.x0 < at + 4 && b.x1 > at - 4 && b.y0 < middle + 4 && b.y1 > middle - 4) &&
          !marks.some((m) => m.type === "circle" && Math.hypot(m.cx - at, m.cy - middle) < m.r + SIGN_REACH);
        // After its end, at the frame's edge where the line reaches as far as the rule.
        const after = Math.min(x + width + LINE_PAST, this.base.width - SIGN_REACH / 2);
        const [at] = [after, x - LINE_PAST].filter(free);
        if (at === undefined) return [];
        const from = Math.min(x, at - SIGN_REACH);
        point.area = { ...point.area, x: from, width: Math.max(x + width, at + SIGN_REACH) - from };
        return signMarks(at, middle, key);
      }
      const words = marks.find((mark): mark is TextMark => mark.type === "text" && mark.of === mine && !isId(mark));
      if (!words) return [];
      const y = Math.round(words.y - (STYLE[words.role].size ?? 12) * 0.34);
      return signMarks(boxOf(words).x1 - 3 + SIGN_PAST, y, mine);
    });
  }

  build(): LifeLayout {
    const { life, parts, pale } = this.opened;
    life.lanes.forEach((lane, i) => {
      for (const node of this.nodesOf(lane)) this.toldNode(node, nodeKey({ ...node, lane: i }));
    });
    this.lineNodes(life.lanes, this.marks);
    const signs = paled(this.signs(this.marks, this.points), life, pale);
    for (const { x, y } of signs.flatMap(middleOf)) this.stopAt({ x0: x - 5, x1: x + 5, y0: y - 6, y1: y + 6 });
    this.marks.push(...signs);
    for (const part of parts) this.addPart(part);
    return {
      ...this.base,
      height: Math.round(this.height),
      marks: this.marks,
      points: this.points,
      boxes: this.boxes,
      added: this.added,
      pale,
    };
  }

  /** What a split or a merge shows and says as the drawing stands. */
  private nodeAs(node: OpenNode, whose: string | null) {
    const { live = false } = this.frame;
    const { open } = node;
    const closes = live && node.opened && !open;
    // A picture asks for no press: of a split whose genes all stand there it says what it is.
    const stands = !live && node.more === 0;
    return {
      state: open ? ("open" as const) : closes ? ("opened" as const) : ("dot" as const),
      forms: closes
        ? [`close this ${node.side}`, "close"]
        : stands
          ? [nodeWords(node), node.side]
          : nodeForms({ ...node, whose }),
      note: {
        title: capital(nodeWords(node)),
        lines: [nodeSentence(node)],
      },
      press: this.press({ node: node.gene, side: node.side, release: node.release }),
    };
  }

  /** The mark of a split or a merge that the drawing says in words, as the steps leave it: in its place. */
  private toldNode(node: OpenNode, of: string): void {
    const at = this.marks.findIndex((mark) => mark.of === of && mark.type === "circle");
    const circle = this.marks[at];
    if (circle?.type !== "circle") return;
    const { state, forms, note, press } = this.nodeAs(node, this.whose.get(of) ?? null);
    const given = { of, ...(circle.opacity === undefined ? {} : { opacity: circle.opacity }) };
    const drawn = nodeMarks(state, circle.cx, circle.cy, given);
    const kept = this.marks.filter((mark) => mark.of !== of || mark.type === "text");
    kept.splice(at, 0, ...drawn);
    this.marks.splice(0, this.marks.length, ...kept);
    const point = this.points.findIndex(({ key }) => key === of);
    const held = this.points[point];
    if (held) this.points[point] = { ...held, note, press };
    const place = this.marks.findIndex((mark) => mark.of === of && mark.type === "text");
    const words = this.marks[place];
    if (words?.type !== "text" || !held?.room) return;
    const [x0, x1] = held.room;
    const role = state === "dot" ? "words" : "node-words";
    const text = forms.find((form) => widthOf(form, role) <= x1 - x0 + 1);
    if (text === undefined) {
      this.marks.splice(place, 1);
      return;
    }
    // Before its mark it ends at it.
    const said = { ...words, role, text, x: words.x < circle.cx ? x1 - widthOf(text, role) : x0 } as const;
    this.marks[place] = said;
    this.stopAt(boxOf(said));
  }

  /** The lines of the assemblies and of the releases asked stop at a text, as at every other. */
  private stopAt(box: Box): void {
    this.boxes.push(box);
    const parted = this.marks.flatMap((mark) => {
      if (mark.type !== "line" || (mark.role !== "assembly" && mark.role !== "post")) return [mark];
      const { x1, y1, y2 } = mark;
      return broken(x1, [y1, y2], [box]).map(([a, z]) => ({ ...mark, y1: a, y2: z }));
    });
    this.marks.splice(0, this.marks.length, ...parted);
  }

  /** The splits and merges on the lines of genes, where the drawing says none in words between two lines: a mark on the
   *  line at each, with its words where the line leaves them room. */
  private lineNodes(lanes: readonly LifeLane[], marks: LifeMark[]): void {
    const { scale, width } = this.base;
    const { life, pale } = this.opened;
    const told = new Set(this.points.map(({ key }) => key));
    for (const lane of lanes) {
      const y = this.lines.get(lane.gene) ?? 0;
      const own = life.lanes.indexOf(lane);
      const taken = this.points
        .filter(({ of }) => (of.type === "read" || of.type === "end") && of.lane === own)
        .map(({ x }) => x);
      // The splits first: what a gene came from then stands before where it went.
      const nodes = this.nodesOf(lane)
        .filter(({ open, opened }) => open || opened)
        .sort((a, b) => Number(a.side === "merge") - Number(b.side === "merge"));
      for (const node of nodes) {
        const { side, release, event } = node;
        if (own >= 0 && told.has(nodeKey({ side, release, lane: own }))) continue;
        const from = side === "split" ? event.old_release : release;
        const past = side === "split" ? -1 : 1;
        // Whether the line has its end here, and whether a link takes it over: the mark then stands on the line, past
        // the turn.
        const ends = !covers(lane.active, side === "split" ? release : event.old_release);
        const turned = ends && this.turns(lane, side, release);
        const step = ends && !turned ? -past : past;
        let x = turned ? scale.x(from) + past * PAST : scale.x(event.old_release) + this.half;
        for (const at of taken.sort((a, b) => step * (a - b))) if (Math.abs(at - x) < CLEAR) x = at + step * CLEAR;
        taken.push(x);
        const key = `event:${side}:${lane.gene}:${String(release)}`;
        const { state, forms, note, press } = this.nodeAs(node, null);
        const inked = <T extends LifeMark>(mark: T): T => (pale.has(lane.gene) ? fade(mark) : mark);
        marks.push(...nodeMarks(state, x, y, { of: key }).map(inked));
        const area = { x: x - 12, y: y - 12, width: 24, height: 24 };
        // Beside the end of its line, where nothing stands and no link comes down.
        const role = state === "dot" ? "words" : "node-words";
        const placed =
          ends && !turned
            ? forms.flatMap((text) => {
                const room = widthOf(text, role);
                const x0 = side === "split" ? x + WORDS_PAST : x - WORDS_PAST - room;
                const mark = { type: "text", role, x: x0, y: y + 4, text, anchor: "start", of: key } as const;
                // On the line's own height: clear of the names over it.
                const box = { ...boxOf(mark), y0: y - 6 };
                const free =
                  x0 >= scale.x0 &&
                  x0 + room <= width &&
                  !this.trunks.some((at) => at > box.x0 - 6 && at < box.x1 + 6) &&
                  !this.boxes.some((b) => b.x0 < box.x1 && b.x1 > box.x0 && b.y0 < box.y1 && b.y1 > box.y0);
                return free ? [{ mark, box }] : [];
              })[0]
            : undefined;
        if (placed) {
          marks.push(inked(placed.mark));
          this.boxes.push(placed.box);
          area.x = Math.min(area.x, placed.box.x0);
          area.width = Math.max(x + 12, placed.box.x1) - area.x;
        }
        this.points.push({ key, of: { type: "added" }, area, x, y: y + 6, note, press });
      }
    }
  }

  /** Whether a drawn line of the record takes a gene's line over at its split or merge. */
  private turns(lane: LifeLane, side: Side, entered: number): boolean {
    const { life, parts } = this.opened;
    const at = side === "split" ? "from" : "to";
    return (
      life.links.some((link) => {
        if (link.kind !== "recorded" || Math.max(link.left, link.entered) !== entered) return false;
        const back = link.entered < link.left;
        return life.lanes[(side === "split") === back ? link.to : link.from]?.gene === lane.gene;
      }) || parts.some(({ joins }) => joins.some((join) => join.entered === entered && join[at] === lane.gene))
    );
  }

  private addPart(part: Part): void {
    const { base, frame } = this;
    const { life, pale } = this.opened;
    const same = this.added.filter(({ key }) => key.split("#")[0] === stepText(part.step)).length;
    const key = `${stepText(part.step)}#${String(same)}`;
    const { step, words } = part;
    const top = this.height;
    const marks: LifeMark[] = [];
    // Words and IDs begin at the frame's edge where a gutter stands before the rule, else where the rule does.
    const left = this.gutter ? 0 : base.scale.x0;
    // From its head to what it holds.
    let room = WORDS_ROOM;
    // Its words, the first of its forms that leaves the cross room, the cross that closes it where it was opened, and a
    // link to more of the same.
    const said = (forms: string | readonly string[], link?: Pick<TextMark, "text" | "href" | "page">) => {
      const all = typeof forms === "string" ? [forms] : forms;
      const most = base.width - left - CROSS_PAST - CROSS_REACH;
      const text = all.find((form) => widthOf(form, "words") <= most) ?? all[all.length - 1] ?? "";
      const y = top + WORDS_LINE;
      const of = `${key} words`;
      const mark = { type: "text", role: "words", x: left, y, text, anchor: "start", of } as const;
      const box = boxOf(mark);
      marks.push(mark);
      this.boxes.push(box);
      if (!frame.live) return;
      const x = left + widthOf(text, "words") + CROSS_PAST;
      const middle = y - 4;
      for (const down of [1, -1])
        marks.push({
          type: "line",
          role: "close",
          x1: x - SIGN,
          x2: x + SIGN,
          y1: middle - down * SIGN,
          y2: middle + down * SIGN,
          of,
        });
      this.boxes.push({ ...box, x0: x - CROSS_REACH, x1: x + CROSS_REACH });
      this.points.push({
        key: of,
        of: { type: "added" },
        area: { x: left - 4, y: middle - 12, width: x + 12 - left, height: 24 },
        x,
        y: middle + 6,
        note: {
          title: words,
          lines: notDrawn(part.left),
        },
        press: { close: [step], words: "close it" },
      });
      if (!link) return;
      const beside = x + LINK_PAST;
      const under = beside + widthOf(link.text, "words") > base.width;
      if (under) room += LINK_ROW;
      const at = { x: under ? left : beside, y: under ? y + LINK_ROW : y };
      const to: LifeMark = { type: "text", role: "words", ...at, anchor: "start", of: `${key} link`, ...link };
      marks.push(to);
      this.boxes.push(boxOf(to));
    };
    const joins: LifeMark[] = [];
    if (step.kind === "path" || step.kind === "named" || part.waiting) return;
    if (part.none) {
      said(words);
      this.height = top + WORDS_ONLY;
    } else if (part.lanes.length) {
      said(
        words,
        // The page of a name looked up shows the name already.
        step.kind === "name" && (life.read !== null || step.name !== life.query)
          ? { text: `${step.name}, release by release`, href: step.name, page: "name" }
          : undefined,
      );
      const model = modelOf(part, life);
      const layout = layoutLife(model, {
        width: base.width,
        on: { gutter: this.gutter, scale: base.scale },
        releases: frame.releases,
        bands: frame.bands,
        nameRows: NAME_ROWS,
      });
      const head = top + room;
      const keyed = (of: string) => `${key} ${of}`;
      part.lanes.forEach((lane, i) => {
        this.lines.set(lane.gene, head + (layout.lines[i] ?? 0));
        this.lanes.set(lane.gene, lane);
      });
      marks.push(
        ...paled(
          layout.marks.filter((mark) => !isGround(mark)),
          model,
          pale,
        ).map((mark) => ({
          ...lowered(mark, head),
          ...(mark.of === undefined ? {} : { of: keyed(mark.of) }),
        })),
      );
      this.boxes.push(...layout.boxes.map((box) => ({ ...box, y0: box.y0 + head, y1: box.y1 + head })));
      const points = layout.points.map((point): LifePoint => ({
        ...lowerPoint(point, head),
        note: this.noteOfName(point.of, model) ?? noteOf(model, point.of),
        press: this.pressOf(point.of, model),
      }));
      const own = layout.marks.map((mark) => lowered(mark, head));
      // The same press again adds what this one left.
      const again = isEvent(step)
        ? this.press({ node: step.gene, side: step.kind, release: step.release })
        : step.kind === "name"
          ? this.press({ name: step.name })
          : null;
      points.push(...this.leftPoint(own, "left", again));
      const signs = this.signs(own, points);
      marks.push(...paled(signs, model, pale).map((mark) => ({ ...mark, of: keyed(mark.of ?? "") })));
      this.points.push(...points.map((point) => ({ ...point, key: keyed(point.key), of: { type: "added" } as const })));
      this.lineNodes(part.lanes, marks);
      this.height = head + layout.height;
    } else if (part.ids) {
      const { gutter } = this;
      const { scale } = base;
      const link = {
        text: "IDs of its transcripts and proteins",
        href: step.kind === "ids" ? step.gene : "",
        page: "databases",
      } as const;
      if (!part.ids.length || step.kind !== "ids") {
        said([`${words} in other databases: none`, `${words}: none`], link);
        this.height = top + room + WORDS_ONLY - WORDS_ROOM;
      } else {
        const group = layoutGroup({ key: "ids", rows: [...part.ids] }, false, {
          scale,
          gutter,
          bands: frame.bands,
          rows: ID_ROWS,
        });
        const count = group.count ? `, ${group.count.replace(",", "")}` : "";
        said([`${words} in other databases${count}`, `${words}${count}`, words], link);
        const head = top + room;
        const lines = group.marks
          .filter((mark) => !isGround(mark))
          .map((mark) => ({ ...lowered(mark, head), of: `${key} ${mark.of ?? ""}` }));
        marks.push(...lines, {
          type: "text",
          role: "gene-id",
          x: left,
          y: head + group.title,
          text: step.gene,
          anchor: "start",
          href: step.gene,
          of: `${key} gene`,
        });
        this.boxes.push(...lines.flatMap((mark) => (mark.type === "text" ? [boxOf(mark)] : [])));
        for (const { key: of, row, area, x, y, sign } of group.points) {
          const press = this.press({ name: row.name });
          this.points.push({
            key: `${key} ${of}`,
            of: { type: "added" },
            area: { ...area, y: area.y + head },
            x,
            y: y + head,
            note: rowNote(row, this.opened),
            press,
          });
          if (frame.live && press && "add" in press) marks.push(...signMarks(sign.x, sign.y + head, `${key} ${of}`));
        }
        this.height = head + group.height;
      }
    }
    for (const join of part.joins) this.join(part, join, `${key} ${join.from} ${join.to}`, top, joins);
    const stops = this.boxes.filter((box) => box.y1 > top);
    const ground = assemblyLines(base.scale, frame.bands).flatMap((x) =>
      broken(x, [top, this.height], stops).map(([y1, y2]): LifeMark => ({
        type: "line",
        role: "assembly",
        x1: x,
        x2: x,
        y1,
        y2,
        entry: ["assembly"],
      })),
    );
    this.added.push({ key, top, height: this.height - top, ground, joins, marks });
  }

  /** The line of the record between two genes that are drawn. */
  private join(part: Part, join: Join, of: string, top: number, marks: LifeMark[]): void {
    const { scale } = this.base;
    const { pale } = this.opened;
    const [y0, y1] = [this.lines.get(join.from), this.lines.get(join.to)];
    if (y0 === undefined || y1 === undefined) return;
    const xm = scale.x(join.left) + this.half + this.aside(part, join);
    const [x0, x1] = [scale.x(join.left), scale.x(join.entered)];
    const stops = this.boxes.filter((box) => xm >= box.x0 && xm <= box.x1);
    marks.push({
      type: "path",
      role: "record",
      d: parted(elbow(x0, y0, xm, x1, y1), xm, stops),
      of,
      entry: ["link"],
      ...(pale.has(join.from) || pale.has(join.to) ? { opacity: PALE } : {}),
    });
    // Pointed at where it stands in its own part, and not over the drawing it leads through.
    const own = part.lanes.some((lane) => lane.gene === join.to) ? join.to : join.from;
    const y = this.lines.get(own) ?? 0;
    const area = own === join.to ? elbow(xm, Math.min(top, y), xm, x1, y) : elbow(xm, Math.min(top, y), xm, x0, y);
    this.points.push({
      key: of,
      of: { type: "added" },
      area: { d: area },
      x: xm,
      y: y - 4,
      note: {
        title: "Recorded link",
        lines: [
          `Ensembl’s record passes ${join.from} to ${join.to} between releases ${String(join.left)} and ${String(join.entered)}.`,
        ],
      },
      press: this.press({ to: join.to }),
    });
  }

  /** Of the lines that go down between the same two releases from different splits and merges, each has a place of its
   *  own. */
  private aside(part: Part, { entered }: Join): number {
    const { step } = part;
    if (this.half < BESIDE_ROOM || !isEvent(step)) return 0;
    const { life, parts } = this.opened;
    const held = [
      ...life.links
        .filter((link) => link.kind === "recorded" && Math.max(link.left, link.entered) === entered)
        .map((link) => `split ${life.lanes[link.entered < link.left ? link.to : link.from]?.gene ?? ""}`),
      ...parts
        .slice(0, parts.indexOf(part) + 1)
        .flatMap(({ step: one }) => (isEvent(one) && one.release === entered ? [`${one.kind} ${one.gene}`] : [])),
    ];
    const by = Math.min(BESIDE, this.half - 1);
    return [0, by, -by][[...new Set(held)].indexOf(`${step.kind} ${step.gene}`) % 3] ?? 0;
  }
}

/** What a name or an ID of a row says: each database that gives it, with its releases, and what is known of its other
 *  genes. */
export const rowNote = (row: GeneRow, opened: Opened | null): Note => ({
  title: row.name,
  lines: [...attachedLines(row.of.attached), opened ? othersOf(opened, row.name) : ""].filter(Boolean),
});

/** The name a page of a name was asked, which its genes have had. */
const namedBy = ({ lanes }: LifeModel): string | null =>
  lanes.flatMap((lane) => lane.names).find((run) => run.asked)?.name ?? null;

const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

const lowerPoint = (point: LifePoint, by: number): LifePoint => ({
  ...point,
  y: point.y + by,
  area:
    "d" in point.area
      ? { d: point.area.d.replace(/([V,])(-?[\d.]+)/g, (_, sign: string, y: string) => sign + String(Number(y) + by)) }
      : { ...point.area, y: point.area.y + by },
});

/** The path of a link with its upright part broken at the texts it would pass through. */
function parted(d: string, x: number, stops: readonly Box[]): string {
  const upright = /^(M.*Q[^V]*?,(-?[\d.]+))V(-?[\d.]+)(Q.*)$/.exec(d);
  if (!upright) return d;
  const [, head = "", from = "0", to = "0", foot = ""] = upright;
  const [a, z] = [Number(from), Number(to)];
  const lines = broken(x, [Math.min(a, z), Math.max(a, z)], stops);
  return [
    head,
    ...lines.map(([y0, y1]) => `M${String(x)},${String(y0)}V${String(y1)}`),
    `M${String(x)},${to}${foot}`,
  ].join("");
}

/** A drawing with its marks pressable and what its steps added under it; null: as it is. */
export const withOpened = (base: LifeLayout, opened: Opened | null, frame: Frame): LifeLayout =>
  opened ? new OpenedLayout(base, opened, frame).build() : base;
