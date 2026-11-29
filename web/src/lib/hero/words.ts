// The words the home's pictures say beside the pointer, on their axis and in their caption, read from the data drawn:
// a lineage's id, releases, versions and family, and whether it is an id of a showcase journey or only of the family
// of one; a gap of the lineages whose fans are sampled; a ring's release and counts; the release at which the most
// gene ids were new; the journey of the visit. Pure, so that each is tested as it is said.
import type { ConversionResult, HistoryResponse } from "../../api/types";
import type { RingsModel } from "../../components/hero/rings";
import { holdsKind, type CaseKind } from "../home/caseKinds";
import { groupedInteger } from "../numbers";
import { dateOf, monthYear, NO_DATES, type ReleaseDates } from "../releaseDates";
import { journeyStepsText } from "../path/steps";
import { runsOf, stableName, type LineageLayout } from "./lineageLayout";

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
  /** Beside the point (the lineages, the rings), or with its top-left corner at it (the cords: the card is placed
   *  clear of every label and word). */
  side?: "at";
}

/** The words of a lineage under the pointer: its id, its releases, its versions, its family, and whether it is an id
 *  of one of the showcase's journeys or only of the family of one. */
export function liftedOf(
  layout: LineageLayout,
  id: number,
  p: Point,
  onJourney: ReadonlySet<string>,
  followed: Followed = NOT_FOLLOWED,
): Lifted {
  const runs = runsOf(layout, id);
  const family = (layout.familyOf[2 * id + 1] ?? 0) - (layout.familyOf[2 * id] ?? 0) + 1;
  const versions = layout.versionCounts[id] ?? 0;
  const releases = runs.map(([a, b]) => (a === b ? String(a) : `${String(a)}–${String(b)}`)).join(", ");
  const name = layout.ids[id] ?? "";
  const showcase = onJourney.has(name)
    ? " · on a showcase journey"
    : id < layout.focusIds
      ? " · in the family of a showcase journey"
      : "";
  const yours = followed.ids.has(id)
    ? " · you followed this one"
    : followed.family.has(id)
      ? " · in the family of one you followed"
      : "";
  return {
    x: p.x,
    y: p.y,
    title: name,
    line: `active ${releases}${versions ? ` · ${String(versions)} new version${versions === 1 ? "" : "s"}` : ""}${family > 1 ? ` · a family of ${String(family)} ids` : ""}${showcase}${yours}`,
  };
}

/** The threads this browser followed, as the lineages draw them: the ids of its recent conversions the layout holds,
 *  and every id of their families (the ids themselves among them). */
export interface Followed {
  ids: ReadonlySet<number>;
  family: ReadonlySet<number>;
}

const NOT_FOLLOWED: Followed = { ids: new Set(), family: new Set() };

/** The followed ids of a layout, by name (`stableName`: without version, in upper case), with their families. */
export function followedOf(layout: LineageLayout, names: readonly string[]): Followed {
  const wanted = new Set(names.map(stableName));
  const ids = new Set<number>();
  layout.ids.forEach((name, i) => {
    if (wanted.has(stableName(name))) ids.add(i);
  });
  const family = new Set<number>();
  for (const i of ids) {
    const first = layout.familyOf[2 * i] ?? i;
    const last = layout.familyOf[2 * i + 1] ?? i;
    for (let j = first; j <= last; j++) family.add(j);
  }
  return { ids, family };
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

/** The release after the graph's first at which the most gene ids were new (`/history`'s `created`), where it is not
 *  the first release of an assembly (that one is named already); null where there is none. */
export function lateStep(
  history: HistoryResponse | null,
  firsts: readonly number[],
): { release: number; created: number } | null {
  if (!history) return null;
  let best: { release: number; created: number } | null = null;
  for (const r of history.releases.slice(1))
    if (r.created > (best?.created ?? 0)) best = { release: r.release, created: r.created };
  return best && !firsts.includes(best.release) ? best : null;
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

/** The card beside the pointer over a sampled gap where no line is under it. */
export function gapLifted(gap: SampledGap, p: Point): Lifted {
  return { x: p.x, y: p.y, title: `Releases ${String(gap.from)} to ${String(gap.to)}`, line: sampledWords(gap) };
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
