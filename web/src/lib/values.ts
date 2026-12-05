// The values of an answer shown by their type: yes or no for a truth value, a dash for a value that is absent (its
// meaning on focus), numbers as the api wrote them, a candidate's share of the transcripts as IDTrack writes it, a
// range of releases as its two ends. No spelling of the language that made them.
import type { Candidate, ConversionResult } from "../api/types";

export interface Shown {
  text: string;
  /** What the value means where the text alone does not say it (on focus and hover). */
  title?: string;
}

/** A dash for an absent value. */
export const ABSENT = "—";

export function yesNo(value: boolean): string {
  return value ? "yes" : "no";
}

/** A range of releases as IDTrack's `ReleaseRange` gives it: one release ("60"), or its two ends ("74–75"). */
export interface ReleaseRange {
  first: number;
  last: number;
}

/** A range of releases in words: "60" for a range of one release, "74–75" otherwise. */
export function rangeText(range: ReleaseRange): string {
  return range.first === range.last ? String(range.first) : `${String(range.first)}–${String(range.last)}`;
}

/** The release of `read_at` a walk starts from: the release at which the best path enters the graph (its first step's
 *  own release: a range is read at every release of it that holds the identifier, and each path enters at one of
 *  them); where the path does not say it (no path asked), of the releases the identifier was read at, the one nearest
 *  the target release (the one release read, for a range of one release); null where it was read at none. */
export function readRelease(
  result: Pick<ConversionResult, "read_at" | "to_release" | "candidates" | "path">,
): number | null {
  const range = result.read_at;
  if (!range) return null;
  const best = result.candidates.find((c) => c.best);
  const first = best?.path[0] === undefined ? undefined : result.path?.steps[best.path[0]];
  const entered = first?.kind === "entry" ? first.release : null;
  if (entered !== null && entered >= range.first && entered <= range.last) return entered;
  return Math.min(Math.max(result.to_release, range.first), range.last);
}

/** A candidate's share of the transcripts, as IDTrack gives it (`content`, `[7, 8]`): "7 of 8". */
export function contentText(content: Candidate["content"]): string {
  return content ? `${String(content[0])} of ${String(content[1])}` : ABSENT;
}

/**
 * A field's value of a candidate. `meaning` is the field's text from the api, said on focus where the value is
 * absent; the share of the transcripts (`content`) is written as IDTrack's two counts.
 */
export function candidateValue(field: string, candidate: Candidate, meaning: string | null = null): Shown {
  const value: unknown = (candidate as unknown as Record<string, unknown>)[field];
  if (value === null || value === undefined)
    return meaning ? { text: ABSENT, title: `Not given. ${prose(meaning)}` } : { text: ABSENT };
  if (field === "content") return { text: contentText(candidate.content) };
  if (typeof value === "boolean") return { text: yesNo(value) };
  if (typeof value === "number") return { text: String(value) };
  if (Array.isArray(value)) return { text: value.length ? value.map(String).join(", ") : ABSENT };
  return { text: typeof value === "string" ? value : JSON.stringify(value) };
}

/** A text of idtrack or the api for reading: code spans kept as they are, the absent value written as "none" and the
 *  booleans as "yes" and "no" (the api's texts write JSON's `null`, `true`, `false`; idtrack's own Python's). */
export function prose(text: string): string {
  return text
    .replace(/`(None|null)`/g, "none")
    .replace(/`(True|true)`/g, "yes")
    .replace(/`(False|false)`/g, "no");
}
