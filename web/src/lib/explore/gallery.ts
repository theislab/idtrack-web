// What Explore's stories draw of a graph's showcase (`GET /organisms/{organism}/showcase`), read from its answers:
// the journey up close (the first case of kind `lineage`), the gallery's cards (every other case, in the showcase's
// order: the order of the tour above an answer and of the palette, so a kind names one case on every view), and the
// longest journey any of its answers takes.
import type { ConversionResult, ShowcaseResponse } from "../../api/types";
import { isCaseKind } from "../home/caseKinds";
import { journeySteps } from "../path/steps";

type ShowcaseCase = ShowcaseResponse["cases"][number];

export interface StoriesOf {
  /** The journey up close (the first lineage case with an answer), or null. */
  upClose: ShowcaseCase | null;
  /** The gallery's cards, in the showcase's order. */
  cases: ShowcaseCase[];
  /** The showcase's cases of a kind the page knows (the count of the tour above an answer and of the palette). */
  total: number;
  /** The most steps of Ensembl's history on the best path of any answer of the showcase. */
  longest: number;
}

const answered = (r: ConversionResult | null | undefined): r is ConversionResult => Boolean(r);

/** The history steps on an answer's best path. */
const historySteps = (r: ConversionResult) =>
  journeySteps(r).filter((s) => s.kind === "history" || s.kind === "self_loop").length;

export function storiesOf(showcase: ShowcaseResponse): StoriesOf {
  const upClose = showcase.cases.find((c) => c.kind === "lineage" && c.result) ?? null;
  const cases = showcase.cases.filter((c) => c !== upClose);
  const answers = [...showcase.cases.map((c) => c.result), ...showcase.journeys.map((j) => j.result)].filter(answered);
  const longest = Math.max(0, ...answers.map(historySteps));
  const total = showcase.cases.filter((c) => isCaseKind(c.kind)).length;
  return { upClose, cases, longest, total };
}
