// The parameters of a conversion in the page's address (`/convert?organism=&id=&from=&to=&db=&from_db=&inference=&graph=`),
// so that every answer can be linked to and reloaded. `from` is where the identifier is read, as IDTrack takes it: a
// release, a range of releases (`74-75`) or `infer`; without it, the default reading.
import type { GraphDescription } from "../api/types";
import { href } from "./router";

export interface ConvertParameters {
  identifier: string;
  /** Where the identifier is read: a release, a range of releases or `infer` as written (`74-75`), or the text of the
   *  address when it is none of them (the page says so and asks nothing). */
  fromRelease: number | string | null;
  /** The target release, or the text of the address when it is not a whole number (sent as it is: the api's refusal is
   *  shown). */
  toRelease: number | string | null;
  finalDatabase: string | null;
  fromDatabase: string | null;
  /** IDTrack's inferences beside Ensembl's record (the conversion's argument `inference`). */
  inference: boolean;
}

/** The largest release the api accepts (its parameters' bound: `RELEASE_MAX` of the api's schemas, `maximum` of the
 *  OpenAPI document). */
export const RELEASE_MAX = 999_999_999;

/** A range of releases as IDTrack reads it (`<first>-<last>`, `74-75`). */
const RANGE = /^(\d+)-(\d+)$/;

/** The word that asks IDTrack to date a list and read it at that range. */
export const INFER = "infer";

/** A release from text: a number, null when empty, or the text itself when it is not a whole number within the api's
 *  bound (a longer run of digits would lose its value as a number: it is sent as typed, so a refusal quotes it). */
export function releaseOf(text: string | null): number | string | null {
  if (text === null || text.trim() === "") return null;
  const trimmed = text.trim();
  if (!/^\d+$/.test(trimmed)) return text;
  const value = Number(trimmed);
  return Number.isSafeInteger(value) && value <= RELEASE_MAX ? value : text;
}

/** Where the identifier is read, from text: a release as `releaseOf` reads it, a range of releases or `infer` as
 *  written (their spaces left out), else the text itself. */
export function fromReleaseOf(text: string | null): number | string | null {
  const release = releaseOf(text);
  if (typeof release !== "string") return release;
  const compact = release.replace(/\s+/g, "");
  return RANGE.test(compact) || compact === INFER ? compact : release;
}

/** Whether a starting release of the address can be asked: a release, a range of releases or `infer` (a whole number
 *  past the api's bound too, sent as typed for the api to refuse). */
export function asksFrom(value: number | string | null): boolean {
  return typeof value !== "string" || RANGE.test(value) || value === INFER || /^\d+$/.test(value);
}

/** A range of releases of the address, its two ends, or null where the value is none. */
export function rangeOf(value: number | string | null): { first: number; last: number } | null {
  const m = typeof value === "string" ? RANGE.exec(value) : null;
  return m ? { first: Number(m[1]), last: Number(m[2]) } : null;
}

const nonEmpty = (text: string | null) => (text === null || text === "" ? null : text);

export function readParameters(search: URLSearchParams): ConvertParameters {
  return {
    identifier: search.get("id") ?? "",
    fromRelease: fromReleaseOf(search.get("from")),
    toRelease: releaseOf(search.get("to")),
    finalDatabase: nonEmpty(search.get("db")),
    fromDatabase: nonEmpty(search.get("from_db")),
    inference: search.get("inference") !== "false",
  };
}

/** The switch of the address and what it reads at its default, in words. */
const SWITCHES = { inference: "inferred links on" } as const;

/** The switch of the address (`inference`) whose value is neither `true` nor `false`, or null: the page says
 *  so, as it says a release that is no release, and asks nothing. */
export function badSwitch(
  search: URLSearchParams,
): { name: keyof typeof SWITCHES; value: string; fallback: string } | null {
  for (const name of Object.keys(SWITCHES) as (keyof typeof SWITCHES)[]) {
    const value = search.get(name);
    if (value !== null && value !== "true" && value !== "false") return { name, value, fallback: SWITCHES[name] };
  }
  return null;
}

export function convertHref(organism: string, p: ConvertParameters): string {
  return href("/convert", {
    organism,
    id: p.identifier,
    from: p.fromRelease,
    to: p.toRelease,
    db: p.finalDatabase,
    from_db: p.fromDatabase,
    inference: p.inference ? null : "false",
  });
}

/** The graph's short content digest, as an address and a line write it: its first 12 hexadecimal digits. */
export function shortDigest(description: Pick<GraphDescription, "content_digest">): string | null {
  return description.content_digest ? description.content_digest.slice(0, 12) : null;
}

/** The parameters with the target release written out: the graph's last where the address names none. */
export function withTarget(
  p: ConvertParameters,
  description: Pick<GraphDescription, "snapshot_release">,
): ConvertParameters {
  return p.toRelease === null ? { ...p, toRelease: description.snapshot_release } : p;
}

/** The address of an answer, with its target release and its graph written out: kept in a notebook it asks for the same
 *  release after the server's data gain newer ones, and the page says so where another graph answers it (`graph`: the
 *  graph an address names already). */
export function answerHref(
  p: ConvertParameters,
  description: GraphDescription,
  graph: string | null = shortDigest(description),
): string {
  const address = convertHref(description.organism, withTarget(p, description));
  return graph ? `${address}&graph=${encodeURIComponent(graph)}` : address;
}

/** An address without what the page wrote into it for its answer (`answerHref`): the graph, and the target release where
 *  it is that graph's last, which is what an address without one asks. An address of another graph than `graph` keeps
 *  its target: there it is not known to be the default. */
export function unpinned(
  search: URLSearchParams,
  graph: Pick<GraphDescription, "content_digest" | "snapshot_release">,
): URLSearchParams {
  const asked = new URLSearchParams(search);
  const named = asked.get("graph")?.toLowerCase();
  asked.delete("graph");
  if (named !== undefined && named === shortDigest(graph) && asked.get("to") === String(graph.snapshot_release))
    asked.delete("to");
  return asked;
}

/** The query of the api's conversion of an address's parameters, as the page asks it (null: nothing to ask: no
 *  identifier, a starting release that is no release, range or `infer`, or a target release that is no whole number,
 *  which the page states instead). The server writes the same request into an answer's page
 *  (`api/idtrack_web_api/frontend.py`, `early_conversion`), which sends it before its code comes and takes it over here. */
export function conversionQuery(p: ConvertParameters) {
  if (!p.identifier || !asksFrom(p.fromRelease) || typeof p.toRelease === "string") return null;
  return {
    identifier: p.identifier,
    from_release: p.fromRelease,
    to_release: p.toRelease,
    to_database: p.finalDatabase,
    from_database: p.fromDatabase,
    explain: true,
    inference: p.inference,
  };
}

/** The parameters of a conversion of one identifier with everything else at the api's defaults. */
export function plainConversion(identifier: string): ConvertParameters {
  return {
    identifier,
    fromRelease: null,
    toRelease: null,
    finalDatabase: null,
    fromDatabase: null,
    inference: true,
  };
}
