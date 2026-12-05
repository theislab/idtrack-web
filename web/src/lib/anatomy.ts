// The anatomy of an answer: what the result says about each stage of IDTrack's work, read from its own fields and
// nothing else. Read (how the identifier matched, and where), walked (the chosen path's steps), decided (the candidates,
// the kind of statement that decided and the agreement of the origins), answered (the targets in the database asked).
// Counts are counts of the api's lists; no value is computed from another.
import type { ConversionResult } from "../api/types";
import type { ModelCandidate, PathModel, StepHue } from "./pathModel";
import type { ReleaseRange } from "./values";

interface StepCount {
  /** The step's reason, as the api names it. */
  reason: string;
  hue: StepHue;
  count: number;
}

export interface Anatomy {
  read: {
    found: boolean;
    graphId: string | null;
    match: string | null;
    databases: string[];
    /** Where the identifier was read (`read_at`), what was given (`read_at_given`, null without a release), and
     *  whether the graph did not hold it where given (`read_at_fallback`). */
    readAt: ReleaseRange | null;
    given: ReleaseRange | null;
    fallback: boolean;
    knownVersions: string[];
  };
  walked: {
    /** The path was asked for (`explain`) and the result has one. */
    explained: boolean;
    /** The candidate whose path is described: the first best answer. */
    candidate: ModelCandidate | null;
    /** The hue of each step of that path, in order (the strip drawn beside the counts). */
    hues: StepHue[];
    steps: number;
    byReason: StepCount[];
    /** The releases of the path's first and last step ends, in the order of travel. */
    releases: [number, number] | null;
    /** The assemblies of the path in order, each named once per run. */
    assemblies: number[];
    handoffs: number;
    /** The links through a shared identifier the search considered, taken and refused (`path.shared_identifiers`),
     *  and the steps it refused. */
    sharedTaken: number;
    sharedRefused: number;
    refused: number;
    backward: boolean;
  };
  decided: {
    candidates: number;
    best: number;
    /** The genes of the best answer (a tie of one gene's ids is no tie between genes). */
    bestGenes: number;
    tie: boolean;
    decidedBy: string | null;
    agreement: string | null;
  };
  answered: {
    targets: string[];
    noTarget: boolean;
    status: string;
  };
}

export function anatomyOf(result: ConversionResult, model: PathModel): Anatomy {
  const candidate = model.candidates.find((c) => c.best) ?? null;
  const steps = candidate ? candidate.steps.map((i) => model.steps[i]).filter((s) => s !== undefined) : [];
  const byReason: StepCount[] = [];
  for (const step of steps) {
    const known = byReason.find((r) => r.reason === step.api.reason);
    if (known) known.count += 1;
    else byReason.push({ reason: step.api.reason, hue: step.hue, count: 1 });
  }
  const assemblies: number[] = [];
  const pushAssembly = (assembly: number | null) => {
    if (assembly !== null && assemblies[assemblies.length - 1] !== assembly) assemblies.push(assembly);
  };
  for (const step of steps) {
    if (step.handoff) {
      pushAssembly(step.direction === "backward" ? step.handoff.new : step.handoff.old);
      pushAssembly(step.direction === "backward" ? step.handoff.old : step.handoff.new);
    } else pushAssembly(step.api.assembly);
  }
  const first = steps[0];
  const last = steps[steps.length - 1];
  const shared = result.path?.shared_identifiers ?? [];
  const bests = result.candidates.filter((c) => c.best);
  return {
    read: {
      found: result.graph_id !== null,
      graphId: result.graph_id,
      match: result.match,
      databases: result.from_databases,
      readAt: result.read_at,
      given: result.read_at_given,
      fallback: result.read_at_fallback,
      knownVersions: result.known_versions,
    },
    walked: {
      explained: result.path !== null,
      candidate,
      hues: steps.map((s) => s.hue),
      steps: steps.length,
      byReason,
      releases: first && last ? [first.sourceRelease, last.targetRelease] : null,
      assemblies,
      handoffs: steps.filter((s) => s.handoff !== null).length,
      sharedTaken: shared.filter((b) => b.taken).length,
      sharedRefused: shared.filter((b) => !b.taken).length,
      refused: result.path?.refused.length ?? 0,
      backward: steps.some((s) => s.direction === "backward"),
    },
    decided: {
      candidates: result.candidates.length,
      best: bests.length,
      bestGenes: new Set(bests.map((c) => c.gene)).size,
      tie: result.tie,
      decidedBy: result.decided_by,
      agreement: result.agreement,
    },
    answered: {
      targets: [...new Set(bests.map((c) => c.target))],
      noTarget: result.no_target,
      status: result.status,
    },
  };
}
