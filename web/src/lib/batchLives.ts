// What a batch's identifiers that convert to nothing were (`unresolved`): the life of the gene each was at the
// release it was read at (its releases, its last release, its assembly) and the name the organism's name authority gave
// it there. Read from the api alone, as the answer page's life of a retired id is: the identifiers of one release
// converted at that release with their paths (each gene's `active` releases and assemblies), and the same identifiers
// converted there into the name authority. One or two requests per release read at, in requests of the server's bound,
// each a held read (lib/heldReads.ts): asked one at a time, kept once answered, a refusal waited out once and then
// stated on the rows it leaves unknown.
import { useMemo } from "react";
import { api, type AnyRequestError } from "../api/client";
import type { BatchRequest, ConversionResult, GraphDescription, PathNode } from "../api/types";
import { useHeldReads } from "./heldReads";
import { assemblyNames, assemblyText } from "./pathReading";
import { useLimits } from "./vocabularyContext";

/** One gene the identifier was at its release: its id, its releases, the last of them (null: still active at the
 *  graph's last release), its assemblies by name. */
interface LifeGene {
  gene: string;
  active: [number, number | null][];
  last: number | null;
  assemblies: string[];
}

export interface Life {
  /** The release the identifier was read at. */
  release: number;
  genes: LifeGene[];
  /** The ids the name authority gave it at that release (empty: none); null where the authority was not asked. */
  names: string[] | null;
  /** The name authority asked. */
  authority: string | null;
}

/** The last release of a gene, where its life ends inside the graph (null: still active). */
function lastOf(active: PathNode["active"]): number | null {
  if (!active.length || active.some(([, b]) => b === null)) return null;
  return Math.max(...active.map(([, b]) => b ?? 0));
}

/** The genes of a result at the release it was read at, with their lives, read from its path's nodes. */
function lifeGenes(result: ConversionResult, description: GraphDescription): LifeGene[] {
  const nodes = new Map((result.path?.nodes ?? []).map((n) => [n.id, n]));
  const names = assemblyNames(description.assemblies);
  return [...new Set(result.candidates.map((c) => c.gene))].flatMap((id) => {
    const node = nodes.get(id);
    if (!node?.active.length) return [];
    return [
      {
        gene: node.label,
        active: node.active.map(([a, b]): [number, number | null] => [a, b]),
        last: lastOf(node.active),
        assemblies: node.assemblies.map((a) => assemblyText(a, names)),
      },
    ];
  });
}

/** A gene's releases as Ensembl writes a life: "62–75", "115 on" (active at the graph's last release). */
export function lifeText(active: readonly (readonly [number, number | null])[]): string {
  return active.map(([a, b]) => (b === null ? `${a} on` : a === b ? `${a}` : `${a}–${b}`)).join(", ");
}

/** The lives of the rows that convert to nothing, by the row's index, the rows whose life is still asked, the refusal
 *  that left the others unknown (with `retry`), and the requests that gave them. */
export interface Lives {
  byRow: ReadonlyMap<number, Life>;
  /** The rows whose life is still asked (queued, asked, or waiting out a refusal's wait). */
  pending: ReadonlySet<number>;
  /** What left a row's life unknown: the server's refusal after its one wait (or a read not sent after it). */
  refused: { error: AnyRequestError | null } | null;
  retry: () => void;
  requestIds: (string | null)[];
  /** The releases asked, each with the number of identifiers. */
  asked: [number, number][];
}

/** One request of the lives: a release, a part of its identifiers (at most the server's bound), and the database
 *  asked (null: Ensembl's genes with their paths; else the name authority). */
interface LifePart {
  release: number;
  ids: string[];
  final: string | null;
}

const partBody = (part: LifePart): BatchRequest => ({
  identifiers: part.ids,
  from_release: part.release,
  to_release: part.release,
  to_database: part.final,
  from_database: null,
  explain: part.final === null,
  inference: false,
  read_copies: false,
});

/** The release a row that converts to nothing is asked about: where it was read (the last release of a range read). */
function lifeRelease(r: ConversionResult): number | null {
  return r.status !== "unresolved" || r.graph_id === null || r.read_at === null ? null : r.read_at.last;
}

/** The identifiers of the rows that convert to nothing, by the release each was read at (each once, in order). */
function retiredByRelease(rows: readonly { result: ConversionResult }[]): [number, string[]][] {
  const byRelease = new Map<number, string[]>();
  for (const { result: r } of rows) {
    const release = lifeRelease(r);
    if (release === null || r.graph_id === null) continue;
    const list = byRelease.get(release) ?? [];
    if (!list.includes(r.graph_id)) list.push(r.graph_id);
    byRelease.set(release, list);
  }
  return [...byRelease.entries()].sort((a, b) => a[0] - b[0]);
}

/** Each a held read (lib/heldReads.ts): one request per release read at and part of the server's bound, with the
 *  paths, and one more into the name authority; asked one at a time, an answered one kept. */
export function useRetiredLives(
  description: GraphDescription,
  rows: readonly { index: number; result: ConversionResult }[],
  authority: string | null,
): Lives {
  const organism = description.organism;
  const limits = useLimits();
  const bound = limits?.batch_max ?? 1000;
  const wanted = useMemo(() => retiredByRelease(rows), [rows]);
  const parts = useMemo(() => {
    const out: LifePart[] = [];
    for (const [release, ids] of wanted)
      for (let i = 0; i < ids.length; i += bound) {
        const slice = ids.slice(i, i + bound);
        out.push({ release, ids: slice, final: null });
        if (authority) out.push({ release, ids: slice, final: authority });
      }
    return out;
  }, [wanted, bound, authority]);
  const reads = useMemo(
    () =>
      parts.map((part) => ({
        key: `${organism}|lives|${JSON.stringify(partBody(part))}`,
        ask: (signal: AbortSignal) => api.batch(organism, partBody(part), signal),
      })),
    [organism, parts],
  );
  const { states, retry } = useHeldReads(reads);
  return useMemo(() => {
    const lives = new Map<string, Life>();
    const pendingIds = new Set<string>();
    const requestIds: (string | null)[] = [];
    // The names of a part, by its release and identifier (null: not known, the read not answered).
    const named = new Map<string, string[] | null>();
    parts.forEach((part, k) => {
      const state = states[k];
      if (part.final === null || state?.state !== "done") return;
      requestIds.push(state.answer.requestId);
      part.ids.forEach((id, j) => {
        const r = state.answer.data.results[j];
        if (r)
          named.set(
            `${String(part.release)}|${id}`,
            r.no_target ? [] : [...new Set(r.candidates.filter((c) => c.best).map((c) => c.target))],
          );
      });
    });
    parts.forEach((part, k) => {
      const state = states[k];
      if (part.final !== null) return;
      if (state?.state !== "done") {
        if (state && state.state !== "refused" && state.state !== "stopped")
          for (const id of part.ids) pendingIds.add(`${String(part.release)}|${id}`);
        return;
      }
      requestIds.push(state.answer.requestId);
      part.ids.forEach((id, j) => {
        const life = state.answer.data.results[j];
        const at = `${String(part.release)}|${id}`;
        lives.set(at, {
          release: part.release,
          genes: life ? lifeGenes(life, description) : [],
          names: named.get(at) ?? null,
          authority,
        });
      });
    });
    const byRow = new Map<number, Life>();
    const pending = new Set<number>();
    for (const { index, result: r } of rows) {
      const release = lifeRelease(r);
      if (release === null || r.graph_id === null) continue;
      const at = `${String(release)}|${r.graph_id}`;
      const life = lives.get(at);
      if (life) byRow.set(index, life);
      else if (pendingIds.has(at)) pending.add(index);
    }
    const stated = states.find((s) => s.state === "refused");
    return {
      byRow,
      pending,
      refused: states.some((s) => s.state === "refused" || s.state === "stopped")
        ? { error: stated?.state === "refused" ? stated.error : null }
        : null,
      retry,
      requestIds,
      asked: wanted.map(([release, ids]): [number, number] => [release, ids.length]),
    };
  }, [parts, states, rows, description, authority, retry, wanted]);
}
