// What a press on a drawing opens (DESIGN.md, "The opened drawing"): from the model of the drawing, the steps taken and
// what the api has said of its genes, the genes, links and IDs each step adds, what a mark gives when it is pressed, and
// what is still to be asked. Each step is read on the drawing as the steps before it left it: a gene is drawn once, and
// a step taken again gives the genes the one before it left. Pure: the page, the picture and the tests read it.
import type { GeneAround, GeneCalled, GeneEvent, NameAround } from "../../api/types";
import { byName } from "../byName";
import type { GeneRow } from "../gene/model";
import { groupedInteger, plural } from "../numbers";
import {
  covers,
  joinedRuns,
  laneOf,
  namesOf,
  without,
  type LifeLane,
  type LifeLink,
  type LifeModel,
  type LifeNode,
  type NameRun,
  type Run,
  type Side,
} from "./model";
import { sameStep, STEPS_MOST, type Step } from "./steps";
import { laneSentence, listed } from "./words";

/** The most gene IDs a press adds. */
export const ADDED_MOST = 12;

/** What the api has said of the genes round a drawing. */
export interface Known {
  genes: ReadonlyMap<string, GeneAround>;
  names: ReadonlyMap<string, NameAround>;
  /** The releases of a text on a gene (`heldKey`), where it was sent: as a name or an ID of the gene, as a synonym. */
  held: ReadonlyMap<string, { asked: readonly Run[]; synonym: readonly Run[] }>;
  /** A gene's IDs in other databases. */
  ids: ReadonlyMap<string, readonly GeneRow[]>;
}

/** A text looked up on genes: the genes that have had it as a name, and its releases on each of them; `identifier`: by
 *  the rule of an answer, which counts what a gene's transcripts and proteins carry too. */
interface Text {
  name: string;
  identifier: string | null;
}

export const heldKey = ({ name, identifier }: Text, gene: string) =>
  JSON.stringify(identifier === null ? [gene, name] : [gene, name, identifier]);

/** Genes to look round, with a text. */
export type Around = { genes: readonly string[] } & (Text | { name: null; identifier: null });

/** What is still to be asked of the api: what lies around genes, or the IDs of one. */
export type Want = Around | { ids: string };

/** A line of Ensembl's record between two gene IDs that are drawn: from the earlier to the later. */
export interface Join {
  from: string;
  to: string;
  left: number;
  entered: number;
}

/** What one step adds to the drawing. */
export interface Part {
  step: Step;
  /** What the line of steps calls it, and its part of the drawing says over itself. */
  words: string;
  lanes: LifeLane[];
  joins: Join[];
  /** The gene IDs that a press more adds. */
  left: number;
  /** It asked for the other genes of a name, and there are none. */
  none: boolean;
  ids: readonly GeneRow[] | null;
  /** What it adds is still to be asked. */
  waiting: boolean;
}

/** What a press gives: a step more, or the end of the steps that gave what the mark opened; `words` complete "Press
 *  to …". */
export type Press = { words: string } & ({ add: Step } | { close: readonly Step[] });

export interface Opened {
  life: LifeModel;
  /** The steps that hold on this drawing, each with what it adds. */
  parts: Part[];
  /** The genes that a step set apart leaves pale. */
  pale: ReadonlySet<string>;
  want: Want | null;
  known: Known;
}

/** The identifier asked where it is a name, as the drawing writes it. */
function textAsked({ lanes, identifier }: LifeModel): Text | null {
  const name = lanes.flatMap((lane) => lane.names).find((run) => run.asked)?.name;
  return name === undefined ? null : { name, identifier };
}

/** The question of some genes with a text, or null where the api has said of each of them all that a lane needs. */
function wantOf(genes: readonly string[], text: Text | null, { genes: known, held }: Known): Around | null {
  const left = genes.filter((gene) => !known.has(gene) || (text !== null && !held.has(heldKey(text, gene))));
  return left.length ? { genes: left, ...(text ?? { name: null, identifier: null }) } : null;
}

/** What a gene is called at a release: the name asked where the gene has it and it was its symbol, else its symbol
 *  there, of several the one it had longest, else its ID. */
function calledAt({ gene, names }: LifeLane, release: number): string {
  const of = names.filter((run) => run.asked);
  const asked = of.some((run) => run.named.length)
    ? of.find(({ from, to }) => from <= release && release <= to)
    : undefined;
  const lasted = ({ named }: NameRun) => named.reduce((sum, [from, to]) => sum + to - from, 0);
  const [symbol] = names.filter((run) => covers(run.named, release)).sort((a, b) => lasted(b) - lasted(a));
  return (asked ?? symbol)?.name ?? gene;
}

/** What a gene is called now: its symbol at its last release, else the name asked, else its ID. */
function calledNow(lane: LifeLane): string {
  const last = lastOf(lane);
  return lane.names.find((run) => covers(run.named, last))?.name ?? calledAt(lane, last);
}

const lastOf = ({ active }: LifeLane): number => Math.max(...active.map(([, to]) => to));

const eventAt = (known: Known, gene: string, release: number): GeneEvent | undefined =>
  known.genes.get(gene)?.events.find((event) => event.new_release === release);

/** The lines of the record at one side of an event of a gene: to the genes it split into, or from those merged into it. */
const joinsOf = (gene: string, event: GeneEvent, side: Side): (Join & { other: GeneCalled })[] =>
  [...(side === "split" ? event.after : event.before)]
    .sort((a, b) => byName({ gene: a.gene, name: a.symbol }, { gene: b.gene, name: b.symbol }))
    .map((other) => ({
      left: event.old_release,
      entered: event.new_release,
      from: side === "split" ? gene : other.gene,
      to: side === "split" ? other.gene : gene,
      other,
    }));

/** How many genes an event joins at a gene: with the gene itself, where it goes on through it. */
const intoOf = ({ active }: LifeLane, event: GeneEvent, side: Side): number =>
  side === "split"
    ? event.after.length + Number(covers(active, event.new_release))
    : event.before.length + Number(covers(active, event.old_release));

const joinKey = ({ from, to, entered }: Pick<Join, "from" | "to" | "entered">) => `${String(entered)} ${from} ${to}`;

/** A recorded link of the drawing, from the earlier gene to the later, whichever way it was followed. */
function recordOf(link: LifeLink, lanes: readonly LifeLane[]): Join | null {
  const [from, to] = [lanes[link.from]?.gene, lanes[link.to]?.gene];
  if (link.kind !== "recorded" || from === undefined || to === undefined) return null;
  return link.entered < link.left
    ? { from: to, to: from, left: link.entered, entered: link.left }
    : { from, to, left: link.left, entered: link.entered };
}

/** Gene IDs in a sentence: by their symbols where these tell them apart, a few of them, else counted. */
function genesSaid(genes: readonly GeneCalled[]): string {
  const symbols = new Set(genes.map((g) => g.symbol));
  const apart = symbols.size === genes.length && !symbols.has(null);
  if (genes.length > (apart ? 3 : 2)) return `${groupedInteger(genes.length)} gene IDs`;
  return listed(genes.map((g) => (apart ? (g.symbol ?? g.gene) : g.gene)));
}

const added = (all: readonly GeneCalled[]): string =>
  all.length > ADDED_MOST ? `${String(ADDED_MOST)} of ${groupedInteger(all.length)} gene IDs` : genesSaid(all);

/** The drawing as its steps leave it: which genes stand in it, and which lines of the record. */
class Drawing {
  readonly lanes = new Map<string, LifeLane>();
  readonly joined = new Set<string>();
  /** What leads from a gene to the next, of every kind of link. */
  readonly ways: { from: string; to: string }[] = [];

  constructor(
    readonly life: LifeModel,
    readonly known: Known,
  ) {
    for (const lane of life.lanes) this.lanes.set(lane.gene, lane);
    for (const link of life.links) {
      const [from, to] = [life.lanes[link.from]?.gene, life.lanes[link.to]?.gene];
      if (from !== undefined && to !== undefined) this.ways.push({ from, to });
      const record = recordOf(link, life.lanes);
      if (record) this.joined.add(joinKey(record));
    }
  }

  add(part: Part): void {
    for (const lane of part.lanes) this.lanes.set(lane.gene, lane);
    for (const join of part.joins) {
      this.joined.add(joinKey(join));
      this.ways.push(join);
    }
  }

  /** The lines of a split of a gene, or of a merge into it, that are not drawn. */
  open(gene: string, release: number, side: Side) {
    const event = eventAt(this.known, gene, release);
    return event ? joinsOf(gene, event, side).filter((join) => !this.joined.has(joinKey(join))) : [];
  }

  /** The genes of a name that are not drawn, of those the api lists. */
  unnamed(name: string): GeneCalled[] {
    return (this.known.names.get(name)?.genes ?? []).filter(({ gene }) => !this.lanes.has(gene));
  }

  having(name: string): Set<string> {
    const has = (lane: LifeLane) => lane.names.some((run) => run.name === name);
    return new Set([...this.lanes.values()].filter(has).map((lane) => lane.gene));
  }

  /** The genes that lead to a gene, it, and those it leads to. */
  through(gene: string): Set<string> {
    const found = new Set([gene]);
    const follow = (side: "from" | "to", other: "from" | "to") => {
      const at = [gene];
      for (let next = at.pop(); next !== undefined; next = at.pop())
        for (const way of this.ways)
          if (way[side] === next && !found.has(way[other])) {
            found.add(way[other]);
            at.push(way[other]);
          }
    };
    follow("from", "to");
    follow("to", "from");
    return found;
  }
}

/** The lane of a gene a step adds: its names, the identifier asked wherever it stands for the gene, and the name
 *  pressed, over all the releases at which it is the gene's. */
function addedLane(gene: string, { known, asked, name }: { known: Known; asked: Text | null; name?: string }) {
  const life = known.genes.get(gene)?.life;
  if (!life) return null;
  const heldAs = (text: Text) => known.held.get(heldKey(text, gene)) ?? { asked: [], synonym: [] };
  const own = asked === null ? { asked: [], synonym: [] } : heldAs(asked);
  const runsOf = (runs: readonly Run[]) => runs.map(([a, b]): [number, number] => [a, b]);
  let names = namesOf({ ...life, asked: runsOf(own.asked), synonym: runsOf(own.synonym) }, asked?.name ?? null, null);
  if (name !== undefined && name !== asked?.name) {
    const held = heldAs({ name, identifier: null });
    names = names.map((run) => (run.name === name ? { ...run, now: true } : run));
    const symbol = names.filter((run) => run.name === name).map((run): Run => [run.from, run.to]);
    const besides = (runs: readonly Run[], synonym: boolean): NameRun[] =>
      joinedRuns(runs).map(([from, to]) => ({
        name,
        database: null,
        from,
        to,
        named: [],
        asked: false,
        now: true,
        synonym,
      }));
    names.push(
      ...besides(without(held.asked, [...symbol, ...held.synonym]), false),
      ...besides(without(held.synonym, symbol), true),
    );
  }
  return laneOf(life, "kin", { names });
}

/** What the steps make of a drawing, as far as is known. */
export function openedBy(life: LifeModel, steps: readonly Step[], known: Known): Opened {
  const asked = textAsked(life);
  const drawing = new Drawing(life, known);
  const parts: Part[] = [];
  let pale: ReadonlySet<string> = new Set<string>();
  const genes = life.lanes.map((lane) => lane.gene);
  let want: Want | null = wantOf(genes, asked, known);
  for (const step of steps) {
    const words = wordsOf(step, drawing, parts);
    const part: { part: Part } | { want: Want } | null = want
      ? { part: waitingPart(step, words) }
      : partOf(step, words, drawing, asked);
    if (!part) continue;
    if ("part" in part) {
      if (step.kind === "path" || step.kind === "named") {
        const kept = step.kind === "path" ? drawing.through(step.gene) : drawing.having(step.name);
        pale = new Set([...drawing.lanes.keys()].filter((gene) => !kept.has(gene)));
      }
      drawing.add(part.part);
      parts.push(part.part);
    } else {
      want ??= part.want;
      parts.push(waitingPart(step, words));
    }
  }
  return { life, parts, pale, want, known };
}

const emptyPart = (step: Step, words: string): Part => ({
  step,
  words,
  lanes: [],
  joins: [],
  left: 0,
  none: false,
  ids: null,
  waiting: false,
});

/** A step whose genes are still to be asked. */
const waitingPart = (step: Step, words: string): Part => ({ ...emptyPart(step, words), waiting: true });

/** What a step is called: by the name of its gene where no other step reads the same, else by its gene's ID. */
function wordsOf(step: Step, { lanes, known }: Drawing, others: readonly Part[]): string {
  const given = others.find((part) => sameStep(part.step, step));
  if (given) return `${given.words}, more`;
  const said = (called: (lane: LifeLane, release: number | null) => string): string => {
    if (step.kind === "name") return `Genes named ${step.name}`;
    if (step.kind === "named") return `The genes named ${step.name} alone`;
    const lane = lanes.get(step.gene);
    // What does not stand at a release is said of the gene as it is now.
    const now = lane ? called(lane, null) : step.gene;
    if (step.kind === "ids") return `Gene IDs of ${now}`;
    if (step.kind === "path") return `The path of ${now} alone`;
    const event = eventAt(known, step.gene, step.release);
    const at = `at ${String(step.release)}`;
    if (!lane || !event) return `${step.kind === "split" ? "Split of" : "Merge into"} ${step.gene} ${at}`;
    const alone = intoOf(lane, event, step.kind) < 2;
    return step.kind === "split"
      ? `${alone ? "Next ID" : "Split"} of ${called(lane, event.old_release)} ${at}`
      : `${alone ? "Earlier ID of" : "Merge into"} ${called(lane, event.new_release)} ${at}`;
  };
  const words = said((lane, release) => (release === null ? calledNow(lane) : calledAt(lane, release)));
  return others.some((part) => part.words === words) ? said(({ gene }) => gene) : words;
}

/** What a step adds to a drawing; what must be asked first; null where it has nothing to stand on or to give. */
function partOf(
  step: Step,
  words: string,
  drawing: Drawing,
  asked: Text | null,
): { part: Part } | { want: Want } | null {
  const { known, lanes } = drawing;
  const put = (part: Partial<Part>) => ({ part: { ...emptyPart(step, words), ...part } });
  switch (step.kind) {
    case "split":
    case "merge": {
      if (!lanes.has(step.gene)) return null;
      const open = drawing.open(step.gene, step.release, step.kind);
      const fresh = open.filter(({ other }) => !lanes.has(other.gene));
      const taken = fresh.slice(0, ADDED_MOST).map(({ other }) => other.gene);
      if (!open.length) return null;
      const want = wantOf(taken, asked, known);
      if (want) return { want };
      const joins = open.filter(({ other }) => lanes.has(other.gene) || taken.includes(other.gene));
      return put({
        lanes: taken.flatMap((gene) => addedLane(gene, { known, asked }) ?? []),
        joins: joins.map(({ from, to, left, entered }) => ({ from, to, left, entered })),
        left: fresh.length - taken.length,
      });
    }
    case "name": {
      const { name } = step;
      const told = known.names.get(name);
      const [first] = lanes.keys();
      if (!told) return first === undefined ? null : { want: { genes: [first], name, identifier: null } };
      if (name !== asked?.name && !told.genes.some(({ gene }) => lanes.has(gene))) return null;
      const fresh = drawing.unnamed(name);
      if (!fresh.length) return told.total === 1 ? put({ words: `No other gene has had ${name}`, none: true }) : null;
      const taken = fresh.slice(0, ADDED_MOST).map(({ gene }) => gene);
      const want =
        wantOf(taken, asked, known) ?? (name === asked?.name ? null : wantOf(taken, { name, identifier: null }, known));
      if (want) return { want };
      return put({
        lanes: taken.flatMap((gene) => addedLane(gene, { known, asked, name }) ?? []),
        left: fresh.length - taken.length,
      });
    }
    case "ids": {
      if (!lanes.has(step.gene)) return null;
      const ids = known.ids.get(step.gene);
      return ids ? put({ ids }) : { want: { ids: step.gene } };
    }
    default: {
      const kept = step.kind === "path" ? drawing.through(step.gene) : drawing.having(step.name);
      const holds = step.kind === "path" ? lanes.has(step.gene) : kept.size > 0;
      return holds && kept.size < lanes.size ? put({}) : null;
    }
  }
}

/** The steps without some of them, nor those that then have nothing to stand on. */
export function stepsWithout(opened: Opened, closed: readonly Step[]): Step[] {
  const rest = opened.parts.map(({ step }) => step).filter((step) => !closed.some((one) => sameStep(one, step)));
  return openedBy(opened.life, rest, opened.known).parts.map(({ step }) => step);
}

/** A split of a gene or a merge into it as an opened drawing holds it. */
export interface OpenNode extends Pick<LifeNode, "side" | "release"> {
  gene: string;
  event: GeneEvent;
  /** How many genes it joins, how many of them the drawing leaves out, and whether a line of it is not drawn. */
  into: number;
  more: number;
  open: boolean;
  /** A step drew some of them. */
  opened: boolean;
}

/** The splits and merges of a gene of the drawing, and the one ID it came from or went to. */
export function nodesOn(opened: Opened): (lane: LifeLane) => OpenNode[] {
  const { life, parts, known } = opened;
  const drawing = new Drawing(life, known);
  for (const part of parts) drawing.add(part);
  return (lane) =>
    (known.genes.get(lane.gene)?.events ?? []).flatMap((event) =>
      (["split", "merge"] as const).flatMap((side) => {
        const release = event.new_release;
        const open = drawing.open(lane.gene, release, side);
        const more = open.filter(({ other }) => !drawing.lanes.has(other.gene)).length;
        const step: Step = { kind: side, gene: lane.gene, release };
        const drawn = parts.some((part) => sameStep(part.step, step));
        const into = intoOf(lane, event, side);
        if (!(side === "split" ? event.after : event.before).length) return [];
        return [{ side, release, gene: lane.gene, event, into, more, open: open.length > 0, opened: drawn }];
      }),
    );
}

/** What can be pressed in a drawing: a gene, a name on it, a link between two genes, a split or a merge. */
export type Pressed =
  { gene: string } | { name: string } | { to: string } | { node: string; side: Side; release: number };

/** What a press on each mark of the drawing gives, null where nothing is behind it. */
export function pressesOn(opened: Opened): (mark: Pressed) => Press | null {
  const { life, parts, known } = opened;
  if (!life.lanes.every((lane) => known.genes.has(lane.gene))) return () => null;
  const drawing = new Drawing(life, known);
  for (const part of parts) drawing.add(part);
  const steps = parts.map(({ step }) => step);
  const page = life.read === null ? life.lanes.find((lane) => lane.role === "path")?.gene : undefined;
  const more = (step: Step, words: string): Press | null => (steps.length < STEPS_MOST ? { add: step, words } : null);
  const closing = (step: Step, words = "close what it opened"): Press | null => {
    const given = steps.filter((one) => sameStep(one, step));
    return given.length ? { close: given, words } : null;
  };
  // What a press asked for and has not come yet, the same press takes back.
  const comes = (step: Step) => parts.some((part) => part.waiting && sameStep(part.step, step));
  const alone = (step: Step & { kind: "path" | "named" }, words: string): Press | null => {
    const kept = step.kind === "path" ? drawing.through(step.gene) : drawing.having(step.name);
    return (
      closing(step, "see the rest again") ?? (kept.size && kept.size < drawing.lanes.size ? more(step, words) : null)
    );
  };
  return (mark) => {
    if ("gene" in mark) {
      if (mark.gene === page) return null;
      const step: Step = { kind: "ids", gene: mark.gene };
      return closing(step) ?? more(step, "see its gene IDs in other databases");
    }
    if ("name" in mark) {
      const { name } = mark;
      const step: Step = { kind: "name", name };
      // A name of a row, which only a press asks about.
      if (!known.names.has(name) || comes(step))
        return closing(step) ?? more(step, "see which other genes have had it");
      const fresh = drawing.unnamed(name);
      if (fresh.length) return more(step, `add ${added(fresh)}`);
      return closing(step) ?? alone({ kind: "named", name }, `see the genes named ${name} alone`);
    }
    if ("node" in mark) {
      const { node, side, release } = mark;
      const step: Step = { kind: side, gene: node, release };
      if (comes(step)) return closing(step);
      const open = drawing.open(node, release, side);
      const fresh = open.filter(({ other }) => !drawing.lanes.has(other.gene)).map(({ other }) => other);
      if (fresh.length) return more(step, `add ${added(fresh)}`);
      if (open.length) return more(step, `join it to ${genesSaid(open.map(({ other }) => other))}`);
      return closing(step);
    }
    return alone({ kind: "path", gene: mark.to }, "see this path alone");
  };
}

/** What is known of the other genes of a name, where a press on it opens none, in a sentence; empty where one does. */
export function othersOf({ life, parts, known }: Opened, name: string): string {
  const told = known.names.get(name);
  if (!told) return "";
  if (told.total === null) return "Hundreds of genes have had it.";
  const drawn = new Set([...life.lanes, ...parts.flatMap(({ lanes }) => lanes)].map(({ gene }) => gene));
  if (!told.genes.length || told.genes.some(({ gene }) => !drawn.has(gene))) return "";
  if (told.total === 1) return "No other gene has had it.";
  return `${told.total === 2 ? "Both" : `All ${groupedInteger(told.total)}`} genes that have had it are drawn.`;
}

/** Whether a press on a mark of the drawing adds to it. */
export function leadsOn(opened: Opened): boolean {
  const press = pressesOn(opened);
  const adds = (mark: Pressed) => {
    const given = press(mark);
    return given !== null && "add" in given;
  };
  const nodes = nodesOn(opened);
  return opened.life.lanes.some(
    (lane) =>
      adds({ gene: lane.gene }) ||
      lane.names.some(({ name }) => adds({ name })) ||
      nodes(lane).some(({ open }) => open),
  );
}

/** What Ensembl's record says of a split of a gene or of a merge into it, in a sentence. */
export function nodeSentence({ side, gene, event }: Pick<OpenNode, "side" | "gene" | "event">): string {
  const genes = side === "split" ? event.after : event.before;
  const listing =
    genes.length > 4
      ? `${groupedInteger(genes.length)} gene IDs, ${listed(genes.slice(0, 2).map((g) => g.gene))} among them,`
      : listed(genes.map((g) => g.gene));
  const between = `between releases ${String(event.old_release)} and ${String(event.new_release)}`;
  return side === "split"
    ? `Ensembl’s record passes ${gene} to ${listing} ${between}.`
    : `Ensembl’s record passes ${listing} to ${gene} ${between}.`;
}

/** That a step left out some of its genes. */
export const notDrawn = (left: number): string[] =>
  left ? [`${groupedInteger(left)} more gene ${left === 1 ? "ID is" : "IDs are"} not drawn.`] : [];

/** What the steps added, in sentences: for a reader who hears the drawing, and for its picture. */
export function openedSentences({ life, parts }: Opened): string[] {
  return parts.flatMap(({ words, joins, lanes, left, none, ids, waiting }) =>
    waiting
      ? []
      : [
          none ? `${words}.` : `Opened: ${words}.`,
          ...joins.map(
            ({ from, to, left: a, entered }) =>
              `Ensembl’s record passes ${from} to ${to} between releases ${String(a)} and ${String(entered)}.`,
          ),
          ...lanes.map((lane) => laneSentence(life, lane)),
          ...notDrawn(left),
          ...(ids
            ? [
                ids.length
                  ? `${plural(ids.length, "gene ID")} in other databases.`
                  : "No other database gives the gene an ID.",
              ]
            : []),
        ],
  );
}

/** What the steps added, in the caption a scientist sets under the picture; empty where nothing is opened. */
export function openedCaption(opened: Opened | null): string {
  const said = (opened?.parts ?? []).flatMap(({ words, none }) =>
    none ? [] : [words.replace(/^(?:Split|Merge|Next|Earlier|Genes|Gene|The) /, (head) => head.toLowerCase())],
  );
  return said.length ? `Opened under it, in thin lines: ${said.join("; ")}.` : "";
}
