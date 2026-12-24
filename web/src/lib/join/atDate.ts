// The names of two lists that were another gene's at the date of their own list, where that is read as today: a pair they
// make can be of two genes that had one name, so each is marked. Of lists converted in parts their answers say it
// (lib/list/outcome.ts), and of a join in one request the API does (`certainty`).
import { otherRange } from "../list/date";
import { AT_DATE } from "../list/outcome";
import { inWords } from "../numbers";
import type { AskedJoin } from "./form";
import { calledBeside, holdsIds } from "./parts";
import type { JoinedIdentifier, JoinRequest, JoinResponse } from "../../api/types";
import { LIST, SIDES, type JoinFeature, type JoinPairs, type JoinRead, type JoinRows, type Side } from "./pairs";

/** Of each list the names that were another gene's, each with what that gene is called now; null for a name of which it
 *  could not be told whether it was. */
export type AtDate = Record<Side, ReadonlyMap<string, string | null>>;

/** The releases that a list of the join fits and is not read at, by the way it was asked. */
export function otherRangeOf({ request, dates }: Pick<AskedJoin, "request" | "dates">, side: Side, to: number) {
  const asked = request[side === "a" ? "from_release_a" : "from_release_b"];
  const date = dates[side];
  return date && asked === "infer" ? otherRange(date, to) : null;
}

/** Whether the API is asked how sure the answers of a join are, which takes it longer: where a list has names. An ID is
 *  one gene's at every release. */
export const asksCertainty = ({ request }: Pick<AskedJoin, "request">): boolean =>
  SIDES.some((side) => !holdsIds(request[side]));

/** Such names among the identifiers of a join, as the API says it (`certainty`). */
export function atDateIn(asked: AskedJoin, certainty: JoinResponse["certainty"], to: number): AtDate {
  const of = (side: Side): AtDate[Side] => {
    if (!otherRangeOf(asked, side, to) || holdsIds(asked.request[side])) return new Map();
    return new Map(
      (certainty ?? []).flatMap((one): [string, string | null][] => {
        if (one.side === side && one.not_added.includes("certainty")) return [[one.identifier, null]];
        const [first] = one.side === side ? (one.certainty?.rivals ?? []) : [];
        return first?.claims.includes(AT_DATE) ? [[one.identifier, calledBeside(one.identifier, first)]] : [];
      }),
    );
  };
  return { a: of("a"), b: of("b") };
}

/** What each identifier of a list is to its gene at the date of the list, where that is read as today: a name that is
 *  only a synonym now was the gene's own then, and the plate shows until when. One release tells it for all of the
 *  range, the last. Null: it could not be told. */
export async function askTenures(
  asked: AskedJoin,
  { pairs }: Pick<JoinPairs, "pairs">,
  { to_release: to, sides }: JoinRead,
  most: number,
  ask: (body: JoinRequest) => Promise<readonly JoinedIdentifier[] | null>,
): Promise<readonly JoinedIdentifier[] | null> {
  const ranges = { a: otherRangeOf(asked, "a", to), b: otherRangeOf(asked, "b", to) };
  const followed = pairs.filter((pair) => pair.meeting === "history");
  if (!followed.length || (!ranges.a && !ranges.b)) return [];
  const named = (side: Side) => [...new Set(followed.map((pair) => pair[side].query))].slice(0, most);
  const from = (side: Side) => ranges[side]?.last ?? sides[side]?.read_at ?? null;
  const each = await ask({
    a: named("a"),
    b: named("b"),
    from_release_a: from("a"),
    from_release_b: from("b"),
    to_release: to,
    each_identifier: true,
    certainty: false,
  });
  return each?.filter(({ side }) => ranges[side === "b" ? "b" : "a"] !== null) ?? null;
}

/** What the identifiers are to their genes, with what they were to the same genes at the date of their list. */
export function withTenures(
  each: readonly JoinedIdentifier[] | null,
  then: readonly JoinedIdentifier[] | null,
): readonly JoinedIdentifier[] {
  const keyOf = ({ side, identifier, gene }: JoinedIdentifier) => `${side} ${identifier} ${gene}`;
  const held = new Map((then ?? []).map((one) => [keyOf(one), one]));
  return (each ?? []).map((one) => held.get(keyOf(one)) ?? one);
}

/** The rows of a join, with the gene that each name was at the date of its list. */
export const withAtDate = (rows: JoinRows, at: AtDate): JoinRows =>
  SIDES.some((side) => at[side].size)
    ? {
        ...rows,
        table: rows.table.map((row) => {
          const then = at[row.side === "b" ? "b" : "a"].get(row.query);
          return { ...row, then: then ?? null, untold: { date: then === null, name: false } };
        }),
      }
    : rows;

/** That a name was another gene's at the date of its list, beside it: "was PEG3’s". */
export const wasWords = (then: string): string => `was ${then}’s`;

/** What is said of such names of a list, those that meet nothing too, with the two genes of one: "At the date of list A, 23 of its
 *  names were another gene’s: ZIM2 was PEG3’s."; null where there is none. */
export function atDateSentence({ features }: Pick<JoinPairs, "features">, side: Side): string | null {
  const held = new Map<string, JoinFeature & { then: string }>();
  for (const f of features[side]) if (f.then !== null) held.set(f.key, { ...f, then: f.then });
  // The clearest of them has the name today, and was that of a gene with a name.
  const clear = (f: (typeof names)[number]) => Number(f.symbol === f.query) * 2 + Number(!f.then.startsWith("ENS"));
  const names = [...held.values()];
  const [first] = names.toSorted((x, y) => clear(y) - clear(x));
  if (!first) return null;
  const one = held.size === 1;
  return `At the date of ${LIST[side]}, ${one ? "one of its names was" : `${inWords(held.size)} of its names were`} another gene’s: ${first.query} ${wasWords(first.then)}.`;
}

/** The different identifiers of a list of which something could not be told. */
const untoldIn = (features: readonly JoinFeature[], what: keyof JoinFeature["untold"]): number =>
  features.filter(({ untold }) => untold[what]).length;

/** What a fault of the server kept back of a join, by the list it is of: which names were another gene's at its date, and
 *  what its genes are called; and of both, until when each identifier was its gene's (`followed`: that was told) and which
 *  other genes had the names (`also`: so was that). Nothing is paired by any of it. Empty where all was told. */
export function untoldSentences(
  { features }: Pick<JoinPairs, "features">,
  { followed, also }: { followed: boolean; also: boolean },
): string[] {
  const ofLists = SIDES.flatMap((side) => {
    const [dates, called] = [untoldIn(features[side], "date"), untoldIn(features[side], "name")];
    return [
      ...(dates
        ? [
            `Whether ${namesOf(dates, LIST[side])} ${dates === 1 ? "was" : "were"} another gene’s at the date of the list could not be told.`,
          ]
        : []),
      ...(called ? [calledUntoldWords(called, LIST[side])] : []),
    ];
  });
  return [
    ...ofLists,
    ...(followed ? [] : ["Until when each identifier of the two lists was its gene’s could not be told."]),
    ...(also ? [] : ["Which other genes had the names of the two lists could not be told."]),
  ];
}

const namesOf = (count: number, list: string) => `${count === 1 ? "one name" : `${inWords(count)} names`} of ${list}`;

/** That it could not be told what the genes of some names of a list are called. */
export const calledUntoldWords = (count: number, list: string): string =>
  `What the ${count === 1 ? "gene" : "genes"} of ${namesOf(count, list)} ${count === 1 ? "is" : "are"} called could not be told, so a pair can be missing.`;
