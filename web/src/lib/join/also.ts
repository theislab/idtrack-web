// The other genes that a name of a join had or has too, in the words that a list says of them in its rows
// (`alsoWords`, lib/list/words.ts): a name that stands in both lists can have been another gene's in the years between.
// Of lists converted in parts their answers say it, and of a join in one request the API says which identifiers have
// something to know (`certainty`), and these are asked as a list asks them.
import type { BatchRequest, JoinResponse } from "../../api/types";
import type { Covered } from "../answer/record";
import { answeredOf, type Caution } from "../list/outcome";
import { bodyOf, type Engine } from "../list/run";
import { SIDES, type JoinRows, type Side } from "./pairs";
import type { Parts } from "./parts";

/** Of each list the identifiers that other genes had or have too, with what is said of these. */
export type Also = Record<Side, ReadonlyMap<string, Caution>>;

/** The identifiers of a list that have something to know, or of which this could not be told. */
const toAsk = (certainty: JoinResponse["certainty"], side: Side): string[] => [
  ...new Set(
    (certainty ?? []).flatMap((one) =>
      one.side === side && (one.certainty ? one.certainty.code !== "settled" : one.not_added.includes("certainty"))
        ? [one.identifier]
        : [],
    ),
  ),
];

/** What a list says of them; null where it could not be asked. `parts`: the lists as they are converted, each read where
 *  the join reads it. `ask` waits out what passes. */
export async function askAlso(
  parts: Parts,
  certainty: JoinResponse["certainty"],
  { batch, digest, covered }: { batch: number; digest: string | null; covered: Covered },
  ask: (body: Required<BatchRequest>) => ReturnType<Engine["ask"]>,
): Promise<Also | null> {
  const of = async (side: Side): Promise<Also[Side]> => {
    const { ask: reading, date } = parts[side];
    const identifiers = toAsk(certainty, side);
    const said = new Map<string, Caution>();
    for (let i = 0; i < identifiers.length; i += batch) {
      const { data, graphDigest } = await ask(bodyOf(reading, identifiers.slice(i, i + batch), date));
      if (digest && graphDigest && digest !== graphDigest) throw new Error("The server changed its data.");
      for (const result of data.results) {
        const { id, also } = answeredOf(result, covered);
        if (also) said.set(id, also);
      }
    }
    return said;
  };
  try {
    return { a: await of("a"), b: await of("b") };
  } catch {
    return null;
  }
}

/** The rows of a join, with what is said of the other genes of each name. */
export const withAlso = (rows: JoinRows, also: Also | null): JoinRows =>
  also && SIDES.some((side) => also[side].size)
    ? {
        ...rows,
        table: rows.table.map((row) => ({ ...row, also: also[row.side === "b" ? "b" : "a"].get(row.query) ?? null })),
      }
    : rows;
