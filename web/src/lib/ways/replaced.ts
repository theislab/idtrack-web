// The example under Convert's form (components/ways/ConvertExample.tsx) as places: a gene ID that was replaced, the ID
// after it, and the way between them from whatever release the dial says. Its answer is the same from every release
// (scripts/check_examples.py asks them all), so one recorded answer is enough to draw it at any. Pure.
import type { LifeLane, LifeModel, Run } from "../life/model";
import { placeOf } from "./dial";

/** A gene ID of the way: where it is listed, and each symbol where the gene begins to have it. */
export interface Row {
  gene: string;
  active: readonly Run[];
  names: { name: string; from: number }[];
}

export interface Replaced {
  /** The ID asked, and the ID of the answer. */
  own: Row;
  next: Row;
  /** The first release of the ID after it by Ensembl's own record, or null: the transcripts it has at the release read
   *  lead on from there. */
  handed: number | null;
  /** The answer as it is returned. */
  target: string;
  /** The symbol the ID of the answer had last, and whether that is its symbol today (null: it never had one). */
  called: { name: string; now: boolean } | null;
}

/** Each symbol where it begins: a name is said once, and again only after another. */
function rowOf({ gene, active, names }: LifeLane): Row {
  const runs = names
    .flatMap(({ name, named }) => named.map(([from]) => ({ name, from })))
    .sort((a, b) => a.from - b.from);
  return { gene, active, names: runs.filter(({ name }, i) => name !== runs[i - 1]?.name) };
}

/** An answer as such an example (null: it is no ID replaced by one other). */
export function replacedOf(life: LifeModel): Replaced | null {
  const [own, next, ...more] = life.lanes.filter(({ role }) => role === "path");
  const link = life.links.find(({ followed }) => followed);
  const [end] = next?.ends ?? [];
  const last = next?.names.findLast(({ named }) => named.length);
  if (!own?.asked || !next || !link || !end || more.length) return null;
  return {
    own: rowOf(own),
    next: rowOf(next),
    handed: link.kind === "recorded" ? link.entered : null,
    target: end.target,
    called: last ? { name: last.name, now: last.now } : null,
  };
}

/** The release an ID is read at when it was written at another: that one, or the last before it that lists the ID (an
 *  example's is listed from the first release of its graph). */
export function readAt(active: readonly Run[], release: number): number {
  const last = active.findLast(([from]) => from <= release)?.[1] ?? release;
  return Math.min(release, last);
}

/** The places of a graph's releases along the drawing, as shares of its width: the scale of the dial over it. */
export function scaleOf(releases: readonly number[]) {
  const middle = (release: number) => placeOf(Math.max(0, releases.indexOf(release)), releases.length);
  const half = 0.5 / Math.max(1, releases.length);
  return {
    begin: (release: number) => middle(release) - half,
    middle,
    end: (release: number) => middle(release) + half,
  };
}
