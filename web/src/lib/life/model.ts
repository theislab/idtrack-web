// The model of a gene's life (DESIGN.md, "The life line"): what the one drawing of an answer, or of a gene's page,
// holds before anything is placed. Each gene ID on the paths followed is a lane; a lane is the gene's whole life in
// Ensembl (`path.lives`: every version, before the release read and after the release asked too), the names it carried,
// the stretches of it the paths follow, and the marks of the question (the release read, the release asked). Links
// join two lanes by what joins the genes. Pure: the layout, the sentences, the caption and the tests read it.
import type {
  Candidate,
  ConversionResult,
  GeneLife,
  GeneRuns,
  GenesNamedResponse,
  GraphDescription,
  PathStep,
} from "../../api/types";
import { byName, type Named } from "../byName";
import { isEnsembl } from "../databases";
import { withoutId } from "../noTarget";
import { stableId } from "../path/steps";
import { rangeText, readRelease } from "../values";
import { walkOf, type Link, type LinkKind, type Stay, type Walk } from "./walk";

/** What a drawing needs of its graph: its releases and the assembly of each, and which graph it is. */
export type LifeGraph = Pick<
  GraphDescription,
  "organism" | "content_digest" | "releases" | "serving_assembly" | "assemblies"
>;

export type { LinkKind } from "./walk";

/** A run of releases, first and last. */
export type Run = readonly [number, number];

/** A name of a gene over one run of releases. */
export interface NameRun {
  name: string;
  database: string | null;
  from: number;
  to: number;
  /** The releases of the run at which it is the gene's symbol: all of them, but for the identifier asked, which a run
   *  also holds where another database gives it as the gene's name, or where it is an ID of the gene. */
  named: Run[];
  /** It is the identifier asked. */
  asked: boolean;
  /** It is the name its lane is drawn for: the gene's name at the release asked, on a gene the answer returns; on a gene
   *  that a press on a name added, that name. */
  now: boolean;
  /** Only a synonym of the gene over this run: no database gives it as the gene's name. */
  synonym: boolean;
}

/** A stretch of a lane the paths follow, by what carries them there. */
export interface Followed {
  from: number;
  to: number;
  by: Stay["by"];
}

/** An answer on a lane: the target returned, as the api names it, and the candidate it is; `entry` is false where the
 *  gene is the answer's and the database asked holds nothing for it (the target is then the gene itself). */
export interface LaneEnd {
  target: string;
  entry: boolean;
  candidate: number;
}

export interface LifeLane {
  gene: string;
  /** "path": a gene the paths followed pass; "aside": a candidate considered and not taken; "kin": a gene that an event
   *  of the gene's page joins to it, or a gene of the name looked up. */
  role: "path" | "aside" | "kin";
  active: readonly Run[];
  versions: readonly { version: number; active: readonly Run[] }[];
  names: NameRun[];
  /** The identifier asked is this gene's ID (with or without its version). */
  asked: boolean;
  followed: Followed[];
  /** The release the identifier is read at on this gene, or null: a range of releases is read at every one of them, and
   *  each gene is entered at its own. */
  read: number | null;
  /** What is returned on it at the release asked. */
  ends: LaneEnd[];
  /** For a candidate not taken: its place in IDTrack's list, and what speaks for it. */
  aside: { rank: number; target: string; evidence: string } | null;
}

/** The place of a gene that is drawn over the lanes of a model, for a link that comes from there. */
export const ABOVE = -1;

/** A link between two lanes (their places in `lanes`; `ABOVE`: a gene of the drawing it opens). */
export interface LifeLink {
  kind: LinkKind;
  from: number;
  to: number;
  left: number;
  entered: number;
  splits: number;
  merges: number;
  through: string | null;
  content: readonly [number, number] | null;
  of: Link["of"];
  /** The places in `path.steps` it stands for. */
  steps: number[];
  /** A path followed takes it (a gene's page has none: its events are Ensembl's record alone). */
  followed: boolean;
}

export interface LifeModel {
  /** The identifier asked, as typed; on a gene's page, the gene ID; on Names, the name. */
  query: string;
  /** The identifier of an answer as the graph has it, by which its releases on other genes are looked up as in the
   *  answer; null for a gene ID, whose lane is called by it, and where nothing was converted. */
  identifier: string | null;
  /** The release read (its range as written, `label`), or null (a gene's page, a name looked up). */
  read: { release: number; label: string } | null;
  /** The release asked, or null. */
  asked: number | null;
  /** The database asked where it is not Ensembl's genes. */
  database: string | null;
  lanes: LifeLane[];
  links: LifeLink[];
  /** The genes returned (more than one is a tie), and what is returned of them (a gene may have several entries in the
   *  database asked). */
  returned: number;
  entries: number;
  /** What the drawing leaves out, counted: genes tied beyond `TIED_MOST`, candidates not taken beyond `ASIDE_MOST`, and
   *  a page's kin, or a name's genes, beyond `KIN_MOST`. */
  more: { tied: number; aside: number; kin: number };
  /** The walks of the genes returned, in IDTrack's order (all of them, drawn or not). */
  walks: Walk[];
}

/** The side of an event a gene stands at: before the genes it led to, or after those that came into it. */
export type Side = "split" | "merge";

/** A split or a merge of Ensembl's record at a gene of the drawing, as its links tell it. */
export interface LifeNode {
  side: Side;
  /** The place of its gene in `lanes`, and the first release after it. */
  lane: number;
  release: number;
  /** How many genes a split led to, or a merge joined, and how many of these the drawing leaves out; null where the
   *  gene itself goes on through the event, for the record's count may hold it or not. */
  into: number | null;
  more: number | null;
  /** The most it may leave out, and whether it leaves out some for certain. */
  most: number;
  open: boolean;
  /** Its gene, where its words name it. */
  whose: string | null;
}

/** The splits and merges of a drawing, each at the gene that was split, or that others were merged into. */
export function nodesOf({ lanes, links }: Pick<LifeModel, "lanes" | "links">): LifeNode[] {
  const nodes = new Map<string, LifeNode>();
  const recorded = links.flatMap((link) => {
    if (link.kind !== "recorded") return [];
    const back = link.entered < link.left;
    const [split, merge] = back ? [link.to, link.from] : [link.from, link.to];
    return [{ split, merge, old: Math.min(link.left, link.entered), release: Math.max(link.left, link.entered), link }];
  });
  for (const { split, merge, old, release, link } of recorded)
    for (const [side, lane, count, beyond] of [
      ["split", split, link.splits, release],
      ["merge", merge, link.merges, old],
    ] as const) {
      const key = nodeKey({ side, lane, release });
      if (!count || nodes.has(key)) continue;
      const drawn = recorded.filter((one) => one[side] === lane && one.release === release).length;
      const goesOn = covers(lanes[lane]?.active ?? [], beyond);
      const more = Math.max(0, count + 1 - drawn);
      const counts = goesOn ? { into: null, more: null } : { into: count + 1, more };
      nodes.set(key, { side, lane, release, whose: null, ...counts, most: more, open: more > Number(goesOn) });
    }
  // Splits of several genes at one release go down one line, away from the genes, so each says whose it is.
  const all = [...nodes.values()];
  const several = (node: LifeNode) =>
    node.side === "split" && all.some((o) => o !== node && o.side === "split" && o.release === node.release);
  return all.map((node) => ({ ...node, whose: several(node) ? (lanes[node.lane]?.gene ?? null) : null }));
}

/** What a node's marks belong to. */
export const nodeKey = ({ side, lane, release }: Pick<LifeNode, "side" | "lane" | "release">) =>
  `node:${side}:${String(lane)}:${String(release)}`;

/** The most genes of a tie, candidates not taken, and kin of a gene's page that are each drawn on a lane. */
export const TIED_MOST = 6;
export const ASIDE_MOST = 3;
export const KIN_MOST = 6;

export const covers = (runs: readonly Run[], release: number) => runs.some(([a, b]) => a <= release && release <= b);

/** Runs less the runs of another set. */
export function without(runs: readonly Run[], others: readonly Run[]): Run[] {
  let left: Run[] = [...runs];
  for (const [a, b] of others)
    left = left.flatMap(([x, y]): Run[] => {
      if (b < x || a > y) return [[x, y]];
      const parts: Run[] = [];
      if (x < a) parts.push([x, a - 1]);
      if (y > b) parts.push([b + 1, y]);
      return parts;
    });
  return left;
}

/** Runs that touch or overlap, as one. */
export function joinedRuns(runs: readonly Run[]): Run[] {
  const out: [number, number][] = [];
  for (const [a, b] of [...runs].sort((p, q) => p[0] - q[0])) {
    const last = out[out.length - 1];
    if (last && a <= last[1] + 1) last[1] = Math.max(last[1], b);
    else out.push([a, b]);
  }
  return out;
}

const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

/** The names of a lane: its symbols, a name two databases give one after the other as one run; and the identifier asked
 *  (`text`) wherever it stands for the gene, by one rule on every page and at whatever release it was read: apart where
 *  it is a name or an ID of the gene, and where it is only its synonym. It is written as the gene's symbol was where it
 *  was that. An Ensembl gene ID needs no name: the lane is called by it. */
export function namesOf(life: GeneRuns, text: string | null, now: number | null): NameRun[] {
  const symbols = new Map<string, { database: string; runs: Run[] }>();
  for (const { name, database, releases } of life.names) {
    const held = symbols.get(name);
    if (held) held.runs.push(...releases);
    else symbols.set(name, { database, runs: [...releases] });
  }
  const runs: NameRun[] = [];
  const add = (given: Pick<NameRun, "name" | "database" | "asked" | "synonym">, of: readonly Run[], named = of) => {
    for (const [from, to] of joinedRuns(of)) {
      const own = joinedRuns(named).filter(([a, b]) => a >= from && b <= to);
      runs.push({ ...given, from, to, named: own, now: now !== null && covers(own, now) });
    }
  };
  // The identifier asked as the gene's symbol: in the spelling it had last, and over the releases of every spelling.
  const worn: { name: string; database: string; runs: Run[] }[] = [];
  for (const [name, { database, runs: of }] of symbols) {
    if (text !== null && same(name, text)) worn.push({ name, database, runs: of });
    else add({ name, database, asked: false, synonym: false }, of);
  }
  if (text !== null) {
    const lastOf = (one: (typeof worn)[number]) => Math.max(...one.runs.map(([, b]) => b));
    const [spelt] = worn.sort((a, b) => lastOf(b) - lastOf(a));
    const name = spelt?.name ?? text;
    const symbol = worn.flatMap((one) => one.runs);
    const given = { name, database: spelt?.database ?? null, asked: true };
    add({ ...given, synonym: false }, [...symbol, ...without(life.asked, life.synonym)], symbol);
    add({ ...given, synonym: true }, without(life.synonym, symbol), []);
  }
  return runs.sort((a, b) => a.from - b.from || a.to - b.to || (a.name < b.name ? -1 : 1));
}

/** What a name is of a gene, which its form says on every plate: the gene's symbol, a full band; a name or an ID that a
 *  database gives the gene and that is not its symbol, a strip; only a synonym of it, a hairline. */
export type Form = "band" | "strip" | "line";

/** The releases of a run by what the name is there, in their order. */
export const formsOf = (run: Pick<NameRun, "from" | "to" | "named" | "synonym">): { form: Form; runs: Run }[] =>
  run.synonym
    ? [{ form: "line" as const, runs: [run.from, run.to] as const }]
    : [
        ...run.named.map((runs) => ({ form: "band" as const, runs })),
        ...without([[run.from, run.to]], run.named).map((runs) => ({ form: "strip" as const, runs })),
      ].sort((a, b) => a.runs[0] - b.runs[0]);

/** What speaks for a candidate not taken, in at most three words of the word list. */
function evidenceFor(c: Candidate): string {
  if (c.content) return `${String(c.content[0])} of ${String(c.content[1])} transcripts`;
  if (c.route === "inferred") return "inferred link";
  if (c.links.includes("same_id")) return "its own ID";
  return "recorded link";
}

/** The lanes in the order drawn: each walk's genes under one another, a branch under the gene it leaves; of two
 *  branches from one gene the one left last stands nearest, then Ensembl's record before the transcripts before an
 *  inferred link, so that a line crosses as few lanes as it can. What that leaves open is in the order of the names. */
function ordered(walks: readonly Walk[], named: (gene: string) => Named): string[] {
  const children = new Map<string, Link[]>();
  const roots: string[] = [];
  const known = new Set<string>();
  for (const walk of walks) {
    const root = walk.stays[0]?.gene;
    if (root !== undefined && !known.has(root)) roots.push(root);
    for (const stay of walk.stays) known.add(stay.gene);
    for (const link of walk.links) {
      const of = children.get(link.from) ?? [];
      if (!of.some((l) => l.to === link.to)) of.push(link);
      children.set(link.from, of);
    }
  }
  const back = walks.some((w) => (w.stays[0]?.from ?? 0) > (w.stays[w.stays.length - 1]?.to ?? 0));
  const kinds: LinkKind[] = ["recorded", "transcripts", "place", "shared"];
  const out: string[] = [];
  const visit = (gene: string) => {
    if (out.includes(gene)) return;
    out.push(gene);
    const links = [...(children.get(gene) ?? [])].sort(
      (a, b) =>
        (back ? a.left - b.left : b.left - a.left) ||
        kinds.indexOf(a.kind) - kinds.indexOf(b.kind) ||
        byName(named(a.to), named(b.to)),
    );
    for (const link of links) visit(link.to);
  };
  roots.sort((a, b) => byName(named(a), named(b))).forEach(visit);
  return out;
}

/** The stretches of one lane that the walks follow: those of one kind as one. */
function followedOn(gene: string, walks: readonly Walk[]): Followed[] {
  const out: Followed[] = [];
  for (const by of ["recorded", "transcripts", "place"] as const) {
    const runs = walks.flatMap((w) =>
      w.stays
        .filter((s) => s.gene === gene && s.by === by)
        .map((s): Run => [Math.min(s.from, s.to), Math.max(s.from, s.to)]),
    );
    // Two stays that overlap are one stretch; two that only follow one another are not joined over the gap.
    const merged: [number, number][] = [];
    for (const [a, b] of runs.sort((p, q) => p[0] - q[0])) {
      const last = merged[merged.length - 1];
      if (last && a <= last[1]) last[1] = Math.max(last[1], b);
      else merged.push([a, b]);
    }
    for (const [from, to] of merged) out.push({ from, to, by });
  }
  return out;
}

export function laneOf(life: GeneRuns, role: LifeLane["role"], given: Partial<LifeLane> = {}): LifeLane {
  return {
    gene: life.gene,
    role,
    active: life.active,
    versions: life.versions,
    names: [],
    asked: false,
    followed: [],
    read: null,
    ends: [],
    aside: null,
    ...given,
  };
}

/** The model of an explained answer; null where the api gave no path, or the identifier stands for no gene of the
 *  graph (there is no life to draw). `chosen`: a candidate the reader chose, drawn whatever its place in the list;
 *  `most`: the genes of a tie drawn at most. */
export function lifeOfAnswer(
  result: ConversionResult,
  chosen: number | null = null,
  most = TIED_MOST,
): LifeModel | null {
  const start = readRelease(result);
  const path = result.path;
  if (!path?.lives.length || start === null) return null;
  const lives = new Map(path.lives.map((life) => [life.gene, life]));
  const node = result.graph_id ?? result.query_id;
  const isId = lives.has(stableId(node));
  const text = isId ? null : askedText(result);
  const walks = result.candidates.flatMap((c, i) => {
    const walk = c.best ? walkOf(result, i) : null;
    return walk ? [walk] : [];
  });
  const picked = chosen === null ? null : stableId(result.candidates[chosen]?.gene ?? "");
  const first = <T>(all: T[], is: (one: T) => boolean): T[] => [...all.filter(is), ...all.filter((one) => !is(one))];
  const genes = first([...new Set(walks.map((w) => w.stays[w.stays.length - 1]?.gene))], (g) => g === picked);
  const kept = new Set(genes.slice(0, genes.length > most ? most - 1 : most));
  const drawn = walks.filter((w) => kept.has(w.stays[w.stays.length - 1]?.gene));
  const best = new Set(result.candidates.filter((c) => c.best).map((c) => stableId(c.gene)));
  const database = result.final_database;
  // A gene is known by its symbol at the release asked, else by its last one.
  const nameOf = (gene: string): Named => {
    const names = lives.get(gene)?.names ?? [];
    const lastOf = ({ releases }: (typeof names)[number]) => Math.max(...releases.map(([, to]) => to));
    const now = names.find(({ releases }) => covers(releases, result.to_release));
    const last = [...names].sort((a, b) => lastOf(b) - lastOf(a))[0];
    return { gene, name: (now ?? last)?.name ?? null };
  };
  const lanes: LifeLane[] = ordered(drawn, nameOf).flatMap((gene) => {
    const life = lives.get(gene);
    if (!life) return [];
    const ends = drawn
      .filter((w) => w.stays[w.stays.length - 1]?.gene === gene)
      .map((w) => ({ target: w.target, candidate: w.candidate, entry: !withoutId(result) }));
    const read = drawn.find((w) => w.stays[0]?.gene === gene)?.stays[0]?.from ?? null;
    return [
      laneOf(life, "path", {
        names: namesOf(life, text, ends.length ? result.to_release : null),
        asked: isId && gene === stableId(node),
        followed: followedOn(gene, drawn),
        read,
        ends,
      }),
    ];
  });
  // No gene at the release asked: the lives of the genes the identifier stands for, each to its own end.
  const unanswered = !walks.length;
  if (unanswered)
    for (const life of path.lives.slice(0, most))
      lanes.push(
        laneOf(life, "path", {
          names: namesOf(life, text, null),
          asked: isId && life.gene === stableId(node),
          read: covers(life.active, start) ? start : null,
        }),
      );
  const place = new Map(lanes.map((lane, i) => [lane.gene, i]));
  const links: LifeLink[] = [];
  for (const link of drawn.flatMap((w) => w.links)) {
    const from = place.get(link.from);
    const to = place.get(link.to);
    if (from === undefined || to === undefined) continue;
    const known = links.find(
      (l) =>
        l.kind === link.kind && l.from === from && l.to === to && l.left === link.left && l.entered === link.entered,
    );
    if (known) known.steps = [...new Set([...known.steps, ...link.steps])];
    else links.push({ ...link, from, to, steps: [...link.steps], followed: true });
  }
  // The candidates not taken whose gene is on no path: each its own life and what speaks for it.
  const others = result.candidates
    .map((c, i) => ({ c, rank: i + 1, life: lives.get(stableId(c.gene)) }))
    .filter(({ c, life }, i, all) => {
      if (c.best || !life || place.has(life.gene)) return false;
      return all.findIndex((o) => !o.c.best && o.life?.gene === life.gene) === i;
    });
  for (const { c, rank, life } of first(others, (o) => o.life?.gene === picked).slice(0, ASIDE_MOST))
    if (life)
      lanes.push(
        laneOf(life, "aside", {
          names: namesOf(life, text, null),
          aside: { rank, target: c.target, evidence: evidenceFor(c) },
        }),
      );
  return {
    query: result.query_id.trim(),
    identifier: isId ? null : readAs(result),
    read: { release: start, label: result.read_at ? rangeText(result.read_at) : String(start) },
    asked: result.to_release,
    database: database !== null && !isEnsembl(database) ? database : null,
    lanes,
    links,
    returned: best.size,
    entries: withoutId(result) ? 0 : result.candidates.filter((c) => c.best).length,
    more: {
      tied: unanswered ? Math.max(0, path.lives.length - most) : best.size - kept.size,
      aside: Math.max(0, others.length - ASIDE_MOST),
      kin: 0,
    },
    walks,
  };
}

/** The identifier of an answer as the graph has it: without a version where it is an Ensembl ID asked without one, for it
 *  then stands for all its versions. */
function readAs(result: ConversionResult): string {
  const typed = result.query_id.trim();
  const node = result.graph_id ?? typed;
  return same(stableId(node), typed) ? stableId(node) : node;
}

/** The identifier asked as the drawing writes it over the releases it stands for a gene: as the graph spells it, or as
 *  typed where it is an Ensembl ID asked without a version. */
function askedText(result: ConversionResult): string {
  const typed = result.query_id.trim();
  const read = readAs(result);
  return same(read, typed) && read !== result.graph_id ? typed : read;
}

/** An event of a gene's page as a link between its lanes. */
function eventLink(step: PathStep, place: ReadonlyMap<string, number>): LifeLink[] {
  const from = step.source === null ? undefined : place.get(stableId(step.source));
  const to = place.get(stableId(step.target));
  if (from === undefined || to === undefined || step.old_release === null || step.new_release === null) return [];
  return [
    {
      kind: "recorded",
      from,
      to,
      left: step.old_release,
      entered: step.new_release,
      splits: step.splits,
      merges: step.merges,
      through: null,
      content: null,
      of: "transcripts",
      steps: [],
      followed: false,
    },
  ];
}

/** The model of a gene's page: the gene's own life between the genes it comes from (over it, the first to pass first)
 *  and those it passes to (under it). */
export function lifeOfGene(page: GeneLife): LifeModel | null {
  const lives = new Map(page.lives.map((life) => [life.gene, life]));
  const own = lives.get(page.gene);
  if (!own) return null;
  const kin = (steps: readonly PathStep[], end: (step: PathStep) => string | null) => {
    const found = new Map<string, GeneRuns>();
    for (const step of [...steps].sort((a, b) => (a.new_release ?? 0) - (b.new_release ?? 0))) {
      const life = lives.get(stableId(end(step) ?? ""));
      if (life && life !== own && !found.has(life.gene)) found.set(life.gene, life);
    }
    return [...found.values()];
  };
  const before = kin(page.before, (s) => s.source);
  const after = kin(page.after, (s) => s.target).filter((life) => !before.includes(life));
  const last = own.active[own.active.length - 1]?.[1] ?? null;
  const named = (life: GeneRuns, now: number | null) => namesOf(life, null, now);
  const lanes = [
    ...before.slice(0, KIN_MOST).map((life) => laneOf(life, "kin", { names: named(life, null) })),
    laneOf(own, "path", { names: named(own, last) }),
    ...after.slice(0, KIN_MOST).map((life) => laneOf(life, "kin", { names: named(life, null) })),
  ];
  const place = new Map(lanes.map((lane, i) => [lane.gene, i]));
  const links: LifeLink[] = [];
  for (const link of [...page.before, ...page.after].flatMap((step) => eventLink(step, place)))
    if (!links.some((l) => l.from === link.from && l.to === link.to && l.left === link.left)) links.push(link);
  return {
    query: page.gene,
    identifier: null,
    read: null,
    asked: null,
    database: null,
    lanes,
    links,
    returned: 0,
    entries: 0,
    more: {
      tied: 0,
      aside: 0,
      kin: Math.max(0, before.length - KIN_MOST) + Math.max(0, after.length - KIN_MOST),
    },
    walks: [],
  };
}

/** The model of a name looked up: a lane for each gene ID it has named, in the order the name came to them, with the
 *  name over the releases it stands for the gene, and the symbols the gene had besides. */
export function lifeOfName(name: string, answer: Pick<GenesNamedResponse, "matches" | "lives" | "last_release">) {
  if (!answer.lives.length) return null;
  const lanes = answer.lives.slice(0, KIN_MOST).map((life) => {
    // As the data spells it for this gene, where it was asked in another letter case.
    const written = answer.matches.find((m) => stableId(m.gene) === life.gene)?.name ?? name;
    return laneOf(life, "kin", { names: namesOf(life, written, answer.last_release) });
  });
  const genes = new Set(answer.matches.map((m) => stableId(m.gene))).size;
  const model: LifeModel = {
    query: name,
    identifier: null,
    read: null,
    asked: null,
    database: null,
    lanes,
    links: [],
    returned: 0,
    entries: 0,
    more: { tied: 0, aside: 0, kin: genes - lanes.length },
    walks: [],
  };
  return model;
}
