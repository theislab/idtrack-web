// The model of one identifier's lineage (DESIGN.md, "The path drawing"): what every drawing of one answer's best path
// holds, read from the api's answer without adding a fact. Each stable gene id the best path passes through is a lane,
// lanes in the order of time (the earliest id on top), so that one history is one drawing whichever way it is walked;
// every step of the best path (`journeySteps`) stands at a knot, in the order of the walk: the release read, each step
// of Ensembl's history (between two releases), each end of a link between two genes (through a shared identifier, the
// transcripts the gene read had, or its identical place), and the answer. The other ids of a split or a
// merge are counted at their knot (`splits`, `merges`: the api's), the other candidates and a tie's other answers are
// read with the knot at which each parts from the best path. Nothing of the answer is dropped here: a drawing that
// leaves something out counts it where it would stand.
import type { ConversionResult, LineagesResponse, PathNode, PathStep } from "../../api/types";
import { isEnsembl } from "../databases";
import { readRelease } from "../values";
import { crossesAssembly } from "./assembly";
import { ensemblSteps, journeySteps, stableId } from "./steps";

/** What a knot is, in the documentation's names: the release an identifier is read at (`read`, an Ensembl id or a
 *  form of one; `read-external`, through another database), a step of Ensembl's history (`version`, `replacement`,
 *  `event` for a split, a merge or both, `loop` for a re-mapping of a gene to itself), an end of a link between two
 *  genes (`bridge`, through an identifier both carried; `content`, through the transcripts or translations the gene read
 *  had, which the other gene holds at the target release; `place`, the gene at the identical place), and the answer (`answer`, an Ensembl gene; `answer-external`, in another database; `no-answer`, no id in the
 *  database asked). */
export type KnotKind =
  | "read"
  | "read-external"
  | "version"
  | "replacement"
  | "event"
  | "loop"
  | "bridge"
  | "content"
  | "place"
  | "answer"
  | "answer-external"
  | "no-answer";

/** A place along time: release `r`, at `at` of its own column (0 its centre; 0.5 its right edge, the boundary with the
 *  next release; a release that holds several marks gives each its own share of its column). */
export interface Place {
  r: number;
  at: number;
}

export interface LineageLane {
  /** The stable id (no version). */
  id: string;
  /** The id as the path first holds it, with its version. */
  label: string;
  /** The first and the last release the path holds it at. */
  from: number;
  to: number;
}

export interface LineageKnot {
  /** A key, the same in every drawing of the answer ("k0", "k1", …). */
  key: string;
  kind: KnotKind;
  /** The places in `journeySteps` of the steps it stands for (the entries at the release read, the final steps at the
   *  answer); none for a release read or an answer no step names. */
  steps: number[];
  /** The reasons of those steps (`PathStep.reason`, codes of the api's `step_reasons`), each once, in their order. */
  reasons: string[];
  place: Place;
  /** The lane it stands on; a step between two ids stands between its earlier lane (`lane`) and its later (`to`). */
  lane: number;
  to: number;
  /** The assemblies of a history step across an assembly change (old, new). */
  crossing: [number, number] | null;
  /** The other ids of a split (passed to by the earlier id) and of a merge (passed to the later id). */
  splits: number;
  merges: number;
  /** The name written beside it: the identifier read through another database, or the answer in one; an Ensembl
   *  form read (a transcript's id) where it is not the lane's own id. */
  name: string | null;
  /** A new version's suffix (".3"). */
  version: string | null;
  /** A link between two genes (a bridge, a content's or a place's link): its number (both ends share it), and for a
   *  link through a shared identifier the id two genes carry. */
  bridge: number | null;
  through: string | null;
  /** The step's releases (a history step's old and new; a step at one release, that release). */
  old: number | null;
  new: number | null;
}

export interface LineageCandidate {
  /** Its place in the api's `candidates` (IDTrack's order, the best first) and that place counted from 1. */
  index: number;
  rank: number;
  target: string;
  /** A tied best answer. */
  tie: boolean;
  /** The knot of the best path at which it parts. */
  from: string;
  /** For one that parts at a split or merge of the best path: the other id of that event it goes to, and the side of
   *  the fan it stands on ("out": after the knot, a later id; "in": before it, an earlier id). */
  sibling: string | null;
  side: "out" | "in" | null;
}

export interface Lineage {
  query: string;
  read: number;
  answered: number;
  /** The walk runs back in time (answered before read). */
  back: boolean;
  first: number;
  last: number;
  lanes: LineageLane[];
  /** In the order of the walk: the release read first, the answer last. */
  knots: LineageKnot[];
  /** The other candidates, in IDTrack's order. */
  candidates: LineageCandidate[];
  tie: boolean;
  /** The steps of the best path (`journeySteps`). */
  steps: PathStep[];
}

const ENSEMBL_GENE = /^ENS[A-Z]*G\d+(\.\d+)?$/;
const EVENTS = new Set(["split", "merge", "split_and_merge"]);
const HISTORY = new Set(["history", "self_loop"]);
/** The steps from the gene read to a gene of the target release by the content (the transcripts or translations it
 *  had) or by the identical place: drawn as a link between the two genes. */
const LINKS: Record<string, "content" | "place"> = {
  kept_transcript: "content",
  transcript_history: "content",
  kept_translation: "content",
  translation_history: "content",
  same_coordinates: "place",
};

/** The steps of a candidate, in order (its path, then its final path), as indices of the api's steps. */
function stepIndices(result: ConversionResult, index: number): number[] {
  const c = result.candidates[index];
  return c ? [...c.path, ...c.final_path] : [];
}

interface Held {
  id: string;
  label: string;
  labelAt: number;
  from: number;
  to: number;
  met: number;
}

interface Draft extends Omit<LineageKnot, "key" | "lane" | "to" | "place" | "reasons"> {
  laneId: string | null;
  toId: string | null;
  /** Where it stands: a release (`at` 0) or the boundary after `r` (`at` 0.5). */
  r: number;
  at: number;
}

function draft(d: Partial<Draft> & Pick<Draft, "kind" | "r" | "at" | "laneId">): Draft {
  return {
    steps: [],
    toId: d.laneId,
    crossing: null,
    splits: 0,
    merges: 0,
    name: null,
    version: null,
    bridge: null,
    through: null,
    old: null,
    new: null,
    ...d,
  };
}

/** The kind of a knot of Ensembl's history (`same`: a step between two versions of one id; a gene's page draws its
 *  links with it too, lib/genePage.ts). */
export function historyKind(step: PathStep, same: boolean): KnotKind {
  if (step.kind === "self_loop") return "loop";
  if (EVENTS.has(step.reason)) return "event";
  return same || step.reason === "new_version" ? "version" : "replacement";
}

/** The walk read step by step into lanes and knots. */
class Walk {
  readonly held = new Map<string, Held>();
  readonly drafts: Draft[] = [];
  private met = 0;
  private lastLane: string | null = null;
  read: Draft | null = null;
  answer: Draft | null = null;
  private near: Draft | null = null;
  private far: Draft | null = null;
  private bridges = 0;

  constructor(
    private readonly result: ConversionResult,
    /** The release the walk starts at (`readRelease`). */
    private readonly start: number,
    private readonly nodes: Map<string, PathNode>,
    private readonly directions: ReturnType<typeof ensemblSteps>,
  ) {}

  /** The lane of a gene the path holds at `release` (null for any other node). */
  hold(id: string | null, release: number): string | null {
    if (id === null) return null;
    const kind = this.nodes.get(id)?.kind;
    if (kind !== undefined ? kind !== "ensembl_gene" : !ENSEMBL_GENE.test(id)) return null;
    const stable = stableId(id);
    const lane = this.held.get(stable);
    if (!lane) {
      this.held.set(stable, { id: stable, label: id, labelAt: release, from: release, to: release, met: this.met++ });
      return stable;
    }
    if (release < lane.labelAt) {
      lane.label = id;
      lane.labelAt = release;
    }
    lane.from = Math.min(lane.from, release);
    lane.to = Math.max(lane.to, release);
    return stable;
  }

  private labelOf(id: string | null): string {
    return id === null ? "" : (this.nodes.get(id)?.label ?? id);
  }

  /** The release read, once (at the walk's first gene where no entry names it). */
  private readAt(laneId: string | null, name: string | null, kind: KnotKind = "read"): Draft {
    if (!this.read) {
      this.read = draft({ kind, r: this.start, at: 0, laneId });
      this.read.name = name;
      this.drafts.push(this.read);
    }
    return this.read;
  }

  step(step: PathStep, i: number): void {
    if (step.kind === "entry") this.entry(step, i);
    else if (HISTORY.has(step.kind)) this.history(step, i);
    else if (step.reason === "shared_identifier_out") this.bridgeNear(step, i);
    else if (step.reason === "shared_identifier_in") this.bridgeFar(step, i);
    else if (LINKS[step.kind]) this.link(step, i, LINKS[step.kind] ?? "content");
    else if (step.kind === "final" || step.kind === "final_other_release" || step.kind === "identity")
      this.end(step, i);
  }

  private entry(step: PathStep, i: number): void {
    const gene = this.hold(step.target, step.release ?? this.start);
    const source = step.source === null ? undefined : this.nodes.get(step.source);
    const external = source?.kind === "external" || source?.kind === "synonym";
    const read = this.readAt(gene, this.labelOf(step.source), external ? "read-external" : "read");
    read.steps.push(i);
    if (gene === null) return;
    read.laneId = read.toId = gene;
    this.lastLane = gene;
  }

  private history(step: PathStep, i: number): void {
    const d = this.directions[i];
    const earlier = d?.earlier ?? step.source;
    const later = d?.later ?? step.target;
    const old = step.old_release ?? step.release ?? this.start;
    const next = step.new_release ?? step.release ?? old;
    const a = this.hold(earlier, old);
    const b = this.hold(later, next);
    const kind = historyKind(step, a !== null && a === b);
    const crossing: [number, number] | null = crossesAssembly(step) ? [step.old_assembly, step.assembly] : null;
    const k = draft({ kind, r: old, at: 0.5, laneId: a ?? b, toId: b ?? a, steps: [i], crossing, old, new: next });
    k.splits = step.splits;
    k.merges = step.merges;
    if (kind === "version") k.version = /\.\d+$/.exec(later)?.[0] ?? null;
    // The identifier is the gene itself: the release read is the walk's first gene at that release.
    if (!this.read) this.readAt(this.hold(d?.backward ? later : earlier, this.start), this.labelOf(step.source));
    this.drafts.push(k);
    this.lastLane = (d?.backward ? a : b) ?? this.lastLane;
  }

  private bridgeNear(step: PathStep, i: number): void {
    const at = step.release ?? this.start;
    const gene = this.hold(step.source, at) ?? this.lastLane;
    this.readAt(gene, this.labelOf(step.source));
    this.near = draft({
      kind: "bridge",
      r: at,
      at: 0,
      laneId: gene,
      steps: [i],
      bridge: this.bridges,
      old: at,
      new: at,
    });
    this.near.through = this.labelOf(step.target);
    this.drafts.push(this.near);
    this.lastLane = gene;
  }

  /** The far side of a bridge may pass through the forms of the gene it enters (a protein, a transcript): one end, on
   *  the gene's lane, holds every step of it. */
  private bridgeFar(step: PathStep, i: number): void {
    const at = step.release ?? this.start;
    const gene = this.hold(step.target, at);
    let far = this.far;
    if (!far) {
      far = draft({
        kind: "bridge",
        r: at,
        at: 0,
        laneId: this.lastLane,
        bridge: this.near ? this.bridges : null,
        old: at,
        new: at,
      });
      far.through = this.near?.through ?? this.labelOf(step.source);
      this.bridges += this.near ? 1 : 0;
      this.near = null;
      this.drafts.push(far);
    }
    far.steps.push(i);
    this.far = gene === null ? far : null;
    if (gene === null) return;
    far.laneId = far.toId = gene;
    this.lastLane = gene;
  }

  /** A link of the content or the place: one step from the gene read (its end at the last release the walk holds that
   *  gene, the release read) to a gene of the target release (its end at the step's release). Both ends share a
   *  number, so the dashed curve joins them as a bridge's. */
  private link(step: PathStep, i: number, kind: "content" | "place"): void {
    const source = this.hold(step.source, this.start) ?? this.lastLane;
    this.readAt(source, this.labelOf(step.source));
    const from = (source ? this.held.get(source)?.to : undefined) ?? this.start;
    const at = step.release ?? this.result.to_release;
    const target = this.hold(step.target, at);
    const number = this.bridges++;
    // The step stands at the end where the walk arrives (the gene of the release asked): every step at one knot. The
    // end it leaves holds none; it is named by its partner's step.
    const out = draft({ kind, r: from, at: 0, laneId: source, bridge: number, old: from, new: at });
    const into = draft({
      kind,
      r: at,
      at: 0,
      laneId: target ?? source,
      steps: [i],
      bridge: number,
      old: from,
      new: at,
    });
    this.drafts.push(out, into);
    this.lastLane = target ?? this.lastLane;
  }

  private end(step: PathStep, i: number): void {
    const at = step.release ?? this.result.to_release;
    const gene = this.hold(step.kind === "identity" ? step.target : step.source, at) ?? this.lastLane;
    if (step.kind === "identity") this.readAt(gene, this.labelOf(step.target));
    if (!this.answer) {
      this.answer = draft({ kind: "answer", r: this.result.to_release, at: 0, laneId: gene });
      this.drafts.push(this.answer);
    }
    this.answer.steps.push(i);
    if (gene !== null && this.answer.laneId === null) this.answer.laneId = this.answer.toId = gene;
    if (step.kind === "final") this.answer.name = this.labelOf(step.target);
    this.lastLane = gene ?? this.lastLane;
  }

  /** The answer's mark (where no step names it, at the walk's last gene), its kind by the answer. */
  finish(): void {
    const answer = this.answer ?? draft({ kind: "answer", r: this.result.to_release, at: 0, laneId: this.lastLane });
    if (!this.answer) this.drafts.push(answer);
    this.answer = answer;
    const db = this.result.final_database;
    const none = this.result.no_target || this.result.status === "no_target";
    answer.kind = none ? "no-answer" : db !== null && !isEnsembl(db) ? "answer-external" : "answer";
    if (answer.kind !== "answer-external") answer.name = null;
    // The two ends: the lane read holds the release read, the answer's lane the release answered.
    this.widen(this.read, this.start);
    this.widen(answer, this.result.to_release);
    // A read Ensembl id is named by its lane; a form of it (a transcript, a translation) is named beside its mark.
    const read = this.read;
    if (read?.kind === "read" && (!read.name || stableId(read.name) === read.laneId)) read.name = null;
  }

  private widen(d: Draft | null, release: number): void {
    const lane = d?.laneId ? this.held.get(d.laneId) : undefined;
    if (!lane) return;
    lane.from = Math.min(lane.from, release);
    lane.to = Math.max(lane.to, release);
  }
}

/** Marks that stand at one release share its column, in the order of time (the walk's, turned for a walk back). */
function shareReleases(drafts: readonly Draft[], back: boolean): void {
  const atRelease = new Map<number, Draft[]>();
  for (const d of drafts) if (d.at === 0) atRelease.set(d.r, [...(atRelease.get(d.r) ?? []), d]);
  for (const list of atRelease.values()) {
    if (list.length < 2) continue;
    const ordered = back ? [...list].reverse() : list;
    ordered.forEach((d, j) => {
      d.at = (j + 0.5) / ordered.length - 0.5;
    });
  }
}

/** Whether a candidate's own first step is the same event of Ensembl's history as the best path's step there. */
function sameEvent(own: PathStep | undefined, ours: PathStep | undefined): own is PathStep {
  return (
    own !== undefined &&
    ours !== undefined &&
    HISTORY.has(own.kind) &&
    HISTORY.has(ours.kind) &&
    own.source === ours.source &&
    own.old_release === ours.old_release &&
    own.new_release === ours.new_release
  );
}

/** The other candidates: each parts at the knot of the best path whose event it shares (a split's or a merge's other
 *  id), else after the last step it shares (the release read, where it shares none). A candidate whose path stops at
 *  the gene read (no voting row names its gene and Ensembl's record does not walk to it: IDTrack's `links` empty) has
 *  no step to its gene, so none is drawn: the rows that name it are the Decision tab's and the Evidence tab's. */
function candidatesOf(result: ConversionResult, knots: readonly LineageKnot[], back: boolean): LineageCandidate[] {
  const knotOfStep = new Map<number, string>();
  for (const k of knots) for (const s of k.steps) knotOfStep.set(s, k.key);
  const readKey = knots[0]?.key ?? "k0";
  const bestIndex = result.candidates.findIndex((c) => c.best);
  const all = result.path?.steps ?? [];
  const bestSeq = stepIndices(result, bestIndex);
  const directions = ensemblSteps(result);
  const out: LineageCandidate[] = [];
  result.candidates.forEach((c, index) => {
    if (index === bestIndex) return;
    const last = all[c.path[c.path.length - 1] ?? -1];
    if (!c.links.length && last !== undefined && last.target !== c.gene) return;
    const seq = stepIndices(result, index);
    let shared = 0;
    while (shared < seq.length && seq[shared] === bestSeq[shared]) shared++;
    const own = all[seq[shared] ?? -1];
    const base = { index, rank: index + 1, target: c.target, tie: c.best };
    if (sameEvent(own, all[bestSeq[shared] ?? -1])) {
      const side = (directions[shared]?.backward ?? back) ? "in" : "out";
      out.push({ ...base, from: knotOfStep.get(shared) ?? readKey, sibling: stableId(own.target), side });
    } else out.push({ ...base, from: knotOfStep.get(shared - 1) ?? readKey, sibling: null, side: null });
  });
  return out;
}

/** The lineage of an answer's best path, or null where there is none to draw (no best answer, no release read, no
 *  gene on its path). */
export function lineageOf(result: ConversionResult): Lineage | null {
  const steps = journeySteps(result);
  const read = readRelease(result);
  if (read === null || !steps.length) return null;
  const back = result.to_release < read;
  const nodes = new Map<string, PathNode>((result.path?.nodes ?? []).map((n) => [n.id, n]));
  const walk = new Walk(result, read, nodes, ensemblSteps(result));
  steps.forEach((step, i) => {
    walk.step(step, i);
  });
  if (!walk.held.size) return null;
  walk.finish();
  // Lanes in the order of time: by the first release held, then the last, then the order the walk met them.
  const lanes = [...walk.held.values()].sort((a, b) => a.from - b.from || a.to - b.to || a.met - b.met);
  const index = new Map(lanes.map((l, i) => [l.id, i]));
  const laneIndex = (id: string | null) => (id === null ? 0 : (index.get(id) ?? 0));
  shareReleases(walk.drafts, back);
  const knots: LineageKnot[] = walk.drafts.map(({ laneId, toId, r, at, ...rest }, i) => ({
    ...rest,
    reasons: [...new Set(rest.steps.flatMap((s) => (steps[s] ? [steps[s].reason] : [])))],
    key: `k${String(i)}`,
    place: { r, at },
    lane: laneIndex(laneId),
    to: laneIndex(toId),
  }));
  const releases = [read, result.to_release, ...lanes.flatMap((l) => [l.from, l.to]), ...knots.map((k) => k.place.r)];
  return {
    query: result.query_id,
    read,
    answered: result.to_release,
    back,
    first: Math.min(...releases),
    last: Math.max(...releases),
    lanes: lanes.map(({ id, label, from, to }) => ({ id, label, from, to })),
    knots,
    candidates: candidatesOf(result, knots, back),
    tie: result.tie,
    steps,
  };
}

/** The life of a gene that answers nothing (DESIGN.md, "The path drawing", a gene's life): the runs of releases it is
 *  active at (an open run still active), the release it was read at and the release asked. */
export interface GeneLife {
  id: string;
  active: readonly (readonly [number, number | null])[];
}

/** The life of one gene read from its family (`GET …/lineages?id=`): its runs of active releases there, a run that
 *  reaches the graph's last release left open (as an answer's node gives it); null where the family does not hold it. */
export function lifeInFamily(family: LineagesResponse, gene: string): GeneLife | null {
  const id = stableId(gene);
  const index = family.ids.indexOf(id);
  const runs = index < 0 ? undefined : family.active[index];
  if (!runs?.length) return null;
  const last = family.releases[family.releases.length - 1];
  const active = runs.map((run): [number, number | null] => {
    const first = run[0] ?? 0;
    const end = run[run.length - 1] ?? first;
    return [first, end === last ? null : end];
  });
  return { id, active };
}

/** The life of the gene an answer without a path names, where the answer holds it (the node of the identifier read,
 *  or the one gene its entries read it as); null where it holds none or several (a page asks the gene's family then,
 *  `GET …/lineages?id=`, and passes it). */
export function lifeOf(result: ConversionResult): GeneLife | null {
  const read = result.graph_id;
  if (read === null || !result.path) return null;
  const nodes = result.path.nodes;
  const stable = stableId(read);
  const entered = new Set(
    result.path.steps
      .filter((s) => s.kind === "entry" && s.source !== null && stableId(s.source) === stable)
      .map((s) => s.target),
  );
  const genes = nodes.filter((n) => n.kind === "ensembl_gene" && (stableId(n.id) === stable || entered.has(n.id)));
  const ids = new Set(genes.map((n) => stableId(n.id)));
  const id = [...ids][0];
  if (ids.size !== 1 || id === undefined) return null;
  const active = genes.flatMap((n) => n.active).sort((a, b) => a[0] - b[0]);
  return active.length ? { id, active } : null;
}
