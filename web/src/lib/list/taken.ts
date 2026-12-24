// What was read of a text, as a run keeps it.
import { decimalsOf } from "./numeric";
import type { ListReading } from "./read";
import type { ListTaken } from "./run";

/** The list as a run keeps it: its names, and the person's own table and lines beside them. */
export function takenOf(reading: ListReading, name: string | null): ListTaken {
  const { identifiers, rows, header, column, shape, lines, nameless, sets, set } = reading;
  const [only] = set === null && sets.length > 1 ? [] : [sets[set ?? 0]];
  return {
    name: name ?? only?.name ?? null,
    identifiers,
    table:
      shape !== "words" && column !== null
        ? {
            header,
            column,
            rows: rows.map((r) => r.cells),
            decimals: decimalsOf(
              rows.map((r) => r.cells),
              reading.separator,
            ),
            separator: reading.separator,
          }
        : null,
    ...(lines.length
      ? {
          lines: { of: rows.map((r) => r.line), all: lines },
          nameless: nameless.map(({ line, cells }) => ({ line, cells })),
        }
      : { lines: null }),
  };
}
