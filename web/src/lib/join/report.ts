// The report of a join (IDTrack's `JoinReport`) as its page reads it beside the pairs (lib/join/pairs.ts): where each
// list was read, what each way of joining does with each list, by rows or as shares of the counts, and the names of the
// files.
import type { JoinCount, JoinRequest, JoinSummary } from "../../api/types";
import { rangeArgument } from "../list/date";
import { spaced, titleOf, type Vocabulary } from "../vocabulary";
import { listReading } from "./dates";
import type { Side } from "./pairs";
import { WAY_WORDS } from "./words";

/** The request that gives this join again: each list at the release or range it was read at, whatever it was asked with. */
export function readRequest(asked: JoinRequest, summary: JoinSummary): JoinRequest {
  const at = (side: Side) => {
    const { range } = listReading(summary, side);
    return range ? rangeArgument(range) : null;
  };
  return { ...asked, from_release_a: at("a"), from_release_b: at("b"), to_release: summary.to_release };
}

/** What a way of joining does with a list: the rows it joins to a row of their gene, to rows of another gene alone, and
 *  to none; and the same as counts, where the list has them. */
export interface WayCounts {
  kept: number;
  another: number;
  lost: number;
}
export interface WaySide {
  rows: WayCounts;
  counts: WayCounts | null;
}
export interface WayLine {
  code: string;
  /** What the site calls it, and IDTrack's own title. */
  words: string;
  title: string;
  sides: Record<Side, WaySide>;
}

const waySide = (outcomes: Record<string, JoinCount>): WaySide => {
  const [kept, another, lost] = ["kept", "another_gene", "lost"].map((o) => outcomes[o]);
  const counted = kept?.counts !== undefined && kept.counts !== null;
  return {
    rows: { kept: kept?.features ?? 0, another: another?.features ?? 0, lost: lost?.features ?? 0 },
    counts: counted ? { kept: kept.counts ?? 0, another: another?.counts ?? 0, lost: lost?.counts ?? 0 } : null,
  };
};

export const totalOf = ({ kept, another, lost }: WayCounts): number => kept + another + lost;

/** The ways of joining that these two lists allow, in IDTrack's order. By gene ID and then by name is a way of its own
 *  only where both are: with one of them alone it is that one again. */
export function wayLines(summary: JoinSummary, vocabulary: Vocabulary): WayLine[] {
  const applies = (code: string) => Boolean(summary.methods[code]?.["a"]);
  return Object.entries(summary.methods).flatMap(([code, { a, b }]) => {
    if (!a || !b) return [];
    if (code === "by_id_then_symbol" && !(applies("by_id") && applies("by_symbol"))) return [];
    const title = titleOf(vocabulary, "joinMethods", code);
    return [{ code, words: WAY_WORDS[code] ?? title, title, sides: { a: waySide(a), b: waySide(b) } }];
  });
}

/** IDTrack's own title of a class of the report. */
export const classTitle = (vocabulary: Vocabulary, code: string): string =>
  vocabulary.reportClasses.get("join")?.get(code)?.title ?? spaced(code);
