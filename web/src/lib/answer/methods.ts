// The sentence of a methods section that says one answer: what was read and where, what it corresponds to and by what;
// then, where there is one, a short sentence with the other gene it can mean. A sentence for print names its genes by
// their IDs with versions, an organism by its scientific name and a release with its month.
import type { ConversionResult, GraphDescription } from "../../api/types";
import { withoutId } from "../noTarget";
import { organismName } from "../organismNames";
import { stableId } from "../pathReading";
import { releasesInMethods } from "../methods";
import { NO_DATES, releaseInMethods, type ReleaseDates } from "../releaseDates";
import type { ReleaseRange } from "../values";
import { byAnswer } from "./returned";
import { databaseIdWords, numberWords } from "../databases";
import { joined, visibleCharacters } from "./said";
import { isUnchecked } from "./untold";
import {
  contentMoved,
  contestedBy,
  decidedRoute,
  factsOf,
  nameLivesOn,
  returnOf,
  symbolOf,
  countedOf,
  weighedOf,
  type AnswerSetting,
} from "./words";

/** What was asked of the data, beside the identifier. */
export type MethodsSetting = Pick<AnswerSetting, "database" | "fromDatabase">;

const NUMBERS = ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];
const inWords = (n: number) => NUMBERS[n] ?? String(n);

/** At most five are written out. */
export const shortened = (words: readonly string[]): string[] =>
  words.length > 5 ? [...words.slice(0, 4), `${String(words.length - 4)} more`] : [...words];

/** What the target database calls its IDs, where an answer has none of it: the database that was asked for, which an
 *  answer without an ID does not name. */
export const noIdWords = (setting: MethodsSetting) =>
  setting.database ? databaseIdWords(setting.database) : "ID in the target database";

/** What was read, as what and where: "GNB2L1 (Homo sapiens) at Ensembl release 75 (February 2014)"; and that no release
 *  was given with it, or that the one given does not list it. */
function readWords(
  result: ConversionResult,
  { setting, organism, dates }: { setting: MethodsSetting; organism: string; dates: ReleaseDates },
  read: ReleaseRange,
): string {
  const { read_at_given: given } = result;
  const aside =
    given === null
      ? ", given without a release,"
      : result.read_at_fallback
        ? `, which ${releasesInMethods(NO_DATES, given)}, given with it, ${given.first === given.last ? "does" : "do"} not list,`
        : "";
  const as = setting.fromDatabase
    ? ` among the ${databaseIdWords(setting.fromDatabase)}s`
    : result.notes.some((n) => n.code === "bare_number") && result.from_databases.length
      ? ` as ${joined(result.from_databases.map(numberWords))}`
      : "";
  return `${visibleCharacters(result.query_id)} (${organism})${aside}${as} at Ensembl ${releasesInMethods(dates, read)}`;
}

/** A gene by its ID, with its symbol: "ENSG00000204628.14 (RACK1)". */
function geneNamed(result: ConversionResult, gene: string): string {
  const symbol = symbolOf(result, gene);
  return symbol ? `${gene} (${symbol})` : gene;
}

/** The one gene of an answer: "the gene RACK1, ENSG00000204628.14". */
function theGene(result: ConversionResult, gene: string): string {
  const symbol = symbolOf(result, gene);
  return symbol ? `the gene ${symbol}, ${gene}` : gene;
}

const genesNamed = (result: ConversionResult, genes: readonly string[]) =>
  joined(shortened(genes.map((gene) => geneNamed(result, gene))));

/** By what the gene was reached, where Ensembl's own history does not say it: ", by 5 of its 6 transcripts". */
function groundWords(result: ConversionResult): string {
  const f = factsOf(result);
  const content = f.best[0]?.content;
  const [read = ""] = result.answer_read;
  if (!f.here && decidedRoute(result) === "transcript_record" && content) {
    const [held, had] = content;
    const own = f.kind === "gene_id" ? { its: "its", of: "" } : { its: "the", of: ` of ${read}` };
    return held === had
      ? `, by ${had === 1 ? `${own.its} one transcript` : had === 2 ? `both ${own.its} transcripts` : `all ${String(had)} of ${own.its} transcripts`}${own.of}`
      : `, by ${String(held)} of ${own.its} ${String(had)} transcripts${own.of}`;
  }
  if (decidedRoute(result) === "inferred")
    return `, by a link that IDTrack infers from ${result.decided_by === "place" ? "their identical place" : "an identifier that both carried"}`;
  return "";
}

/** What speaks against an answer, a short sentence each: other evidence; the genes that the identifier can mean too, or
 *  that have it as a name; or that none was looked for. */
function besideWords(result: ConversionResult): string[] {
  const contested = contestedBy(result);
  const rivals = (result.certainty?.rivals ?? []).flatMap(({ gene }) =>
    contested?.genes.includes(gene) ? [] : [gene],
  );
  // What *Copy as one line* says too: "Also a name of BRIP1", "Also once the symbol of LSM8".
  const [first] = rivals.length ? [] : weighedOf(result).filter((line) => line.first && line.code !== "tie_of_names");
  const [, once, more] = /^Also (once )?((?:the|an?|listed) .+)$/.exec(first?.lead ?? "") ?? [];
  // "…, at release 75 too" tells it apart on the page, where the release read stands over it.
  const what = more?.replace(/, .* too$/, "");
  const past = once !== undefined || / at releases? \d+$/.test(what ?? "");
  return [
    contested
      ? `${capital(joined(contested.by))} ${contested.one ? "names" : "name"} ${genesNamed(result, contested.genes)} instead.`
      : result.agreement === "contested"
        ? "Other evidence contradicts this."
        : "",
    rivals.length
      ? `The identifier can also mean ${joined(shortened(rivals.map((g) => geneNamed(result, g))), "or")}.`
      : "",
    what ? `The identifier ${past ? "was" : "is"} ${once ?? ""}also ${what}.` : "",
    isUnchecked(result) ? "Whether it can mean another gene was not checked." : "",
  ].filter(Boolean);
}

const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** Why an answer of several genes is one, in a clause. */
function tieWords(result: ConversionResult): string {
  const f = factsOf(result);
  const noun = countedOf(result);
  if (contentMoved(result)) return `because its ID and its transcripts lead to different ${noun}s`;
  if (f.codes.has("answers_differ_in_range")) return `because it means different ${noun}s within these releases`;
  if (f.entries.length > 1)
    return `because it ${f.kind === "entry" ? "belongs to" : "names"} more than one ${noun} at ${f.read}`;
  switch (decidedRoute(result)) {
    case "inferred":
      return "by links that IDTrack infers with equal weight";
    case "transcript_record":
      return "because each has some of its transcripts";
    default:
      return result.change === "split" && !f.back
        ? "because Ensembl split the gene"
        : "because Ensembl’s gene history names each of them";
  }
}

/** What came of an identifier that was read and has no gene at the target release: a clause after it, and a sentence. */
function noGeneWords(result: ConversionResult, to: string, dates: ReleaseDates): string[] {
  const returns = returnOf(factsOf(result));
  if (returns !== null)
    return [
      ` and traced it to ${to}, which does not list it.`,
      `Release ${releaseInMethods(dates, returns)} lists it again.`,
    ];
  const name = nameLivesOn(result);
  return [
    ` and traced it to ${to}, where it leads to no gene.`,
    ...(name === null ? [] : [`There, ${name} is the symbol of ${joined(result.symbol_of)}.`]),
  ];
}

/** What came of an identifier that the data do not hold as it was asked: the sentence after "we". */
function notReadWords(result: ConversionResult, setting: MethodsSetting, data: string, at: string): string {
  const typed = visibleCharacters(result.query_id.trim());
  const looked = `looked up ${typed} in ${data},`;
  const kind = setting.fromDatabase ? databaseIdWords(setting.fromDatabase) : null;
  switch (result.status) {
    case "error":
      return `could not convert ${typed} to ${at}.`;
    case "unknown_version":
      return `${looked} which have no such version of ${stableId(typed) ?? typed}.`;
    case "unresolved": {
      const { codes } = factsOf(result);
      if (codes.has("not_an_id_of_database") && kind) return `${looked} where it is an Ensembl ID and no ${kind}.`;
      if (codes.has("never_active")) return `${looked} where it is recorded but listed at no release.`;
      return `${looked} where it ${kind ? `is no ${kind}` : `belongs to no gene at ${at}`}.`;
    }
    default:
      return `looked for ${typed} in ${data}, and did not find it.`;
  }
}

/** The sentences without the tool and the source, after "we": "read GNB2L1 (Homo sapiens) at Ensembl release 75 (February
 *  2014) and traced it to release 116 (June 2026), where it corresponds to the gene RACK1, ENSG00000204628.14." */
export function methodsWords(
  result: ConversionResult,
  description: GraphDescription,
  setting: MethodsSetting = {},
  dates: ReleaseDates = NO_DATES,
): string {
  const organism = organismName(description.organism);
  const { releases, snapshot_release: last } = description;
  const data = `the data of ${organism}, Ensembl ${releasesInMethods(NO_DATES, { first: releases[0] ?? last, last })}`;
  const { read_at: read, to_release: target, answer_genes: genes } = result;
  const to = `release ${releaseInMethods(dates, target)}`;
  if (!read) return notReadWords(result, setting, data, `Ensembl ${to}`);
  const given = `read ${readWords(result, { setting, organism, dates }, read)}`;
  if (!genes.length)
    return [`${given}${noGeneWords(result, to, dates)[0] ?? ""}`, ...noGeneWords(result, to, dates).slice(1)].join(" ");
  const there = read.first === target && read.last === target;
  const where = `${given}${there ? "" : ` and traced it to ${to}`}, where it corresponds`;
  if (withoutId(result)) {
    const [gene = "", ...more] = genes;
    return `${where} to ${more.length ? genesNamed(result, genes) : theGene(result, gene)}, which ${more.length ? "have" : "has"} no ${noIdWords(setting)}.`;
  }
  const database = result.final_database && result.final_database !== "ensembl_gene" ? result.final_database : null;
  const ids = [...new Set(byAnswer(result).flatMap((c) => (c.best ? [c.target] : [])))];
  const kind = database === null ? "" : `${databaseIdWords(database)}${ids.length === 1 ? "" : "s"}`;
  const those = ids.length > 5 ? `${String(ids.length)} ${kind}` : `the ${kind} ${joined(ids)}`;
  const [gene = ""] = genes;
  const answer =
    genes.length > 1
      ? ` equally to ${inWords(genes.length)} ${countedOf(result)}s, ${genesNamed(result, genes)}${database ? `, with ${those}` : ""}, ${tieWords(result)}`
      : ` to ${database === null ? "" : `${those} of `}${ids.includes(symbolOf(result, gene) ?? "") ? gene : theGene(result, gene)}${groundWords(result)}`;
  return [`${where}${answer}.`, ...besideWords(result)].join(" ");
}
