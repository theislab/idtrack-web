// A step of the search in words, with the exact values the api sent.
import type { AssemblyDescription } from "../api/types";
import { databaseLabel } from "./databases";
import { pythonFloat } from "./numbers";
import { type ModelNode, type ModelStep, type PathModel, ensemblPair } from "./pathModel";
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
  const ids = (n: number) => `${n} other ID${n === 1 ? "" : "s"}`;
  const parts: string[] = [];
  if (splits) parts.push(`the earlier ID also passed to ${ids(splits)}`);
  if (merges) parts.push(`${ids(merges)} also passed to the later ID`);
  return parts.join("; ");
}

/** A history step's two ids in Ensembl's direction (the earlier id first), as the reading names them. */
function historyIds(step: ModelStep, model: PathModel): { earlier: string; later: string } {
  const pair = ensemblPair(step.api, step.direction);
  const name = (id: string | null) => nodeName(id === null ? undefined : model.nodeById.get(id), id);
  return { earlier: name(pair.earlier), later: name(pair.later) };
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
