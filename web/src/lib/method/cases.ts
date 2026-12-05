// The real answers the Method page draws, one per stage of an answer, where the play has no one answer that passes
// every stage (lib/method/play.ts): each a conversion of the showcase of the graph in view, drawn from the api's answer
// as it comes. A stage's case claims a property of the answer (the reading took a step past `exact`; the walk splits;
// a bridge was taken; a kind of statement decided among two or more candidates; the answer is an id of another database), read
// from the answer's own fields (`holdsStage`). Every stage's case is chosen by one stated rule (`showcaseCase`,
// `CASE_RULES`), each ranked on the one measure of how convoluted an answer is (`convolution`, lib/path/steps.ts) after
// what the stage itself draws, and only among answers that travel between two releases. Where the showcase holds no
// answer of a stage, the stage is drawn on the showcase's most convoluted answer that travels, and the page says that
// it lacks the stage: every act stays on the graph in view. The end-to-end tests check every case on the real graphs
// (e2e/method.spec.ts).
import type { ShowcaseQuery, ShowcaseResponse } from "../../api/client";
import type { ConversionResult } from "../../api/types";
import { convolution, journeySteps } from "../path/steps";
import { matchParts, type Vocabulary } from "../vocabulary";

export type Stage = "read" | "walk" | "link" | "decide" | "answer";

/** Whether an answer shows what its stage's figure is drawn for. */
export function holdsStage(stage: Stage, result: ConversionResult): boolean {
  const reasons = new Set(journeySteps(result).map((s) => s.reason));
  switch (stage) {
    case "read":
      return result.match !== null && result.match !== "exact";
    case "walk":
      return reasons.has("split") || reasons.has("split_and_merge");
    case "link":
      return (
        reasons.has("shared_identifier_out") &&
        reasons.has("shared_identifier_in") &&
        (result.path?.shared_identifiers.length ?? 0) > 0
      );
    case "decide":
      return result.decided_by !== null && result.candidates.some((c) => !c.best);
    case "answer":
      return reasons.has("final") && result.final_database !== "ensembl_gene";
  }
}

/** What a stage draws more of, the larger the better, in order, read from the answer's own fields (`vocabulary` for the
 *  order IDTrack gives its steps of a match). */
function stageDepth(stage: Stage, result: ConversionResult, vocabulary: Vocabulary): number[] {
  switch (stage) {
    case "read": {
      // The steps of a match tried before the one that matched, and the prefixes that applied: the ladder drawn.
      const parts = result.match ? matchParts(vocabulary, result.match) : [];
      const step = parts.find((p) => p.role === "step")?.code ?? "";
      const at = [...vocabulary.matchSteps.keys()].indexOf(step);
      return [Math.max(0, at) + parts.filter((p) => p.role === "prefix").length];
    }
    case "decide":
      // The independent origins that speak on the answer, for it or against it, then those against: the more
      // statements the decision weighs, the more the figure shows.
      return [result.origins_for.length + result.origins_against.length, result.origins_against.length];
    case "answer": {
      // The targets, then the steps from the best genes to them (through the transcripts and translations that carry
      // them): the columns the figure draws.
      const best = result.candidates.filter((c) => c.best);
      return [new Set(best.map((c) => c.target)).size, new Set(best.flatMap((c) => c.final_path)).size];
    }
    case "walk":
    case "link":
      return [];
  }
}

/** Whether an answer travels: it is read at one release and answered at another, on a best path. A reading at its
 *  own release alone draws no walk, so no act is drawn on one. */
export function travels(result: ConversionResult): boolean {
  const read = result.read_at;
  return (
    read !== null &&
    (read.first !== result.to_release || read.last !== result.to_release) &&
    result.candidates.some((c) => c.best)
  );
}

/** Whether an answer of the showcase may be a stage's case: it travels, it shows what the stage draws, and the walk
 *  takes no bridge (the next stage's). */
function eligible(stage: Stage, result: ConversionResult): boolean {
  if (!travels(result) || !holdsStage(stage, result)) return false;
  if (stage === "walk") return !journeySteps(result).some((s) => s.kind === "shared_identifier");
  return true;
}

/** Each stage's rule, in words (the plate's "More" says it of the case drawn); every rule chooses among the answers
 *  that travel between two releases, and where none holds the stage, `LACKING_RULE` says what is drawn. */
export const CASE_RULES: Record<Stage, string> = {
  read: "of the showcase's answers read past an exact match, the one read through the most steps of a match and prefixes",
  walk: "of the showcase's answers whose best path walks through a split and takes no bridge (the next stage's), the most convoluted",
  link: "the showcase's case of a link through a shared identifier, else the most convoluted of its answers whose best path takes one",
  decide:
    "of the showcase's answers decided among two or more candidates, the one on which the most independent origins speak (for it or against it)",
  answer:
    "of the showcase's answers in a database other than Ensembl's genes, the one with the most targets (then the most steps from its gene to them)",
};

/** What a stage is drawn on where the showcase holds no answer of it, in words. */
export const LACKING_RULE = "the most convoluted of the showcase's answers that travel, which lacks this act";

/** A stage's case from the showcase of the graph in view: of its answers (its cases, then its journeys, each identifier
 *  once) that the stage may draw (`eligible`), the one with the most of what the stage draws (`stageDepth`, in order);
 *  between equals, the most convoluted (`convolution`: its total, then its history steps), then the first identifier
 *  in alphabetical order. A bridge takes the showcase's case of a bridge first. Where none may draw the stage, the most
 *  convoluted answer that travels, marked as lacking the stage (`holds` false). Null where no answer travels. */
export function showcaseCase(
  stage: Stage,
  showcase: ShowcaseResponse,
  vocabulary: Vocabulary,
): { query: ShowcaseQuery; result: ConversionResult; holds: boolean } | null {
  const seen = new Set<string>();
  const found: { query: ShowcaseQuery; result: ConversionResult; holds: boolean; key: number[] }[] = [];
  const items: { query: ShowcaseQuery; result: ConversionResult | null; kind?: string }[] = [
    ...showcase.cases,
    ...showcase.journeys,
  ];
  for (const item of items) {
    const result = item.result;
    if (!result || seen.has(result.query_id)) continue;
    seen.add(result.query_id);
    if (!travels(result)) continue;
    const holds = eligible(stage, result);
    const c = convolution(result);
    const named = stage === "link" && item.kind === "bridge" ? 1 : 0;
    found.push({
      query: item.query,
      result,
      holds,
      key: holds ? [1, named, ...stageDepth(stage, result, vocabulary), c.total, c.history] : [0, c.total, c.history],
    });
  }
  found.sort((a, b) => {
    for (let i = 0; i < Math.max(a.key.length, b.key.length); i += 1) {
      const d = (b.key[i] ?? 0) - (a.key[i] ?? 0);
      if (d) return d;
    }
    return a.result.query_id.localeCompare(b.result.query_id);
  });
  const best = found[0];
  return best ? { query: best.query, result: best.result, holds: best.holds } : null;
}
