// The cases the Convert page shows before a conversion come from the server's showcase of the graph (each a query,
// the kind of phenomenon its answer shows, and the answer: api/idtrack_web_api/showcase_data/). What is written here
// is what a kind means, once for every organism: a title and the concept in plain words, after IDTrack's documentation
// (each links to the section that states it). The facts of each case (its identifier, releases, scores, genes) are
// read from its answer on the card, never written here; the card's one line (`caseLine`) is read from it too.
import type { ConversionResult, PathStep } from "../../api/types";
import { databaseLabel } from "../databases";
import { crossesAssembly } from "../path/assembly";
import { ensemblSteps, journeySteps, stableId, type EnsemblStep } from "../path/steps";
import { otherMeaningGenes, type CaseKind } from "./caseKinds";
import { plural } from "../numbers";

/** A conversion as the page's address writes it (`/convert?organism=&id=&from=&to=&db=`). */
export interface CaseQuery {
  organism: string;
  identifier: string;
  from?: number;
  to?: number;
  db?: string;
}

export interface KindText {
  title: string;
  /** The concept in plain words. */
  concept: string;
  /** The section of IDTrack's documentation that states it. */
  href: string;
}

// Pages of IDTrack's documentation, resolved where they are drawn (lib/links.ts `docsPage`).
const HISTORY = "concepts.html#concept-history";

export const KIND_TEXT: Record<CaseKind, KindText> = {
  lineage: {
    title: "A lineage across assemblies",
    concept:
      "An identifier is followed release by release through Ensembl's history, across each change of genome assembly, to the release asked; where that history gives a gene no successor, a bridge (IDTrack's inference, marked as one) can carry the walk to another gene.",
    href: HISTORY,
  },
  renamed: {
    title: "A renamed gene",
    concept:
      "Symbols change while genes stay. A symbol of an old table is read at the release the table was made with, and the gene it named there is followed to its symbol at the release asked.",
    href: "reading.html",
  },
  new_version: {
    title: "A new version",
    concept:
      "When Ensembl changes a gene's model it keeps the id and raises its version. Each version change is followed, with Ensembl's score of how much of the gene it kept.",
    href: HISTORY,
  },
  replaced: {
    title: "A replacement",
    concept:
      "Ensembl can retire an id and record another id as the one that continues it. That record is followed, so the old id answers the gene that replaced it.",
    href: HISTORY,
  },
  split: {
    title: "A split",
    concept:
      "Ensembl recorded one gene becoming several. Every descendant is followed; where the record names several genes at the target, the answer is all of them together, since no statement chooses among recorded successors, and each is listed with whether it lies at the old gene's place and how many of the old gene's transcripts it holds.",
    href: "concepts.html#concept-ranking",
  },
  merge: {
    title: "A merge",
    concept:
      "Ensembl recorded several genes becoming one. Followed forward, each of the old ids answers the gene they became; walked back in time, the merge is a split, and the genes that merged are the candidates.",
    href: HISTORY,
  },
  handoff: {
    title: "Across a genome assembly",
    concept:
      "An identifier of an earlier assembly converts to the gene of the assembly that serves the target release, through Ensembl's history across the assembly change.",
    href: "concepts.html#concept-releases-assemblies",
  },
  bridge: {
    title: "A bridge, marked as one",
    concept:
      "Where Ensembl's history gives a gene no successor, the walk can pass to another gene that carried the same external id, where IDTrack's rules allow it: the two genes overlap, or their places cannot be compared and the id left one for the other. No Ensembl record states the step: it is IDTrack's inference, marked as one.",
    href: "concepts.html#concept-bridges",
  },
  other_release: {
    title: "A name with another meaning",
    concept:
      "A string can name one gene at some releases and another gene at others. It is read at the release given, and its meaning at the other releases is reported beside the answer.",
    href: "reading.html",
  },
  tie: {
    title: "A tie, not a guess",
    concept:
      "When the evidence cannot tell genes apart, all of them are the best answer, in a stated order: IDTrack does not pick one.",
    href: "concepts.html#concept-ties",
  },
  final: {
    title: "An answer in another database",
    concept: "The answer can be an id of another database: the id the gene carries there at the release asked.",
    href: "databases.html",
  },
  retired: {
    title: "A retired gene",
    concept:
      "A gene that Ensembl retired without a successor answers no gene at a later release, unless a bridge (IDTrack's inference, marked as one) reaches another gene; an answer without a gene says why.",
    href: "concepts.html#concept-statuses",
  },
  refused: {
    title: "A step not followed",
    concept:
      "A step of Ensembl's history between a gene of the mitochondrial genome and a gene of a nuclear sequence is no lineage: it is refused, and listed with its reason.",
    href: HISTORY,
  },
};

const isHistory = (s: PathStep) => s.kind === "history" || s.kind === "self_loop";
/** A history step's releases in Ensembl's direction ("64→65"). */
const releasesOf = (s: PathStep) => `${s.old_release ?? "—"}→${s.new_release ?? "—"}`;
/** A replacement in Ensembl's direction, whichever way the walk went: the earlier id, replaced by the later. */
const replacement = (e: EnsemblStep) =>
  `${e.earlier ? stableId(e.earlier) : "An id"} replaced by ${stableId(e.later)} at ${releasesOf(e.step)}.`;
/** The step of the most other ids by a count (`splits` or `merges`), the first of the path where equal. */
const widest = (steps: readonly PathStep[], by: "splits" | "merges") =>
  steps.reduce<PathStep | undefined>((top, s) => (s[by] > (top?.[by] ?? 0) ? s : top), undefined);

/** What a case's answer shows, in the shortest true sentence read from its fields (the gallery card's line under its
 *  sketch; the rest is in the card's (i) and the answer): what Ensembl recorded on the best path that makes it a case
 *  of its kind, or what IDTrack did. Every history step is told in Ensembl's direction, whichever way the walk went
 *  (`ensemblSteps`: the event's earlier id first; its splits and merges are Ensembl's own). `assemblyName` names an
 *  assembly by its key, as the graph names it. */
export function caseLine(kind: CaseKind, result: ConversionResult, assemblyName: (key: number) => string): string {
  const steps = journeySteps(result);
  const history = steps.filter(isHistory);
  const best = result.candidates.filter((c) => c.best);
  switch (kind) {
    case "lineage": {
      const ids = new Set(history.flatMap((s) => [s.source, s.target]).flatMap((id) => (id ? [stableId(id)] : [])));
      return `${plural(history.length, "step")} through ${plural(ids.size, "stable id")}, on every assembly.`;
    }
    case "new_version": {
      const versions = history.filter((s) => s.reason === "new_version");
      const releases = versions.flatMap((s) => [s.old_release, s.new_release]).filter((r): r is number => r !== null);
      const span = releases.length ? `, releases ${Math.min(...releases)}–${Math.max(...releases)}` : "";
      return `${plural(versions.length, "new version")}${span}.`;
    }
    case "replaced": {
      const step = ensemblSteps(result).find((e) => isHistory(e.step) && e.step.reason === "replaced");
      return step ? replacement(step) : "Replaced by another id.";
    }
    case "split": {
      const step = widest(history, "splits");
      return step ? `At ${releasesOf(step)} one gene became ${step.splits + 1}.` : "One gene became several.";
    }
    case "merge": {
      const step = widest(history, "merges");
      return step ? `At ${releasesOf(step)}, ${step.merges + 1} genes became one.` : "Several genes became one.";
    }
    case "handoff": {
      const across = history.filter(crossesAssembly);
      const names = [...new Set(across.map((s) => `${assemblyName(s.old_assembly)} → ${assemblyName(s.assembly)}`))];
      return `${plural(across.length, "step")} across assemblies: ${names.join(", ")}.`;
    }
    case "bridge": {
      const near = steps.find((s) => s.reason === "shared_identifier_out");
      return near
        ? `History ends; a bridge through ${near.target} carries it on.`
        : "History ends; a bridge carries it on.";
    }
    case "renamed":
    case "final": {
      const targets = [...new Set(best.map((c) => c.target))];
      const database = result.final_database === null ? "Ensembl" : databaseLabel(result.final_database);
      const more = targets.length > 2 ? ` and ${targets.length - 2} more` : "";
      return `${database} at ${result.to_release}: ${targets.slice(0, 2).join(", ")}${more}.`;
    }
    case "tie":
      return `${plural(new Set(best.map((c) => stableId(c.gene))).size, "gene")} tie; IDTrack picks none.`;
    case "other_release":
      return `It names ${plural(otherMeaningGenes(result).length, "other gene")} at other releases.`;
    case "retired":
      return `No gene answers it at ${result.to_release}.`;
    case "refused":
      return "A step between the mitochondrial genome and a nuclear gene is refused.";
  }
}

/** What a card's answer is beside its kind, where its kind does not say it: a tie of several genes (or ids), or genes
 *  reached without an id in the database asked (`asked`, the query's: "No VGNC Symbol at 115."), read from the
 *  answer's status. A card of the kinds that are such an answer (a tie, a retired gene) says nothing more. */
export function answerWords(kind: CaseKind, result: ConversionResult, asked: string | null): string | null {
  if (kind === "tie" || kind === "retired") return null;
  const best = result.candidates.filter((c) => c.best);
  const genes = new Set(best.map((c) => stableId(c.gene))).size;
  const ties = result.tie ? (genes > 1 ? `${plural(genes, "gene")} tie` : `${plural(best.length, "id")} tie`) : null;
  if (result.status === "no_target") {
    const database = asked === null ? "id in the database asked" : databaseLabel(asked);
    return `No ${database} at ${String(result.to_release)}${ties ? `; ${ties}` : ""}.`;
  }
  return result.status === "tie" && ties ? `${ties[0]?.toUpperCase() ?? ""}${ties.slice(1)}.` : null;
}
