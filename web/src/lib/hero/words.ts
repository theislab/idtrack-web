// The words the home's picture says beside the pointer, in its caption and to a screen reader, read from the data
// drawn: a ring's release and counts, what is new since the last visit, the journey of the visit. Pure, so that each
// is tested as it is said.
import type { ConversionResult, HistoryResponse } from "../../api/types";
import type { RingsModel, ThreadSaid } from "../../components/hero/rings";
import { holdsKind, isCaseKind, type CaseKind } from "../home/caseKinds";
import { KIND_TEXT } from "../home/cases";
import { groupedInteger } from "../numbers";
import { dateOf, monthYear, NO_DATES, type ReleaseDates } from "../releaseDates";
import { journeySteps, journeyStepsText } from "../path/steps";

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
 *  then ("new since your last visit: Ensembl 115") and the gene ids new at them ("14 new gene ids": `/history`'s
 *  `created`, added up; on a phone the releases alone). */
export interface GrownWords {
  releases: string;
  created: string;
}

export function grownParts(grown: readonly number[], history: HistoryResponse): GrownWords {
  const first = grown[0];
  const last = grown[grown.length - 1];
  const created = history.releases.filter((r) => grown.includes(r.release)).reduce((sum, r) => sum + r.created, 0);
  const releases = first === last ? String(last) : `${String(first)} to ${String(last)}`;
  return {
    releases: `new since your last visit: Ensembl ${releases}`,
    created: `${groupedInteger(created)} new gene ${created === 1 ? "id" : "ids"}`,
  };
}

/** A box in CSS pixels of a picture. */
interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** Where the card of words beside the pointer stands (its top left), from its own measured size: 16 px beside the
 *  point (to its right, else its left), above it, else below it; the first of these that lies inside `bounds` (the
 *  field within the window, above the caption) and covers no block of the hero's words. Where none does, the place
 *  inside `bounds` nearest the point that covers no block and leaves the point itself in view (on a grid of 8 px);
 *  where there is none, the place inside `bounds` that covers least of the words. The card never runs past the
 *  field's or the window's edge. */
export function placeLift(
  p: Point,
  size: { width: number; height: number },
  bounds: Box,
  blocks: readonly Box[],
): Point {
  const { width, height } = size;
  const tries = [
    { x: p.x + 16, y: p.y - height - 8 },
    { x: p.x - 16 - width, y: p.y - height - 8 },
    { x: p.x + 16, y: p.y + 16 },
    { x: p.x - 16 - width, y: p.y + 16 },
  ];
  const inside = (t: Point) =>
    t.x >= bounds.left && t.y >= bounds.top && t.x + width <= bounds.right && t.y + height <= bounds.bottom;
  const covered = (t: Point) =>
    blocks.reduce((sum, b) => {
      const w = Math.min(t.x + width, b.right) - Math.max(t.x, b.left);
      const h = Math.min(t.y + height, b.bottom) - Math.max(t.y, b.top);
      return sum + (w > 0 && h > 0 ? w * h : 0);
    }, 0);
  const first = tries.find((t) => inside(t) && covered(t) === 0);
  if (first) return first;
  const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(v, Math.max(lo, hi)));
  const xs = [bounds.left];
  for (let x = bounds.left + 8; x < bounds.right - width; x += 8) xs.push(x);
  xs.push(Math.max(bounds.left, bounds.right - width));
  const ys = [bounds.top];
  for (let y = bounds.top + 8; y < bounds.bottom - height; y += 8) ys.push(y);
  ys.push(Math.max(bounds.top, bounds.bottom - height));
  let near: Point | null = null;
  let nearest = Infinity;
  for (const x of xs)
    for (const y of ys) {
      const t = { x, y };
      const overPoint = p.x >= x - 8 && p.x <= x + width + 8 && p.y >= y - 8 && p.y <= y + height + 8;
      if (overPoint || covered(t) > 0) continue;
      const d = Math.hypot(x + width / 2 - p.x, y + height / 2 - p.y);
      if (d < nearest) {
        near = t;
        nearest = d;
      }
    }
  if (near) return near;
  const moved = tries.map((t) => ({
    x: clamp(t.x, bounds.left, bounds.right - width),
    y: clamp(t.y, bounds.top, bounds.bottom - height),
  }));
  let best = moved[0] ?? p;
  let least = covered(best);
  for (const t of moved.slice(1)) {
    const c = covered(t);
    if (c < least) {
      best = t;
      least = c;
    }
  }
  return best;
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
        : `${n(rings.active)} gene ids active · ${n(rings.created)} new · ${n(rings.retired)} retired on the way in · ${n(rings.fans)} ${fans === 1 ? "split or merge" : "splits or merges"}`,
  };
}

/** The sentence a screen reader reads for the rings: what each ring and its ticks are, the exception of the first ring,
 *  the two units, the one pitch, the extremes of each count, the assemblies, the scale of years (`years`: the first
 *  and the last year of the graph's releases, null where the api dates none), the journey of the visit (`journey`: its
 *  words, or empty; `thread`: what its thread shows) and the request (`request`). */
export function ringsSentence(
  rings: RingsModel,
  said: {
    moving: boolean;
    journey: string;
    thread: ThreadSaid | null;
    years: { first: number; last: number } | null;
    request: string;
  },
): string {
  const per = (unit: number, one: string, many: string) => (unit === 1 ? one : `${groupedInteger(unit)} ${many}`);
  const n = (values: readonly number[], k: number) => groupedInteger(values[k] ?? 0);
  const release = (k: number) => String(rings.releases[k] ?? "");
  // The ring after the first with the most of a count (the first ring's ids are where the graph begins).
  const most = (values: readonly number[]) =>
    values.reduce((best, v, k) => (k > 0 && v > (values[best] ?? 0) ? k : best), 1);
  const fans = rings.fans.slice(1).reduce((a, b) => a + b, 0);
  const created = most(rings.created);
  const retired = most(rings.retired);
  const split = most(rings.fans);
  const assemblies = rings.changes.map((k) => `${rings.assemblies[k] ?? ""} at ${release(k)}`).join(", ");
  const t = said.thread;
  const marks = t
    ? [
        "a grain at each release where it takes a step",
        t.fan ? "orange where Ensembl's mapping splits or merges there" : "",
        t.handoff ? "in the assembly's colour across a change of assembly" : "",
      ]
        .filter(Boolean)
        .join(", ")
    : "";
  return [
    `Each ring is one release, from ${release(0)} at the centre to ${release(rings.releases.length - 1)} at the rim, its line the stronger the more gene ids are active there.`,
    `Outside each ring a tick for every ${per(rings.unit, "gene id", "gene ids")} whose first release it is; the first ring, ${release(0)}, where the graph begins, has none.`,
    `Inside it, running the other way, a tick for every ${per(rings.unit, "id", "ids")} retired on the way into it, and between it and the ring inside it an orange spoke for every ${per(rings.fanUnit, "gene version", "gene versions")} that splits or merges on the way into it (${groupedInteger(fans)} in all), from where its new ids' ticks start.`,
    `Every ring's ticks and spokes stand at one pitch, the busiest ring's making one turn; a count that is not a multiple of its unit ends in a tick cut to its remainder, and every tenth tick is longer.`,
    said.moving ? "The rings turn slowly, each at the pace of its changes." : "",
    assemblies ? `The first ring of each later assembly is in its own colour: ${assemblies}.` : "",
    `The most new gene ids: ${n(rings.created, created)} at ${release(created)}; the most retired: ${n(rings.retired, retired)} at ${release(retired)}; the most splits or merges: ${n(rings.fans, split)} at ${release(split)}.`,
    said.years
      ? `On a wide window a scale of years stands on the ray straight down, each year at the ring of the first release Ensembl published in it (${String(said.years.first)} to ${String(said.years.last)}).`
      : "",
    said.journey && t
      ? `${said.journey.trim()}: a blue line from the ring of release ${String(t.from)}, where it is read, to the ring of release ${String(t.to)}, where it is answered, with ${marks}${t.external ? ", and a circle where it steps through another database" : ""}; where Ensembl continues one id by another the line moves one lane aside (${t.lanes === 1 ? "once" : `${String(t.lanes)} times`} here)${said.moving ? ". A light travels it every 20 seconds." : "."}`
      : "",
    `From ${said.request}.`,
  ]
    .filter(Boolean)
    .join(" ")
    .replace("(0 times here)", "(not here)");
}

/** A kind of case in the caption's words: its title on every page (lib/home/cases.ts), lowercased, so that one
 *  table names every kind ("an answer in another database", "a retired gene"). */
export function caseWords(kind: CaseKind): string {
  return KIND_TEXT[kind].title.toLowerCase();
}

/** The kinds a journey is read as where the showcase gives it none, the first that holds of it (lib/home/caseKinds.ts). */
const JOURNEY_KINDS: readonly CaseKind[] = ["split", "merge", "bridge", "handoff", "replaced", "new_version"];

/** The reasons Ensembl recorded where Ensembl's mapping splits or merges. */
const FAN_REASONS = new Set(["split", "merge", "split_and_merge"]);

/** Whether every split or merge of a journey is one Ensembl recorded as both at once (`split_and_merge`). */
function splitsAndMerges(result: ConversionResult): boolean {
  const fans = journeySteps(result).filter((s) => FAN_REASONS.has(s.reason));
  return fans.length > 0 && fans.every((s) => s.reason === "split_and_merge");
}

/** What kind of journey an answer is: the kind the showcase gives it where it is one of its cases (`caseKind`), in
 *  that case's words; else "a split and merge" where every split or merge of its path is Ensembl's split_and_merge;
 *  else the first kind of `JOURNEY_KINDS` that holds of it. */
export function journeyKind(result: ConversionResult, caseKind?: string): string {
  if (caseKind && isCaseKind(caseKind)) return caseWords(caseKind);
  if (splitsAndMerges(result)) return "a split and merge";
  const kind = JOURNEY_KINDS.find((k) => holdsKind(k, result));
  // A path of none of these kinds is a lineage of one id: no kind of case names it.
  return kind ? caseWords(kind) : "a lineage";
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
