// The gene's own thread on Names' lanes (components/NameMatches.tsx): its versions over the releases each holds the
// name at, and their labels, each once on its own stretch.
import type { NameMatch } from "../api/types";
import { placeLabels, type PlacedLabel } from "../components/figure/labels";
import type { ReleaseScale } from "../components/figure/releases";

/** A gene's thread: the releases each of its versions holds the name at, in any database (one version a run). */
export interface ThreadVersion {
  version: string;
  releases: number[];
}

/** The versions of a gene on its thread, in order of their first release: each version's releases over the parts of
 *  every lane (the same version attached in several databases is one stretch of the thread). */
export function threadOf(parts: readonly NameMatch[]): ThreadVersion[] {
  const by = new Map<string, Set<number>>();
  for (const p of parts) {
    const held = by.get(p.gene) ?? new Set<number>();
    for (const r of p.releases) held.add(r);
    by.set(p.gene, held);
  }
  return [...by.entries()]
    .map(([version, held]) => ({ version, releases: [...held].sort((x, y) => x - y) }))
    .sort((x, y) => (x.releases[0] ?? 0) - (y.releases[0] ?? 0));
}

/** The labels of the gene's versions, each once, on its own stretch (centred over it, the first from the thread's
 *  start), dropped where its stretch is narrower than the label: a label never stands over another version's tick or
 *  the release asked (its place is taken first). */
export function versionLabels(
  thread: readonly ThreadVersion[],
  scale: ReleaseScale,
  asked: number | null,
): PlacedLabel[] {
  const x0 = (r: number) => scale.x(r) - scale.step / 2;
  const x1 = (r: number) => scale.x(r) + scale.step / 2;
  const requests = thread.map((v, i) => {
    const lo = x0(Math.min(...v.releases));
    const hi = x1(Math.max(...v.releases));
    return {
      key: v.version,
      anchor: i ? (lo + hi) / 2 : lo + 2,
      forms: [/\.\d+$/.exec(v.version)?.[0] ?? ""],
      align: i ? ("center" as const) : ("start" as const),
      rows: ["v"],
      bounds: [lo + 2, hi - 2] as [number, number],
    };
  });
  const taken: [string, [number, number][]][] =
    asked === null ? [] : [["v", [[scale.x(asked) - 3, scale.x(asked) + 3]]]];
  return [...placeLabels(requests, { bounds: [0, scale.x1], gap: 4, taken: new Map(taken) }).values()];
}
