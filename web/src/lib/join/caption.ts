// A join in words: what its plate shows for a reader who cannot see it, its claim, and the caption its picture is copied
// with.
import { plural } from "../numbers";
import { takeoverOf, type Banks } from "./bridge";
import { LIST, SIDES, type JoinPairs, type Meeting } from "./pairs";
import { byExact, resultWords } from "./words";

/** What the plate shows, one sentence a kind of pairs. Each pair says more of itself on its own line. */
export function joinSentences({ pairs, alone, exact }: JoinPairs): string[] {
  const of = (meeting: string) => pairs.filter((p) => p.meeting === meeting);
  const names = (list: readonly { a: { query: string }; b: { query: string } }[]) =>
    list
      .slice(0, 20)
      .map(({ a, b }) => `${a.query} with ${b.query}`)
      .join(", ") + (list.length > 20 ? ", and more" : "");
  const said: string[] = [];
  const [both, history, apart, unsettled] = [of("both"), of("history"), of("apart"), of("unsettled")];
  if (both.length) said.push(`${plural(both.length, "pair is", "pairs are")} found ${byExact(exact)}.`);
  if (history.length)
    said.push(
      `${plural(history.length, "pair is", "pairs are")} found ${exact === null ? "" : "only "}by history: ${names(history)}.`,
    );
  if (apart.length)
    said.push(
      `${plural(apart.length, "pair", "pairs")} of equal names ${apart.length === 1 ? "is" : "are"} two genes: ${names(apart)}.`,
    );
  if (unsettled.length)
    said.push(
      `${plural(unsettled.length, "pair is", "pairs are")} found ${byExact(exact)} alone, and nothing shows that ${unsettled.length === 1 ? "it is" : "each is"} one gene: ${names(unsettled)}.`,
    );
  for (const side of SIDES)
    if (alone[side].length)
      said.push(
        `${plural(alone[side].length, "identifier")} of ${LIST[side]} ${alone[side].length === 1 ? "has" : "have"} no partner.`,
      );
  return said;
}

/** The plate's claim, under it: at most fourteen words, no full stop. */
export function bridgeClaim({ pairs, exact }: JoinPairs, { releases }: Banks): string {
  const by = byExact(exact);
  const has = (meeting: Meeting) => pairs.some((p) => p.meeting === meeting);
  const history = pairs.filter((p) => p.meeting === "history");
  if (history.length && history.every((p) => p.copy))
    return "Blue where only the gene on the reference sequence pairs them";
  if (!has("history")) {
    if (has("both")) return `A join ${by} finds these genes too`;
    return has("apart") ? "Equal names, but two genes" : "Equal names that nothing shows to be one gene";
  }
  if (releases && pairs.some((p) => takeoverOf(p)))
    return `Grey while a join ${by} pairs them, blue once it no longer does`;
  return has("both")
    ? `Grey where a join ${by} pairs them, blue where only history does`
    : exact === null
      ? "Blue where their history leads to one gene"
      : "Only their history pairs these";
}

/** The caption of the picture. */
export function joinCaption(
  joined: JoinPairs,
  words: { organism: string; readings: string; to: number; idtrack: string | null },
): string {
  const { head, wrong } = resultWords(joined);
  return `${head}${wrong ? ` ${wrong}` : ""} Two lists of ${words.organism} identifiers (${words.readings}), each carried to Ensembl ${String(words.to)} with IDTrack${words.idtrack === null ? "" : ` ${words.idtrack}`}.`;
}
