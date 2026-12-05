// The path in words: every step of every candidate, in order, with the exact values the api sent. The same text is
// shown beside the drawing, read by screen readers, and copied.
import type { AssemblyDescription } from "../api/types";
import { databaseLabel } from "./databases";
import { pythonFloat } from "./numbers";
import { type ModelCandidate, type ModelNode, type ModelStep, type PathModel, ensemblPair } from "./pathModel";
import { rangeText, readRelease } from "./values";
import { titleOf, type Vocabulary } from "./vocabulary";

export type AssemblyNames = Map<number, string>;

export function assemblyNames(assemblies: readonly AssemblyDescription[]): AssemblyNames {
  return new Map(assemblies.map((a) => [a.assembly, a.name ?? String(a.assembly)]));
}

/** An assembly by its name (idtrack's key of it, a number that reads like a release, is left to `assemblyKeyText`). */
export function assemblyText(assembly: number | null, names: AssemblyNames): string {
  if (assembly === null) return "none";
  return names.get(assembly) ?? String(assembly);
}

/** The stable id of an Ensembl id with version (the identifier scheme: `<stable id>.<version>`). */
export function stableId(id: string | null): string | null {
  if (id === null) return null;
  return /^(ENS[A-Z]*[GTP]\d+)\.\d+$/.exec(id)?.[1] ?? id;
}

/** What a split or a merge also took, in Ensembl's direction: the earlier id passed to other ids too (a split), other
 *  ids passed to the later id too (a merge). */
export function eventCounts(splits: number, merges: number): string {
  const ids = (n: number) => `${n} other id${n === 1 ? "" : "s"}`;
  const parts: string[] = [];
  if (splits) parts.push(`the earlier id also passed to ${ids(splits)}`);
  if (merges) parts.push(`${ids(merges)} also passed to the later id`);
  return parts.join("; ");
}

/** A history step's two ids in Ensembl's direction (the earlier id first), as the reading names them. */
function historyIds(step: ModelStep, model: PathModel): { earlier: string; later: string } {
  const pair = ensemblPair(step.api, step.direction);
  const name = (id: string | null) => nodeName(id === null ? undefined : model.nodeById.get(id), id);
  return { earlier: name(pair.earlier), later: name(pair.later) };
}

const NODE_KIND_WORDS: Record<string, string> = {
  ensembl_gene: "Ensembl gene",
  base_ensembl_gene: "Ensembl gene id without version",
  ensembl_transcript: "Ensembl transcript",
  ensembl_translation: "Ensembl translation",
  external: "external id",
  synonym: "synonym",
};

export function nodeKindWords(kind: string): string {
  return NODE_KIND_WORDS[kind] ?? kind;
}

function nodeName(node: ModelNode | undefined, id: string | null): string {
  if (id === null) return "—";
  return node ? node.label : id;
}

/** One step in one sentence, with its exact values: its two ids (a history step's in Ensembl's direction), its reason
 *  by its title in the api's vocabulary, the releases it holds at, and its values (score, the other ids of a split or a
 *  merge, the assemblies crossed, the place relation by its title, the databases). */
export function stepSentence(step: ModelStep, model: PathModel, names: AssemblyNames, vocabulary: Vocabulary): string {
  const a = step.api;
  const source = a.source === null ? undefined : model.nodeById.get(a.source);
  const target = model.nodeById.get(a.target);
  const from = nodeName(source, a.source);
  const to = nodeName(target, a.target);
  const what = titleOf(vocabulary, "stepReasons", a.reason);
  const dbs = a.databases.length ? ` [${a.databases.map(databaseLabel).join(", ")}]` : "";
  if (a.kind === "history" || a.kind === "self_loop") {
    // In Ensembl's direction (the earlier id, at the event's old release, first), whichever way the walk went.
    const ids = historyIds(step, model);
    const score = a.weight === null ? "no score" : `score ${pythonFloat(a.weight)}`;
    const counts = a.splits || a.merges ? `; ${eventCounts(a.splits, a.merges)}` : "";
    const handoff = step.handoff
      ? `; assembly ${assemblyText(step.handoff.old, names)} → ${assemblyText(step.handoff.new, names)}`
      : "";
    const places = a.places === null ? "" : `; ${titleOf(vocabulary, "placeRelations", a.places)}`;
    const travel = step.direction === "backward" ? ` Walked backward, from ${ids.later} to ${ids.earlier}.` : "";
    return `${ids.earlier} → ${ids.later}: ${what} at releases ${String(a.old_release ?? "—")} → ${String(a.new_release ?? "—")} (${score}${counts}${handoff}${places}).${travel}`;
  }
  const release = a.kind === "identity" ? model.result.to_release : a.release;
  const at = release === null ? "at another release" : `at release ${String(release)}`;
  return a.source === null ? `${to}: ${what} ${at}${dbs}.` : `${from} → ${to}: ${what} ${at}${dbs}.`;
}

/** One fact of a step in the reading's timeline (its text is the same words as the step's sentence). */
interface StepFact {
  kind: "score" | "counts" | "assembly" | "places" | "databases";
  text: string;
  /** The score of a history step (for its bar), as the api sent it. */
  weight?: number | null;
}

/** A step for the timeline: when (the releases), who (from and to), what (the reason or the act), and its facts, in
 *  the words of `stepSentence`. */
export interface StepParts {
  when: string;
  /** For a history step, the earlier id of Ensembl's event; else the node the walk leaves. */
  from: string | null;
  /** For a history step, the later id; else the node the walk enters. */
  to: string;
  what: string;
  facts: StepFact[];
  /** A history step the walk took from its later id to its earlier one. */
  backward: boolean;
}

export function stepParts(step: ModelStep, model: PathModel, names: AssemblyNames, vocabulary: Vocabulary): StepParts {
  const a = step.api;
  const source = a.source === null ? undefined : model.nodeById.get(a.source);
  const target = model.nodeById.get(a.target);
  const from = a.source === null ? null : nodeName(source, a.source);
  const to = nodeName(target, a.target);
  const what = titleOf(vocabulary, "stepReasons", a.reason);
  if (a.kind === "history" || a.kind === "self_loop") {
    const ids = historyIds(step, model);
    const facts: StepFact[] = [
      { kind: "score", text: a.weight === null ? "no score" : `score ${pythonFloat(a.weight)}`, weight: a.weight },
    ];
    if (a.splits || a.merges) facts.push({ kind: "counts", text: eventCounts(a.splits, a.merges) });
    if (step.handoff)
      facts.push({
        kind: "assembly",
        text: `assembly ${assemblyText(step.handoff.old, names)} → ${assemblyText(step.handoff.new, names)}`,
      });
    if (a.places !== null) facts.push({ kind: "places", text: titleOf(vocabulary, "placeRelations", a.places) });
    return {
      when: `${String(a.old_release ?? "—")} → ${String(a.new_release ?? "—")}`,
      from: ids.earlier,
      to: ids.later,
      what,
      facts,
      backward: step.direction === "backward",
    };
  }
  // A step at one release (the target release for the gene's own answer; a final step of another release's
  // transcript or translation holds at no one release).
  const release = a.kind === "identity" ? model.result.to_release : a.release;
  const databases: StepFact[] = a.databases.length
    ? [{ kind: "databases", text: a.databases.map(databaseLabel).join(", ") }]
    : [];
  return {
    when: release === null ? "—" : String(release),
    from,
    to,
    what,
    facts: databases,
    backward: false,
  };
}

export function candidateTitle(candidate: ModelCandidate): string {
  const c = candidate.api;
  const role = c.best ? "best" : "alternative";
  const target = c.target === c.gene ? c.gene : `${c.target} (gene ${c.gene})`;
  return `Candidate ${candidate.index + 1} (${role}): ${target}`;
}

/** The whole reading as plain text (copied by the copy button). */
export function readingText(model: PathModel, names: AssemblyNames, vocabulary: Vocabulary): string {
  const r = model.result;
  const read = r.read_at ? rangeText(r.read_at) : "—";
  const lines = [
    `${r.query_id} at release ${read} → release ${String(r.to_release)}, ${r.final_database ?? "no database"}: ${titleOf(vocabulary, "statuses", r.status)}`,
  ];
  for (const candidate of model.candidates) {
    lines.push("", candidateTitle(candidate));
    if (!candidate.steps.length) lines.push("  (no path: the conversion was asked without explain)");
    readingOrder(candidate, model).forEach((index, i) => {
      const step = model.steps[index];
      if (step) lines.push(`  ${String(i + 1)}. ${stepSentence(step, model, names, vocabulary)}`);
    });
  }
  return lines.join("\n");
}

/** The steps of a candidate in the order the reading lists them: the api's order (the walk's), except that a run of
 *  re-mappings of one gene to itself is listed in the walk's direction (latest first where the walk goes back in
 *  time), since the api gives such a run in Ensembl's order whichever way the walk went. The walk's direction is that
 *  of the history steps around the run, else that of the conversion. */
export function readingOrder(candidate: ModelCandidate, model: PathModel): number[] {
  const order = [...candidate.steps];
  const steps = order.map((i) => model.steps[i]);
  const r = model.result;
  const read = readRelease(r);
  const overall = read !== null && r.to_release < read ? "backward" : "forward";
  let i = 0;
  while (i < order.length) {
    const step = steps[i];
    if (step?.api.kind !== "self_loop") {
      i += 1;
      continue;
    }
    let j = i;
    while (j < order.length && steps[j]?.api.kind === "self_loop" && steps[j]?.api.target === step.api.target) j += 1;
    const around = [...steps.slice(0, i).reverse(), ...steps.slice(j)].find(
      (s) => s?.api.kind === "history" && s.direction !== null,
    );
    const backward = (around?.direction ?? overall) === "backward";
    const run = order.slice(i, j).sort((a, b) => {
      const ra = model.steps[a]?.api.old_release ?? 0;
      const rb = model.steps[b]?.api.old_release ?? 0;
      return backward ? rb - ra : ra - rb;
    });
    order.splice(i, j - i, ...run);
    i = j;
  }
  return order;
}

/** Identifiers in natural order: the digits of a version as a number (`.4` before `.10`). */
export function naturalCompare(a: string, b: string): number {
  return a.localeCompare(b, "en", { numeric: true });
}
