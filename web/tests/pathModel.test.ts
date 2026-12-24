// The path view draws the api's path, step for step: on every recorded answer of the pig and human graphs.
import { describe, expect, it } from "vitest";
import type { ConversionResult, PathStep } from "../src/api/types";
import { buildModel } from "../src/lib/pathModel";
import { crossesAssembly } from "../src/lib/path/assembly";
import { readVocabulary } from "../src/lib/vocabulary";
import { conversions, fixture, vocabularyResponse } from "./fixtures";

const vocabulary = readVocabulary(vocabularyResponse());

/** The steps of the first best answer as the api lists them: its path, then its final path. */
function journeySteps(result: ConversionResult): PathStep[] {
  const best = result.candidates.find((c) => c.best);
  const steps = result.path?.steps ?? [];
  return best ? [...best.path, ...best.final_path].flatMap((i) => steps[i] ?? []) : [];
}

const all = conversions();
const withPath = all.filter(({ result }) => result.path !== null && result.path.steps.length > 0);
const named = (list: typeof all) => list.map((c) => [`${c.entry.organism}/${c.entry.name}`, c] as const);

describe("the recorded answers", () => {
  it("cover every kind of step and the features the path view draws", () => {
    const kinds = new Set<string>();
    const reasons = new Set<string>();
    let handoffs = 0;
    let backward = 0;
    let nonReference = 0;
    for (const { result } of withPath) {
      const model = buildModel(result);
      for (const step of model.steps) {
        kinds.add(step.api.kind);
        reasons.add(step.api.reason);
        if (step.handoff) handoffs += 1;
        if (step.direction === "backward") backward += 1;
      }
      nonReference += model.nodes.filter((n) => n.api.non_reference.length > 0).length;
    }
    // Every kind of step recorded is one of the api's (`step_kinds`), and each of the kinds the path view draws
    // apart is among the recorded: a reading, Ensembl's history and a re-mapping, a link through a shared identifier,
    // a link through the content, the answer.
    for (const kind of kinds) expect(vocabulary.stepKinds.has(kind), kind).toBe(true);
    for (const kind of ["entry", "final", "history", "identity", "self_loop", "shared_identifier", "kept_transcript"])
      expect(kinds).toContain(kind);
    for (const reason of reasons) expect(vocabulary.stepReasons.has(reason), reason).toBe(true);
    for (const reason of [
      "new_version",
      "replaced",
      "split",
      "merge",
      "split_and_merge",
      "self_loop",
      "entry",
      "final",
      "identity",
      "shared_identifier_out",
      "shared_identifier_in",
      "kept_transcript",
    ]) {
      expect(reasons).toContain(reason);
    }
    expect(handoffs).toBeGreaterThan(0);
    expect(backward).toBeGreaterThan(0);
    expect(nonReference).toBeGreaterThan(0);
    expect(withPath.length).toBeGreaterThan(80);
  });
});

describe.each(named(withPath))("%s", (_, { result }) => {
  const model = buildModel(result);
  const apiSteps = result.path?.steps ?? [];

  it("keeps every step and node as the api sent it", () => {
    expect(model.problems).toEqual([]);
    expect(model.steps.map((s) => s.api)).toEqual(apiSteps);
    expect(model.nodes.map((n) => n.api)).toEqual(result.path?.nodes);
  });

  it("gives each candidate exactly its api path, then its final path, in order", () => {
    expect(model.candidates).toHaveLength(result.candidates.length);
    result.candidates.forEach((candidate, i) => {
      const drawn = model.candidates[i];
      expect(drawn?.api).toBe(candidate);
      expect(drawn?.steps).toEqual([...candidate.path, ...candidate.final_path]);
      expect(drawn?.steps.map((s) => model.steps[s]?.api)).toEqual(
        [...candidate.path, ...candidate.final_path].map((s) => apiSteps[s]),
      );
    });
  });

  it("draws a continuous line from the identifier to each candidate's gene, or to the gene read where no voting row reaches it", () => {
    for (const candidate of model.candidates) {
      const steps = candidate.steps.map((s) => model.steps[s]);
      const ofPath = candidate.api.path.length;
      steps.forEach((step, i) => {
        const previous = steps[i - 1];
        // The final path (into the database asked) begins at the candidate's gene: where the path stops at the gene read
        // (below), nothing joins the two, and no step is drawn between them.
        if (previous && i !== ofPath) expect(step?.api.source).toBe(previous.api.target);
      });
      const final = steps[ofPath];
      if (final) expect(final.api.source).toBe(candidate.api.gene);
      const first = steps[0];
      // The path begins at the identifier as read: the graph's identifier it was read as, or another it was also read
      // as (each candidate enters through one of them); an LRG record's id read as its gene (`lrg:`) begins at that
      // gene. A synonym that is also the text of another node of the path is written `synonym:<text>` there.
      const read = [result.graph_id, ...result.other_readings.map((r) => r.graph_id)];
      if (first && first.api.kind !== "identity") {
        if (result.match?.startsWith("lrg:")) expect(first.api.source).toBe(candidate.api.entry_gene);
        else expect(read).toContain(first.api.source?.replace(/^synonym:/, ""));
      }
      // The path ends at the candidate's gene: Ensembl's record walked to it, or a step of a kind of evidence that
      // names it and votes. A candidate no voting row names (`links` empty, never best) is named by rows that do not
      // vote alone (they are in `evidence`): its path holds the steps to the gene read (`entry_gene`) and stops there,
      // unless Ensembl's record walks on to it (a step of history ends the path).
      const lastOfPath = model.steps[candidate.api.path[candidate.api.path.length - 1] ?? -1];
      if (!lastOfPath) continue;
      if (candidate.api.links.length === 0) {
        expect(candidate.api.best).toBe(false);
        expect(candidate.api.route).toBeNull();
        const walked = lastOfPath.api.kind === "history" || lastOfPath.api.kind === "self_loop";
        expect(lastOfPath.api.target).toBe(walked ? candidate.api.gene : candidate.api.entry_gene);
        expect(result.evidence.some((r) => r.gene === candidate.api.gene && !r.votes)).toBe(true);
      } else expect(lastOfPath.api.target).toBe(candidate.api.gene);
    }
  });

  it("puts each step at the releases the api gives it", () => {
    for (const step of model.steps) {
      const a = step.api;
      if (a.kind === "history" || a.kind === "self_loop") {
        expect([step.sourceRelease, step.targetRelease].sort((x, y) => x - y)).toEqual(
          [a.old_release, a.new_release].sort((x, y) => (x ?? 0) - (y ?? 0)),
        );
        const forward = step.sourceRelease === a.old_release && step.targetRelease === a.new_release;
        expect(step.direction).toBe(
          a.old_release === a.new_release ? step.direction : forward ? "forward" : "backward",
        );
      } else if (a.kind === "identity") {
        expect(step.targetRelease).toBe(result.to_release);
      } else {
        expect(step.sourceRelease).toBe(a.release ?? result.to_release);
        expect(step.targetRelease).toBe(a.release ?? result.to_release);
      }
      expect(step.handoff !== null).toBe(
        a.kind === "history" && a.old_assembly !== null && a.assembly !== null && a.old_assembly !== a.assembly,
      );
    }
  });
});

describe("answers without a path", () => {
  it.each(named(all.filter(({ result }) => result.path === null || result.path.steps.length === 0)))(
    "%s: a model with no step and no problem",
    (_, { result }) => {
      const model = buildModel(result);
      expect(model.steps).toEqual([]);
      expect(model.problems).toEqual([]);
      expect(model.span).toBeNull();
    },
  );
});

// A step across an assembly change is one predicate (lib/path/assembly.ts), so every view that draws or counts one
// agrees.
describe("a step across an assembly change, on every view", () => {
  const robo2 = JSON.parse(fixture("mus_musculus", "convert_robo2").raw) as ConversionResult;
  const answers: [string, ConversionResult][] = [
    ...withPath.map(({ entry, result }): [string, ConversionResult] => [`${entry.organism}/${entry.name}`, result]),
    ["mus_musculus/convert_robo2", robo2],
  ];
  const counts = (result: ConversionResult) => {
    const best = journeySteps(result);
    const model = buildModel(result);
    const steps = new Map(model.steps.map((s) => [s.api, s]));
    return {
      predicate: best.filter(crossesAssembly).length,
      answer: best.filter((s) => steps.get(s)?.handoff).length,
    };
  };

  it.each(answers.filter(([, r]) => journeySteps(r).length > 0))("%s: every view counts the same", (_, result) => {
    const c = counts(result);
    expect(c.answer).toBe(c.predicate);
  });

  it("holds a re-mapping of a gene to itself across an assembly change: a handoff on the answer", () => {
    const loops = answers.filter(([, r]) => journeySteps(r).some((s) => s.kind === "self_loop" && crossesAssembly(s)));
    expect(loops.length).toBeGreaterThan(0);
  });

  it("counts mouse Robo2's two steps across an assembly change (GRCm37→GRCm38 a re-mapping) as two everywhere", () => {
    expect(counts(robo2)).toEqual({ predicate: 2, answer: 2 });
    const loop = journeySteps(robo2).find((s) => s.kind === "self_loop" && crossesAssembly(s));
    expect(loop).toBeDefined();
    const step = buildModel(robo2).steps.find((s) => s.api === loop);
    expect(step?.handoff).toEqual({ old: loop?.old_assembly, new: loop?.assembly });
  });
});

export type { ConversionResult };
