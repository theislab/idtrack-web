// The organisms the Python package has and this server does not hold, in a sentence (About, the documentation's
// table of the organisms).
import idtrack from "../../generated/idtrack.json" with { type: "json" };
import { comingOrganisms, commonName, organismName } from "../organismNames";

/** Each by the release its data begin at: "The Python package also has mouse and rat from Ensembl release 48; pig from
 *  release 56. They come to this site soon." Empty where the server holds them all. */
export function comingInWords(held: readonly { organism: string }[]): string {
  const begun = new Map<number, string[]>();
  for (const { organism } of comingOrganisms(held)) {
    const first = idtrack.organisms.find((o) => o.organism === organism)?.graph.first ?? 0;
    begun.set(first, [...(begun.get(first) ?? []), commonName(organism) ?? organismName(organism)]);
  }
  const parts = [...begun]
    .sort(([a], [b]) => a - b)
    .map(([first, names], i) => `${inARow(names)} from ${i ? "release" : "Ensembl release"} ${String(first)}`);
  if (!parts.length) return "";
  return `The Python package ${held.length ? "also has" : "has"} ${parts.join("; ")}. ${held.length ? "They come to this site soon." : ""}`.trim();
}

/** The names of a sentence: "A, B and C". */
export function inARow(names: readonly string[]): string {
  return names.length < 2 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1] ?? ""}`;
}
