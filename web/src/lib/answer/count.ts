// How a number of gene IDs is said, by the answer, a row of a list and a join alike: one gene can have several IDs, on the
// reference sequence and on haplotypes, and they then have its symbol. So IDs of which two have a symbol in common are
// counted as gene IDs, and all others as genes. Pure.

/** What some gene IDs are counted as, by the symbol of each (null: it has none; "A,B": its database gives several);
 *  `beside`: those of all that the same sentence counts. */
export function countedAs(
  symbols: readonly (string | null)[],
  beside: readonly (string | null)[] = symbols,
): "gene" | "gene ID" {
  const each = beside.map((symbol) => new Set(symbol?.split(",").filter(Boolean)));
  const isShared = (one: string) => each.filter((of) => of.has(one)).length > 1;
  return symbols.some((symbol) => symbol?.split(",").some((one) => one && isShared(one))) ? "gene ID" : "gene";
}
