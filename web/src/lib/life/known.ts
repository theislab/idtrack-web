// What the api has said of the genes round the drawings of a visit (DESIGN.md, "The opened drawing"): asked as a drawing
// or a step needs it, one question at a time, and held for the visit, so that a mark opened a second time, or on another
// page, opens at once.
import { api, isAbort, type AnyRequestError } from "../../api/client";
import type { DatabasesResponse, GeneLife, GenesAroundResponse } from "../../api/types";
import { geneGroups, type GeneRow } from "../gene/model";
import { kindsOfDatabases, nameRows, ownNames } from "../nameRows";
import { asRequestError, askUntilAnswered, type Waiting } from "../recovery";
import type { LifeGraph, Run } from "./model";
import { heldKey, type Around, type Known, type Want } from "./open";

const NONE: Known = { genes: new Map(), names: new Map(), held: new Map(), ids: new Map() };

/** The questions of every drawing, one after the other: a page may hold many, and the api takes few of one visitor at
 *  once. */
let last: Promise<unknown> = Promise.resolve();

const runsOf = (runs: readonly (readonly number[])[]): Run[] => runs.map(([a = 0, b = a]) => [a, b]);

/** What is known with an answer more. */
export function withAround(known: Known, { genes, names }: GenesAroundResponse, sent: Omit<Around, "genes">): Known {
  const held = new Map(known.held);
  if (sent.name !== null)
    for (const { life } of genes)
      held.set(heldKey({ ...sent, name: sent.name }, life.gene), {
        asked: runsOf(life.asked),
        synonym: runsOf(life.synonym),
      });
  return {
    ...known,
    genes: new Map([...known.genes, ...genes.map((one) => [one.life.gene, one] as const)]),
    names: new Map([...known.names, ...names.map((one) => [one.name, one] as const)]),
    held,
  };
}

/** A gene's IDs in the other databases of genes, each with the releases at which it is one. */
export function idsOf(gene: GeneLife, { databases }: DatabasesResponse): readonly GeneRow[] {
  const kinds = kindsOfDatabases(databases);
  const rows = nameRows(ownNames(gene, kinds), kinds.accessions);
  return geneGroups(rows, []).find((group) => group.key === "ids")?.rows ?? [];
}

/** One question as a key: two that ask the same are one. */
export const wantKey = (want: Want): string =>
  "ids" in want ? `ids ${want.ids}` : JSON.stringify([want.genes, want.name, want.identifier]);

class Store {
  known: Known = NONE;
  /** The questions that failed, by their key, and why one of those that are asked again by themselves waits. */
  failed: ReadonlyMap<string, AnyRequestError> = new Map();
  waits: ReadonlyMap<string, Waiting> = new Map();
  private readonly views = new Set<() => void>();

  constructor(private readonly organism: string) {}

  readonly subscribe = (view: () => void) => {
    this.views.add(view);
    return () => {
      this.views.delete(view);
    };
  };

  private tell(): void {
    for (const view of [...this.views]) view();
  }

  /** Ask, in its turn; the function that takes the question back. `faults`: how often a fault of the server is asked
   *  again by itself, where nobody can press for it. */
  ask(want: Want, faults: number): () => void {
    const controller = new AbortController();
    const { signal } = controller;
    const takenBack = () => signal.aborted;
    const key = wantKey(want);
    last = last
      .then(async () => {
        if (takenBack()) return;
        const told = (waits: { waiting: Waiting } | null) => {
          if (takenBack()) return;
          this.waits = new Map(waits ? [[key, waits.waiting]] : []);
          this.tell();
        };
        // What a question taken back waited for is not what this one does.
        if (this.waits.size) told(null);
        const known = await askUntilAnswered((fresh) => this.answer(want, { signal, fresh }), signal, told, faults);
        if (takenBack()) return;
        this.known = known(this.known);
        this.failed = new Map([...this.failed].filter(([one]) => one !== key));
        this.tell();
      })
      .catch((error: unknown) => {
        if (takenBack() || isAbort(error)) return;
        this.failed = new Map([...this.failed, [key, asRequestError(error)]]);
        this.tell();
      });
    return () => {
      controller.abort();
    };
  }

  private async answer(want: Want, options: { signal: AbortSignal; fresh: boolean }): Promise<(known: Known) => Known> {
    if ("ids" in want) {
      const [gene, databases] = await Promise.all([
        api.genePage(this.organism, want.ids, options),
        api.databases(this.organism, options),
      ]);
      const ids = idsOf(gene.data, databases.data);
      return (known) => ({ ...known, ids: new Map([...known.ids, [want.ids, ids]]) });
    }
    const { data } = await api.genesAround(this.organism, want, options);
    return (known) => withAround(known, data, want);
  }

  /** Forget that a question failed: it is asked again. */
  again(want: Want): void {
    this.failed = new Map([...this.failed].filter(([one]) => one !== wantKey(want)));
    this.tell();
  }
}

const stores = new Map<string, Store>();

/** What is known on one graph. */
export function storeOf({ organism, content_digest }: Pick<LifeGraph, "organism" | "content_digest">): Store {
  const key = `${organism} ${content_digest ?? ""}`;
  const held = stores.get(key);
  if (held) return held;
  const store = new Store(organism);
  stores.set(key, store);
  return store;
}
