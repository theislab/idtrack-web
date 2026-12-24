// The names of the assemblies on the rule (DESIGN.md, "The rule"): one row, one rule at every width.
import type { Band } from "../../lib/assemblyBands";
import { textWidth } from "./labels";
import type { ReleaseScale } from "./releases";

/** From an upright line to the words that begin at it. */
export const FLAG = 4;

export interface AssemblyName {
  text: string;
  x: number;
}

/** The names of the assemblies over a scale, by assembly and first release: each begins at its line (the first, which
 *  has none, where the rule begins) and stands where it ends before the next line; one that does not is left out. A
 *  name is never shortened: a reader who knows it does not know its half. */
export function assemblyNames(bands: readonly Band[], scale: ReleaseScale): Map<string, AssemblyName> {
  return new Map(
    bands.flatMap((band, i): [string, AssemblyName][] => {
      const x = i ? scale.x(band.first - 0.5) + FLAG : scale.x0;
      const room = i === bands.length - 1 ? scale.x1 : Math.min(scale.x1, scale.x(band.last + 0.5)) - FLAG;
      return x >= scale.x0 && x + textWidth(band.name) <= room
        ? [[`${String(band.assembly)}-${String(band.first)}`, { text: band.name, x }]]
        : [];
    }),
  );
}
