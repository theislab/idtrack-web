// An answer as the api sends it where a fault kept it from making a part of what it adds (`not_added`): the part and all
// that is made from it hold "nothing" in their places, and are named.
import type { ConversionResult } from "../src/api/types";
import type { Part } from "../src/lib/answer/untold";

/** What stands in the place of each part. */
const INSTEAD: Record<Exclude<Part, "path.lives" | "symbols">, unknown> = {
  had_by: null,
  other_meanings: [],
  symbols_read: [],
  symbol_of: [],
  y_copies: [],
  certainty: null,
  form: null,
  current_version: null,
  display_names: {},
  authority_ids: {},
};

/** The parts that are missing with one, since they are made from it (`Parts.made`, `needs`, in the api). */
const NEED: Partial<Record<Part, readonly Part[]>> = {
  had_by: ["other_meanings", "y_copies", "certainty"],
  other_meanings: ["certainty"],
  symbols_read: ["y_copies", "certainty"],
  symbol_of: ["y_copies", "certainty"],
  y_copies: ["certainty"],
  symbols: ["display_names"],
};

export const PARTS = [...Object.keys(INSTEAD), "symbols", "path.lives"] as readonly Part[];

/** An answer without some parts, and without those that need them. */
export function without(result: ConversionResult, parts: readonly Part[]): ConversionResult {
  const missing = new Set(parts.flatMap((part) => [part, ...(NEED[part] ?? [])]));
  // The genes with a claim are named by their symbols.
  if (missing.has("symbols") && result.certainty?.rivals.length) missing.add("certainty");
  const answer: Record<string, unknown> = { ...result, not_added: [...missing] };
  for (const part of missing)
    if (part === "path.lives") answer["path"] = result.path && { ...result.path, lives: [] };
    else if (part === "symbols") {
      answer["symbols"] = {};
      answer["candidates"] = result.candidates.map((candidate) => ({ ...candidate, symbol: null }));
    } else answer[part] = INSTEAD[part];
  return answer as unknown as ConversionResult;
}
