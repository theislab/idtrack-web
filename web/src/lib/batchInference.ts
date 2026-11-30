// The release a list comes from, as IDTrack's source inference reads it (`POST …/source-inference`, mode `release`):
// every release with the number of the list's distinct identifiers found there, the best release (where most are
// found), the band of releases the list cannot tell apart from the best (IDTrack's one-sided sign test) and the margin
// (the best count minus the best count outside the band). Read from the api's answer alone.
import { createContext, use } from "react";
import type { BatchRequest, ConversionResult, SourceInferenceResponse } from "../api/types";
import type { BatchSource, InferredRelease } from "./batchExport";

export interface ReleaseInference {
  /** The best release first, then the rest of the band, as IDTrack orders it. */
  band: number[];
  margin: number | null;
  /** The count of distinct identifiers found at each release. */
  counts: Map<number, number>;
  /** The distinct identifiers IDTrack counts at some release (`inference.identifiers`), and the distinct strings it
   *  counts at none (`inference.not_found`: not in the graph, only a synonym, or refused as identifiers), with those
   *  strings as sent (`not_counted`). */
  identifiers: number;
  notFound: number;
  notCounted: string[];
}

/** An origin of mode `release` is a release: a whole number. */
const releaseOf = (origin: unknown): number | null =>
  typeof origin === "number" && Number.isInteger(origin) ? origin : null;

/** The inference of the api's answer, or null where its origins are not releases (another mode). */
export function readInference(answer: SourceInferenceResponse): ReleaseInference | null {
  const inference = answer.inference;
  if (inference.mode !== "release") return null;
  const band = inference.band.map(releaseOf);
  if (band.some((r) => r === null) || !band.length) return null;
  const counts = new Map<number, number>();
  for (const [origin, count] of inference.counts) {
    const release = releaseOf(origin);
    if (release === null) return null;
    counts.set(release, count);
  }
  return {
    band: band as number[],
    margin: inference.margin,
    counts,
    identifiers: inference.identifiers,
    notFound: inference.not_found,
    notCounted: answer.not_counted ?? [],
  };
}

/** How many strings shown by name where the inference names those it counts at no release. */
const NAMED_NOT_COUNTED = 3;

/** The strings the inference counts at no release, in the api's meaning (never "not found", which is a status of a
 *  conversion: a synonym is converted, yet counts at no release), with the first few named:
 *  "2 of the list's 4 distinct strings count at no release (not in the graph, or only a synonym): p53, zzzz_nothing."
 *  Empty where every string counts. */
export function notCountedWords(inference: ReleaseInference): string {
  const k = inference.notFound;
  if (!k) return "";
  const all = inference.identifiers + k;
  const named = inference.notCounted.slice(0, NAMED_NOT_COUNTED);
  const rest = inference.notCounted.length - named.length;
  const names = named.length ? `: ${named.join(", ")}${rest > 0 ? ` and ${String(rest)} more` : ""}` : "";
  return `${k.toLocaleString("en-US")} of the list's ${all.toLocaleString("en-US")} distinct strings ${k === 1 ? "counts" : "count"} at no release (not in the graph, or only a synonym)${names}.`;
}

/** What the inference allows, by IDTrack's documentation of it ("Where a list comes from") and the api's texts: the
 *  margin decides. A number (some release that finds the list lies outside the band) dates the list, and its best
 *  release is the reading to send as `from_release`; null (no release lies outside the band) is a list that does not
 *  date itself, sent with no `from_release`, each identifier read at its own release. */
export type InferenceVerdict = "dated" | "undated";
export function verdictOf(inference: ReleaseInference): InferenceVerdict {
  return inference.margin === null ? "undated" : "dated";
}

/** The band as runs of consecutive releases in words ("64–68", "48–54, 76"). */
export function bandWords(band: readonly number[]): string {
  const sorted = [...band].sort((a, b) => a - b);
  const runs: [number, number][] = [];
  for (const r of sorted) {
    const last = runs[runs.length - 1];
    if (last && r === last[1] + 1) last[1] = r;
    else runs.push([r, r]);
  }
  return runs.map(([a, b]) => (a === b ? String(a) : `${String(a)}–${String(b)}`)).join(", ");
}

/** The releases that find the most of the list (every release at the best count), in order. A release is singled out
 *  only where it is the one release at that count. */
export function maximaOf(inference: ReleaseInference): number[] {
  const most = Math.max(0, ...inference.counts.values());
  return [...inference.counts.entries()]
    .filter(([, n]) => n === most)
    .map(([release]) => release)
    .sort((a, b) => a - b);
}

/** Whether every release of the graph finds the same number of the list (`releases`: the graph's releases): then no
 *  release is any better than another, and the list does not date itself. */
export function everyReleaseEqual(inference: ReleaseInference, releases: readonly number[]): boolean {
  const first = inference.counts.get(releases[0] ?? -1);
  return first !== undefined && releases.every((r) => inference.counts.get(r) === first);
}

/** The release to read the list at, where the margin dates it: the one release that finds the most, or, where several
 *  tie, the first of them (`tied`: offered, never filled in by itself). Null where the list does not date itself. */
export function readingOf(inference: ReleaseInference): { release: number; tied: boolean } | null {
  if (verdictOf(inference) === "undated") return null;
  const maxima = maximaOf(inference);
  const first = maxima[0];
  if (first === undefined) return null;
  return { release: first, tied: maxima.length > 1 };
}

/** The assemblies a run of releases lies on, in words ("GRCh38", "NCBI36 to GRCh38"), from the graph's assemblies and
 *  the releases each serves. */
export function assembliesOver(
  releases: readonly number[],
  assemblies: readonly { name?: string | null; assembly: number | string; serves: readonly number[] }[],
): string {
  const within = new Set(releases);
  const names = assemblies
    .filter((a) => a.serves.some((r) => within.has(r)))
    .sort((a, b) => Math.min(...a.serves) - Math.min(...b.serves))
    .map((a) => a.name ?? String(a.assembly));
  if (names.length <= 1) return names[0] ?? "";
  return `${names[0] ?? ""} to ${names[names.length - 1] ?? ""}`;
}

/** The release a list's answer was read at, where it is the one IDTrack's source inference gave the list (null where
 *  the release was given otherwise, or none): the rows say "from the list", not "as given". */
export const ListReleaseContext = createContext<InferredRelease | null>(null);

/** The inference that gave `release` to the answer in view, where it did. */
export function useListRelease(release: number | null): InferredRelease | null {
  const inferred = use(ListReleaseContext);
  return inferred !== null && release !== null && inferred.release === release ? inferred : null;
}

/** How a list read at its inferred release came to it, in words, for a sentence: "inferred from the list by IDTrack's
 *  source inference; releases 64–67 cannot be told apart". */
export function fromListWords(inferred: InferredRelease): string {
  return `inferred from the list by IDTrack's source inference${inferred.band.length > 1 ? `; releases ${bandWords(inferred.band)} cannot be told apart` : ""}`;
}

/** The release the list is read at, with what the inference said of it (the exports record it). */
export function inferredOf(inference: ReleaseInference, release: number, requestId: string | null): InferredRelease {
  return {
    release,
    band: inference.band,
    margin: inference.margin,
    identifiers: inference.identifiers,
    not_found: inference.notFound,
    request_id: requestId,
  };
}

/** A list of at least this many distinct identifiers converted without a release is also asked where it comes from. */
const DATED_FROM = 10;

/** What the line can do: read the list at the release its inference gives, or each identifier at its own again; and
 *  the answers before the list was read at an inferred release (to say what changed). */
export interface ListLineActions {
  onReadAt: (inferred: InferredRelease) => void;
  onReadEach: () => void;
  before: readonly ConversionResult[] | null;
}

export type ListLineMode = "trace" | "elsewhere" | "inference" | null;

/** Which line the answer holds (decided from the answer alone, so its place is held from the first frame). */
export function listLineMode(
  request: Required<BatchRequest>,
  results: readonly ConversionResult[],
  source: BatchSource | null,
): ListLineMode {
  if (request.from_release !== null && source?.inferred?.release === request.from_release) return "trace";
  const notFound = results.filter((r) => r.status === "not_found").length;
  if (results.length && notFound * 2 >= results.length) return "elsewhere";
  if (request.from_release === null && new Set(request.identifiers).size >= DATED_FROM) return "inference";
  return null;
}
