// The site's one search (components/v2/CommandPalette.tsx): how a place is found by what is typed, a word, a code or a
// question, and in which order. Every entry is known by its name, by the other words a reader uses for it (`also`), by
// where it stands (`of`) and by its text, each split into words once; a word typed is held by a word that is the same
// but for a plural, or that begins with it, never by a piece inside one ("api" finds the API, not "sapiens").
//
// One rule orders everything. The small words of a question are dropped; each other word weighs the more the fewer the
// entries that hold it, and counts whole in a name or in the other words, less in the text. What holds too little of
// what was typed is left out; where nothing holds all of it, what holds most of it stands. An entry named exactly so
// comes first. Of entries that answer alike, a page comes before a section or a word of the glossary, these before the
// API's endpoints, and what is looked up (a code, a column) last.
import type { Find } from "./docs/types";
import { commonName, organismName } from "./organismNames";

/** What the search orders: a place, or something to do. */
export interface Entry {
  name: string;
  kind: Find["kind"] | "organism" | "example" | "view" | "endpoint" | "recent" | "gene";
  of?: string | undefined;
  also?: string | undefined;
  text?: string | undefined;
}

/** An entry with its words split once: a keystroke splits none again. */
export interface Known<T extends Entry> {
  entry: T;
  /** Its name, then each of its other phrases. */
  phrases: Phrase[];
  name: readonly string[];
  also: readonly string[];
  of: readonly string[];
  text: readonly string[];
}

export interface Found<T extends Entry> {
  entry: T;
  /** Named exactly as typed, by its name or by another of its words. */
  exact: boolean;
  score: number;
}

/** The words of a text, in lower case: its runs of letters and figures. */
export const tokens = (text: string): string[] =>
  text
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);

/** A word without the ending of its plural: "releases" and "release", "matches" and "match", "assemblies" and "assembly"
 *  are one word to the search. */
function singular(word: string): string {
  if (word.length < 4 || /\d|(?:ss|us|is)$/.test(word)) return word;
  if (word.endsWith("ies")) return `${word.slice(0, -3)}y`;
  if (/(?:ch|sh|ss|x)es$/.test(word)) return word.slice(0, -2);
  return word.endsWith("s") ? word.slice(0, -1) : word;
}

/** The words a question is held together by: they say nothing of what is asked. */
const SMALL = new Set(
  (
    "a an and are as at be been between but by can could did do does doing done for from get gets getting got had has have how i " +
    "if in into is it its me mean means my need of on one or our should so that the their them then there these they this " +
    "those to us want was we were what when where which who why will with would you your"
  ).split(" "),
);

/** The words of what is typed that say what is asked, each once; all of them where none does ("how to"). */
export function typedWords(typed: string): string[] {
  const all = [...new Set(tokens(typed))];
  const saying = all.filter((word) => !SMALL.has(word));
  return [...new Set((saying.length ? saying : all).map(singular))];
}

/** A phrase as it is compared: word for word, and by the words that say something. */
interface Phrase {
  whole: string;
  said: string;
}
const phraseOf = (text: string): Phrase => ({ whole: tokens(text).join(" "), said: typedWords(text).join(" ") });

/** The entries with their words split: made once per set of entries. */
export function known<T extends Entry>(entries: readonly T[]): Known<T>[] {
  const split = (text = "") => tokens(text).map(singular);
  return entries.map((entry) => ({
    entry,
    phrases: [entry.name, ...(entry.also ? entry.also.split(",") : [])].map(phraseOf),
    name: split(entry.name),
    also: split(entry.also),
    of: split(entry.of),
    text: split(entry.text),
  }));
}

/** How far a word of `held` holds `word`: whole, as its beginning, or not. One letter is a word of its own ("R") or
 *  nothing, since it begins a word of almost every text. */
function holds(held: readonly string[], word: string): number {
  if (held.includes(word)) return 1;
  return word.length > 1 && held.some((h) => h.startsWith(word)) ? BEGUN : 0;
}
const BEGUN = 0.75;

/** What a word found counts, by where it stands. */
const IN = { name: 1, also: 0.95, text: 0.5, of: 0.4 } as const;

/** What it counts that an entry is named as typed: word for word, by the words that say something, by a phrase of two
 *  words or more that stands in the question, or that its name goes on from what is typed. */
const NAMED = { whole: 1.1, said: 0.8, within: 0.4, begun: 0.3 } as const;
/** One of an entry's other phrases counts this much less than its name. */
const OTHER = 0.05;

/** How a phrase of an entry names what is typed (each as `phraseOf` reads it). */
function namedAs(phrase: Phrase, typed: Phrase): keyof typeof NAMED | null {
  if (phrase.whole === typed.whole) return "whole";
  if (phrase.said === typed.said) return "said";
  if (phrase.said.includes(" ") && ` ${typed.said} `.includes(` ${phrase.said} `)) return "within";
  return phrase.said.startsWith(typed.said) ? "begun" : null;
}

/** What an entry is worth of itself, beside what it holds: too little to outweigh a word. */
const OF_KIND: Record<Entry["kind"], number> = {
  page: 0.2,
  term: 0.12,
  section: 0.1,
  organism: 0.1,
  view: 0.1,
  recent: 0.08,
  gene: 0.08,
  example: 0.04,
  endpoint: 0.02,
  code: -0.1,
  column: -0.1,
};

/** The least share of what is typed an entry holds to be shown, and the least of the best entry's own share. */
const LEAST = 0.4;
const LEAST_OF_BEST = 0.6;

/** The entries that answer what is typed, best first; those that answer alike in the order given. */
export function search<T extends Entry>(entries: readonly Known<T>[], typed: string): Found<T>[] {
  const words = typedWords(typed);
  if (!words.length) return [];
  const asked = phraseOf(typed);
  const held = entries.map((k) =>
    words.map((word) => {
      const [name, also, text, of] = [holds(k.name, word), holds(k.also, word), holds(k.text, word), holds(k.of, word)];
      return Math.max(name * IN.name, also * IN.also, text * IN.text, of * IN.of);
    }),
  );
  // A word that few entries hold says more of what is asked than one that many do.
  const weights = words.map((_, w) => {
    const holding = held.filter((h) => (h[w] ?? 0) > 0).length;
    return Math.log(1 + entries.length / Math.max(1, holding));
  });
  const whole = weights.reduce((sum, w) => sum + w, 0);
  const share = (of: (w: number) => number) => weights.reduce((sum, weight, w) => sum + weight * of(w), 0) / whole;
  const found = entries.flatMap((k, i) => {
    const h = held[i] ?? [];
    const holding = share((w) => ((h[w] ?? 0) > 0 ? 1 : 0));
    if (holding < LEAST) return [];
    const named = Math.max(
      ...k.phrases.map((phrase, at) => {
        const as = namedAs(phrase, asked);
        return as === null ? 0 : NAMED[as] - (at > 0 ? OTHER : 0);
      }),
    );
    const score = share((w) => h[w] ?? 0) + named + OF_KIND[k.entry.kind];
    return [{ entry: k.entry, exact: named > NAMED.within, score, holding, i }];
  });
  const most = Math.max(0, ...found.map((f) => f.holding));
  return found
    .filter((f) => f.holding >= most * LEAST_OF_BEST)
    .sort((a, b) => b.score - a.score || a.i - b.i)
    .map(({ entry, exact, score }) => ({ entry, exact, score }));
}

/** How long a sentence shown may be (characters): two lines of the search's list. */
const SENTENCE = 140;

/** `text` around the character `at`, cut at words, with "…" where it was cut. */
function cutAround(text: string, at: number): string {
  if (text.length <= SENTENCE) return text;
  let from = Math.max(0, Math.min(at - SENTENCE / 3, text.length - SENTENCE));
  if (from > 0) from = text.indexOf(" ", from) + 1;
  let to = from + SENTENCE;
  if (to < text.length) to = text.lastIndexOf(" ", to);
  return `${from > 0 ? "…" : ""}${text.slice(from, to)}${to < text.length ? "…" : ""}`;
}

/** The first sentence of `text` (a line of it is a sentence too) that holds most of what is typed, cut to its place. */
export function sentenceOf(text: string, typed: string): string {
  const words = typedWords(typed);
  let best = { held: 0, sentence: "" };
  for (const sentence of text.split(/\n|(?<=[.!?]) (?=\S)/)) {
    const own = tokens(sentence).map(singular);
    const held = words.reduce((sum, word) => sum + holds(own, word), 0);
    if (!best.sentence || held > best.held) best = { held, sentence };
  }
  const lower = best.sentence.toLowerCase();
  const places = words.map((w) => lower.search(new RegExp(`(?<![\\p{L}\\p{N}])${w}`, "u"))).filter((i) => i >= 0);
  return cutAround(best.sentence, places.length ? Math.min(...places) : 0);
}

/** Whether a text reads as an identifier rather than words: one token with a digit (ENSG00000141510, TP53, NM_000207,
 *  pdx1) or in capitals (INS). */
export function idShaped(text: string): boolean {
  const t = text.trim();
  if (!t || /\s/.test(t)) return false;
  return /\d/.test(t) || (/^[A-Z][A-Z0-9_.:-]+$/.test(t) && t.length >= 2);
}

/** The words that name an organism: its common name, its binomial, its production name and the api's aliases. */
export function organismWords(o: { organism: string; aliases?: readonly string[] }): string {
  return `${commonName(o.organism) ?? ""} ${organismName(o.organism)} ${o.organism} ${(o.aliases ?? []).join(" ")}`;
}

/** The organisms that what is typed names by a whole word of their names beside other words ("names mouse"); none
 *  where it names nothing else, since the organisms' own entries answer that. */
export function namedIn<T extends { organism: string; aliases?: readonly string[] }>(
  typed: string,
  organisms: readonly T[],
): T[] {
  const words = typedWords(typed);
  const names = new Map(organisms.map((o) => [o, new Set(typedWords(organismWords(o)))] as const));
  const named = organisms.filter((o) => words.some((w) => names.get(o)?.has(w)));
  const others = words.filter((w) => !named.some((o) => names.get(o)?.has(w)));
  return others.length && others.some((w) => !SMALL.has(w)) ? named : [];
}
