// What the parts of the form of two lists share (JoinForm.tsx): its measures, which are those of the answer's plate, and
// the example as it is drawn and read in pencil.
import type { GraphDescription, JoinResponse } from "../../api/types";
import { banksOf, bridgeOf, type Banks, type Bridge } from "../../lib/join/bridge";
import { headDate } from "../../lib/join/dates";
import { EDGE, ROW, type Kinds } from "../../lib/join/layout";
import { letterOf } from "../../lib/join/many";
import { joinPairs, SIDES, type Side } from "../../lib/join/pairs";
import { kindOfList, sizeWords } from "../../lib/join/words";
import type { ReleaseDates } from "../../lib/releaseDates";
import { PAD } from "../batch/measures";
import type { RuleFrame } from "../figure/ReleaseRule";
import { ruleHeight } from "../figure/rule";

/** The hint of the form, which describes a field while that is empty. */
export const HOW_ID = "join-how";

/** The height of the rule, and of what stands in its place, px. */
export const RULE = ruleHeight({ over: EDGE });
/** The fields begin so far under the rule that the words over the first line have the room they have in the answer. */
export const UNDER_RULE = ROW - PAD;

/** The mark of a drawing whose names stand over their lines, for its styles. */
export const under = ({ gutter }: RuleFrame): "" | undefined => (gutter ? undefined : "");

/** The field of a list by its place, or what stands there while a file does. */
export const focusOfList = (at: number) =>
  `[data-side="${letterOf(at).toLowerCase()}"] :is(textarea, .list-card button)`;

/** The example of two lists with its answer. */
export interface Pencil {
  bridge: Bridge;
  banks: Banks;
  kinds: Kinds;
  /** What each field holds of it, a line each, and what stands over that. */
  names: Record<Side, string[]>;
  heads: Record<Side, PencilHead>;
}

/** What stands over one of the example's lists: how many names, its date, and the release it was written at, as the
 *  choice of one holds it. */
export interface PencilHead {
  size: string;
  words: string;
  written: string | undefined;
}

/** The lines of the example's fields: its names in the order of its rows, an empty line where a row has none in one
 *  list. The words over the first of them stand over the fields. */
export function pencilNames({ knots }: Bridge): { left: string[]; right: string[] } {
  const lines = knots.flatMap(({ across, rows }, i) => [
    ...(i ? across.map(() => ["", ""] as const) : []),
    ...rows.map((row) => [row.left?.query ?? "", row.right?.query ?? ""] as const),
  ]);
  return { left: lines.map(([left]) => left), right: lines.map(([, right]) => right) };
}

export function pencilOf(
  { join, each_identifier }: Pick<JoinResponse, "join" | "each_identifier">,
  { releases, snapshot_release }: Pick<GraphDescription, "releases" | "snapshot_release">,
  dates: ReleaseDates,
): Pencil {
  const joined = joinPairs(join, each_identifier);
  const banks = banksOf(join.summary, releases);
  const bridge = bridgeOf(joined, banks);
  const { left, right } = pencilNames(bridge);
  const each = <T>(of: (side: Side) => T) =>
    Object.fromEntries(SIDES.map((side) => [side, of(side)])) as Record<Side, T>;
  return {
    bridge,
    banks,
    kinds: each((side) => kindOfList(joined.features[side])),
    names: each((side) => (side === banks.left ? left : right)),
    heads: each((side) => ({
      size: sizeWords(joined.features[side]),
      words: headDate(banks.at[side], dates, { to: join.summary.to_release, last: snapshot_release }).words,
      written: join.summary.sides[side]?.read_at ?? undefined,
    })),
  };
}
