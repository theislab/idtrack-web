// The words the home's picture says beside the pointer and in its caption, read from the data drawn: a ring's release
// and counts, what is new since the last visit, the journey of the visit; and the words of a gap of a lineage field
// whose fans are sampled (the History tab's). Pure, so that each is tested as it is said.
import type { ConversionResult, HistoryResponse } from "../../api/types";
import type { RingsModel } from "../../components/hero/rings";
import { holdsKind, type CaseKind } from "../home/caseKinds";
import { groupedInteger } from "../numbers";
import { dateOf, monthYear, NO_DATES, type ReleaseDates } from "../releaseDates";
import { journeyStepsText } from "../path/steps";

/** A point in CSS pixels of a picture. */
interface Point {
  x: number;
  y: number;
}

/** The words beside the pointer: where they stand, and what they say. */
export interface Lifted {
  x: number;
  y: number;
  title: string;
  line: string;
}

/** What the caption says, once, of a graph that has grown since this browser last saw it: the releases new since
 *  then and the gene ids new at them (`/history`'s `created`, added up). */
export function grownWords(grown: readonly number[], history: HistoryResponse): string {
  const first = grown[0];
  const last = grown[grown.length - 1];
  const created = history.releases.filter((r) => grown.includes(r.release)).reduce((sum, r) => sum + r.created, 0);
  const releases = first === last ? String(last) : `${String(first)} to ${String(last)}`;
  return `new since your last visit: Ensembl ${releases}, ${groupedInteger(created)} new gene ${created === 1 ? "id" : "ids"}`;
}

/** The words beside a ring under the pointer: its release, the month Ensembl published it (where `dates` has it), its
 *  assembly and what the history counts there. */
export function ringLifted(rings: RingsModel, k: number, p: Point, dates: ReleaseDates = NO_DATES): Lifted {
  const n = (values: number[]) => groupedInteger(values[k] ?? 0);
  const assembly = rings.assemblies[k];
  const fans = rings.fans[k] ?? 0;
  const release = rings.releases[k];
  const date = release === undefined ? null : dateOf(dates, release);
  return {
    x: p.x,
    y: p.y,
    title: `Release ${String(release ?? "")}${date ? ` · ${monthYear(date)}` : ""}${assembly ? ` · ${assembly}` : ""}`,
    line:
      k === 0
        ? `${n(rings.active)} gene ids active · the graph begins here`
        : `${n(rings.active)} gene ids active · ${n(rings.created)} new · ${n(rings.retired)} retired on the way in · ${n(rings.fans)} fan${fans === 1 ? "" : "s"}`,
  };
}

/** A gap of the lineages whose fans' inner curves are sampled (components/hero/field.ts, `sampledGaps`). */
export interface SampledGap {
  from: number;
  to: number;
  fans: number;
  every: number;
}

/** The words of a sampled gap: how many fan curves it holds and how many of them are drawn. */
export function sampledWords(gap: SampledGap): string {
  return `${groupedInteger(gap.fans)} fan curves at ${String(gap.from)} to ${String(gap.to)}, each fan's outer two and one in ${String(gap.every)} of the others drawn`;
}

/** What kind of journey an answer is, in a word or two: the kind the showcase gives it where it is one of its cases
 *  (`caseKind`), else the first of these that holds of it (lib/home/caseKinds.ts). */
const JOURNEY_KINDS: [CaseKind, string][] = [
  ["split", "a split"],
  ["merge", "a merge"],
  ["bridge", "a bridge"],
  ["handoff", "across assemblies"],
  ["replaced", "a replacement"],
  ["new_version", "new versions"],
];
const CASE_WORDS: Partial<Record<CaseKind, string>> = {
  ...Object.fromEntries(JOURNEY_KINDS),
  lineage: "a lineage",
  renamed: "a renamed gene",
  tie: "a tie",
  final: "a final version",
  other_release: "another release's reading",
  retired: "retired",
  refused: "refused",
};

export function journeyKind(result: ConversionResult, caseKind?: string): string {
  const own = caseKind && caseKind in CASE_WORDS ? CASE_WORDS[caseKind as CaseKind] : undefined;
  return own ?? JOURNEY_KINDS.find(([kind]) => holdsKind(kind, result))?.[1] ?? "a lineage";
}

/** The answer of a journey: its best candidates, joined ("no answer" where none). */
function journeyAnswer(result: ConversionResult): string {
  return (
    result.candidates
      .filter((c) => c.best)
      .map((c) => c.target)
      .join(", ") || "no answer"
  );
}

/** The journey of the visit in the caption's words: the id asked for, its answer, its kind and its steps. */
export interface VisitWords {
  id: string;
  answer: string;
  kind: string;
  steps: string;
}

export function visitWords(result: ConversionResult, caseKind?: string): VisitWords {
  return {
    id: result.query_id,
    answer: journeyAnswer(result),
    kind: journeyKind(result, caseKind),
    steps: journeyStepsText(result),
  };
}
