// The words of the documentation's runs of text and of the server's bounds, the same where the build writes them and
// where a page draws them.
import { groupedInteger } from "../numbers.ts";
import type { DocInline } from "./types.ts";

/** The words alone of a run of text, as a reader or a search reads them. */
export function wordsOf(content: readonly DocInline[]): string {
  return content
    .map((piece) => {
      if (typeof piece === "string") return piece;
      if (piece.kind === "code") return piece.text;
      if (piece.kind === "limit") return piece.recorded;
      return wordsOf(piece.content);
    })
    .join("");
}

/** The allowances of an address that a server switches off with a 0. */
const NONE_AT_ZERO = new Set(["rate_per_minute", "rate_search_seconds", "rate_concurrent_searches"]);

/** A bound's value in words, by what its name counts: bytes, seconds, else a number. */
export function limitWords(name: string, value: number): string {
  if (value === 0 && NONE_AT_ZERO.has(name)) return "no limit";
  const number = (n: number) => (Number.isInteger(n) ? groupedInteger(n) : n.toFixed(1));
  if (name.includes("bytes")) {
    const units = ["bytes", "KiB", "MiB", "GiB"];
    let n = value;
    let unit = 0;
    while (n >= 1024 && unit < units.length - 1) {
      n /= 1024;
      unit += 1;
    }
    return `${number(n)} ${units[unit] ?? ""}`;
  }
  if (name.endsWith("seconds")) return `${number(value)} ${value === 1 ? "second" : "seconds"}`;
  return number(value);
}
