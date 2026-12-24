// A list as its plate draws it (DESIGN.md, "The list"): a line for each different name, with the releases at which
// IDTrack found it as it dated the list (`POST …/dating`, `each_identifier`), and from where the gene needs another name.
// The rows stand by where their names end, so that the edge falls like a stair; the list's own order is its other one.
import { joined, visibleCharacters } from "../answer/said";
import { groupedInteger, releaseRanges } from "../numbers";
import type { OfAnother } from "./bearers";
import type { Found, Noun, Run } from "./date";
import type { Answered } from "./outcome";

/** The first and the last release of the plate's rule. */
export interface Span {
  first: number;
  last: number;
}

/** A line of the plate: one name, however often the list gives it. */
export interface PlateName {
  id: string;
  /** Its first place in the list. */
  place: number;
  times: number;
  /** The releases it was found at; null where it was not dated. */
  found: readonly Run[] | null;
}

/** The different names of a list, in its order. */
export function namesOf(identifiers: readonly string[], found: Found | null): PlateName[] {
  const names = new Map<string, PlateName>();
  identifiers.forEach((id, place) => {
    const known = names.get(id);
    if (known) known.times++;
    else names.set(id, { id, place, times: 1, found: found?.get(id) ?? null });
  });
  return [...names.values()];
}

/** How a name stands in the releases, in the order the plate draws them: it ended before the last release; it came and
 *  still stands; it stands at every release, and so dates nothing; no release has it; it was not dated. */
export const STANDS = ["ended", "stands", "always", "never", "undated"] as const;
export type Stand = (typeof STANDS)[number];

export function standOf({ found }: Pick<PlateName, "found">, { first, last }: Span): Stand {
  if (found === null) return "undated";
  const [from, to] = [found[0], found.at(-1)];
  if (!from || !to) return "never";
  if (to[1] < last) return "ended";
  return found.length === 1 && from[0] <= first ? "always" : "stands";
}

/** The names by where they end: the first to end first; then those that still stand, the last to come first. */
export function byDate(names: readonly PlateName[], span: Span): PlateName[] {
  const key = (name: PlateName): [number, number, number] => {
    const stand = standOf(name, span);
    const [begin, end] = [name.found?.[0]?.[0] ?? 0, name.found?.at(-1)?.[1] ?? 0];
    if (stand === "ended") return [0, end, begin];
    return [STANDS.indexOf(stand), stand === "stands" ? -begin : 0, 0];
  };
  return names
    .map((name) => ({ name, key: key(name) }))
    .sort((a, b) => a.key[0] - b.key[0] || a.key[1] - b.key[1] || a.key[2] - b.key[2] || a.name.place - b.name.place)
    .map(({ name }) => name);
}

/** How many of the names are dated: the releases that have each are known, though it may be none. A plate of more than
 *  one has the line of their sum. */
export const datedOf = (names: readonly PlateName[]): number => names.filter(({ found }) => found !== null).length;

/** Whether a release has any of the names: the plate has a lane, or an outline. */
export const anyFound = (names: readonly PlateName[]): boolean => names.some(({ found }) => Boolean(found?.length));

/** How many of the names were found at each release: the sum of the plate's rows. */
export function sumOf(names: readonly PlateName[], releases: readonly number[]): number[] {
  // Each run adds at its beginning and takes away after its end, so that a long list is counted in one pass.
  const change = new Map<number, number>();
  const add = (release: number, n: number) => change.set(release, (change.get(release) ?? 0) + n);
  for (const { found } of names)
    for (const [first, last] of found ?? []) {
      add(first, 1);
      add(last + 1, -1);
    }
  const at = [...change].sort((a, b) => a[0] - b[0]);
  let [n, i] = [0, 0];
  return releases.map((release) => {
    for (; (at[i]?.[0] ?? Infinity) <= release; i++) n += at[i]?.[1] ?? 0;
    return n;
  });
}

/** The way on from a name's last release to the release asked, where the gene is found under another name: from the
 *  edge of a release's column (`x.5`) to the release asked. */
export interface Since {
  from: number;
  to: number;
}

/** `found`: the releases at which the name was its gene's (./bearers.ts), so that the way begins where that gene lost it,
 *  and not at the end of another's. Null where the name itself was found at the release asked, where no gene is reached, and where nothing says from
 *  where: a name that no release has (a synonym) begins where it was read. */
export function sinceOf(found: readonly Run[] | null, answer: Answered | null, to: number): Since | null {
  if (!answer || answer.best.length === 0) return null;
  const runs = found ?? [];
  if (runs.some(([first, last]) => first <= to && to <= last)) return null;
  const before = runs.filter(([, last]) => last < to).at(-1);
  if (before) return { from: before[1] + 0.5, to };
  const [after] = runs;
  if (after) return { from: after[0] - 0.5, to };
  const { at } = answer;
  if (!at || (at.first <= to && to <= at.last)) return null;
  return { from: at.last < to ? at.last : at.first, to };
}

/** The releases of a name in words, for a reader who does not see them drawn: its gene's, and another's (`others`). */
export function runsWords(found: readonly Run[] | null, span: Span, others: readonly Run[] = []): string {
  if (!others.length) return ownRunsWords(found, span);
  return [found?.length ? ownRunsWords(found, span) : "", `another gene’s ${ownRunsWords(others, span)}`]
    .filter(Boolean)
    .join("; ");
}

function ownRunsWords(found: readonly Run[] | null, { first, last }: Span): string {
  if (found === null) return "not dated";
  if (!found.length) return "in no release";
  if (found.length === 1 && found[0] && found[0][0] <= first && found[0][1] >= last) return "in every release";
  return `in ${found.map(([a, b]) => (a === b ? String(a) : `${String(a)} to ${String(b)}`)).join(", ")}`;
}

/** The plate's claim: at most fourteen words, no full stop. `there`: when the ways end that lead on ("today", "at 100"),
 *  where one does; `others`: some of the names were another gene's for a while, which is drawn hollow. */
export function plateClaim({ one }: Noun, there: string | null, others = false): string {
  if (!others) return `Green while a release has the ${one}${there === null ? "" : `, blue on to its gene ${there}`}`;
  const on = there === null ? "" : `, blue on to ${there.replace(/^at /, "")}`;
  return `Green while its gene has the ${one}, hollow while another’s${on}`;
}

/** The genes that are named one by one in a sentence. */
const NAMED = 3;

/** Of a name that was another gene's at some releases of its bar, in a sentence: whose, and when; empty where every
 *  release is its gene's. */
export function elsewhereWords(whose: readonly OfAnother[], id: string): string {
  const said = whose.slice(0, NAMED).map(({ called, runs }, i) => {
    const when = joined(runs.map(([a, b]) => (a === b ? String(a) : `${String(a)} to ${String(b)}`)));
    const at = runs.length === 1 && runs[0]?.[0] === runs[0]?.[1] ? "release" : "releases";
    return `${i ? "at" : `At ${at}`} ${when} ${i ? "for" : `${visibleCharacters(id)} meant`} ${called}`;
  });
  const more = whose.length - said.length;
  if (more) said.push(`at others for ${more === 1 ? "one more gene" : `${groupedInteger(more)} more genes`}`);
  return said.length ? `${said.join("; ")}.` : "";
}

/** The line of the sum in words: where the most names are found together, and how many at the last release. */
export function sumWords(sum: readonly number[], releases: readonly number[], of: number, noun: Noun): string {
  const most = Math.max(0, ...sum);
  if (!most) return `No release has any of the ${groupedInteger(of)} ${of === 1 ? noun.one : noun.many}.`;
  const there = releaseRanges(releases.filter((_, i) => sum[i] === most));
  const together = `${groupedInteger(most)} of ${groupedInteger(of)} ${of === 1 ? noun.one : noun.many}`;
  return `Most are found at ${/^\d+$/.test(there) ? "release" : "releases"} ${there}: ${together}. At release ${String(releases.at(-1) ?? 0)}: ${groupedInteger(sum.at(-1) ?? 0)}.`;
}

/** The height of a long list's silhouette, which has no line of its own to read it from: how many of its names the
 *  release with the most has, and how many the last; one reading where the last has the most. */
export function heightsOf(sum: readonly number[], releases: readonly number[], of: number): string[] {
  const most = Math.max(0, ...sum);
  if (!most) return [];
  const last = sum.at(-1) ?? 0;
  const full = most === of ? `all ${groupedInteger(of)}` : `${groupedInteger(most)} of ${groupedInteger(of)}`;
  if (last === most) return [`${full} at ${String(releases.at(-1) ?? 0)}`];
  return [
    `${full} at ${String(releases[sum.indexOf(most)] ?? 0)}`,
    `${groupedInteger(last)} at ${String(releases.at(-1) ?? 0)}`,
  ];
}
