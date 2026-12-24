// The identifiers of a list that lead to one gene: a table then has two rows of it under two names, as where a list holds
// a gene's old name beside its new one. A tie is no such row until its gene is chosen, and the repeats of one identifier
// are none, because their reader sees them in their own list.
import { genesOf, type Answered, type Chosen } from "./outcome";

/** For each identifier that shares its one gene, the others that lead to it, in the order of the list. */
export function sharersOf(rows: Iterable<Answered>, chosen: Chosen): ReadonlyMap<string, readonly string[]> {
  const of = new Map<string, Set<string>>();
  for (const row of rows) {
    const [only, ...more] = genesOf(row, chosen);
    if (!only || more.length) continue;
    const held = of.get(only.gene) ?? new Set<string>();
    of.set(only.gene, held.add(row.id));
  }
  return new Map(
    [...of.values()].flatMap((ids) =>
      ids.size < 2 ? [] : [...ids].map((id): [string, string[]] => [id, [...ids].filter((other) => other !== id)]),
    ),
  );
}

/** The rows that share a gene, those of one gene together, each where its first stands. */
export function sharedRows<Row extends { name: { id: string } }>(
  rows: readonly Row[],
  sharers: ReadonlyMap<string, readonly string[]>,
): Row[] {
  const at = new Map<string, number>();
  const own = rows.filter(({ name }) => sharers.has(name.id));
  for (const [i, { name }] of own.entries())
    if (!at.has(name.id)) for (const id of [name.id, ...(sharers.get(name.id) ?? [])]) at.set(id, i);
  return own.toSorted((a, b) => (at.get(a.name.id) ?? 0) - (at.get(b.name.id) ?? 0));
}
