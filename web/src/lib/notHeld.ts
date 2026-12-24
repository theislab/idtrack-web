// What a page says of an organism its address names and the server does not hold: one sentence for every page. Another
// species' data would answer with that species' genes, so nothing is looked up until the reader asks for it.
import idtrack from "../generated/idtrack.json" with { type: "json" };
import { spoken } from "./otherOrganism";
import { organismLike } from "./title";

const key = (name: string) =>
  name
    .trim()
    .toLowerCase()
    .replace(/[\s_]+/g, "_");

/** The production name of the organism a name means, of those IDTrack knows ("mouse", "Mus musculus"); null: none. */
export function organismMeant(name: string): string | null {
  const asked = key(name);
  return idtrack.organisms.find((o) => key(o.organism) === asked || key(o.name) === asked)?.organism ?? null;
}

/** The page's title. Text of an address is repeated only where it reads as an organism's name. */
export function notHeldTitle(name: string): string {
  const organism = organismMeant(name);
  if (organism !== null) return `This site has no ${spoken(organism)} data.`;
  return organismLike(name.trim())
    ? `No organism is called ${name.trim()} here.`
    : "The address names no organism of this site.";
}
