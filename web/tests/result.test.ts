// What the result adds to the path view's model, checked on every recorded real answer: a history step's sentence names
// its two identifiers in Ensembl's direction.
import { describe, expect, it } from "vitest";
import { buildModel } from "../src/lib/pathModel";
import { assemblyNames, stepSentence } from "../src/lib/pathReading";
import { readVocabulary } from "../src/lib/vocabulary";
import { conversions, description, vocabularyResponse } from "./fixtures";

const vocabulary = readVocabulary(vocabularyResponse());
const all = conversions();
const withPath = all.filter(({ result }) => result.path !== null && result.path.steps.length > 0);
const named = (list: typeof all) => list.map((c) => [`${c.entry.organism}/${c.entry.name}`, c] as const);

describe.each(named(withPath))("%s", (_, { entry, result }) => {
  const model = buildModel(result);
  const names = assemblyNames(description(entry.organism).assemblies);

  it("writes every history step in Ensembl's direction, the walk's direction apart", () => {
    const active = (id: string, release: number) =>
      (model.nodeById.get(id)?.api.active ?? []).some(([a, b]) => release >= a && (b === null || release <= b));
    for (const step of model.steps) {
      const a = step.api;
      if ((a.kind !== "history" && a.kind !== "self_loop") || a.old_release === null || a.new_release === null)
        continue;
      // The earlier id first, at the event's old release; the later id at its new release; the releases ascending.
      const earlier = (step.direction === "backward" ? a.target : a.source) ?? "";
      const later = (step.direction === "backward" ? a.source : a.target) ?? "";
      const label = (id: string) => model.nodeById.get(id)?.label ?? id;
      if (model.nodeById.get(earlier)?.api.active.length) expect(active(earlier, a.old_release)).toBe(true);
      if (model.nodeById.get(later)?.api.active.length) expect(active(later, a.new_release)).toBe(true);
      const sentence = stepSentence(step, model, names, vocabulary);
      expect(sentence.startsWith(`${label(earlier)} → ${label(later)}: `)).toBe(true);
      expect(sentence).toContain(`${String(a.old_release)} → ${String(a.new_release)}`);
      expect(sentence.includes("Walked backward")).toBe(step.direction === "backward");
    }
  });
});
