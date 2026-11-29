// Names of organisms for people.

/** A readable name of an Ensembl production name (`sus_scrofa` -> `Sus scrofa`: the genus capitalised, the parts
 *  apart); any other text (an address that names no graph) is written as it was given. */
export function organismName(organism: string): string {
  if (!/^[a-z]+(?:_[a-z0-9]+)+$/.test(organism)) return organism;
  const text = organism.replace(/_/g, " ");
  return text.charAt(0).toUpperCase() + text.slice(1);
}

const COMMON: Record<string, string> = {
  homo_sapiens: "human",
  mus_musculus: "mouse",
  sus_scrofa: "pig",
  macaca_mulatta: "rhesus macaque",
  macaca_fascicularis: "crab-eating macaque",
  rattus_norvegicus: "rat",
  danio_rerio: "zebrafish",
};

export function commonName(organism: string): string | null {
  return COMMON[organism] ?? null;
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
