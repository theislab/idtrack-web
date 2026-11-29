// Facts of one answer that its verdict and its Reading tab state in words: Ensembl's events on the best answer's path,
// and an identifier as typed with what a Unicode normalisation removed made visible (components/ResultAnswer.tsx,
// components/ResultReading.tsx).
import type { PathModel } from "./pathModel";

/** Ensembl's events of a reason on the best path, in the page's words ("split" -> "splits"). */
const EVENT_WORDS: Record<string, [string, string]> = {
  split: ["split", "splits"],
  merge: ["merge", "merges"],
  split_and_merge: ["split and merge", "splits and merges"],
  replaced: ["replacement", "replacements"],
};

/** The events of Ensembl's history on the path of the first best answer, by reason in the order of their first release,
 *  each with the releases it joins in Ensembl's direction (earlier to later), from the path's own steps. */
export function pathEvents(model: PathModel): { reason: string; words: string; releases: string[] }[] {
  const best = model.candidates.find((c) => c.best);
  if (!best) return [];
  const byReason = new Map<string, { first: number; releases: string[] }>();
  for (const index of best.steps) {
    const step = model.steps[index];
    if (step?.api.kind !== "history" || !(step.api.reason in EVENT_WORDS)) continue;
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
    .map(([reason, entry]) => {
      const releases = [...entry.releases].sort((a, b) => Number.parseInt(a, 10) - Number.parseInt(b, 10));
      const [one, many] = EVENT_WORDS[reason] ?? [reason, reason];
      return { reason, words: releases.length === 1 ? one : many, releases };
    });
}

/** Ensembl's events on the best path counted as the verdict counts them (each release pair once) and their kinds in
 *  words ("splits, merges and replacements"); null where it holds none. The Record says the same count. */
export function eventCount(model: PathModel): { count: number; kinds: string } | null {
  const events = pathEvents(model);
  if (!events.length) return null;
  const count = events.reduce((n, e) => n + e.releases.length, 0);
  const reasons = new Set(events.map((e) => e.reason));
  const kinds = [
    reasons.has("split") || reasons.has("split_and_merge") ? (count === 1 ? "split" : "splits") : null,
    reasons.has("merge") || reasons.has("split_and_merge") ? (count === 1 ? "merge" : "merges") : null,
    reasons.has("replaced") ? (count === 1 ? "replacement" : "replacements") : null,
  ].filter((k): k is string => k !== null);
  const words =
    kinds.length > 2 ? `${kinds.slice(0, -1).join(", ")} and ${kinds[kinds.length - 1] ?? ""}` : kinds.join(" and ");
  return { count, kinds: `Ensembl's ${words}` };
}

/** The verdict's thread in miniature in one sentence for a screen reader: the releases it runs between, the events of
 *  Ensembl's history on the best path with the releases each joins, its changes of assembly, and the answer. */
export function threadSentence(model: PathModel): string {
  const r = model.result;
  const events = pathEvents(model).map((e) => `${e.words} at ${e.releases.join(" and ")}`);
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
  return `The answer's path in miniature, from release ${String(r.from_release ?? "")} to ${String(r.to_release)}${
    parts.length ? `: ${parts.join("; ")}` : ""
  }${answer ? `, to ${answer}` : ""}.`;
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

/** The verdict's count of cautions, in digits as every count of the answer: "1 caution", "2 cautions". */
export function cautionsWords(n: number): string {
  return `${String(n)} caution${n === 1 ? "" : "s"}`;
}

/** The glyph of a status: filled where it converted, half where it is a tie of genes, open where nothing (or no id in
 *  the database asked) answers; a cross for an error. A shape and the status's word, never colour alone. */
export function statusGlyph(status: string, oneGene: boolean): "filled" | "half" | "open" | "cross" {
  if (status === "converted" || (status === "tie" && oneGene)) return "filled";
  if (status === "tie") return "half";
  if (status === "error") return "cross";
  return "open";
}

/** The headline of an identifier that converts to nothing: no gene at the release asked, and what could have led
 *  there (the history, and the bridges where they are allowed). True for a walk back in time as for one forward. */
export function noConversionHeadline(release: number, bridges: boolean): string {
  return bridges
    ? `No gene at release ${String(release)}: neither Ensembl's history nor an allowed bridge leads there.`
    : `No gene at release ${String(release)}: Ensembl's history leads to none, and bridges are off.`;
}
