// The parts that the sentences for a methods section share, of an answer (lib/answer/methods.ts), a list
// (lib/list/export.ts), lists joined (lib/join/methods.ts) and a page of records (lib/citation.ts): the tool first, then
// what was read and what came of it, and at the end one bracket with the address, the graph and the day.
import type { VersionResponse } from "../api/types";
import { releaseInMethods, type ReleaseDates } from "./releaseDates";
import { dayWords } from "./site/dates";
import type { ReleaseRange } from "./values";

/** What stands in a sentence where its author puts the reference. */
export const REFERENCE = "[ref]";

/** What every sentence begins with: "With IDTrack 0.2.0 [ref], we". */
export const weInMethods = (version: Pick<VersionResponse, "idtrack_version"> | null): string =>
  `With IDTrack${version ? ` ${version.idtrack_version}` : ""} ${REFERENCE}, we`;

/** What every sentence ends with: "(https://…; graph 0c48a186f46a; 24 December 2026)". */
export const sourceInMethods = ({
  address,
  digest,
  day,
}: {
  address: string;
  digest: string | null | undefined;
  day: Date;
}): string => `(${address}${digest ? `; graph ${digest.slice(0, 12)}` : ""}; ${dayWords(day)})`;

/** "release 116 (May 2026)", "releases 74 (December 2013) to 75 (February 2014)". */
export const releasesInMethods = (dates: ReleaseDates, { first, last }: ReleaseRange): string =>
  first === last
    ? `release ${releaseInMethods(dates, first)}`
    : `releases ${releaseInMethods(dates, first)} to ${releaseInMethods(dates, last)}`;

/** Where the identifiers of a list were read, after "read": at the release or range asked. `dated`: the range was found
 *  from the list. */
export const readInMethods = (dates: ReleaseDates, range: ReleaseRange, dated: boolean): string =>
  `at Ensembl ${releasesInMethods(dates, range)}${dated ? ", the date found from the list itself" : ""}`;
