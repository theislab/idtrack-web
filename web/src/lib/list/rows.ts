// The rows of a list by the lines its identifiers stand on.

/** How many rows of a list hold several identifiers, by the line of each identifier. */
export function rowsOfSeveral(lines: readonly number[]): number {
  const times = new Map<number, number>();
  for (const line of lines) times.set(line, (times.get(line) ?? 0) + 1);
  return [...times.values()].filter((n) => n > 1).length;
}
