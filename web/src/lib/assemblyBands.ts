// The runs of releases each assembly serves (`serving_assembly`): the bands under every release axis, and what the
// choices of a release say of the assembly. Apart from the figures (components/figure/releases.ts), since the forms of
// every page need them before any figure is loaded.
import type { GraphDescription } from "../api/types";

export interface Band {
  assembly: number;
  name: string;
  first: number;
  last: number;
}

/** The runs of releases each assembly serves, named as the graph names them. */
export function assemblyBands({
  releases,
  serving_assembly: serving,
  assemblies,
}: Pick<GraphDescription, "releases" | "serving_assembly" | "assemblies">): Band[] {
  const names = new Map(assemblies.map((a) => [a.assembly, a.name ?? String(a.assembly)]));
  const bands: Band[] = [];
  releases.forEach((release, i) => {
    const assembly = serving[String(release)];
    if (assembly === undefined) return;
    const last = bands[bands.length - 1];
    if (last?.assembly === assembly && last.last === releases[i - 1]) last.last = release;
    else bands.push({ assembly, name: names.get(assembly) ?? String(assembly), first: release, last: release });
  });
  return bands;
}
