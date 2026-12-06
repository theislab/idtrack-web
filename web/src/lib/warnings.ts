// An answer's warnings by kind, where a page lists them in little room (the Method act, a batch's row and the strip's
// note): IDTrack writes a note for each gene a tie names, and a reader is told each kind once, with its count. A module
// of its own, without the evidence's generated tables: the end-to-end tests import the play, which reads it.
import type { Note } from "../api/types";

/** A kind of warning of an answer: its code and how many of the answer's notes carry it. */
export interface WarningKind {
  code: string;
  count: number;
}

/** An answer's warnings by kind: each code of tone "warning" once, in IDTrack's order, with how many notes carry it.
 *  IDTrack writes a note for each gene a tie names; where a page lists warnings in little room (the Method act, a
 *  batch's row and the strip's note) each kind is said once, with its count (`timesOf`). */
export function warningKinds(notes: readonly Note[]): WarningKind[] {
  const counts = new Map<string, number>();
  for (const n of notes) if (n.tone === "warning") counts.set(n.code, (counts.get(n.code) ?? 0) + 1);
  return [...counts].map(([code, count]) => ({ code, count }));
}

/** A count after a title where it is more than one (" × 9"), as the Decision counts the kinds of row. */
export function timesOf(count: number): string {
  return count > 1 ? ` × ${String(count)}` : "";
}
