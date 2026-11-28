// The real answers the Method page draws, one per stage of an answer: each a conversion of this server, drawn from the
// api's answer as it comes. A stage's case claims a property of one graph's answer (the reading took a step past
// `exact`; the walk splits; a bridge was taken; a criterion decided between two candidates; the answer is an id of
// another database), read from the answer's own fields (`holdsStage`). Every stage's case is chosen from the showcase
// of the graph in view by one stated rule (`showcaseCase`, `CASE_RULES`), each ranked on the one measure of how
// convoluted an answer is (`convolution`, lib/path/steps.ts) after what the stage itself draws; where that showcase
// holds no answer of the stage, the stage falls back to a documented case (`STAGE_CASES`), converted when its panel
// comes into view and shown only where the server holds the graph it was checked on (its content digest), and the
// figure says which graph it is from. The end-to-end tests check every case on the real graphs (e2e/method.spec.ts).
import type { ShowcaseQuery, ShowcaseResponse } from "../../api/client";
import type { ConversionResult } from "../../api/types";
import type { CaseQuery } from "../home/cases";
import { bestSteps } from "../home/caseKinds";
import { convolution, journeySteps } from "../path/steps";
import { matchParts, type Vocabulary } from "../vocabulary";

export type Stage = "read" | "walk" | "bridge" | "rank" | "answer";

export interface StageCase {
  stage: Stage;
  query: CaseQuery;
  /** The content digest of the graph the case was checked on. */
  checkedOn: string;
}

const HUMAN_115 = "f922779314f8a27dd1d1a7a4f24e7b6a316fa7fb8f7b071f3d66857095682cfb";
const PIG_115 = "80bda9b3bb224243664e8b35d2ea602255b02b4dd39abb22e982f7aa2aff62df";

/** The documented cases a stage falls back to where the showcase of the graph in view holds none of it (the walk has
 *  none: every graph's showcase holds a split). */
export const STAGE_CASES: StageCase[] = [
  { stage: "read", query: { organism: "homo_sapiens", identifier: "tp53" }, checkedOn: HUMAN_115 },
  // A bridge whose two genes lie at one place (both on one assembly), IDTrack's documented case of a bridge, first; where
  // the server holds no human graph of this digest, a bridge across an assembly change Ensembl does not map, whose
  // places cannot be compared (the panel says so, with IDTrack's limitation).
  {
    stage: "bridge",
    query: { organism: "homo_sapiens", identifier: "ENSG00000198477", from: 48 },
    checkedOn: HUMAN_115,
  },
  {
    stage: "bridge",
    query: { organism: "sus_scrofa", identifier: "ENSSSCP00000069370.1", to: 56 },
    checkedOn: PIG_115,
  },
  { stage: "rank", query: { organism: "sus_scrofa", identifier: "RNF223" }, checkedOn: PIG_115 },
  {
    stage: "answer",
    query: { organism: "sus_scrofa", identifier: "100626121", db: "Uniprot/SPTREMBL" },
    checkedOn: PIG_115,
  },
];

/** Whether an answer shows what its stage's figure is drawn for. */
export function holdsStage(stage: Stage, result: ConversionResult): boolean {
  const reasons = new Set(bestSteps(result).map((s) => s.reason));
  switch (stage) {
    case "read":
      return result.match !== null && result.match !== "exact";
    case "walk":
      return reasons.has("split") || reasons.has("split_and_merge");
    case "bridge":
      return reasons.has("bridge_near") && reasons.has("bridge_far") && (result.path?.bridges.length ?? 0) > 0;
    case "rank":
      return result.decided_by !== null && result.candidates.some((c) => !c.best);
    case "answer":
      return reasons.has("final") && result.final_database !== "ensembl_gene";
  }
}

/** The documented case of a stage this server can show: the first of the stage's cases whose graph is held with the
 *  digest it was checked on. */
export function stageCase(stage: Stage, digests: ReadonlyMap<string, string | null>): StageCase | null {
  return STAGE_CASES.find((c) => c.stage === stage && digests.get(c.query.organism) === c.checkedOn) ?? null;
}

/** What a stage draws more of, the larger the better, in order, read from the answer's own fields (`vocabulary` for the
 *  orders IDTrack gives its steps of a match and its criteria). */
function stageDepth(stage: Stage, result: ConversionResult, vocabulary: Vocabulary): number[] {
  switch (stage) {
    case "read": {
      // The steps of a match tried before the one that matched, and the prefixes that applied: the ladder drawn.
      const parts = result.match ? matchParts(vocabulary, result.match) : [];
      const step = parts.find((p) => p.role === "step")?.code ?? "";
      const at = [...vocabulary.matchSteps.keys()].indexOf(step);
      return [Math.max(0, at) + parts.filter((p) => p.role === "prefix").length];
    }
    case "rank":
      // The criterion that decided, by its place in IDTrack's order: the later, the more rungs the two are equal on.
      return [vocabulary.criteria.findIndex((c) => c.code === result.decided_by)];
    case "answer": {
      // The targets, then the steps from the best genes to them (through the transcripts and translations that carry
      // them): the columns the figure draws.
      const best = result.candidates.filter((c) => c.best);
      return [new Set(best.map((c) => c.target)).size, new Set(best.flatMap((c) => c.final_path)).size];
    }
    case "walk":
    case "bridge":
      return [];
  }
}

/** Whether an answer of the showcase may be a stage's case: it shows what the stage draws, the walk takes no bridge (the
 *  next stage's), and a bridge is the showcase's case of a bridge where it has one. */
function eligible(stage: Stage, result: ConversionResult): boolean {
  if (!holdsStage(stage, result)) return false;
  if (stage === "walk") return !journeySteps(result).some((s) => s.kind === "bridge_near");
  return true;
}

/** Each stage's rule, in words (the caption's "More about this figure" says it of the case drawn). */
export const CASE_RULES: Record<Stage, string> = {
  read: "of the showcase's answers read past an exact match, the one read through the most steps of a match and prefixes",
  walk: "of the showcase's answers whose best path walks through a split and takes no bridge (the next stage's), the most convoluted",
  bridge:
    "the showcase's case of a bridge; where it has none, the most convoluted of its answers whose best path takes one",
  rank: "of the showcase's answers decided between candidates, the one decided at the latest of IDTrack's criteria",
  answer:
    "of the showcase's answers in a database other than Ensembl's genes, the one with the most targets (then the most steps from its gene to them)",
};

/** A stage's case from the showcase of the graph in view: of its answers (its cases, then its journeys, each identifier
 *  once) that the stage may draw (`eligible`), the one with the most of what the stage draws (`stageDepth`, in order); between
 *  equals, the most convoluted (`convolution`: its total, then its history steps), then the first identifier in
 *  alphabetical order. A bridge takes the showcase's case of a bridge first. Null where the showcase holds none. */
export function showcaseCase(
  stage: Stage,
  showcase: ShowcaseResponse,
  vocabulary: Vocabulary,
): { query: ShowcaseQuery; result: ConversionResult } | null {
  const seen = new Set<string>();
  const found: { query: ShowcaseQuery; result: ConversionResult; key: number[] }[] = [];
  const items: { query: ShowcaseQuery; result: ConversionResult | null; kind?: string }[] = [
    ...showcase.cases,
    ...showcase.journeys,
  ];
  for (const item of items) {
    const result = item.result;
    if (!result || seen.has(result.query_id)) continue;
    seen.add(result.query_id);
    if (!eligible(stage, result)) continue;
    const c = convolution(result);
    const named = stage === "bridge" && item.kind === "bridge" ? 1 : 0;
    found.push({
      query: item.query,
      result,
      key: [named, ...stageDepth(stage, result, vocabulary), c.total, c.history],
    });
  }
  found.sort((a, b) => {
    for (let i = 0; i < a.key.length; i += 1) {
      const d = (b.key[i] ?? 0) - (a.key[i] ?? 0);
      if (d) return d;
    }
    return a.result.query_id.localeCompare(b.result.query_id);
  });
  const best = found[0];
  return best ? { query: best.query, result: best.result } : null;
}
