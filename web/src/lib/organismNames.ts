// Names of organisms for people, and which organisms IDTrack supports: its documentation's list
// (src/generated/idtrack.json, scripts/idtrack-docs.ts).
import idtrack from "../generated/idtrack.json" with { type: "json" };

/** A readable name of an Ensembl production name (`sus_scrofa` -> `Sus scrofa`: the genus capitalised, the parts
 *  apart); any other text (an address that names no graph) is written as it was given. */
export function organismName(organism: string): string {
  if (!/^[a-z]+(?:_[a-z0-9]+)+$/.test(organism)) return organism;
  const text = organism.replace(/_/g, " ");
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** The common names IDTrack's documentation gives its organisms, as a sentence writes them ("human", "rhesus macaque"). */
const COMMON = new Map(
  idtrack.organisms.map((o) => [o.organism, o.name.charAt(0).toLowerCase() + o.name.slice(1)] as const),
);

export function commonName(organism: string): string | null {
  return COMMON.get(organism) ?? null;
}

/** The organisms IDTrack supports and this server does not hold, in the order of IDTrack's list. */
export function comingOrganisms(held: readonly { organism: string }[]): { organism: string }[] {
  return idtrack.organisms.filter((o) => !held.some((h) => h.organism === o.organism));
}

/** The organism's name in the chip: its common name; below 641 px, where the row is short, a common name of more than
 *  one word gives way to the binomial with its genus abbreviated ("M. mulatta"), so that every name stands whole. */
export function chipName(organism: string, phone: boolean): string {
  const common = commonName(organism);
  if (common && (!phone || !/\s/.test(common))) return common.charAt(0).toUpperCase() + common.slice(1);
  const binomial = organismName(organism);
  const [genus, ...rest] = binomial.split(" ");
  return phone && genus && rest.length > 0 ? `${genus.charAt(0)}. ${rest.join(" ")}` : binomial;
}
