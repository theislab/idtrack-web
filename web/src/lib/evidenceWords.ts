// The words of an answer's evidence marks as the verdict and the Evidence tab write them: a title at a line's head,
// whether a code's meaning adds to IDTrack's sentences of the answer, the order the verdict gives the marks, and the
// Evidence tab's count (components/Evidence.tsx, components/ResultAnswer.tsx).
import type { EvidenceMark } from "./evidence";
import { titleOf, type Vocabulary } from "./vocabulary";

/** A title as the head of a line: its first letter in capitals (an identifier in backticks is left as written). */
export function sentenceCase(text: string): string {
  return text.startsWith("`") ? text : text.charAt(0).toUpperCase() + text.slice(1);
}

/** The words of a text that carry meaning (lower case, four letters or more). */
function wordsOf(text: string): Set<string> {
  return new Set((text.toLowerCase().match(/[a-z]{4,}/g) ?? []).filter(Boolean));
}

/** Whether the code's meaning adds to what IDTrack's sentences of the answer say: less than three in five of its words
 *  are the sentences' already (a sentence that is the meaning itself, where IDTrack had no values to name, adds it). */
export function meaningAdds(mark: EvidenceMark): boolean {
  if (!mark.meaning) return false;
  const general = wordsOf(mark.meaning);
  if (!general.size) return false;
  const own = wordsOf(mark.texts.join(" "));
  const shared = [...general].filter((w) => own.has(w)).length;
  return shared / general.size < 0.6;
}

/** The marks in the verdict's order: the warnings, then the facts, each in IDTrack's order. */
export function verdictOrder(marks: readonly EvidenceMark[]): EvidenceMark[] {
  return [...marks.filter((m) => m.tone === "warning"), ...marks.filter((m) => m.tone !== "warning")];
}

/** A tone's title, counted ("1 warning", "3 facts"). */
function toneWords(n: number, tone: string, vocabulary: Vocabulary): string {
  const title = titleOf(vocabulary, "noteTones", tone);
  return n === 1 ? title : `${title}s`;
}

/** The Evidence tab's count, saying what it counts: its warnings, then its facts ("1 warning · 3 facts", the first
 *  number the tab's number). */
export function evidenceCount(marks: readonly EvidenceMark[], vocabulary: Vocabulary): { n: number; words: string } {
  const warnings = marks.filter((m) => m.tone === "warning").length;
  const facts = marks.length - warnings;
  if (!warnings) return { n: facts, words: toneWords(facts, "fact", vocabulary) };
  if (!facts) return { n: warnings, words: toneWords(warnings, "warning", vocabulary) };
  return {
    n: warnings,
    words: `${toneWords(warnings, "warning", vocabulary)} · ${String(facts)} ${toneWords(facts, "fact", vocabulary)}`,
  };
}
