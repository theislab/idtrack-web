// What a reader takes along from an answer: its address, one line for a notebook, a sentence for a methods section and
// the answer as a file. Each says enough to ask the same question again and to know whether the same answer is due:
// the release and the graph that answered, IDTrack's version, the day. Pure, and made from the answer, the graph's
// description and the server's `/version` alone.
import type { ConversionResult, GraphDescription, VersionResponse } from "../../api/types";
import { sourceInMethods, weInMethods } from "../methods";
import { dayWords } from "../site/dates";
import { answerHref, shortDigest, type ConvertParameters } from "../convertParameters";
import { toldStatus, withoutId } from "../noTarget";
import { dateOf, longMonthYear, NO_DATES, type ReleaseDates } from "../releaseDates";
import { rangeText } from "../values";
import { methodsWords, noIdWords, shortened, type MethodsSetting } from "./methods";
import { byAnswer } from "./returned";
import { joined, visibleCharacters } from "./said";
import { isUnchecked } from "./untold";
import { symbolOf, weighedOf } from "./words";

/** An answer with what it was asked, of what, and when it came. */
export interface Taken {
  result: ConversionResult;
  description: GraphDescription;
  parameters: ConvertParameters;
  version: VersionResponse | null;
  dates?: ReleaseDates;
  /** When the page received the answer. */
  received: Date;
  /** The site's own origin ("https://…"), before the answer's address. */
  origin: string;
}

/** The answer's address on this site. */
export const addressOf = (taken: Taken) =>
  `${taken.origin}${answerHref({ ...taken.parameters, toRelease: taken.result.to_release }, taken.description)}`;

/** The databases asked, the target and the source. */
const settingOf = ({ parameters }: Pick<Taken, "parameters">): MethodsSetting => ({
  database: parameters.finalDatabase,
  fromDatabase: parameters.fromDatabase,
});

/** "2026-12-23", the day where the reader is. */
function dayNumbers(day: Date): string {
  const two = (n: number) => String(n).padStart(2, "0");
  return `${String(day.getFullYear())}-${two(day.getMonth() + 1)}-${two(day.getDate())}`;
}

/** The name of a saved answer, without its ending: what was asked, of which release and graph, with which version, on
 *  which day. */
export function fileStem({ result, description, version, received }: Taken): string {
  const asked = result.query_id.replace(/[^A-Za-z0-9.-]+/g, "-").slice(0, 64);
  return [
    version ? `idtrack-${version.idtrack_version}` : "idtrack",
    description.organism,
    asked,
    `to-${String(result.to_release)}`,
    shortDigest(description),
    dayNumbers(received),
  ]
    .filter(Boolean)
    .join("_");
}

/** An answer's targets as a line writes them, at most five: "RACK1 (ENSG00000204628.14)"; an ID of another database
 *  with the gene it is of. */
function targetWords(result: ConversionResult): string[] {
  const seen = new Set<string>();
  const words = byAnswer(result)
    .filter((c) => c.best && !seen.has(c.target) && seen.add(c.target))
    .map((c) => {
      const symbol = symbolOf(result, c.gene);
      if (c.target === c.gene) return symbol ? `${symbol} (${c.gene})` : c.gene;
      return c.target === symbol ? `${symbol} (${c.gene})` : `${c.target} (${symbol ? `${symbol}, ` : ""}${c.gene})`;
    });
  return shortened(words);
}

/** Why an answer has no gene or no ID, in a few words. */
function noneWords({ result, parameters }: Taken): string {
  switch (toldStatus(result)) {
    case "not_found":
      return "not found";
    case "unknown_version":
      return "version not known";
    case "unresolved":
      return "no gene";
    case "no_target":
      return `no ${noIdWords(settingOf({ parameters }))}`;
    default:
      return "not converted";
  }
}

/** What the line warns of, after the answer: the genes beside it with a claim to the text; else the first of what the
 *  page says over the drawing ("also once a name of HBD and KRT89P"), and that other genes were not checked where that is
 *  not known. */
function cautionWords(result: ConversionResult): string {
  const rivals = (result.certainty?.rivals ?? []).map(({ gene }) => {
    const symbol = symbolOf(result, gene);
    return symbol ? `${symbol} (${gene})` : gene;
  });
  if (rivals.length) return `; ${joined(shortened(rivals))} can be meant too`;
  // The line names the genes of a tie itself.
  const [first] = weighedOf(result).filter((line) => line.first && line.code !== "tie_of_names");
  return [
    first ? `; ${first.lead.charAt(0).toLowerCase()}${first.lead.slice(1)}` : "",
    isUnchecked(result) ? "; whether another gene can be meant was not checked" : "",
  ].join("");
}

/** One line for a notebook: "GNB2L1 (Ensembl 93) → RACK1 (ENSG00000204628.14), Ensembl 116, June 2026, IDTrack 0.2.0,
 *  23 December 2026, https://…". */
export function notebookLine(taken: Taken): string {
  const { result, version, dates = NO_DATES, received } = taken;
  const read = result.read_at && rangeText(result.read_at) !== String(result.to_release);
  const targets = withoutId(result) ? [] : targetWords(result);
  const answer = !targets.length
    ? noneWords(taken)
    : `${result.tie && result.answer_genes.length > 1 ? "a tie of " : ""}${joined(targets)}${cautionWords(result)}`;
  const date = dateOf(dates, result.to_release);
  return [
    `${visibleCharacters(result.query_id)}${read && result.read_at ? ` (Ensembl ${rangeText(result.read_at)})` : ""} → ${answer}`,
    `Ensembl ${String(result.to_release)}`,
    date ? longMonthYear(date) : null,
    version ? `IDTrack ${version.idtrack_version}` : "IDTrack",
    dayWords(received),
    addressOf(taken),
  ]
    .filter(Boolean)
    .join(", ");
}

/** The sentence of a methods section that says this one answer, with its address, so that a reader of the paper can ask
 *  for it again. `[ref]` stands literally in it: IDTrack's reference goes there. */
export function methodsText(taken: Taken): string {
  const { result, description, version, dates = NO_DATES, received } = taken;
  const said = methodsWords(result, description, settingOf(taken), dates);
  const source = sourceInMethods({ address: addressOf(taken), digest: description.content_digest, day: received });
  return `${weInMethods(version)} ${said.slice(0, -1)} ${source}.`;
}

/** What gave an answer: the server, the graph and the request, saved beside it. */
export interface Provenance {
  organism: string;
  idtrack_version: string | null;
  idtrack_commit: string | null;
  api_version: string | null;
  graph: {
    content_digest: string | null;
    snapshot_release: number;
    build_date: string | null;
    built_by_idtrack: string | null;
    built_by_commit: string | null;
    format_version: number | string | null;
  };
  request: { method: "GET"; path: string; query: Record<string, string>; request_id: string | null };
  received_at: string;
  address: string;
  methods_sentence: string;
}

export function provenanceOf(taken: Taken, request: { apiUrl: string; requestId: string | null }): Provenance {
  const { description, version, received } = taken;
  const url = new URL(request.apiUrl, "http://server.invalid");
  return {
    organism: description.organism,
    idtrack_version: version?.idtrack_version ?? null,
    idtrack_commit: version?.idtrack_commit ?? null,
    api_version: version?.api_version ?? null,
    graph: {
      content_digest: description.content_digest,
      snapshot_release: description.snapshot_release,
      build_date: description.build_date ?? null,
      built_by_idtrack: description.package_version ?? null,
      built_by_commit: description.package_commit ?? null,
      format_version: description.format_version,
    },
    request: {
      method: "GET",
      path: url.pathname,
      query: Object.fromEntries(url.searchParams),
      request_id: request.requestId,
    },
    received_at: received.toISOString(),
    address: addressOf(taken),
    methods_sentence: methodsText(taken),
  };
}

/** The file of an answer: what gave it, then the answer exactly as the server sent it (`raw`). */
export function savedAnswer(provenance: Provenance, raw: string): string {
  return `{\n"provenance": ${JSON.stringify(provenance, null, 2)},\n"answer": ${raw.trim()}\n}\n`;
}
