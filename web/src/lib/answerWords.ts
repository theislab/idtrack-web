// Facts of one answer that its verdict and its Reading tab state in words: Ensembl's events on the best answer's path,
// and an identifier as typed with what a Unicode normalisation removed made visible (components/ResultAnswer.tsx,
// components/ResultReading.tsx).
import type { PathModel } from "./pathModel";
import { rangeText } from "./values";
import { titleOf, type Vocabulary } from "./vocabulary";

/** The reasons of a history step that are Ensembl's events of a gene's life (a new version is none: the gene stays). */
const EVENTS = new Set(["split", "merge", "split_and_merge", "replaced"]);

/** The events of Ensembl's history on the path of the first best answer, by reason in the order of their first release,
 *  each with its title in the vocabulary and the releases it joins in Ensembl's direction (earlier to later), from the
 *  path's own steps. */
export function pathEvents(
  model: PathModel,
  vocabulary: Vocabulary,
): { reason: string; words: string; releases: string[] }[] {
  const best = model.candidates.find((c) => c.best);
  if (!best) return [];
  const byReason = new Map<string, { first: number; releases: string[] }>();
  for (const index of best.steps) {
    const step = model.steps[index];
    if (step?.api.kind !== "history" || !EVENTS.has(step.api.reason)) continue;
    const old = step.api.old_release;
    const next = step.api.new_release;
    if (old === null || next === null) continue;
    const entry = byReason.get(step.api.reason) ?? { first: old, releases: [] };
    const text = `${old} → ${next}`;
    if (!entry.releases.includes(text)) entry.releases.push(text);
    entry.first = Math.min(entry.first, old);
    byReason.set(step.api.reason, entry);
  }
  return [...byReason]
    .sort((a, b) => a[1].first - b[1].first)
    .map(([reason, entry]) => ({
      reason,
      words: titleOf(vocabulary, "stepReasons", reason),
      releases: [...entry.releases].sort((a, b) => Number.parseInt(a, 10) - Number.parseInt(b, 10)),
    }));
}

/** Words joined as a list is said ("a", "a and b", "a, b and c"). */
export function joined(words: readonly string[]): string {
  return words.length > 2
    ? `${words.slice(0, -1).join(", ")} and ${words[words.length - 1] ?? ""}`
    : words.join(" and ");
}

/** Ensembl's events on the best path counted as the verdict counts them (each release pair once) and their kinds by
 *  their titles ("split and merge"); null where it holds none. The Record says the same count. */
export function eventCount(model: PathModel, vocabulary: Vocabulary): { count: number; kinds: string } | null {
  const events = pathEvents(model, vocabulary);
  if (!events.length) return null;
  return { count: events.reduce((n, e) => n + e.releases.length, 0), kinds: joined(events.map((e) => e.words)) };
}

/** The events counted in words: "Ensembl's split" (one), "3 of Ensembl's events: split and merge" (several). */
export function eventsPhrase(counted: { count: number; kinds: string }): string {
  return counted.count === 1
    ? `Ensembl's ${counted.kinds}`
    : `${String(counted.count)} of Ensembl's events: ${counted.kinds}`;
}

/** The verdict's thread in miniature in one sentence for a screen reader: the releases it runs between, the events of
 *  Ensembl's history on the best path with the releases each joins, its changes of assembly, and the answer. */
export function threadSentence(model: PathModel, vocabulary: Vocabulary): string {
  const r = model.result;
  const events = pathEvents(model, vocabulary).map((e) => `${e.words} at ${e.releases.join(" and ")}`);
  const best = model.candidates.find((c) => c.best);
  const handoffs = (best?.steps ?? [])
    .map((i) => model.steps[i])
    .filter((step) => step?.handoff && step.api.kind === "history")
    .map((step) => `${String(step?.api.old_release)} → ${String(step?.api.new_release)}`);
  const parts = [
    events.length ? `Ensembl's ${events.join(", ")}` : null,
    handoffs.length
      ? `${handoffs.length === 1 ? "a change of assembly" : "changes of assembly"} at ${[...new Set(handoffs)].join(" and ")}`
      : null,
  ].filter((p): p is string => p !== null);
  const answer = best?.api.target;
  const from = r.read_at ? ` from release ${rangeText(r.read_at)}` : "";
  return `The answer's path in miniature${from} to ${String(r.to_release)}${parts.length ? `: ${parts.join("; ")}` : ""}${
    answer ? `, to ${answer}` : ""
  }.`;
}

/** An identifier as typed with every character a Unicode normalisation removes or changes made visible: a format or
 *  control character (a mark of direction, a zero-width space, a byte-order mark) as its code point, `⟨U+202E⟩`. */
export function visibleCharacters(text: string): string {
  return Array.from(text)
    .map((ch) =>
      /[\p{Cf}\p{Cc}]/u.test(ch) ? `⟨U+${(ch.codePointAt(0) ?? 0).toString(16).toUpperCase().padStart(4, "0")}⟩` : ch,
    )
    .join("");
}

/** The database of an answer as its verdict names it over the answer: an Ensembl gene id shows its version by its
 *  shape, so the label says "Ensembl gene" alone; every other database by its words (lib/databases.ts). */
export function answerDatabaseLabel(raw: string, label: (raw: string) => string): string {
  return raw === "ensembl_gene" ? "Ensembl gene" : label(raw);
}

/** The verdict's count of warnings, in digits as every count of the answer, by the tone's title: "1 warning",
 *  "2 warnings". */
export function warningsWords(n: number, vocabulary: Vocabulary): string {
  const title = titleOf(vocabulary, "noteTones", "warning");
  return `${String(n)} ${title}${n === 1 ? "" : "s"}`;
}

/** The glyph of a status: filled where it converted, half where it is a tie of genes, open where nothing (or no id in
 *  the database asked) answers; a cross for an error. A shape and the status's word, never colour alone. */
export function statusGlyph(status: string, oneGene: boolean): "filled" | "half" | "open" | "cross" {
  if (status === "converted" || (status === "tie" && oneGene)) return "filled";
  if (status === "tie") return "half";
  if (status === "error") return "cross";
  return "open";
}
