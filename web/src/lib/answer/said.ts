// A sentence of an answer as pieces, so that a page can link a gene and set a symbol apart, and a copy or a file can
// have it as plain text; and how names are listed in one.

/** A piece of a sentence: plain words, the identifier as it was typed, a gene ID, or a gene's symbol. */
export type Word = string | { asked: string } | { id: string } | { symbol: string };
export type Said = readonly Word[];

/** A sentence as plain text. */
export function textOf(said: Said): string {
  return said
    .map((word) =>
      typeof word === "string" ? word : "asked" in word ? word.asked : "id" in word ? word.id : word.symbol,
    )
    .join("");
}

/** An identifier as typed with every character that shows nothing made visible: a mark of direction, a zero-width
 *  space or a byte-order mark as its code point, `⟨U+202E⟩`. */
export function visibleCharacters(text: string): string {
  return Array.from(text)
    .map((ch) =>
      /[\p{Cf}\p{Cc}]/u.test(ch) ? `⟨U+${(ch.codePointAt(0) ?? 0).toString(16).toUpperCase().padStart(4, "0")}⟩` : ch,
    )
    .join("");
}

/** Words joined as a list is said ("a", "a and b", "a, b and c"). */
export function joined(words: readonly string[], last = "and"): string {
  return words.length > 1
    ? `${words.slice(0, -1).join(", ")} ${last} ${words[words.length - 1] ?? ""}`
    : (words[0] ?? "");
}

/** The same of pieces of sentences. */
export function saidJoined(items: readonly Said[], last = " and "): Said {
  return items.flatMap((item, i) => (i === 0 ? [...item] : [i === items.length - 1 ? last : ", ", ...item]));
}

export const unique = (items: readonly string[]) => [...new Set(items)];
