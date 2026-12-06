// What a reader should weigh before trusting an answer, as IDTrack states it on every result (`notes`: each note a
// code of the vocabulary's `notes`, its tone, IDTrack's sentence made from the result's own values, and the genes and
// releases it is about). The page computes none of its own: it reads the notes into marks it can draw
// (`components/Evidence.tsx`, and the verdict's lines), one mark per code in IDTrack's order, each with its title and
// meaning from the vocabulary and the limitations of IDTrack's documentation the code falls under (the vocabulary's
// addresses; the lead sentence and the section at the documentation commit the page's text is generated from,
// `src/generated/limitations.json`).
//
// A note of tone "warning" changes how far an answer can be trusted; one of tone "fact" says what happened.
import type { ConversionResult, Note } from "../api/types";
import { convertHref, plainConversion } from "./convertParameters";
import limitations from "../generated/limitations.json";
import { readRelease } from "./values";
import { meaningOf, NO_VOCABULARY, titleOf, type Vocabulary } from "./vocabulary";

/** A note's tone, as IDTrack gives it (`note_tones` of the vocabulary). */
export type EvidenceTone = "warning" | "fact";

export interface Limitation {
  title: string;
  lead: string;
  /** The section of idtrack's documentation at the commit the page's text is generated from. */
  href: string;
}

export interface EvidenceMark {
  /** The note's code (`notes[].code`). */
  kind: string;
  tone: EvidenceTone;
  /** The code's title in the vocabulary (the code spaced where the vocabulary lacks it). */
  label: string;
  /** IDTrack's sentence of each note of the code, in the result's order (a code may stand for several notes: one per
   *  gene of a tie). */
  texts: string[];
  /** The genes and the releases the code's notes are about (ascending, each once). */
  genes: string[];
  releases: number[];
  /** IDTrack's meaning of the code (`/vocabulary`, `notes`). */
  meaning: string | null;
  /** Where the mark is read from, as the api names it. */
  code: string;
  limitation: Limitation | null;
  /** A release at which to read the identifier again: where every release the note names is one at which the string
   *  reads otherwise (an other reading's `releases`), the first of them. */
  readAt?: number;
}

/** The sections of idtrack's limitations by the anchor of their title (`scripts/limitations.ts`). */
const SECTIONS = new Map(limitations.sections.map((s) => [s.anchor, s]));
const PAGE = limitations.source.replace(/#.*$/, "");

/** The anchors of the limitations the pages name themselves (an identifier not found: "Databases the graph does not
 *  hold"; a list read without a release: "Without a release, a string is what it means today"), the first that the
 *  generated file holds. A unit test fails when no anchor is a section of the file. */
export const LIMITATION_OF = {
  not_held: ["databases-the-graph-does-not-hold"],
  other_release: ["without-a-release-a-string-is-what-it-means-today"],
} as const satisfies Record<string, readonly string[]>;

/** The first section of the anchors (or addresses: their part after `#`) that the generated file holds. */
export function limitationAt(anchors: string | readonly string[]): Limitation | null {
  for (const address of typeof anchors === "string" ? [anchors] : anchors) {
    const section = SECTIONS.get(address.replace(/^[^#]*#/, ""));
    if (section) return { title: section.title, lead: section.lead, href: `${PAGE}#${section.anchor}` };
  }
  return null;
}

/** The release at which to read the identifier again for a note: where every release the note names is one at which
 *  the string reads otherwise (`other_readings[].releases`), the first of them; none otherwise. */
function readAtOf(notes: readonly Note[], result: ConversionResult): number | null {
  const other = new Set(result.other_readings.flatMap((r) => r.releases));
  const releases = [...new Set(notes.flatMap((n) => n.releases))].sort((a, b) => a - b);
  const read = readRelease(result);
  if (!releases.length || !releases.every((r) => other.has(r))) return null;
  return releases.find((r) => r !== read) ?? null;
}

/** Every mark of the result, one per note code, in IDTrack's order of the notes. */
export function evidenceOf(result: ConversionResult, vocabulary: Vocabulary = NO_VOCABULARY): EvidenceMark[] {
  const byCode = new Map<string, Note[]>();
  for (const note of result.notes) byCode.set(note.code, [...(byCode.get(note.code) ?? []), note]);
  return [...byCode.entries()].map(([code, notes]) => {
    const readAt = readAtOf(notes, result);
    return {
      kind: code,
      tone: notes.some((n) => n.tone === "warning") ? "warning" : "fact",
      label: titleOf(vocabulary, "notes", code),
      texts: notes.map((n) => n.text),
      genes: [...new Set(notes.flatMap((n) => n.genes))].sort(),
      releases: [...new Set(notes.flatMap((n) => n.releases))].sort((a, b) => a - b),
      meaning: meaningOf(vocabulary, "notes", code),
      code: `notes[].code = ${code}`,
      limitation: limitationAt(vocabulary.noteFacts.get(code)?.limitations ?? []),
      ...(readAt !== null ? { readAt } : {}),
    };
  });
}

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

/** The number of warnings: an answer without any is shown as plainly converted. */
export function warningCount(marks: readonly EvidenceMark[]): number {
  return marks.filter((m) => m.tone === "warning").length;
}

/** The address of the identifier read at another release (the release asked and the database asked kept). */
export function readAtHrefOf(
  organism: string,
  result: ConversionResult,
  requestedDatabase: string | null,
): (release: number) => string {
  return (release) =>
    convertHref(organism, {
      ...plainConversion(result.query_id),
      fromRelease: String(release),
      toRelease: result.to_release,
      finalDatabase: requestedDatabase,
    });
}
