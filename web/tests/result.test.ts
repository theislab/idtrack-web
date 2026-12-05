// What the result's figure adds to the path view's model, checked on every recorded real answer: the labels never
// overlap and say only the ids and scores the api sent; the anatomy of an answer counts the api's own lists; the
// timeline's parts are the words of the step's sentence, its reason by its title in the vocabulary.
import { describe, expect, it } from "vitest";
import { anatomyOf } from "../src/lib/anatomy";
import { placeLabels, type LabelRequest } from "../src/components/figure/labels";
import { pythonFloat } from "../src/lib/numbers";
import { buildModel } from "../src/lib/pathModel";
import { assemblyNames, stepParts, stepSentence } from "../src/lib/pathReading";
import { readVocabulary, titleOf } from "../src/lib/vocabulary";
import { conversions, description, vocabularyResponse } from "./fixtures";

const vocabulary = readVocabulary(vocabularyResponse());
const all = conversions();
const withPath = all.filter(({ result }) => result.path !== null && result.path.steps.length > 0);
const named = (list: typeof all) => list.map((c) => [`${c.entry.organism}/${c.entry.name}`, c] as const);

describe("placeLabels", () => {
  it("places labels in order, never two overlapping in a row, and leaves out what fits nowhere", () => {
    const requests: LabelRequest[] = Array.from({ length: 40 }, (_, i) => ({
      key: `k${i}`,
      anchor: 30 + i * 7,
      forms: [`label${i}`],
      align: i % 3 ? "start" : "center",
      rows: ["a", "b"],
    }));
    const placed = placeLabels(requests, { bounds: [0, 300] });
    expect(placeLabels(requests, { bounds: [0, 300] })).toEqual(placed);
    const byRow = new Map<string, [number, number][]>();
    for (const label of placed.values()) {
      expect(label.t0).toBeGreaterThanOrEqual(0);
      expect(label.t1).toBeLessThanOrEqual(300);
      for (const [a, b] of byRow.get(label.row) ?? []) expect(label.t0 >= b + 6 || a >= label.t1 + 6).toBe(true);
      byRow.set(label.row, [...(byRow.get(label.row) ?? []), [label.t0, label.t1]]);
    }
    expect(placed.size).toBeLessThan(requests.length);
    expect(placed.has("k0")).toBe(true);
  });
});

describe.each(named(withPath))("%s", (_, { entry, result }) => {
  const model = buildModel(result);
  const names = assemblyNames(description(entry.organism).assemblies);

  it("states the anatomy from the result's own lists", () => {
    const anatomy = anatomyOf(result, model);
    const best = model.candidates.find((c) => c.best) ?? null;
    expect(anatomy.walked.steps).toBe(best?.steps.length ?? 0);
    expect(anatomy.walked.byReason.reduce((n, r) => n + r.count, 0)).toBe(anatomy.walked.steps);
    for (const r of anatomy.walked.byReason) {
      expect(r.count).toBe(best?.steps.filter((i) => model.steps[i]?.api.reason === r.reason).length);
    }
    expect(anatomy.walked.handoffs).toBe(best?.steps.filter((i) => model.steps[i]?.handoff).length ?? 0);
    // Each handoff is one change of assembly along the path.
    if (anatomy.walked.handoffs) expect(anatomy.walked.assemblies.length).toBeGreaterThan(anatomy.walked.handoffs);
    for (const a of anatomy.walked.assemblies) expect(names.has(a)).toBe(true);
    const shared = result.path?.shared_identifiers ?? [];
    expect(anatomy.walked.sharedTaken + anatomy.walked.sharedRefused).toBe(shared.length);
    expect(anatomy.walked.sharedTaken).toBe(shared.filter((b) => b.taken).length);
    expect(anatomy.walked.refused).toBe(result.path?.refused.length ?? 0);
    expect(anatomy.decided.candidates).toBe(result.candidates.length);
    expect(anatomy.decided.decidedBy).toBe(result.decided_by);
    expect(anatomy.decided.agreement).toBe(result.agreement);
    expect(anatomy.decided.tie).toBe(result.tie);
    expect(anatomy.read.readAt).toEqual(result.read_at);
    expect(anatomy.read.given).toEqual(result.read_at_given);
    expect(anatomy.read.fallback).toBe(result.read_at_fallback);
    expect(anatomy.answered.targets).toEqual([
      ...new Set(result.candidates.filter((c) => c.best).map((c) => c.target)),
    ]);
    if (best && anatomy.walked.releases) {
      const first = model.steps[best.steps[0] ?? -1];
      const last = model.steps[best.steps[best.steps.length - 1] ?? -1];
      expect(anatomy.walked.releases).toEqual([first?.sourceRelease, last?.targetRelease]);
    }
  });

  it("writes each step of the timeline in the words of its sentence", () => {
    for (const step of model.steps) {
      const parts = stepParts(step, model, names, vocabulary);
      const sentence = stepSentence(step, model, names, vocabulary);
      // What a step is, by its reason's title.
      expect(parts.what).toBe(titleOf(vocabulary, "stepReasons", step.api.reason));
      if (parts.from !== null) expect(sentence).toContain(parts.from);
      expect(sentence).toContain(parts.to);
      for (const fact of parts.facts) {
        if (fact.kind === "databases") continue;
        expect(sentence).toContain(fact.text);
      }
      if (step.api.kind === "history" || step.api.kind === "self_loop") {
        expect(parts.when).toBe(`${step.api.old_release ?? "—"} → ${step.api.new_release ?? "—"}`);
        expect(sentence).toContain(parts.what);
        const score = parts.facts.find((f) => f.kind === "score");
        if (step.api.weight === null) expect(score?.text).toBe("no score");
        else expect(score?.text).toBe(`score ${pythonFloat(step.api.weight)}`);
      } else if (step.api.release !== null && step.api.kind !== "identity") {
        expect(parts.when).toBe(String(step.api.release));
      }
    }
  });

  it("writes every history step in Ensembl's direction, the walk's direction apart", () => {
    const active = (id: string, release: number) =>
      (model.nodeById.get(id)?.api.active ?? []).some(([a, b]) => release >= a && (b === null || release <= b));
    for (const step of model.steps) {
      const a = step.api;
      if ((a.kind !== "history" && a.kind !== "self_loop") || a.old_release === null || a.new_release === null)
        continue;
      const parts = stepParts(step, model, names, vocabulary);
      // The earlier id first, at the event's old release; the later id at its new release; the releases ascending.
      expect(parts.when).toBe(`${a.old_release} → ${a.new_release}`);
      const earlier = (step.direction === "backward" ? a.target : a.source) ?? "";
      const later = (step.direction === "backward" ? a.source : a.target) ?? "";
      expect(parts.from).toBe(model.nodeById.get(earlier)?.label ?? earlier);
      expect(parts.to).toBe(model.nodeById.get(later)?.label ?? later);
      if (model.nodeById.get(earlier)?.api.active.length) expect(active(earlier, a.old_release)).toBe(true);
      if (model.nodeById.get(later)?.api.active.length) expect(active(later, a.new_release)).toBe(true);
      expect(parts.backward).toBe(step.direction === "backward");
      const sentence = stepSentence(step, model, names, vocabulary);
      expect(sentence.includes("Walked backward")).toBe(step.direction === "backward");
    }
  });
});
