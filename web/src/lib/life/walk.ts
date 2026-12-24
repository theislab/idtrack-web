// How one candidate's path walks from the gene read to its gene at the release asked (DESIGN.md, "The life line"): the
// stays on a gene ID, each over the releases the walk passes there, and the links from one gene ID to the next, each
// with the kind of what joins them. Read from the api's explained steps without adding a fact; every drawing of a life
// and every sentence about it is made from these.
import type { ConversionResult, PathNode, PathStep } from "../../api/types";
import { databaseLabel } from "../databases";
import { stableId } from "../path/steps";
import { readRelease } from "../values";

/** What joins two gene IDs: Ensembl's own record of its history (`recorded`), the transcripts or proteins of the gene
 *  read that the other gene holds (`transcripts`), its identical place in the genome (`place`), or an identifier both
 *  carried (`shared`). The last two are IDTrack's inference. */
export type LinkKind = "recorded" | "transcripts" | "place" | "shared";

/** The walk on one gene ID: from the release it comes to the gene to the release it leaves it (the second is the
 *  earlier where the walk goes back in time). */
export interface Stay {
  gene: string;
  /** The versioned ID the walk came to the gene by, and the one it left it by. */
  came: string;
  left: string;
  from: number;
  to: number;
  /** What carries the walk along the gene: its own history, or the link that led to it (the gene at the release asked
   *  holds the evidence, so the link is drawn along it). */
  by: "recorded" | "transcripts" | "place";
  /** The api's steps taken here (places in `path.steps`). */
  steps: number[];
}

export interface Link {
  kind: LinkKind;
  from: string;
  to: string;
  /** The release the first gene is left at, and the release the second is come to. */
  left: number;
  entered: number;
  /** The other gene IDs the first one passed to, and the others that passed to the second. */
  splits: number;
  merges: number;
  /** The identifier both genes carried (`shared`). */
  through: string | null;
  /** The transcripts or proteins of the gene read that the other holds, of how many. */
  content: readonly [number, number] | null;
  of: "transcripts" | "proteins";
  steps: number[];
}

export interface Walk {
  /** The candidate's place in the api's list. */
  candidate: number;
  target: string;
  stays: Stay[];
  links: Link[];
}

const CONTENT: Record<string, Link["of"]> = {
  kept_transcript: "transcripts",
  transcript_history: "transcripts",
  kept_translation: "proteins",
  translation_history: "proteins",
};

/** Whether a node of the path is a gene version. */
function isGene(nodes: ReadonlyMap<string, PathNode>, id: string | null): id is string {
  return id !== null && nodes.get(id)?.kind === "ensembl_gene";
}

class Reader {
  readonly stays: Stay[] = [];
  readonly links: Link[] = [];
  private at: number;
  private near: { from: string; left: number; through: string; steps: number[] } | null = null;

  constructor(
    private readonly start: number,
    private readonly asked: number,
    private readonly nodes: ReadonlyMap<string, PathNode>,
    private readonly content: Link["content"],
  ) {
    this.at = start;
  }

  private label(id: string): string {
    return this.nodes.get(id)?.label ?? id;
  }

  private get here(): Stay | undefined {
    return this.stays[this.stays.length - 1];
  }

  /** The stay the walk stands on; its first is the gene a step starts from where no entry names it (the identifier is
   *  the gene itself). */
  private standing(source: string | null): Stay | undefined {
    if (!this.here && isGene(this.nodes, source)) this.come(source, this.start, "recorded");
    return this.here;
  }

  private come(gene: string, at: number, by: Stay["by"]): Stay {
    const stay: Stay = { gene: stableId(gene), came: gene, left: gene, from: at, to: at, by, steps: [] };
    this.stays.push(stay);
    this.at = at;
    return stay;
  }

  private join(from: Stay, to: string, link: Partial<Link> & Pick<Link, "kind" | "left" | "entered" | "steps">): void {
    this.links.push({
      from: from.gene,
      to: stableId(to),
      splits: 0,
      merges: 0,
      through: null,
      content: null,
      of: "transcripts",
      ...link,
    });
  }

  step(step: PathStep, i: number): void {
    if (step.kind === "entry" || step.kind === "identity") this.entry(step, i);
    else if (step.kind === "history" || step.kind === "self_loop") this.history(step, i);
    else if (step.reason === "shared_identifier_out") this.out(step, i);
    else if (step.reason === "shared_identifier_in") this.into(step, i);
    else if (step.kind in CONTENT || step.kind === "same_coordinates") this.evidence(step, i);
    else this.standing(step.source)?.steps.push(i);
  }

  private entry(step: PathStep, i: number): void {
    if (!isGene(this.nodes, step.target)) {
      this.entered.push(i);
      return;
    }
    const stay = this.here ?? this.come(step.target, step.release ?? this.start, "recorded");
    stay.steps.push(...this.entered.splice(0), i);
  }

  /** The entry's steps through a transcript or a protein, before the gene. */
  private readonly entered: number[] = [];

  /** A step of Ensembl's history. The walk stands at one of its two releases and goes to the other: back in time where
   *  it stands at the later. */
  private history(step: PathStep, i: number): void {
    const stay = this.standing(step.source);
    if (!stay || !isGene(this.nodes, step.target)) return;
    const old = step.old_release ?? this.at;
    const next = step.new_release ?? old;
    const back = this.at >= next && next > old;
    const [leave, arrive] = back ? [next, old] : [old, next];
    if (stableId(step.target) === stay.gene) {
      stay.to = this.at = arrive;
      stay.left = step.target;
      stay.steps.push(i);
      return;
    }
    stay.to = leave;
    this.join(stay, step.target, {
      kind: "recorded",
      left: leave,
      entered: arrive,
      splits: step.splits,
      merges: step.merges,
      steps: [i],
    });
    this.come(step.target, arrive, "recorded");
  }

  /** Out of the gene to an identifier it carries; through one of its transcripts or proteins, several steps. */
  private out(step: PathStep, i: number): void {
    const stay = this.standing(step.source);
    if (!stay) return;
    if (!this.near) {
      stay.to = this.at = step.release ?? this.at;
      this.near = { from: stay.gene, left: this.at, through: "", steps: [] };
    }
    // A number says nothing by itself: it is said with the database it is an ID in.
    const label = this.label(step.target);
    const database = /[a-z]/i.test(label) ? undefined : step.databases[0];
    this.near.through = database === undefined ? label : `${databaseLabel(database)} ${label}`;
    this.near.steps.push(i);
  }

  /** From the identifier into the other gene that carried it. */
  private into(step: PathStep, i: number): void {
    const stay = this.here;
    if (!stay || !this.near) return;
    this.near.steps.push(i);
    if (!isGene(this.nodes, step.target)) return;
    const { left, through, steps } = this.near;
    const entered = step.release ?? this.at;
    this.join(stay, step.target, { kind: "shared", left, entered, through, steps });
    this.near = null;
    this.come(step.target, entered, "recorded");
  }

  /** From the gene read to a gene of the release asked that holds what it had, or lies where it lay. */
  private evidence(step: PathStep, i: number): void {
    const stay = this.standing(step.source);
    if (!stay || !isGene(this.nodes, step.target)) return;
    const of = CONTENT[step.kind];
    const kind = of ? "transcripts" : "place";
    this.join(stay, step.target, {
      kind,
      left: this.at,
      entered: this.at,
      content: of ? this.content : null,
      ...(of ? { of } : {}),
      steps: [i],
    });
    const next = this.come(step.target, this.at, kind);
    next.to = this.at = step.release ?? this.asked;
  }

  finish(): void {
    const last = this.here;
    if (last) last.to = this.asked;
  }
}

/** One candidate's walk, or null where its path reaches no gene, or stops short of its own (a candidate a kind of
 *  evidence names without a path: it is not on a line, and the drawing does not make one up). */
export function walkOf(result: ConversionResult, index: number): Walk | null {
  const candidate = result.candidates[index];
  const start = readRelease(result);
  const path = result.path;
  if (!candidate || !path || start === null) return null;
  const reader = new Reader(
    start,
    result.to_release,
    new Map(path.nodes.map((n) => [n.id, n])),
    candidate.content ? [candidate.content[0], candidate.content[1]] : null,
  );
  for (const i of [...candidate.path, ...candidate.final_path]) {
    const step = path.steps[i];
    if (step) reader.step(step, i);
  }
  reader.finish();
  const last = reader.stays[reader.stays.length - 1];
  if (last?.gene !== stableId(candidate.gene)) return null;
  return { candidate: index, target: candidate.target, stays: reader.stays, links: reader.links };
}
