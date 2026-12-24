// An answer in plain words: what became of the identifier (the answer's first sentence), what came back (its status),
// how the gene was reached (its route), how sure that is (its agreement), and what a reader should weigh (its notes).
// Pure functions of the api's own fields. A sentence never says more than those do: an inferred link is said as what
// was found and never as "is now", a tie names its genes and ranks none, and an answer read at the target release
// claims no agreement. One identifier and a row of a list say an answer from here, so that it reads the same in both.
import type { Candidate, ConversionResult, Note } from "../../api/types";
import { formSaid } from "./forms";
import { databaseIdWords, databaseLabel, isEnsembl, NCBI_NUMBERS, numberWords } from "../databases";
import { toldStatus, withoutId } from "../noTarget";
import { groupedInteger, inWords, plural } from "../numbers";
import { featureOf, idKind, otherOrganismId } from "../otherOrganism";
import { stableId } from "../path/steps";
import { prose } from "../prose";
import { dateOf, NO_DATES, type ReleaseDates } from "../releaseDates";
import { rangeText } from "../values";
import { countedAs } from "./count";
import {
  aloneAt,
  briefOf,
  CLONE_NAMES,
  datedReleases,
  geneSaid,
  giverOf,
  hadThen,
  ownerOf,
  hasAtTarget,
  hasNow,
  hasSymbolOf,
  holderOf,
  kindAt,
  leadOf,
  othersOf,
  ownOf,
  partOf,
  recordOf,
  releasesOf,
  sameLetters,
  symbolWords,
  toldAlike,
  toldOf,
  wasSymbol,
  type Covered,
  type Holder,
  type NameKind,
  type NameRecord,
} from "./record";
import { joined, saidJoined, unique, visibleCharacters, type Said, type Word } from "./said";
import { isUnchecked, isUntold } from "./untold";

// --- What an answer holds -------------------------------------------------------------------------------------------

/** What was typed: a gene's own ID, an ID of one of its transcripts or proteins, a name of it, or an entry of a
 *  database. */
export type AskedKind = "gene_id" | "transcript" | "protein" | "name" | "entry";

export interface Facts {
  result: ConversionResult;
  asked: Word;
  kind: AskedKind;
  /** The candidates of the answer, and its genes (a gene without an ID in the target database is one of them). */
  best: Candidate[];
  genes: readonly string[];
  /** The genes the identifier was read as, of those the answer rests on, without their versions. */
  entries: string[];
  codes: ReadonlySet<string>;
  /** The answer is at an earlier release than the one read. */
  back: boolean;
  /** Read at the target release itself: nothing was followed. */
  here: boolean;
  /** The target is the last release of the data: only then is a sentence about it one about now. */
  today: boolean;
  /** The identifier was read at the last release of the data. */
  readToday: boolean;
  /** The target release, and the release or releases read, as a sentence says them. */
  target: string;
  read: string;
  /** Who had the text, and when (./record.ts); null where it is no name, or the answer came without it. */
  record: NameRecord | null;
  /** How a sentence names a gene of the answer. */
  names: Pick<NameRecord, "text" | "symbolOf">;
  /** The genes beside the answer that have a claim to the text of their own, and what the claims are. */
  rivals: readonly { gene: string; claims: readonly string[] }[];
}

/** A gene's symbols at the target release ("A,B" where its database gives several). */
export const symbolOf = (
  { symbols, graph_id, query_id = "" }: Pick<ConversionResult, "symbols"> & Partial<Asking>,
  gene: string,
): string | null => symbolWords(symbols[gene], graph_id ?? query_id);

/** What the genes of an answer are counted as (./count.ts): as gene IDs too where their symbols could not be told. */
export const countedOf = (
  result: Pick<ConversionResult, "answer_genes" | "symbols"> & Partial<Pick<ConversionResult, "not_added">>,
): "gene" | "gene ID" =>
  isUntold(result, "symbols") ? "gene ID" : countedAs(result.answer_genes.map((gene) => result.symbols[gene] ?? null));

/** All of them, counted: "2 genes", "2 gene IDs". */
const genesOfAnswer = (result: Parameters<typeof countedOf>[0]): string =>
  plural(result.answer_genes.length, countedOf(result));

/** What was asked: the text as it was typed, and as it was read. */
type Asking = Pick<ConversionResult, "query_id" | "graph_id">;

/** The name Ensembl shows for a gene without a symbol at the target release; null where it shows none. */
const shownNameOf = (result: ConversionResult, gene: string): string | null => result.display_names[gene]?.name ?? null;

/** "release 93", "releases 74 to 76". */
function releaseWords(range: { first: number; last: number }): string {
  return range.first === range.last
    ? `release ${String(range.first)}`
    : `releases ${String(range.first)} to ${String(range.last)}`;
}

/** The match of an identifier is as a synonym: a name a database records beside the gene's own. */
export const isSynonym = (match: string | null) => match?.split(":").includes("synonym") ?? false;

/** The identifier is a record of LRG, read as the gene it describes. */
const isLrg = (result: ConversionResult) => result.match?.split(":").includes("lrg") ?? false;

/** Whether two texts are one name but for letter case and the marks between its parts. */
const sameName = (a: string, b: string) =>
  a.replace(/[-_.\s]/g, "").toUpperCase() === b.replace(/[-_.\s]/g, "").toUpperCase();

/** The runs of releases at which a name, the identifier where none is given, was the gene's symbol, as symbol databases
 *  gave it (the gene's life, with the path); IDTrack writes an identifier it read without letter case in capitals. */
function symbolRuns(
  result: ConversionResult,
  gene: string,
  text = result.graph_id ?? result.query_id,
): (readonly [number, number])[] {
  const name = text.toUpperCase();
  return (result.path?.lives.find((l) => l.gene === stableId(gene))?.names ?? [])
    .filter((n) => n.name.toUpperCase() === name)
    .flatMap((n) => n.releases)
    .map(([first, last]) => [first, last] as const);
}

/** The releases at which the identifier was the gene's symbol, where it no longer is at the target release: from the
 *  gene's life; for an answer without its path, from the releases at which the identifier itself was read as a name
 *  that answers this gene. */
function symbolSpan(result: ConversionResult, gene: string): [number, number] | null {
  const runs = result.path
    ? symbolRuns(result, gene)
    : result.other_readings
        .filter((o) => o.reason === "other_release" && o.match === "exact" && o.genes.includes(gene))
        .map((o) => [o.releases[0] ?? Infinity, o.releases[o.releases.length - 1] ?? Infinity] as const);
  const first = runs[0]?.[0];
  const last = runs[runs.length - 1]?.[1];
  return first !== undefined && last !== undefined && last < result.to_release ? [first, last] : null;
}

function kindOf(result: ConversionResult, best: readonly Candidate[]): AskedKind {
  const read = result.graph_id ?? result.query_id;
  const feature = featureOf(read);
  if (feature === "transcript" || feature === "protein") return feature;
  if (feature === "gene" || best.some((c) => stableId(c.entry_gene) === stableId(read))) return "gene_id";
  // A number stands for an entry of a database, whatever holds it; so does an identifier no database gives as a name.
  if (/^\d+(?:\.\d+)?$/.test(read) || isLrg(result)) return "entry";
  const named =
    isSynonym(result.match) ||
    result.from_databases.some((database) => /\b(?:symbol|name)\b/i.test(database)) ||
    best.some((c) => c.display_name || c.authority) ||
    (result.path?.lives.some((l) => symbolRuns(result, l.gene).length > 0) ?? false);
  return named ? "name" : "entry";
}

/** An answer as its sentences ask it. */
export function factsOf(result: ConversionResult, covered: Covered = {}): Facts {
  const { latest } = covered;
  const best = result.candidates.filter((c) => c.best);
  const read = result.read_at;
  return {
    result,
    asked: { asked: visibleCharacters(result.query_id) },
    kind: kindOf(result, best),
    best,
    genes: result.answer_genes,
    entries: unique(result.answer_read.map(stableId)),
    codes: new Set(result.notes.map((n) => n.code)),
    back: read !== null && read.first > result.to_release,
    here: result.decided_by === "same_release" || (read?.first === result.to_release && read.last === read.first),
    today: latest !== undefined && result.to_release >= latest,
    readToday: latest !== undefined && read !== null && read.last >= latest,
    target: `release ${String(result.to_release)}`,
    read: read ? releaseWords(read) : "",
    record: recordOf(result, covered),
    names: { text: visibleCharacters(result.query_id.trim()), symbolOf: (gene) => symbolOf(result, gene) },
    rivals: result.certainty?.rivals ?? [],
  };
}

/** Whether an answer stands as it is, and nothing known speaks for another gene. */
const isSettled = ({ certainty }: ConversionResult) => certainty?.code === "settled";

/** NCBI's number in a name that NCBI makes of it for a gene without a symbol ("LOC7157"); null: the text is no such name. */
export const numberInName = ({ graph_id: name }: Pick<ConversionResult, "graph_id">): string | null =>
  /^LOC(\d+)$/.exec(name ?? "")?.[1] ?? null;

/** The gene's symbol is the name asked: the symbol alone would then say nothing, or something else. */
const isAsked = (f: Facts, symbol: string) => sameName(symbol, f.result.graph_id ?? f.result.query_id);

/** A gene in a sentence: by its symbol where it has one, else by its ID; by its ID where an ID was typed, and with it
 *  where its symbol is the name typed. */
function called(f: Facts, gene: string): Said {
  const symbol = f.kind === "gene_id" ? null : symbolOf(f.result, gene);
  const id: Word = { id: stableId(gene) };
  if (symbol === null) return [id];
  return isAsked(f, symbol) ? [{ symbol }, " (", id, ")"] : [{ symbol }];
}

/** A gene of the target release in a sentence about another release: with the release that calls it so, where that is
 *  not the last one. */
function calledLater(f: Facts, gene: string): Said {
  const words = called(f, gene);
  return f.today || words.length > 1 || typeof words[0] !== "object" || !("symbol" in words[0])
    ? words
    : ["the gene called ", ...words, ` at ${f.target}`];
}

/** A sentence about the target release: `now` where that is the last release of the data, else `then` with its
 *  release, since what held at an earlier one may hold no more. */
function dated(f: Facts, now: Said, then: Said = now): Said {
  return f.today ? now : [`At ${f.target}, `, ...then];
}

// --- What became of it ----------------------------------------------------------------------------------------------

/** The share of the read gene's transcripts by which it leads to a gene, in words: "its one transcript", "6 of its 7
 *  transcripts", "the protein of 1 of its 3 transcripts"; the verb agrees with it. */
export function shareOf(
  result: ConversionResult,
  candidate: Candidate | null | undefined,
): { words: string; one: boolean } {
  if (!candidate?.content) return { words: "its transcripts", one: false };
  const [held, had] = candidate.content;
  const proteins = byProteins(result, candidate);
  if (had === 1) return { words: `its one ${proteins ? "protein" : "transcript"}`, one: true };
  const what = proteins ? "proteins" : "transcripts";
  if (held === had) return { words: had === 2 ? `both its ${what}` : `all ${String(had)} of its ${what}`, one: false };
  const share = `${String(held)} of its ${String(had)} transcripts`;
  return { words: proteins ? `the ${held === 1 ? "protein" : "proteins"} of ${share}` : share, one: held === 1 };
}

/** Whether the transcripts themselves are gone, and only their proteins lead from the gene read to a gene. */
export function byProteins({ evidence }: ConversionResult, { gene, entry_gene: read }: Candidate): boolean {
  const kinds = evidence.filter((row) => row.gene === gene && row.entry_gene === read).map((row) => row.kind);
  return (
    kinds.some((kind) => kind === "kept_translation" || kind === "translation_history") &&
    !kinds.some((kind) => kind === "kept_transcript" || kind === "transcript_history")
  );
}

/** How the transcripts of the gene read lead to genes: they are there (`kept`), or they have ended, and Ensembl's record
 *  replaces each by one that is there (`replaced`), or some of each. A row of a list holds no evidence, and says it by
 *  its kinds. */
function passageOf({ evidence }: ConversionResult, candidates: readonly Candidate[]): "kept" | "replaced" | "both" {
  const kinds = candidates.flatMap(({ gene, entry_gene: read, links }) => {
    const rows = evidence.filter((row) => row.votes && row.gene === gene && row.entry_gene === read);
    return rows.length ? rows.map((row) => row.kind) : links;
  });
  const kept = kinds.some((kind) => kind === "kept_transcript" || kind === "kept_translation");
  const replaced = kinds.some((kind) => kind === "transcript_history" || kind === "translation_history");
  return kept && replaced ? "both" : replaced ? "replaced" : "kept";
}

/** That transcripts of the gene read, which the sentence has named (`one`: a single one), are in some genes at the target
 *  release, or that others replaced them there. `plain`: the sentence says the release itself. */
function passedInto(
  f: Facts,
  candidates: readonly Candidate[],
  where: Said,
  { one, plain = false }: { one: boolean; plain?: boolean },
): Said {
  const how = passageOf(f.result, candidates);
  const [first] = candidates;
  const what = first && byProteins(f.result, first) ? "protein" : "transcript";
  const those = one ? `a ${what}` : `${what}s`;
  const replaced = f.back ? "replaced" : `${one ? "was" : "were"} replaced by`;
  if (how === "replaced") return [` ${replaced} ${those} of `, ...where];
  const held = plain ? (one ? "is" : "are") : heldVerb(f, one);
  return [` ${held} in `, ...where, ...(how === "both" ? [`, or ${replaced} ${those} there`] : [])];
}

/** The last release that lists the gene ID the inferred or derived link leaves; null where the answer does not say. */
function lastListed(f: Facts, gene: string): number | null {
  const life = f.result.path?.lives.find((l) => l.gene === stableId(gene));
  // Without the path, an ID asked without a release was read at the last release that lists it; an ID typed with a
  // version, at the last of that version.
  const typed = f.result.query_id.trim();
  const whole = f.kind === "gene_id" && typed === stableId(typed) && !f.result.read_at_given;
  const read = whole ? f.result.read_at?.last : undefined;
  const last = life?.active[life.active.length - 1]?.[1] ?? read ?? null;
  return last !== null && last < f.result.to_release ? last : null;
}

/** The gene ID the best path's first inferred link leaves: the ID at which Ensembl's history ends. */
function endOf(f: Facts): string | null {
  const steps = f.result.path?.steps;
  const first = f.best[0];
  if (!steps || !first) return f.entries.length === 1 ? (f.entries[0] ?? null) : null;
  const taken = first.path.map((i) => steps[i]);
  const at = taken.find((s) => s?.kind === "shared_identifier" || s?.kind === "same_coordinates");
  return at?.source ? stableId(at.source) : null;
}

/** The subject of a sentence about the gene the identifier was read as. */
function readGene(f: Facts, capital = true): Said {
  if (f.kind === "gene_id") return [f.asked];
  const the = capital ? "The" : "the";
  return f.kind === "name" && !f.here
    ? [`${the} gene called `, f.asked, ` at ${f.read}`]
    : [`${the} gene of `, f.asked];
}

/** "was retired after release 75": the gene ID ended there and Ensembl's record names no gene after it. */
function retiredWords(f: Facts, gene: string | null): string {
  const last = gene === null ? null : lastListed(f, gene);
  const said = f.kind === "name" && last === f.result.read_at?.last;
  return last === null || said ? "was retired" : `was retired after release ${String(last)}`;
}

/** The identifiers that the link through a shared identifier used, for a gene of the answer. */
function sharedIdentifiers(result: ConversionResult, genes: readonly string[]): string[] {
  return unique(
    result.evidence
      .filter((e) => e.kind === "shared_identifier" && e.votes && genes.includes(e.gene))
      .flatMap((e) => e.objects),
  );
}

/** An answer through an inferred link: where Ensembl's history ends, and what IDTrack found there. */
function inferredWords(f: Facts, place: boolean): Said {
  const end = endOf(f);
  const chain = f.genes.length <= 3 ? saidJoined(f.genes.map((g) => called(f, g))) : [genesOfAnswer(f.result)];
  const shared = sharedIdentifiers(f.result, f.genes);
  const one = shared[0];
  const found: Said = place
    ? f.back
      ? [...chain, " lay at the same place."]
      : [...(f.today ? [] : [`at ${f.target}, `]), ...chain, " lies at the same place."]
    : shared.length === 1 && one !== undefined
      ? [...chain, ` carried the same identifier, ${one}.`]
      : [...chain, " carried the same identifiers."];
  if (f.back)
    return [`Ensembl’s history of `, ...readGene(f, false), ` does not reach back to ${f.target}; `, ...found];
  const entry = f.entries.length === 1 ? f.entries[0] : undefined;
  if (end !== null && end === entry) return [...readGene(f), ` ${retiredWords(f, end)}; `, ...found];
  const last = end === null ? null : lastListed(f, end);
  return [
    "Ensembl’s history of ",
    ...readGene(f, false),
    last === null ? " ends; " : ` ends at release ${String(last)}; `,
    ...found,
  ];
}

/** An answer by the transcripts of the gene read, where Ensembl names no one successor of the gene. */
function transcriptWords(f: Facts, gene: string): Said {
  const { words, one } = shareOf(f.result, f.best[0]);
  const where: Said = [...passedInto(f, f.best.slice(0, 1), called(f, gene), { one }), "."];
  if (f.result.record_answer?.length === 0 && !f.back) {
    const when = f.today ? "" : `at ${f.target}, `;
    return [...readGene(f), ` ${retiredWords(f, f.entries[0] ?? null)}; ${when}${words}`, ...where];
  }
  const start = f.today ? words.charAt(0).toUpperCase() + words.slice(1) : `At ${f.target}, ${words}`;
  return [start.replace(/(^| )its /, "$1the ").replace(/^Its /, "The "), " of ", ...readGene(f, false), ...where];
}

/** "are now", "were": transcripts of the gene read in another gene at the target release. */
function heldVerb(f: Facts, one: boolean): string {
  if (f.back) return one ? "was" : "were";
  return `${one ? "is" : "are"}${f.today ? " now" : ""}`;
}

/** What else passed into the answer's line, or left it: "another gene", "28 other genes". */
function genesOfNote(f: Facts, code: "merged" | "split"): string {
  const mine = new Set([...f.genes, ...f.entries].map(stableId));
  const note = f.result.notes.find((n) => n.code === code);
  const others = unique((note?.genes ?? []).map(stableId)).filter((g) => !mine.has(g)).length;
  return others > 1 ? `${groupedInteger(others)} other genes` : others === 1 ? "another gene" : "other genes";
}

/** The same with its verb: "another gene was merged into it", "28 other genes were merged into it". */
function mergedInto(f: Facts, code: "merged" | "split", later = ""): string {
  const others = genesOfNote(f, code);
  return `${others} ${others === "another gene" ? "was" : "were"} ${later}merged into it`;
}

/** The gene ID typed as it holds for the gene of the answer: without the version typed where the gene has another one at
 *  the target release, which `version` then says ("its version is now 8"). */
function keptId(f: Facts, gene: string): { asked: Word; version: string | null } {
  const typed = f.result.query_id.trim();
  const version = /\.(\d+)$/.exec(gene)?.[1];
  if (version === undefined || typed === stableId(typed) || typed === gene) return { asked: f.asked, version: null };
  return {
    asked: { asked: visibleCharacters(stableId(typed)) },
    version: `its version ${f.back ? "was" : f.today ? "is now" : "is"} ${version}`,
  };
}

/** What else is said of the gene after its sentence: "; its version is now 8, and another gene was merged into it". */
const besides = (parts: readonly (string | null)[]) => {
  const said = parts.filter((part) => part !== null);
  return said.length ? `; ${said.join(", and ")}` : "";
};

/** One gene of which a gene ID was typed. */
function geneIdWords(f: Facts, gene: string): Said {
  const { result, back, here } = f;
  const symbol = symbolOf(result, gene);
  const id: Word = { id: stableId(gene) };
  const same = f.entries.includes(stableId(gene));
  const change = result.change;
  if (!same) {
    const { asked } = f;
    const merged = change === "merged" ? mergedInto(f, "merged") : null;
    if (back) return dated(f, [asked, " had the ID ", id, besides([laterMerged(f)]), "."]);
    if (change === "split") return ["Ensembl split ", asked, "; ", id, " is the answer among its genes."];
    return dated(
      f,
      [asked, " is now ", id, besides([merged]), "."],
      [asked, " has the ID ", id, besides([merged]), "."],
    );
  }
  const { asked, version } = keptId(f, gene);
  if (back)
    return dated(f, [
      asked,
      ...(symbol ? [" was already the ID of ", { symbol }] : [" was already in use"]),
      besides([version, laterMerged(f)]),
      ".",
    ]);
  const unknown = isUntold(result, "symbols");
  if (here)
    return dated(
      f,
      symbol
        ? [asked, " is the ID of ", { symbol }, "."]
        : unknown
          ? [asked, " is in use."]
          : [asked, " is a gene without an official symbol", ...shownAs(f, gene, ", which Ensembl shows as "), "."],
    );
  return dated(f, [
    asked,
    ...(symbol
      ? [" is still the ID of ", { symbol }]
      : unknown
        ? [" is still in use"]
        : [
            " is still in use, for a gene without an official symbol",
            ...shownAs(f, gene, ", which Ensembl shows as "),
          ]),
    besides([
      version,
      change === "merged"
        ? mergedInto(f, "merged")
        : change === "split"
          ? `Ensembl split ${genesOfNote(f, "split")} from it`
          : null,
    ]),
    ".",
  ]);
}

/** Going back over a merge, the genes that were still apart: "another gene was later merged into it". */
const laterMerged = (f: Facts) => (f.back && f.result.change === "split" ? mergedInto(f, "split", "later ") : null);

/** One gene, where the name typed is the official symbol of another gene at the target release, which the second half of
 *  the sentence names (`rivalWords`). */
function reassignedWords(f: Facts, gene: string): Said {
  const { asked } = f;
  if (!f.here) return hadWords(f, gene);
  if (isSynonym(f.result.match)) return dated(f, [asked, " is a synonym of ", ...called(f, gene), "."]);
  return dated(f, ["Ensembl shows ", { id: stableId(gene) }, " as ", asked, "."]);
}

/** One gene that a name was typed of. The sentence names the gene by what the name typed does not say: by its symbol
 *  where that is another ("GNB2L1 is now RACK1."), and by its ID where the name is the symbol itself. */
function nameWords(f: Facts, gene: string): Said {
  const { result, asked, back, here } = f;
  const symbol = symbolOf(result, gene);
  const id: Word = { id: stableId(gene) };
  const name = result.graph_id ?? result.query_id;
  const typed = result.query_id.trim();
  const synonym = isSynonym(result.match);
  const same = f.entries.includes(stableId(gene));
  const moved = same ? "" : ", under a new gene ID";
  if (result.change === "reassigned") return reassignedWords(f, gene);
  if (isUntold(result, "symbols")) return idOfNameWords(f, gene);
  if (back) {
    const later = besides([laterMerged(f)]);
    if (!same) return dated(f, [asked, " had the gene ID ", id, later, "."]);
    if (symbol && !sameName(symbol, name)) {
      if (tookOver(f, gene, symbol)) return dated(f, [asked, " was called ", { symbol }, later, "."]);
      return synonym ? [asked, " is another name of ", ...calledLater(f, gene), "."] : hadWords(f, gene);
    }
    return dated(f, [asked, symbol ? " was already the symbol of " : " already named ", id, later, "."]);
  }
  if (symbol && sameName(symbol, name)) {
    const merged = besides([result.change === "merged" ? mergedInto(f, "merged") : null]);
    if (typed !== symbol) return dated(f, [asked, " is ", { symbol }, moved, "."]);
    if (here) return dated(f, [asked, " is the symbol of ", id, "."]);
    if (!same) return dated(f, [asked, " has a new gene ID, ", id, merged, "."]);
    return synonym || !wasItsSymbol(f)
      ? dated(f, [asked, " is now the symbol of ", id, "."], [asked, " is the symbol of ", id, "."])
      : dated(f, [asked, " is still the symbol of ", id, merged, "."]);
  }
  if (symbol) {
    if (tookOver(f, gene, symbol))
      return dated(f, [asked, " is now ", { symbol }, moved, "."], [asked, " is called ", { symbol }, moved, "."]);
    return here || (synonym && stillHas(f))
      ? dated(f, [asked, " is another name of ", { symbol }, moved, "."])
      : hadWords(f, gene);
  }
  return unnamedWords(f, gene, formerSymbol(f, gene));
}

/** The same of a gene whose symbol could not be told: what the name is, or was, to its ID. */
function idOfNameWords(f: Facts, gene: string): Said {
  if (!f.here) return hadWords(f, gene);
  return dated(f, [f.asked, ` is ${asWhat(f)} of `, { id: stableId(gene) }, "."]);
}

/** Whether the gene of the answer has the text at the target release still. A settled answer of a list comes without the
 *  record of its text, and is of a gene that has it, but for a name made of a number: that is settled by the number. */
const stillHas = ({ result, record }: Facts) =>
  record === null
    ? isSettled(result) && numberInName(result) === null
    : ownOf(result, record).some((holder) => hasAtTarget(holder, record));

/** Whether the name typed was the gene's symbol before the target release. */
const formerSymbol = (f: Facts, gene: string) =>
  symbolSpan(f.result, gene) !== null || f.entries.some((entry) => symbolRuns(f.result, entry).length > 0);

/** The other genes whose symbol the name typed is at the target release: a gene that has passed it on. */
const symbolElsewhere = (f: Facts) =>
  f.result.symbol_of.filter((gene) => !f.genes.some((g) => stableId(g) === stableId(gene)));

/** Whether the gene's symbol was the name typed and is now another, which "X is now Y" says. The name was its symbol at
 *  the release read or, where it was read as another name of the gene, before that and no other gene's since. It is no
 *  other gene's symbol at the target release, and no note or other evidence says that another gene is meant. */
function tookOver(f: Facts, gene: string, symbol: string): boolean {
  const { result, codes, entries } = f;
  const { read_at: read } = result;
  if (isUntold(result, "certainty", "symbol_of", "path.lives")) return false;
  if (f.rivals.length || symbolElsewhere(f).length || codes.has("name_elsewhere") || result.agreement === "contested")
    return false;
  const runs = [gene, ...entries].flatMap((g) => symbolRuns(result, g));
  // A gene can have two symbols at once, and then neither took over from the other.
  const both = (at: number) =>
    [gene, ...entries].some((g) => symbolRuns(result, g, symbol).some(([first, last]) => first <= at && at <= last));
  if (read !== null && !f.here && !isSynonym(result.match) && wasOf(f) === "symbol") {
    // Read over a range of releases, the last of them at which the name was the symbol.
    const within = runs.map((run) => Math.min(run[1], read.last)).filter((at) => at >= read.first);
    return !both(within.length ? Math.max(...within) : read.last);
  }
  const last = symbolSpan(result, gene)?.[1] ?? (runs.length ? Math.max(...runs.map((run) => run[1])) : null);
  return (
    last !== null &&
    !both(last) &&
    !result.other_readings.some(
      (o) =>
        o.reason === "other_release" &&
        o.match === "exact" &&
        !o.genes.includes(gene) &&
        Math.max(...o.releases) > last,
    )
  );
}

/** Whether an identifier is a name of its gene, and no ID or accession of it. */
export const isGeneName = (result: ConversionResult): boolean => factsOf(result).kind === "name";

/** Whether a name's gene has another symbol now, as its sentence says it ("GNB2L1 is now RACK1."). A gene that
 *  took the place of a retired one, by its transcripts or by an inferred link, is another gene, and its symbol no new
 *  name of the first. */
export function isRenamed(result: ConversionResult): boolean {
  const f = factsOf(result);
  const [gene] = f.genes;
  if (gene === undefined || f.genes.length > 1 || f.kind !== "name") return false;
  if (["content", "place", "shared_identifier"].includes(result.decided_by ?? "")) return false;
  const symbol = symbolOf(result, gene);
  return symbol !== null && !sameName(symbol, result.graph_id ?? result.query_id) && tookOver(f, gene, symbol);
}

/** "At release 75, TAF9 was the symbol of the gene now called AK6": what a name was to a gene that goes by another now.
 *  Where the gene read had both names at once, the sentence says so: it stood for two genes of today. */
function hadWords(f: Facts, gene: string): Said {
  const { result, asked, today, target } = f;
  const symbol = symbolOf(result, gene);
  const id: Word = { id: stableId(gene) };
  const at = `At ${f.read}, `;
  const shared = symbolsShared(f);
  if (shared !== null) {
    const now: Said = symbol === null ? [id] : [{ symbol }];
    const both: Said =
      shared.length === 1
        ? ["one gene had both symbols, ", asked, " and ", { symbol: shared[0] ?? "" }]
        : ["one gene had ", asked, ` and ${inWords(shared.length)} other symbols`];
    return [at, ...both, "; it is ", ...now, today ? " now." : ` at ${target}.`];
  }
  const had = asWhat(f);
  const verb = f.back ? "is" : "was";
  if (f.entries.includes(stableId(gene))) {
    const which: Said =
      symbol === null
        ? [id]
        : [today ? "the gene now called " : "the gene called ", { symbol }, today ? "" : ` at ${target}`];
    return [at, asked, ` ${verb} ${had} of `, ...which, "."];
  }
  const [entry, ...more] = f.entries;
  const old: Said = entry === undefined || more.length ? ["another gene ID"] : [{ id: entry }];
  return [at, asked, ` ${verb} ${had} of `, ...old, ", which leads to ", ...calledLater(f, gene), "."];
}

/** What the text was to the gene it was read as, in a sentence. */
const asWhat = (f: Facts) =>
  wasOf(f) === "symbol" ? "the symbol" : isSynonym(f.result.match) ? "a synonym" : "a name";

/** Whether a name authority gives the text to the gene of the answer as its symbol. */
const fromAuthority = ({ candidates }: ConversionResult) =>
  candidates.some(({ best, entry_databases: databases }) => best && databases.some((one) => / symbol$/i.test(one)));

/** What the text was to the gene it was read as, at the releases read: a database can give a gene a name that its
 *  organism's authority does not call it by. A settled answer of a list comes without that record, and is told by the
 *  databases that the text was read from. */
function wasOf({ result, record, entries }: Facts): NameKind | null {
  const read = result.read_at;
  if (!record || !read) {
    if (isSynonym(result.match)) return "synonym";
    return fromAuthority(result) ? "symbol" : "name";
  }
  const kinds = entries.map((id) => kindAt(record, id, read.first, read.last));
  return kinds.includes("symbol") ? "symbol" : (kinds.find((kind) => kind !== null) ?? null);
}

/** Whether the text was the symbol of the gene read. At the release read, the authority may have given it to a gene ID
 *  since merged into this one, whose symbol it was before. */
function wasItsSymbol(f: Facts): boolean {
  const { result, record, entries } = f;
  if (wasOf(f) === "symbol") return true;
  const last = result.read_at?.last;
  if (!record || last === undefined || !fromAuthority(result)) return false;
  return entries.some((id) => kindAt(record, id, 0, last) === "symbol");
}

/** The other symbols that the gene read had beside the name typed, at the release read; null where it had none. */
function symbolsShared({ result, kind }: Facts): string[] | null {
  if (kind !== "name") return null;
  const then = result.symbols_read.filter((one) => one.release === result.read_at?.last).map((one) => one.symbol);
  const others = unique(then).filter((symbol) => !sameName(symbol, result.graph_id ?? result.query_id));
  return others.length && others.length < unique(then).length ? others : null;
}

/** Whether a gene beside the answer is called as the answer's is: only its ID tells the two apart. */
const sharesSymbol = (f: Facts, symbol: string | null) =>
  symbol !== null && f.genes.some((gene) => symbolOf(f.result, gene) === symbol);
const byIdAlone = (record: NameRecord): NameRecord => ({ ...record, symbolOf: () => null });

/** The last release that lists the gene ID that was read, of one that leads to no gene. */
function lastReleaseWords(f: Facts): string {
  const [read, ...more] = lostIds(f);
  const last = read === undefined || more.length ? null : lastListed(f, read);
  return last === null ? "its last release" : `release ${String(last)}`;
}

/** The second half of a first sentence that another gene has a claim to: which gene, and why, in the words of the
 *  strongest claim. Null where no other gene has one. */
function rivalWords(f: Facts): Said | null {
  const { result, record, asked, today, target } = f;
  const [rival] = f.rivals;
  const because = new Set(result.certainty?.because);
  if (rival === undefined) {
    if (because.has("ended")) return [`; ${endedWords(f)} had the name longer`];
    return because.has("other_entry") ? ["; that gene has another entry now"] : null;
  }
  const claims = new Set(rival.claims);
  const id: Word = { id: stableId(rival.gene) };
  const symbol = symbolOf(result, rival.gene);
  const now = today ? " now" : ` at ${target}`;
  if (claims.has("symbol_today")) return symbolWordsOf(f, rival.gene);
  if (claims.has("number_in_name"))
    return [`; NCBI gene ${numberInName(result) ?? ""} leads to `, ...ofNumberSaid(f), today ? "" : ` at ${target}`];
  if (claims.has("last_release"))
    return [`; read at ${lastReleaseWords(f)}, it leads to `, ...geneSaid(f.names, rival.gene)];
  if (rival.gene === geneOfItself(f)) return ["; it is in ", ...(symbol === null ? [id] : [{ symbol }]), now];
  const holder = record ? holderOf(record, rival.gene) : undefined;
  // "it" is the text only where the sentence before is about it alone.
  const isIt = f.genes.length === 1 && ["record", "same_release"].includes(result.decided_by ?? "");
  if (record && holder && ["name_at_date", "name_today", "named_longest", "copy"].some((claim) => claims.has(claim)))
    return ["; ", ...briefOf(sharesSymbol(f, symbol) ? byIdAlone(record) : record, holder, isIt ? null : asked)];
  const read = result.symbols_read.find((one) => one.symbol_of.includes(rival.gene));
  if (claims.has("symbol_read") && read && f.genes.some((gene) => symbolOf(result, gene) === read.symbol))
    return ["; ", id, " is ", { symbol: read.symbol }, " too"];
  if (claims.has("symbol_read") && read)
    return [`; its symbol at release ${String(read.release)}, `, { symbol: read.symbol }, ", is ", id, now];
  const who: Said = symbol === null || isAsked(f, symbol) ? [id] : [{ symbol }];
  const contested = contestedBy(result);
  if (contested) return [`; ${joined(contested.by)} ${contested.one ? "names" : "name"} `, ...who];
  return ["; ", ...who, " can be meant too"];
}

/** The genes that the number in a name leads to, where they are others than the answer's. */
const ofNumber = (f: Facts) => f.rivals.filter(({ claims }) => claims.includes("number_in_name"));

/** The same by their symbols, or by their IDs where a symbol would not tell them from each other or from the answer. */
function ofNumberSaid(f: Facts): Said {
  const genes = ofNumber(f).map(({ gene }) => gene);
  if (genes.length > NAMES_TOLD) return [`${groupedInteger(genes.length)} other gene IDs`];
  const symbols = genes.map((gene) => symbolOf(f.result, gene));
  return saidJoined(
    genes.map((gene, i) => {
      const symbol = symbols[i] ?? null;
      const tells =
        symbol !== null && !sharesSymbol(f, symbol) && symbols.indexOf(symbol) === symbols.lastIndexOf(symbol);
      return [tells ? { symbol } : { id: stableId(gene) }];
    }),
  );
}

/** The same where the text is a gene's symbol today. */
function symbolWordsOf(f: Facts, gene: string): Said {
  const { result, asked, today, target } = f;
  const id: Word = { id: stableId(gene) };
  const symbol = symbolOf(result, gene);
  const now = today ? " now" : ` at ${target}`;
  // In other letters: "Vma21" is a synonym, and VMA21 a symbol.
  if (symbol !== null && symbol !== f.names.text && sameLetters(symbol, f.names.text))
    return ["; ", { symbol }, " is the symbol of ", id, f.here ? "" : now];
  // Two gene IDs can have one symbol at one release.
  if (f.genes.some((gene) => result.symbol_of.includes(gene))) return ["; it is also the symbol of ", id];
  const bearers = f.rivals.filter((one) => one.claims.includes("symbol_today")).length;
  if (bearers > 1)
    return f.here
      ? [`; it is the symbol of ${inWords(bearers)} other gene IDs`]
      : ["; ", asked, ` is the symbol of ${inWords(bearers)} other gene IDs`, now];
  const shared = symbolsShared(f) !== null && f.genes.length === 1;
  if (f.here) return ["; ", asked, " is the symbol of ", id];
  return [shared ? ", and " : "; ", asked, " is ", id, shared ? "" : now];
}

/** A sentence without its stop, for a second half to follow. */
const withoutStop = (said: Said): Said =>
  said.map((word, i) => (i === said.length - 1 && typeof word === "string" ? word.replace(/\.$/, "") : word));

/** The name Ensembl shows at the target release for a gene that has no symbol there, after the words that lead to it;
 *  nothing where it shows none, or the text typed itself. */
function shownAs(f: Facts, gene: string, lead: string): Said {
  const shown = shownNameOf(f.result, gene);
  return shown === null || sameName(shown, f.result.query_id.trim()) ? [] : [lead, { symbol: shown }];
}

/** "Ensembl shows it as" after a sentence about another release than the target: with the target release, where that is
 *  not the last one. */
const showsLater = (f: Facts, what: string) =>
  f.today ? `Ensembl shows ${what} as ` : `at ${f.target} Ensembl shows ${what} as `;

/** One gene that a name was typed of, and that has no official symbol at the target release. */
function unnamedWords(f: Facts, gene: string, former: boolean): Said {
  const { result, asked } = f;
  const id: Word = { id: stableId(gene) };
  const shown = shownAs(f, gene, "; Ensembl shows it as ");
  if (!f.entries.includes(stableId(gene))) {
    const which = shownAs(f, gene, ", which Ensembl shows as ");
    const words: Said = [id, ", a gene without an official symbol", ...which, "."];
    return dated(f, [asked, " is now ", ...words], [asked, " has the gene ID ", ...words]);
  }
  if (former)
    return dated(
      f,
      [asked, " is a former symbol of ", id, ", which has none now", ...shown, "."],
      [asked, " is a former symbol of ", id, ", which has none", ...shown, "."],
    );
  if (isSynonym(result.match) && stillHas(f))
    return dated(f, [asked, " is another name of ", id, ", which has no official symbol", ...shown, "."]);
  // Ensembl's name for the gene is the one it showed at the release read; the others are names a database gives it.
  const as = isSynonym(result.match)
    ? "a synonym of"
    : f.best.some((c) => c.display_name)
      ? "Ensembl’s name for"
      : "a name of";
  if (f.here) return dated(f, [asked, ` is ${as} `, id, ", which has no official symbol", ...shown, "."]);
  return result.read_at_given
    ? [
        `At ${f.read}, `,
        asked,
        ` was ${as} `,
        id,
        ", which has no official symbol",
        ...shownAs(f, gene, `; ${showsLater(f, "it")}`),
        ".",
      ]
    : [
        asked,
        ` was ${as} `,
        id,
        ` until ${f.read}; it has no official symbol`,
        ...shownAs(f, gene, `, and ${showsLater(f, "it")}`),
        ".",
      ];
}

/** One gene that an ID of a transcript, of a protein or of another database was typed of. */
function entryWords(f: Facts, gene: string): Said {
  const { asked, back, here, target } = f;
  const who = called(f, gene);
  const shown = shownAs(f, gene, "; Ensembl shows the gene as ");
  if (isLrg(f.result)) return dated(f, [asked, " describes ", ...who, ...shown, "."]);
  const { current_version: current } = f.result;
  if (current && !here && !back) {
    const of = f.record && partOf(f.record);
    return [
      asked,
      ` is an older version of ${of ? `a ${of} of ` : "an ID of "}`,
      ...who,
      `; ${current} is ${f.today ? "current" : `the one of ${target}`}.`,
    ];
  }
  if (f.kind === "entry" && isNumber(f)) return dated(f, [...numberSaid(f), ...who, "."]);
  const part = f.kind === "transcript" || f.kind === "protein" ? f.kind : null;
  if (here) return dated(f, [asked, part ? ` is a ${part} of ` : " belongs to ", ...who, ...shown, "."]);
  if (back) return dated(f, ["the gene of ", asked, " was ", ...who, ...shown, "."]);
  if (!f.entries.includes(stableId(gene)))
    return dated(
      f,
      ["The gene of ", asked, " is now ", ...who, ...shown, "."],
      ["the gene of ", asked, " is ", ...who, ...shown, "."],
    );
  const later = calledLater(f, gene);
  const end: Said = [...shownAs(f, gene, `; ${showsLater(f, "the gene")}`), "."];
  const until = f.result.read_at_given ? "" : f.today ? ` until ${f.read}` : `, until ${f.read},`;
  const at = f.result.read_at_given ? `At ${f.read}, ` : "";
  // A database's entry is of its gene still: that the data hold it no more is Ensembl's doing.
  const linked: Said = part
    ? [at, asked, ` was${f.today ? "" : until} a ${part} of `]
    : [`${at}Ensembl linked `, asked, `${f.today ? "" : until} to `];
  return [...linked, ...later, f.today ? until : "", ...end];
}

/** Whether a number was read, at the target release, as one database's. */
const isNumber = ({ result, here }: Facts) =>
  here && result.from_databases.length === 1 && /^\d+$/.test(result.graph_id ?? "");

/** What the number typed is, before its gene: "NCBI gene 160760 is ". */
function numberSaid({ result, asked }: Facts): Said {
  const [database = ""] = result.from_databases;
  const typed = result.query_id.trim() === result.graph_id;
  if (database !== NCBI_NUMBERS)
    return typed ? [`${databaseIdWords(database)} `, asked, " belongs to "] : [asked, " belongs to "];
  return typed
    ? ["NCBI gene ", asked, " is "]
    : [asked, ` is NCBI gene ${result.graph_id ?? ""}, which Ensembl links to `];
}

/** A bare number that no database holds at the last release, or that several do: what it was read as decides the answer
 *  and may not be what the reader means, so the sentence begins with it. */
const isBareNumber = ({ codes, result }: Facts) => codes.has("bare_number") && result.from_databases.length > 0;

const readAsNumber = (f: Facts) => `Read as ${joined(f.result.from_databases.map(numberWords))} of ${f.read}, `;

/** The first sentence of a bare number that leads to a gene. */
function readNumberWords(f: Facts, gene: string): Said {
  const { result, asked, back, target } = f;
  const as: Said = [readAsNumber(f), asked];
  const at = f.today ? "" : ` at ${target}`;
  const { count, names } = genesListed(f);
  if (f.genes.length > 1)
    return [
      ...as,
      result.change === "split" && !back && f.entries.length === 1
        ? ` was linked by Ensembl to a gene that was split into ${count}${f.today ? "" : ` by ${target}`}`
        : ` leads to ${count}${at}`,
      ...(names ? [": ", ...names] : []),
      ".",
    ];
  const shown = shownAs(f, gene, `; ${showsLater(f, "the gene")}`);
  return f.entries.includes(stableId(gene)) && !back
    ? [...as, " was linked by Ensembl to ", ...calledLater(f, gene), ...shown, "."]
    : [...as, " leads to ", ...called(f, gene), at, ...shown, "."];
}

/** Whether the genes of an answer are the copies of one gene that the reference sequence leaves out, on haplotypes and
 *  patches: genes of one symbol, all of them outside it. */
const areCopies = ({
  answer_genes: genes,
  notes,
  symbols,
}: Pick<ConversionResult, "answer_genes" | "notes" | "symbols">): boolean =>
  genes.length > 1 &&
  notes.some((n) => n.code === "outside_reference") &&
  genes.every((gene) => symbols[gene] && symbols[gene] === symbols[genes[0] ?? ""]);

/** All genes of an answer of several, in a sentence that has named or counted them: "both genes", "all 5 copies". */
function allOfThem(result: ConversionResult): string {
  const n = result.answer_genes.length;
  const those = areCopies(result) ? "copies" : `${countedOf(result)}s`;
  return n === 2 ? `both ${those}` : `all ${groupedInteger(n)} ${those}`;
}

/** Several genes by name where that is short, else counted. */
function genesListed(f: Facts): { count: string; names: Said | null } {
  const n = f.genes.length;
  const words = f.genes.map((g) => called(f, g));
  const texts = unique(f.genes.map((g) => symbolOf(f.result, g) ?? g));
  const count = genesOfAnswer(f.result);
  if (areCopies(f.result)) return { count: `${groupedInteger(n)} copies`, names: null };
  if (n > 3) return { count, names: null };
  // Two genes of one symbol are told apart by their IDs.
  const symbols = f.genes.map((g) => symbolOf(f.result, g));
  const byName = f.kind === "gene_id" && symbols.every((symbol) => symbol !== null) && texts.length === n;
  const items: Said[] = byName
    ? symbols.map((symbol) => [{ symbol }])
    : texts.length === n
      ? words
      : f.genes.map((g) => [{ id: stableId(g) }]);
  return { count, names: saidJoined(items) };
}

/** The gene that keeps the ID read and the one that holds more of its transcripts (the answer's `id_kept_content_moved`):
 *  null where the answer is not of that kind. */
export function contentMoved(result: ConversionResult): { kept: Candidate; moved: Candidate } | null {
  if (!result.notes.some((n) => n.code === "id_kept_content_moved")) return null;
  const kept = result.candidates.find((c) => stableId(c.gene) === stableId(c.entry_gene));
  const moved = result.candidates
    .filter((c) => c.content && c.entry_gene === kept?.entry_gene && c.gene !== kept.gene)
    .sort((a, b) => (b.content?.[0] ?? 0) - (a.content?.[0] ?? 0))[0];
  return kept && moved ? { kept, moved } : null;
}

/** Two genes, one that keeps the ID read and one that holds more of its transcripts. */
function movedWords(f: Facts, { kept, moved }: { kept: Candidate; moved: Candidate }): Said {
  const { words, one } = shareOf(f.result, moved);
  const keeper = symbolOf(f.result, kept.gene);
  const holder = symbolOf(f.result, moved.gene);
  const named = f.today ? "now called" : "called";
  const elsewhere: Said =
    f.kind !== "gene_id" && holder && holder !== keeper
      ? [`the gene ${f.back ? "called" : named} `, { symbol: holder }]
      : [{ id: stableId(moved.gene) }];
  const apart: Said = [`, but ${words}`, ...passedInto(f, [moved], elsewhere, { one }), "."];
  if (f.back) return [...readGene(f), ` had the same ID at ${f.target}`, ...apart];
  if (f.kind === "gene_id") return dated(f, [keptId(f, kept.gene).asked, " is still in use", ...apart]);
  if (f.kind === "name" && keeper && holder && keeper !== holder && !isAsked(f, keeper)) {
    const said: Said = [
      " of ",
      f.asked,
      ` is ${named} `,
      { symbol: keeper },
      `; ${words}`,
      ...passedInto(f, [moved], elsewhere, { one, plain: true }),
      ".",
    ];
    return dated(f, ["The ID", ...said], ["the ID", ...said]);
  }
  return f.today
    ? [...readGene(f), " kept its ID", ...apart]
    : [...readGene(f), ` has the same ID at ${f.target}`, ...apart];
}

/** Several genes, none chosen. */
function severalWords(f: Facts): Said {
  const { result, asked, back, here, target } = f;
  const { count, names } = genesListed(f);
  const noun = countedOf(result);
  const copies = areCopies(result);
  const listed: Said = copies
    ? [`${count} of one gene, ${f.genes.length === 2 ? "both" : "all"} outside the reference sequence`]
    : names
      ? [`${count}, `, ...names]
      : [count];
  const apart = contentMoved(result);
  if (apart) return movedWords(f, apart);
  if (f.codes.has("answers_differ_in_range"))
    return [
      `Within ${f.read}, `,
      ...(f.kind === "entry" ? ["Ensembl linked ", asked, " to"] : [asked, " named"]),
      ` different ${noun}s`,
      ...(names ? [": ", ...names] : [f.today ? ", now " : `; at ${target} they are `, ...listed]),
      ".",
    ];
  if (f.entries.length > 1) {
    if (here) return dated(f, [asked, f.kind === "entry" ? " belongs to " : " names ", ...listed, "."]);
    // How many genes had the name then, the answer does not say: it holds those that lead to a gene of the target.
    return [
      `At ${f.read}, `,
      ...(f.kind === "entry" ? ["Ensembl linked ", asked, " to"] : [asked, " named"]),
      ` more than one ${noun}; `,
      f.today ? "they are now " : `at ${target} they are `,
      ...(names ?? listed),
      ".",
    ];
  }
  if (decidedRoute(result) === "inferred")
    return inferredWords(
      f,
      f.best.every((c) => !c.links.includes("shared_identifier")),
    );
  if (decidedRoute(result) === "transcript_record") {
    const said: Said = ["ranscripts of ", ...readGene(f, false), ...passedInto(f, f.best, listed, { one: false }), "."];
    return dated(f, ["The t", ...said], ["the t", ...said]);
  }
  if (result.change === "split") {
    const subject = f.kind === "name" ? [asked] : readGene(f);
    return back
      ? [...subject, ` was ${count} at ${target}`, ...(names ? [": ", ...names] : []), "."]
      : [
          ...subject,
          ` was split into ${count}${f.today ? "" : ` by ${target}`}`,
          ...(names ? [": ", ...names] : []),
          ".",
        ];
  }
  return dated(
    f,
    [asked, here ? " leads to " : " now leads to ", ...listed, "."],
    [asked, " leads to ", ...listed, "."],
  );
}

/** What a sentence can say of the data beside the answer. */
export interface AnswerSetting {
  /** The organism whose data answered, in words ("human"). */
  organism?: string | null;
  /** The database asked for, for an answer that found no ID in it. */
  database?: string | null;
  /** The database the identifier was said to be of. */
  fromDatabase?: string | null;
  /** Whether inferred links were allowed (they are, unless the question left them out). */
  inference?: boolean;
  /** When Ensembl published its releases: a sentence then says the year of one. */
  dates?: ReleaseDates;
  /** The last release of the data. A sentence says "now" and "still" of that release alone, and names any other. */
  latest: number;
}

/** Whether the gene of an answer still goes by the text typed: its own ID, or its symbol at the target release. */
function goesByIt(f: Facts, gene: string): boolean {
  if (!f.entries.includes(stableId(gene))) return false;
  const symbol = symbolOf(f.result, gene);
  return f.kind === "gene_id" || (f.kind === "name" && symbol !== null && isAsked(f, symbol));
}

/** The data asked, in words: "the human data". */
const dataWords = ({ organism }: Partial<AnswerSetting>) => (organism ? `the ${organism} data` : "the data");

/** The first sentence where no gene, or no ID of the target database, came back; null where one did. */
function unansweredWords(f: Facts, setting: Partial<AnswerSetting>): Said | null {
  const { result, asked, target } = f;
  const data = dataWords(setting);
  switch (toldStatus(result)) {
    case "error":
      return [asked, " could not be converted."];
    case "unknown_version": {
      const version = /\.(\d+)$/.exec(result.query_id.trim())?.[1];
      return version === undefined
        ? [asked, " is known, but not in this version."]
        : [
            { asked: visibleCharacters(stableId(result.query_id.trim())) },
            ` is known, but no version ${version} of it.`,
          ];
    }
    case "not_found": {
      const other = otherOrganismId(result);
      if (other) return [asked, ` is a ${idKind(other.organism, other.feature)}.`];
      const dates = result.other_readings.filter((o) => o.reason === "spreadsheet_date").map((o) => o.graph_id);
      if (dates.length) return [asked, " is a date, as a spreadsheet writes ", joined(unique(dates), "or"), "."];
      const greek = result.other_readings.filter((o) => o.reason === "greek_letter").map((o) => o.graph_id);
      if (greek.length)
        return [asked, ` is not in ${data}, but ${joined(unique(greek))} ${unique(greek).length > 1 ? "are" : "is"}.`];
      return formSaid(result, data)?.what ?? [asked, ` is not in ${data}.`];
    }
    case "unresolved": {
      if (f.codes.has("not_an_id_of_database")) return [asked, " is an Ensembl ID, not one of the source database."];
      if (f.codes.has("never_active")) return [asked, " is recorded, but no release lists it."];
      if (result.change === null)
        return setting.fromDatabase
          ? [asked, ` is no ${databaseIdWords(setting.fromDatabase)} of ${data}.`]
          : [asked, " is known, but belongs to no gene."];
      const returns = returnOf(f);
      if (returns !== null) return [asked, ` is not listed at ${target}; it returns at release ${String(returns)}.`];
      const lost = lostIds(f);
      const [only] = lost;
      const named: Said =
        f.kind === "name" && only !== undefined && lost.length === 1
          ? [{ id: only }, " (", asked, ")"]
          : readGene(f, false);
      return ["Ensembl links ", ...named, ` to no gene of ${target}.`];
    }
    case "no_target": {
      const what = setting.database ? databaseIdWords(setting.database) : "ID in the target database";
      return f.genes.length > 1
        ? ["The genes of ", asked, ` have no ${what} at ${target}.`]
        : goesByIt(f, f.genes[0] ?? "")
          ? [asked, ` has no ${what} at ${target}.`]
          : ["The gene of ", asked, ` has no ${what} at ${target}.`];
    }
    default:
      return null;
  }
}

/** The gene IDs that an identifier without a gene at the target release was read as: the ID typed; else, from the lives,
 *  those whose symbol the name was at the release read or, where it was none's, those it stood for. */
function lostIds(f: Facts): string[] {
  const { result } = f;
  if (f.kind === "gene_id") return [stableId(result.graph_id ?? result.query_id)];
  const at = result.read_at?.last;
  if (at === undefined) return [];
  const within = (runs: readonly (readonly number[])[]) =>
    runs.some(([first = Infinity, last = -Infinity]) => first <= at && at <= last);
  const lives = result.path?.lives ?? [];
  const called = lives.filter((life) => within(symbolRuns(result, life.gene)));
  return (called.length ? called : lives.filter((life) => within(life.asked) && !within(life.synonym))).map(
    (life) => life.gene,
  );
}

/** The names that the lost gene had, the last one first, but for the one typed: it may live on under one of them. */
export function carriedNames(result: ConversionResult): string[] {
  const lost = new Set(lostIds(factsOf(result)));
  const lives = (result.path?.lives ?? []).filter((life) => lost.has(life.gene));
  const names = lives.flatMap((life) => life.names.map((run) => run.name)).reverse();
  return unique(names).filter((name) => name.toUpperCase() !== result.query_id.trim().toUpperCase());
}

/** The name read, where it is another gene's symbol at the target release than the lost one's; null: it is none's. */
export function nameLivesOn(result: ConversionResult): string | null {
  return result.change === "retired" && symbolElsewhere(factsOf(result)).length ? result.graph_id : null;
}

/** The release at which a gene ID typed is listed again, where the target release falls in a gap of its life. */
export function returnOf(f: Facts): number | null {
  const [gene] = f.kind === "gene_id" ? lostIds(f) : [];
  const { to_release: target, path } = f.result;
  const active = path?.lives.find((life) => life.gene === gene)?.active ?? [];
  return active.some(([first]) => first < target) ? (active.find(([first]) => first > target)?.[0] ?? null) : null;
}

/** The genes that what was lost at the release given leads to from its last one: those of a gene ID, or of the gene ID
 *  that a name stood for. */
function fromItsLast(f: Facts): readonly string[] {
  const rivals = f.rivals.filter(({ claims }) => claims.includes("last_release")).map(({ gene }) => gene);
  if (rivals.length || !f.record || f.back) return rivals;
  const [gene, ...more] = lostIds(f);
  return more.length ? [] : (f.record.holders.find(({ ids }) => ids.some((id) => id === gene))?.genes ?? []);
}

/** What is known of a gene that has no counterpart at the target release: which gene has its name there, else when
 *  Ensembl listed it, what it leads to from there, and what else was looked for. */
function lostWords(f: Facts, inference: boolean): Said | null {
  const { result, asked, target } = f;
  if (result.status !== "unresolved" || result.change !== "retired" || returnOf(f) !== null) return null;
  const others = symbolElsewhere(f).map((gene): Said => [{ id: stableId(gene) }]);
  if (others.length)
    return [
      asked,
      ` is the symbol of `,
      ...saidJoined(others),
      ` at ${target}; no record joins ${others.length === 1 ? "the two IDs" : "these IDs to it"}.`,
    ];
  const lost = lostIds(f);
  const [gene] = lost;
  const active = lost.length === 1 ? (result.path?.lives.find((life) => life.gene === gene)?.active ?? []) : [];
  const end = f.back ? active[0]?.[0] : active[active.length - 1]?.[1];
  const looked = "IDTrack found no inferred link either.";
  if (gene === undefined || end === undefined) return inference ? [looked] : null;
  const later = f.kind === "gene_id" ? [] : fromItsLast(f);
  return [
    "Ensembl lists ",
    f.kind === "gene_id" ? "it" : { id: gene },
    ` ${f.back ? "first" : "last"} at release ${String(end)}`,
    ...(later.length ? ["; read there, it leads to ", ...saidJoined(later.map((one) => geneSaid(f.names, one)))] : []),
    ".",
    ...(inference && !fromItsLast(f).length ? [` ${looked}`] : []),
  ];
}

/** "TP53 has 25 RefSeq mRNA IDs at release 116.": where IDs of another database were asked, and the gene still goes by
 *  what was typed, the sentence answers for the IDs. A symbol is a name of the gene, which the other sentences say. */
function idsThereWords(f: Facts, gene: string, database: string | null | undefined): Said | null {
  const { result, asked, target } = f;
  if (!database || isEnsembl(database) || / symbol$/i.test(database) || !result.answers_requested_database) return null;
  if (!goesByIt(f, gene) || result.change === "merged" || result.change === "split") return null;
  const ids = unique(f.best.map((c) => c.target));
  const what = databaseIdWords(database);
  return ids.length === 1
    ? [asked, ` has the ${what} ${ids[0] ?? ""} at ${target}.`]
    : [asked, ` has ${groupedInteger(ids.length)} ${what}s at ${target}.`];
}

/** The first sentence of an answer: what became of the identifier; and, where another gene has a claim to it, which gene
 *  that is, so that the sentence is never surer than the answer. */
export function becameOf(result: ConversionResult, setting: AnswerSetting): Said {
  const f = factsOf(result, setting);
  const rival = rivalWords(f);
  const said = answerWords(f, setting);
  return rival === null ? said : [...withoutStop(said), ...rival, "."];
}

function answerWords(f: Facts, setting: AnswerSetting): Said {
  const { asked, result } = f;
  const unanswered = unansweredWords(f, setting);
  if (unanswered) {
    const [first, ...more] = unanswered;
    return isBareNumber(f) && typeof first === "string"
      ? [readAsNumber(f), first.replace(/^T(?=he )/, "t"), ...more]
      : unanswered;
  }
  const [gene] = f.genes;
  if (gene === undefined) return [asked, " has no answer."];
  if (isBareNumber(f)) return readNumberWords(f, gene);
  if (f.genes.length > 1) return severalWords(f);
  if (result.decided_by === "place") return inferredWords(f, true);
  if (result.decided_by === "shared_identifier") return inferredWords(f, false);
  if (result.decided_by === "content" && f.kind !== "name") return transcriptWords(f, gene);
  const there = idsThereWords(f, gene, setting.database);
  if (there) return there;
  if (f.kind === "gene_id") return geneIdWords(f, gene);
  if (f.kind === "name") {
    const symbol = symbolOf(result, gene);
    const named = symbol !== null && sameName(symbol, result.graph_id ?? result.query_id);
    return result.decided_by === "content" && !named ? transcriptWords(f, gene) : nameWords(f, gene);
  }
  return entryWords(f, gene);
}

// --- What came back, and how ----------------------------------------------------------------------------------------

/** What came back, in two to five words: the status of the answer, and how many genes it holds; where another gene has a
 *  claim to the text, both of them. */
export function statusOf(
  result: Pick<
    ConversionResult,
    "status" | "answers_requested_database" | "to_release" | "candidates" | "answer_genes" | "notes" | "symbols"
  > &
    Partial<Pick<ConversionResult, "certainty" | "form" | "symbol_of" | "not_added"> & Asking>,
  setting: Partial<AnswerSetting> = {},
): string {
  const target = `release ${String(result.to_release)}`;
  const best = result.candidates.filter((c) => c.best);
  const genes = result.answer_genes.length;
  const rivals = result.certainty?.rivals ?? [];
  const unchecked = isUnchecked(result) ? ", certainty unknown" : "";
  switch (toldStatus(result)) {
    case "converted":
      if (unchecked) return `Converted${unchecked}`;
      return rivals.length ? eitherWords(result, rivals) : isToDecide(result) ? "Not settled" : "Converted";
    case "tie":
      return genes === 1
        ? `One gene, ${plural(unique(best.map((c) => c.target)).length, "ID")}${unchecked}`
        : `Tie of ${areCopies(result) ? `${groupedInteger(genes)} copies` : genesOfAnswer(result)}`;
    case "no_target":
      return `Found, no ${setting.database ? databaseIdWords(setting.database) : "ID in the target database"}`;
    case "unresolved":
      return result.notes.some((n) => n.code === "not_an_id_of_database")
        ? "Not an ID of that database"
        : `No gene at ${target}`;
    case "not_found":
      return result.form?.identifiers.length ? "Not read as typed" : "Not found";
    case "unknown_version":
      return "Unknown version";
    default:
      return "Not converted";
  }
}

const isToDecide = ({ certainty }: Partial<Pick<ConversionResult, "certainty">>) => certainty?.code === "to_decide";

/** The gene of an answer and those with a claim beside it: "HBD or HBB", "AK6 or 2 others". */
function eitherWords(
  result: Pick<ConversionResult, "answer_genes" | "symbols"> & Partial<Pick<ConversionResult, "symbol_of"> & Asking>,
  rivals: readonly { gene: string }[],
): string {
  const both = [...result.answer_genes, ...rivals.map(({ gene }) => gene)];
  const [own, ...others] = both.map((gene) => symbolOf(result, gene) ?? stableId(gene));
  const bearers = result.symbol_of?.filter((gene) => both.includes(gene)) ?? [];
  if (others.length > 1) return `${own ?? ""} or ${groupedInteger(others.length)} others`;
  if (own !== undefined && own === others[0]) return `Two gene IDs of ${own}`;
  return bearers.length > 1 ? "One name, two gene IDs" : `${own ?? ""} or ${others[0] ?? ""}`;
}

/** How the gene was reached, in the words of the paper on IDTrack: null where there is no gene. */
export function linkOf(result: ConversionResult): string | null {
  const f = factsOf(result);
  const route = decidedRoute(result);
  if (!route || !f.genes.length) return null;
  if (f.here) return `read at release ${String(result.to_release)}`;
  if (contentMoved(result) && f.genes.length > 1) return "ID kept, transcripts moved";
  switch (route) {
    case "same_id":
      return f.genes.every((g) => f.entries.includes(stableId(g))) ? "same gene ID" : "recorded link";
    case "gene_record":
      return "recorded link";
    case "transcript_record":
      return "by its transcripts";
    default:
      return byIdentifier(f) ? "inferred link: shared identifier" : "inferred link: identical place";
  }
}

// --- How sure it is -------------------------------------------------------------------------------------------------

/** How the answer was reached, by what decided it. IDTrack's route is that of the gene itself, which another gene the
 *  name was read as can have by its own ID, where this answer rests on transcripts or on an inferred link. */
export function decidedRoute(result: ConversionResult): ConversionResult["route"] {
  switch (result.decided_by) {
    case "content":
      return "transcript_record";
    case "place":
    case "shared_identifier":
      return "inferred";
    default:
      return result.route;
  }
}

/** The same of one gene of the answer, or beside it. */
export const routeOfGene = (result: ConversionResult, candidate: Candidate): Candidate["route"] =>
  candidate.best && result.answer_genes.length === 1 ? decidedRoute(result) : candidate.route;

/** Whether an inferred link is one through an identifier, not one by place. */
const byIdentifier = (f: Facts) =>
  f.result.decided_by === "shared_identifier" ||
  (f.result.decided_by !== "place" && f.best.some((c) => c.links.includes("shared_identifier")));

/** Whether Ensembl's gene history leads from the gene read to a gene of the target release. What it says of the other
 *  genes that carried the name is no word on this one. */
function recordLeadsOn(result: ConversionResult): boolean {
  const read = new Set(result.answer_read.map(stableId));
  return result.evidence.length
    ? result.evidence.some(
        (row) => (row.kind === "same_id" || row.kind === "gene_record") && read.has(stableId(row.entry_gene)),
      )
    : Boolean(result.record_answer?.length);
}

/** What decided an answer, in a sentence about the gene read. */
function decidedWords(f: Facts): string {
  switch (decidedRoute(f.result)) {
    case "transcript_record":
      return sourceWords("kept_transcript");
    case "inferred":
      return sourceWords(byIdentifier(f) ? "shared_identifier" : "same_coordinates");
    default:
      return sourceWords("gene_record");
  }
}

/** What a kind of evidence (`Candidate.links`) is evidence of, in a sentence about the gene read. */
function sourceWords(kind: string): string {
  switch (kind) {
    case "same_id":
    case "gene_record":
      return "Ensembl’s gene history";
    case "same_coordinates":
      return "its place on the genome";
    case "shared_identifier":
      return "a shared identifier";
    default:
      return "its transcripts";
  }
}

/** What an origin of evidence is, where it speaks for the answer: Ensembl's mapping is the gene history, or the
 *  transcripts where the history is silent. */
function originWords(result: ConversionResult, origin: string): string {
  if (origin === "coordinates") return sourceWords("same_coordinates");
  if (origin === "attachment") return sourceWords("shared_identifier");
  return sourceWords(decidedRoute(result) === "transcript_record" ? "kept_transcript" : "gene_record");
}

/** The one origin an answer rests on. */
function aloneWords(result: ConversionResult): string {
  const [origin] = result.origins_for;
  return origin === "coordinates" || origin === "attachment" ? originWords(result, origin) : "Ensembl’s own mapping";
}

/** What an origin of evidence is, where it speaks against the answer: Ensembl's mapping is then what did not decide. */
function againstWords(result: ConversionResult, origin: string): string {
  if (origin === "coordinates") return sourceWords("same_coordinates");
  if (origin === "attachment") return sourceWords("shared_identifier");
  return sourceWords(decidedRoute(result) === "transcript_record" ? "gene_record" : "kept_transcript");
}

/** Genes by their symbols and IDs, at most three of them, the others counted. */
function genesWords({ names }: Facts, genes: readonly string[]): Said {
  if (genes.length <= 3) return saidJoined(genes.map((g) => geneSaid(names, g)));
  return [
    ...saidJoined(
      genes.slice(0, 2).map((g) => geneSaid(names, g)),
      ", ",
    ),
    ` and ${groupedInteger(genes.length - 2)} more`,
  ];
}

/** Who gives the text to every gene of the answer at the release read, with the verb that agrees: "HGNC, NCBI and
 *  UniProt call"; null where the databases do not say. */
function giversOf(f: Facts, one: string, more: string): string | null {
  const databases = f.result.from_databases.filter((d) => f.best.every((c) => c.entry_databases.includes(d)));
  const by = unique(databases.map((d) => giverOf(d, f.genes[0] ?? "")));
  return by.length ? `${joined(by.slice(0, 3))} ${by.length > 1 ? more : one}` : null;
}

/** The year up to which a name was the gene's symbol, or the release where the dates are not known. */
const untilWords = (release: number, dates: ReleaseDates = NO_DATES) =>
  `until ${String(dateOf(dates, release)?.year ?? `release ${String(release)}`)}`;

/** The notes that `hereWords` says in one sentence: how the text was read, and by whose record. */
const SAID_HERE = new Set(["match_lrg", "match_isoform", "cross_reference", "number_read"]);

/** Whether a former symbol of the gene meant no other gene at any release: a list of its time then means this one. */
const meantTheSame = (f: Facts) =>
  f.codes.has("other_release_same_gene") && f.record !== null && !othersOf(f.result, f.record).length;

/** Whether the one gene of the answer has the name typed as its symbol. */
function isItsSymbol(f: Facts): boolean {
  const [gene, ...more] = f.genes;
  const symbol = gene === undefined || more.length ? null : symbolOf(f.result, gene);
  return symbol !== null && isAsked(f, symbol);
}

/** Why an answer read at the target release itself is right: whose record there gives the text to the gene. Null where
 *  the answer does not say. */
function hereWords(f: Facts, dates?: ReleaseDates): Said | null {
  const { result, target, kind } = f;
  const [gene] = f.genes;
  if (gene === undefined) return null;
  const n = f.genes.length;
  const each = n === 1 ? "the gene" : allOfThem(result);
  if (kind === "gene_id")
    return [
      f.today ? `The gene ID is current: Ensembl lists it at ${target}.` : `Ensembl lists the gene ID at ${target}.`,
    ];
  if (kind === "transcript" || kind === "protein")
    return [
      f.today
        ? `The ${kind} ID is current: Ensembl lists it with ${each} at ${target}.`
        : `Ensembl lists the ${kind} ID with ${each} at ${target}.`,
    ];
  if (isLrg(result)) return ["It is a record of LRG, which keeps a fixed reference sequence for the gene."];
  if (kind === "entry") {
    const [database, ...others] = result.from_databases;
    const what = result.match?.startsWith("isoform:")
      ? "isoform"
      : database === undefined || others.length
        ? "identifier"
        : databaseIdWords(database).replace(/ label ID$/, " ID");
    return [`Ensembl links this ${what} to ${each} at ${target}.`];
  }
  const synonym = isSynonym(result.match);
  if (isItsSymbol(f) && !synonym) {
    const by = giversOf(f, "calls", "call");
    return by === null ? null : [`${by} this gene `, { symbol: symbolOf(result, gene) ?? "" }, ` at ${target}.`];
  }
  const span = n === 1 ? symbolSpan(result, gene) : null;
  if (span) {
    const by = giversOf(f, "still lists", "still list") ?? "The data still lists";
    return [
      f.asked,
      ` was this gene’s symbol ${untilWords(span[1], dates)}; ${by} it as another name.`,
      meantTheSame(f) ? " A list of that time means the same gene." : "",
    ];
  }
  const by = synonym ? giversOf(f, "lists", "list") : giversOf(f, "gives", "give");
  if (by === null) return null;
  return [synonym ? `${by} it as a synonym of ${each} at ${target}.` : `${by} ${each} this name at ${target}.`];
}

/** How the gene was reached, or, where nothing was followed, whose record gives the text to it: null where the first
 *  sentence has said it all. */
export function howOf(result: ConversionResult, setting: Partial<AnswerSetting> = {}): Said | null {
  const f = factsOf(result);
  if (!f.genes.length) return lostWords(f, setting.inference !== false);
  if (f.here) return hereWords(factsOf(result, setting), setting.dates);
  if (f.codes.has("answers_differ_in_range") || f.entries.length > 1) return null;
  if (contentMoved(result) && f.genes.length > 1)
    return ["Ensembl’s gene history keeps the ID; its transcripts lead to another gene."];
  const [entry] = f.entries;
  const route = decidedRoute(result);
  if (route === "inferred") return ["An inferred link of IDTrack, not a record of Ensembl."];
  const [first] = f.best;
  const what = first && byProteins(result, first) ? "its proteins" : "the transcripts";
  if (route === "transcript_record")
    return [
      recordLeadsOn(result)
        ? `Ensembl’s gene history does not settle it; ${what} do.`
        : `Ensembl’s gene history names no ${f.back ? "predecessor" : "successor"}; ${what} do.`,
    ];
  if (entry === undefined) return null;
  return f.genes.some((g) => stableId(g) === entry)
    ? [`Ensembl lists the same gene ID at ${f.read} and at ${f.target}.`]
    : [
        "Ensembl’s gene history leads from ",
        { id: entry },
        ` at ${f.read} to ${f.genes.length > 1 ? "these genes" : "this gene"}.`,
      ];
}

/** What speaks against a contested answer, and the genes it names: the candidates left of the gene that was read (what
 *  leads to them from another gene of the name is no word on this one); else those of IDTrack's note, by its origins. */
export function contestedBy(result: ConversionResult): { by: string[]; one: boolean; genes: string[] } | null {
  if (result.agreement !== "contested") return null;
  const read = new Set(result.answer_read);
  const other = result.candidates.filter(
    (c) => !c.best && c.links.length && !result.answer_genes.includes(c.gene) && read.has(c.entry_gene),
  );
  const by = unique(
    other.length
      ? other.map((c) => sourceWords(c.links[0] ?? ""))
      : result.origins_against.map((origin) => againstWords(result, origin)),
  );
  const genes = unique(
    other.length
      ? other.map((c) => c.gene)
      : result.notes.filter((n) => n.code === "contested").flatMap((n) => n.genes),
  );
  const one = by.length === 1 && by[0] !== sourceWords("kept_transcript");
  return by.length && genes.length ? { by, one, genes } : null;
}

/** A share of transcripts (`shareOf`) in a sentence that has not named their gene. */
const ofTheGene = (share: string) => share.replace(/^both its/, "both of its").replace("its", "the gene’s");

/** Another gene that holds as many transcripts of the gene read as the one gene of the answer, or more. */
function evenShareOf(f: Facts): Candidate | null {
  const kept = Math.max(0, ...f.best.map((c) => c.content?.[0] ?? 0));
  const read = new Set(f.result.answer_read);
  return (
    f.result.candidates.find(
      (c) => c.content !== null && c.content[0] >= kept && read.has(c.entry_gene) && !f.genes.includes(c.gene),
    ) ?? null
  );
}

/** The gene that lists the transcript or the protein typed at the target release, where the answer, which follows its
 *  gene of the release read, is another; null: it is the answer's, or the answer does not say. */
function geneOfItself(f: Facts): string | null {
  if (!f.genes.length || (f.kind !== "transcript" && f.kind !== "protein")) return null;
  return f.rivals.find(({ claims }) => claims.includes("name_today"))?.gene ?? null;
}

/** How sure the answer is, by what agrees and what speaks against it: null where the answer is the target release's own
 *  table (a gene compared with itself agrees with itself) and where there is none. */
export function sureOf(result: ConversionResult, covered: Covered = {}): Said | null {
  const f = factsOf(result, covered);
  const n = f.genes.length;
  if (!n) return null;
  if (n > 1) {
    const all = n === 2 ? "both are" : `all ${groupedInteger(n)} are`;
    return [
      contentMoved(result)
        ? `The evidence divides between them, so ${all} returned.`
        : `Nothing here ranks one above the ${n === 2 ? "other" : "others"}, so ${all} returned.`,
    ];
  }
  if (f.here || !result.agreement) return null;
  if (result.agreement !== "contested") {
    const [, ...agreeing] = unique(result.origins_for.map((o) => originWords(result, o)));
    // The gene that has the transcript typed today is named in a line of its own.
    const even = geneOfItself(f) === null ? evenShareOf(f) : null;
    const { words, one } = shareOf(result, even);
    const against: Said = even
      ? [capital(ofTheGene(words)), ...passedInto(f, [even], geneSaid(f.names, even.gene), { one, plain: true }), "."]
      : [];
    // A gene that a line of the answer names has the text too, or its symbol: not a word against the answer, but one.
    const alone =
      isSettled(result) &&
      !weighedOf(result, NO_DATES, covered).some((line) => line.first === true || line.code === "symbol_of_others");
    if (agreeing.length)
      return [
        `${capital(joined(agreeing))} ${agreeing.length > 1 ? "agree" : "agrees"}`,
        ...(even ? [". ", ...against] : [alone ? ", and no evidence contradicts it." : "."]),
      ];
    if (even) return against;
    if (alone) return ["No evidence contradicts it."];
    // Ensembl's own mapping is what an answer rests on as a rule; a link of IDTrack's stands for itself alone.
    return decidedRoute(result) === "inferred" ? [`This rests on ${aloneWords(result)} alone.`] : null;
  }
  const contested = contestedBy(result);
  if (!contested) return ["Contested: other evidence contradicts it."];
  const { by, genes, one } = contested;
  return [
    `Contested: ${joined(by)} ${one ? "names" : "name"} `,
    ...genesWords(f, genes),
    `. IDTrack follows ${decidedWords(f)}.`,
  ];
}

const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** Why one gene of several is in the answer. */
export function reasonOf(result: ConversionResult, gene: string): string | null {
  const f = factsOf(result);
  const candidate = f.best.find((c) => c.gene === gene);
  if (!candidate) return null;
  const apart = contentMoved(result);
  const how = passageOf(result, [candidate]);
  const held = candidate.content
    ? `has ${how === "replaced" ? "what replaced " : ""}${String(candidate.content[0])} of the ${plural(candidate.content[1], "transcript")} of ${f.read}${how === "both" ? ", or what replaced them" : ""}`
    : null;
  if (apart) return candidate.gene === apart.kept.gene ? "keeps the gene ID" : held;
  if (f.entries.length > 1 && f.kind === "name") {
    const runs = symbolRuns(result, candidate.entry_gene).map(([first, last]) => rangeText({ first, last }));
    if (runs.length)
      return `its symbol at release${runs.length > 1 || runs[0]?.includes("–") ? "s" : ""} ${runs.join(", ")}`;
    const by = joined(unique(candidate.entry_databases.map(databaseLabel)).slice(0, 2));
    return by ? `${isSynonym(result.match) ? "a synonym" : "a name"} in ${by}` : null;
  }
  const route = routeOfGene(result, candidate);
  if (route === "inferred") {
    const shared = sharedIdentifiers(result, [gene]);
    if (!shared.length) return "is at the same place";
    return shared.length > 2
      ? `carried ${plural(shared.length, "identifier")} of the gene read`
      : `carried ${joined(shared)}`;
  }
  if (route === "transcript_record") return held;
  return route === "gene_record" ? "named by Ensembl’s gene history" : null;
}

// --- What to weigh --------------------------------------------------------------------------------------------------

/** One thing a reader should weigh, or may want to know: a few words that say what it is, then its sentence. */
export interface Weighed {
  /** The api's code of the note, or `last_seen` for what the page reads off the answer itself. */
  code: string;
  tone: "warning" | "fact";
  lead: string;
  text: Said;
  /** It can change which gene is meant: a page says it before it draws anything. */
  first?: true;
}

/** What a note is about, in a few words over its sentence. */
const LEADS: Partial<Record<string, string>> = {
  read_at_another_release: "Not read at the release given",
  version_not_judged: "Its version was not judged",
  match_copy: "Read as the copy of another row",
  match_case: "Read without regard to letter case",
  match_separator: "Read without regard to its separators",
  match_version_newer_than_graph: "A version newer than this data",
  match_unicode: "Unusual characters were replaced",
  match_punctuation: "Punctuation was removed",
  match_par_y: "The copy on Y was read as its gene",
  match_lrg: "A record of LRG",
  match_isoform: "An isoform",
  match_isoform_entry: "An isoform, read as its entry",
  match_embedded: "Read from a longer text",
  bare_number: "A number from an earlier release",
  number_read: "A number, read in every database",
  other_reading_not_followed: "Another meaning was not followed",
  also_read_same_step: "Also read as another identifier",
  answers_differ_in_range: "The answer depends on the release",
  split: "Ensembl split this gene",
  merged: "Other genes were merged in",
  lowest_score: "Ensembl’s lowest mapping score on the path",
  places_apart: "A step to another place",
  gene_at_old_place: "Another gene lies at the old place",
  id_kept_content_moved: "The ID stayed, its transcripts moved",
  record_contradicted: "The transcripts name another gene",
  history_places_unknown: "A step whose places cannot be compared",
  mitochondrial_genome: "A record across two genomes",
  shared_identifier_beside: "Both genes existed at one time",
  places_unknown: "Places that cannot be compared",
  outside_reference: "Not on the reference sequence",
  answer_gene_without_id: "Not every gene has such an ID",
  listed_as_copy: "Also listed among the copies",
  final_other_release: "The ID comes from another release",
  one_gene: "Every ID of the gene",
  projected_symbols: "Symbols of another organism’s authority",
  cross_reference: "An entry as Ensembl links it",
  target_at_other_releases: "It had one at other releases",
  error: "What went wrong",
  name_now_another_gene: "Also the symbol of another gene",
  other_reading: "Also a name of another gene",
};

/** Notes that the answer's own lines say (its first sentence, its status, how it was reached and how sure it is), so
 *  that a page says a thing once; and `replaced`, which IDTrack also writes of an ID that was kept and, back in time,
 *  the wrong way round. The answer as sent holds them all. */
const SAID_ABOVE = new Set([
  "not_in_graph",
  "unknown_version",
  "not_an_id_of_database",
  "never_active",
  "no_gene_at_start",
  "no_path_to_target",
  "no_id_in_final_database",
  "spreadsheet_date",
  "greek_letter",
  "tie",
  "renamed",
  "replaced",
  "contested",
  "transcript_record",
  "same_coordinates",
  "shared_identifier",
  "other_release_same_gene",
  "match_synonym",
]);

/** The release at which the identifier was last seen, where the answer had to go back to it: no release was given and
 *  the target release no longer holds it. An Ensembl ID that ended needs no such word: its first sentence says so. */
export function lastSeenOf(result: ConversionResult): number | null {
  const read = result.read_at;
  // An older version of an ID that the data still holds was not lost: its first sentence names the current one.
  if (
    !read ||
    result.current_version ||
    result.read_at_given ||
    read.last >= result.to_release ||
    !result.answer_genes.length
  )
    return null;
  const { kind } = factsOf(result);
  return kind === "name" || kind === "entry" ? read.last : null;
}

function lastSeen(
  result: ConversionResult,
  release: number,
  dates: ReleaseDates,
  { synonymsUntil = {} }: Covered,
): Weighed {
  const asked: Word = { asked: visibleCharacters(result.query_id) };
  const { from_databases: from } = result;
  const elsewhere = from.filter((d) => !CLONE_NAMES.test(d)).map(databaseLabel);
  // The database did not give the synonym up: the data hold no more of its synonyms.
  const ends = isSynonym(result.match) && from.length > 0 && from.every((d) => synonymsUntil[d] === release);
  const owners = joined(unique(from.map(ownerOf)));
  const lead = `Last seen at ${datedReleases(release, release, dates)}`;
  const { certainty, to_release: to } = result;
  const number = numberInName(result);
  // The answer does not rest on that release alone: the number in the name is the gene's still.
  if (number !== null && certainty && certainty.code !== "to_decide" && !certainty.because.includes("last_seen"))
    return {
      code: "last_seen",
      tone: "fact",
      lead,
      text: [`At release ${String(to)}, Ensembl links the number in it, NCBI gene ${number}, to this gene.`],
    };
  return {
    code: "last_seen",
    tone: "warning",
    lead,
    text: ends
      ? [
          `Later releases have no ${owners} synonyms, so `,
          asked,
          ` was read there. Look it up in ${joined(elsewhere.slice(0, 2), "or")} before you rely on it.`,
        ]
      : elsewhere.length
        ? [
            "No later release links ",
            asked,
            ` to a gene, so it was read there. Look it up in ${joined(elsewhere.slice(0, 2), "or")} before you rely on it.`,
          ]
        : ["No later release gives ", asked, " to a gene, so it was read there."],
  };
}

/** The other genes whose symbol the name typed is at the target release, and on which sequence they lie, where IDTrack
 *  sets them apart by it. */
function symbolOfOthers(f: Facts, genes: readonly string[]): Weighed {
  const { y_copies: copies } = f.result;
  const one = genes.length === 1;
  const where = genes.every((gene) => copies.includes(gene))
    ? `, ${one ? "the copy" : "copies"} on Y`
    : genes.every((gene) => isOutside(f.result, gene))
      ? `, which ${one ? "lies" : "lie"} outside the reference sequence`
      : "";
  return {
    code: "symbol_of_others",
    // Of a gene that can be meant, the lines above tell; whether this one can was not checked.
    tone: isUnchecked(f.result) ? "warning" : "fact",
    lead: `The symbol of ${one ? "another gene ID" : "other gene IDs"} too`,
    text: [
      `At ${f.target}, `,
      f.asked,
      genes.length < f.result.symbol_of.length ? " is also the symbol of " : " is the symbol of ",
      ...(genes.length > 4
        ? [`${groupedInteger(genes.length)} other gene IDs`]
        : saidJoined(genes.map((gene) => [{ id: stableId(gene) }]))),
      where,
      ".",
    ],
  };
}

/** The transcript or protein typed is in another gene now than the one the answer follows. */
function inAnotherGene(f: Facts, gene: string): Weighed {
  return {
    code: "in_another_gene",
    tone: "warning",
    first: true,
    lead: `The ${f.kind} is in another gene`,
    text: [
      `At ${f.target}, Ensembl lists `,
      f.asked,
      " in ",
      ...geneSaid(f.names, gene),
      `. This answer is the gene it was in at ${f.read}.`,
    ],
  };
}

const NUMBER_WORDS = ["", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten"];

/** A sentence of IDTrack as the page writes one: a small number that opens it is a word. */
const noteWords = (text: string) =>
  prose(text).replace(/^(\d{1,2}) (?=[a-z])/, (whole, n: string) => {
    const word = NUMBER_WORDS[Number(n)];
    return word ? `${word} ` : whole;
  });

/** On which sequences beside the reference the genes of the answer lie, and what that means for counts of reads. */
function outsideWords({ result, genes: { length: n }, target }: Facts, { text }: Note): Said {
  const sequences = / outside the reference sequence( \([^)]+\))/.exec(text)?.[1] ?? "";
  const who = n > 1 ? `${allOfThem(result)} lie` : "this gene lies";
  return [
    `At ${target}, ${who} on a haplotype, a patch or an alternative locus${sequences}. `,
    `Data aligned to the reference sequence alone has no counts for ${n > 1 ? "them" : "it"}.`,
  ];
}

/** Ensembl's lowest score on the path, from 0 to 1; one short of 1 is never written as 1. */
function scoreWords({ text, releases: [from, to] }: Note): Said | null {
  const score = / is (\d\.\d+), at /.exec(text)?.[1];
  if (score === undefined || from === undefined || to === undefined) return null;
  const shown = Number(score) > 0.9995 ? score : Number(score).toFixed(3);
  return [`${shown} (highest possible: 1), from release ${String(from)} to ${String(to)}.`];
}

/** A note in the page's words, where IDTrack's sentence names what only its own tables explain or leaves out what a
 *  reader needs; null: its sentence stands. */
function ownWords(f: Facts, note: Note): Said | null {
  const { result, asked, target } = f;
  switch (note.code) {
    case "match_isoform":
      return ["Ensembl attaches ", asked, ` to translations of ${f.genes.length > 1 ? "these genes" : "this gene"}.`];
    case "lowest_score":
      return scoreWords(note);
    case "bare_number":
      // Of a number with a version, or one read at a release given, IDTrack's sentence says more.
      return lastSeenOf(result) !== null && /^\d+$/.test(result.query_id.trim())
        ? [
            "No later release has ",
            asked,
            " as an ID, so it was read there. Check that your numbers are ",
            joined(
              result.from_databases.map((d) => `${databaseIdWords(d)}s`),
              "or",
            ),
            ".",
          ]
        : null;
    case "error":
      return [
        result.error?.input_error
          ? "IDTrack does not take this text as an identifier."
          : "IDTrack met an error on this identifier, so nothing is known about it.",
        " The API’s answer has its message.",
      ];
    case "outside_reference":
      return outsideWords(f, note);
    case "id_kept_content_moved": {
      const apart = contentMoved(result);
      if (!apart) return null;
      const { words, one } = shareOf(result, apart.moved);
      return [
        "Ensembl kept the ID ",
        { id: stableId(apart.kept.gene) },
        `, but at ${target} ${words}`,
        ...passedInto(f, [apart.moved], geneSaid(f.names, apart.moved.gene), { one, plain: true }),
        `. The two releases lie on different assemblies, so IDTrack keeps the ID and lists the other gene.`,
      ];
    }
    // Without the name's record, IDTrack's notes alone tell of its other genes.
    case "name_now_another_gene":
      return [`At ${target}, `, asked, " is the symbol of ", ...othersNoted(f, note), "."];
    case "other_reading": {
      // With a release, the note names the genes that the text is a synonym of there; else those that another reading of
      // it leads to.
      const [at] = note.releases;
      return at === undefined
        ? ["Read another way, ", asked, " leads to ", ...othersNoted(f, note), "."]
        : [`At release ${String(at)}, `, asked, " is a synonym of ", ...othersNoted(f, note), "."];
    }
    default:
      return null;
  }
}

/** The genes that a note names beside the answer's. */
const othersNoted = (f: Facts, { genes }: Note): Said =>
  saidJoined(genes.filter((gene) => !f.genes.includes(gene)).map((gene) => geneSaid(f.names, gene)));

// --- The other genes of a name --------------------------------------------------------------------------------------

/** Who else had the text: what an answer says beside itself of every other gene of its name. It stands first where it
 *  can change which gene is meant. A name that is this gene's own symbol, and was another's in passing, is told only with
 *  what each database said of it. */
function othersLine(f: Facts, dates: ReleaseDates): Weighed | null {
  const { result, record, kind } = f;
  if (!record) return null;
  if (!f.genes.length) return othersOfLost(f, record, dates);
  const ended = endedOf(f);
  // A gene ID that leads to the answer's gene and to a rival is told as the rival's, where it is one for having had the
  // text: what the number in a name leads to has a line of its own.
  const byName = f.rivals.filter(({ claims }) => claims.some((claim) => claim !== "number_in_name"));
  const rivals = [...new Set(byName.flatMap(({ gene }) => holderOf(record, gene) ?? []))];
  const others = [
    ...rivals,
    ...othersOf(result, record).filter((one) => !rivals.includes(one) && !ended.includes(one)),
  ];
  if (!others.length) return record.uncounted ? manyWords(f, record.uncounted) : null;
  const given = result.read_at_given;
  const shown = others.filter((holder) => rivals.includes(holder) || !hadInPassing(f, record, holder));
  if (!shown.length) return null;
  const own = ownSymbols(f, record);
  // A date settles it where the other gene had the text and the answer's gene had not.
  const dated = given === null && result.other_meanings.length > 0;
  if (rivals.length) {
    // An entry of a database keeps its ID: where its gene is another by now, it is Ensembl's link that has changed.
    if (!f.here && kind === "entry" && f.genes.length === 1 && rivals.every((one) => hasAtTarget(one, record)))
      return {
        code: "rival",
        tone: "warning",
        lead: `Ensembl links it to another gene${rivals.every((one) => hasSymbolOf(record, one, own)) ? " ID" : ""}${f.today ? " now" : ` at ${f.target}`}`,
        text: [
          ...toldOf(record, shown, dates),
          " The ID is of one entry, whatever the release: look up there whose it is.",
        ],
        first: true,
      };
    const mine = f.here && f.genes.length === 1 ? ownOf(result, record).filter((one) => !rivals.includes(one)) : [];
    const older = given === null && releasesOfOtherMeanings(result).length > 0;
    return {
      code: "rival",
      tone: "warning",
      lead: f.genes.length === 1 ? BY_SOURCE : leadOf(record, rivals, own),
      text: byWhomWords(f, dates) ?? [
        ...withoutStop(toldOf(record, [...mine, ...shown], dates, [mine, rivals])),
        `${mine.length ? "" : apartWords(result, shown)}.`,
        ...(older ? [" If your data is older, give its release."] : []),
      ],
      first: true,
    };
  }
  return {
    code: dated ? "other_release" : "also_given",
    tone: dated && !isSettled(result) ? "warning" : "fact",
    lead: leadOf(record, shown, own),
    text: [
      ...toldOf(record, shown, dates),
      ...(dated && f.genes.length === 1 ? [" If your data is from then, give its release."] : []),
    ],
    first: true,
  };
}

/** Whether another gene had the text only while it was the symbol of the answer's gene, which has it as that still, and
 *  neither at the target release nor at the one asked: such a gene leaves the answer settled. */
function hadInPassing({ result, genes }: Facts, record: NameRecord, holder: Holder): boolean {
  const given = result.read_at_given;
  if (hasIt(holder, record) || (given && hadThen(holder, given))) return false;
  if (!result.symbol_of.some((gene) => genes.includes(gene))) return isSettled(result);
  const own = ownOf(result, record);
  const within = (kind?: NameKind) => {
    const held = new Set(own.flatMap((one) => releasesOf(one, kind)));
    return releasesOf(holder, kind).every((release) => held.has(release));
  };
  return within() && within("symbol");
}

/** Of a name that leads to no gene, the genes that had it too, beside those that the first lines name. */
function othersOfLost(f: Facts, record: NameRecord, dates: ReleaseDates): Weighed | null {
  const lost = new Set(lostIds(f));
  const [rival] = f.rivals;
  const named = [...f.result.symbol_of, ...(rival ? [rival.gene] : []), ...fromItsLast(f)];
  const told = new Set(named.map((gene) => holderOf(record, gene)));
  const others = othersOf(f.result, record).filter(
    (holder) => holder.genes.length > 0 && !told.has(holder) && !holder.ids.some((id) => lost.has(id)),
  );
  if (!others.length) return null;
  const line = { code: "also_given", tone: "warning", first: true } as const;
  return { ...line, lead: leadOf(record, others, []), text: toldOf(record, others, dates) };
}

/** The symbols of the answer's genes, as the record of its name writes them. */
const ownSymbols = ({ genes }: Facts, { symbolOf }: NameRecord): string[] =>
  unique(genes.flatMap((gene) => symbolOf(gene) ?? []));

/** Whether a gene lies on another sequence than the reference. IDTrack sets the copies on Y apart as well, which lie on
 *  the reference: where these are not known, none is said to lie outside it. */
const isOutside = (result: ConversionResult, gene: string): boolean =>
  !isUntold(result, "y_copies") && result.alternative_locus_genes.includes(gene) && !result.y_copies.includes(gene);

/** Of genes that all lie on another sequence than the reference: that they do. */
function apartWords(result: ConversionResult, holders: readonly Holder[]) {
  const genes = holders.flatMap((holder) => holder.genes);
  const outside = genes.length > 0 && genes.every((gene) => isOutside(result, gene));
  return outside ? `, ${genes.length > 1 ? "all " : ""}outside the reference sequence` : "";
}

/** Which of two genes to take for a name read at a release given: an author who writes a symbol means the gene that has
 *  it still, or had it the longest; a table of that release, the gene ID it stood beside. Null where the answer is no
 *  such choice. */
function byWhomWords(f: Facts, dates: ReleaseDates): Said | null {
  const { result, record, kind, entries, rivals, read } = f;
  const [rival] = rivals;
  const [entry, ...more] = entries;
  if (!record || kind !== "name" || !result.read_at_given || f.here) return null;
  if (rival === undefined || entry === undefined) return null;
  // Several gene IDs can have the symbol: one gene on several haplotypes.
  const bearers = rivals.filter(({ claims }) => claims.includes("symbol_today"));
  const meant = bearers.length ? bearers : [rival];
  const holders = [...new Set(meant.flatMap(({ gene }) => holderOf(record, gene) ?? []))];
  if (!holders.length || !holders.every(wasSymbol)) return null;
  // Where two genes had the name at once, a table of that time may mean either.
  const given = result.read_at_given;
  const both = holders.some((holder) => hadThen(holder, given));
  // Who has the name today beside these, or had it at the release given; the page of the name tells of the rest.
  const besides = othersOf(result, record).filter(
    (one) => !holders.includes(one) && (hasIt(one, record) || hadThen(one, given)),
  );
  return [
    ...withoutStop(toldOf(record, holders, dates)),
    apartWords(result, holders),
    `: take ${holders.length === 1 ? "that gene" : "one of them"} if an author wrote the name. In a table made with ${read} it ${both ? "can also mean" : "meant"} `,
    more.length ? plural(entries.length, "gene ID") : { id: entry },
    ", which this answer follows.",
    ...(besides.length ? [" ", ...toldOf(record, besides, dates)] : []),
  ];
}

/** Whether a gene has the text now, or at the release the answer is for. */
const hasIt = (holder: Holder, record: NameRecord) => hasNow(holder, record) || hasAtTarget(holder, record);

/** Over the lines that tell the genes of a name apart. */
const BY_SOURCE = "Which one depends on your source";

/** A text that so many gene IDs had that it is the name of a kind of gene. */
const manyWords = (f: Facts, count: number): Weighed => ({
  code: "many_genes",
  tone: "warning",
  lead: "A name of many genes",
  text: [f.asked, ` has been a name of ${groupedInteger(count)} gene IDs: it names a kind of gene, not one.`],
  first: true,
});

/** How many genes of a tie are told apart in a sentence; the table under the drawing tells any number. */
const NAMES_TOLD = 4;

/** What each gene of a tie had the text as, and when: by that a reader chooses. */
function tieLine(f: Facts, dates: ReleaseDates): Weighed | null {
  const { result, record } = f;
  if (!record || f.genes.length < 2 || areCopies(result) || contentMoved(result)) return null;
  const own = ownOf(result, record);
  if (own.length > NAMES_TOLD || byWhomWords(f, dates)) return null;
  // Genes that have the text alike at the target release: how they were read says so already.
  if (f.here && new Set(own.map((holder) => toldAlike(record, holder, dates))).size < 2) return null;
  return {
    code: "tie_of_names",
    tone: "fact",
    lead: BY_SOURCE,
    text: toldOf(record, own, dates),
    first: true,
  };
}

/** A gene without one at the target release: it has ended by then, or was not there yet. */
const endedWords = (f: Facts) => (f.back ? `a gene that leads to none at ${f.target}` : "a gene that has ended");

/** The genes without a successor that had the text longer than the answer's, where that leaves the answer open. */
function endedOf({ result, record }: Facts): Holder[] {
  if (!record || !result.certainty?.because.includes("ended")) return [];
  const ended = record.holders.filter(({ genes }) => !genes.length);
  const longest = Math.max(0, ...ended.map((holder) => releasesOf(holder).length));
  return ended.filter((holder) => releasesOf(holder).length === longest);
}

/** Why an answer of one gene is left to its reader, where that is no other gene's claim. */
function openLine(f: Facts, dates: ReleaseDates): Weighed | null {
  const { result, record } = f;
  const because = new Set(result.certainty?.because);
  const line = { tone: "warning", first: true } as const;
  if (because.has("ended") && record) {
    const ended = endedOf(f);
    const { read_at_given: given } = result;
    const then = given !== null && ended.some((holder) => hadThen(holder, given));
    return {
      ...line,
      code: "ended",
      lead: `${then ? `At ${releaseWords(given)}, also` : "Also once"} a name of ${endedWords(f)}`,
      text: toldOf(record, ended, dates),
    };
  }
  if (because.has("minority")) {
    return {
      ...line,
      code: "minority",
      lead: "A weak link",
      text: [`It rests on ${ofTheGene(shareOf(result, f.best[0]).words)}, and nothing else confirms it.`],
    };
  }
  if (because.has("other_entry")) {
    const [database = ""] = result.from_databases;
    const number = numberInName(result);
    const likely = "The two were as likely entries of two genes: look it up in its database.";
    return {
      ...line,
      code: "other_entry",
      lead: "This gene has another entry now",
      text:
        number === null
          ? [
              "Ensembl links ",
              f.asked,
              ` to no gene any more, and this gene to another ${databaseIdWords(database)}. ${likely}`,
            ]
          : [
              `NCBI makes such a name of a gene’s number. Ensembl links number ${number} to no gene any more, and this gene to another. ${likely}`,
            ],
    };
  }
  return null;
}

/** The number that NCBI made the name of leads to another gene than the name does. */
function numberInNameLine(f: Facts): Weighed | null {
  const genes = ofNumber(f).map(({ gene }) => gene);
  if (!genes.length) return null;
  return {
    code: "number_in_name",
    tone: "warning",
    lead: `Its number leads to ${f.genes.length ? "another" : "a"} gene`,
    text: [
      `NCBI makes such a name of a gene’s number. ${f.today ? "" : `At ${f.target}, `}NCBI gene ${numberInName(f.result) ?? ""} leads to `,
      ...(genes.length > NAMES_TOLD ? ofNumberSaid(f) : saidJoined(genes.map((gene) => geneSaid(f.names, gene)))),
      ".",
    ],
    first: true,
  };
}

/** Digits that OMIM's numbers and NCBI's share a form of: they were read as NCBI's. */
const numberLine = (f: Facts): Weighed | null =>
  f.result.form?.code === "omim_or_ncbi_number" && f.genes.length
    ? {
        code: "omim_or_ncbi_number",
        tone: "fact",
        lead: "Read as a gene’s number at NCBI",
        text: ["OMIM’s numbers have the same form. If ", f.asked, " is one of those, it means something else."],
        first: true,
      }
    : null;

/** The releases at which the text was one other gene's alone, the last of each: a question of such a release has one
 *  answer, which leaves no other gene out. Of a tie, the releases at which it was one of its genes'. */
export function releasesOfOtherMeanings(result: ConversionResult): number[] {
  const f = factsOf(result);
  if (!f.record || result.read_at_given || !f.genes.length) return [];
  const alone = aloneAt(f.record);
  const others = f.genes.length > 1 ? f.record.holders : othersOf(result, f.record);
  const found = others.flatMap((holder) => (holder.genes.length ? (alone.get(holder) ?? []) : []));
  return [...new Set(found)]
    .filter((at) => at < (result.read_at?.first ?? 0))
    .sort((a, b) => b - a)
    .slice(0, MEANINGS_SAID);
}

/** How many of a name's earlier meanings are offered to be read. */
const MEANINGS_SAID = 3;

/** The releases at which the name was the symbol of the one gene of the answer, where it is no more. */
const formerSpan = ({ result, genes: [gene, ...more] }: Facts): [number, number] | null =>
  gene === undefined || more.length ? null : symbolSpan(result, gene);

/** How the text belongs to the gene of the answer, where it is a synonym of it: what the databases say of the two. */
function synonymLine(f: Facts, dates: ReleaseDates): Weighed | null {
  const { result, record } = f;
  if (!record || !isSynonym(result.match) || f.genes.length !== 1) return null;
  const own = ownOf(result, record);
  if (!own.length || (f.here && hereWords(f, dates) !== null)) return null;
  return {
    code: "match_synonym",
    tone: "fact",
    lead: formerSpan(f) ? "A former symbol of this gene" : "Read as a synonym",
    text: toldOf(record, own, dates),
  };
}

/** The other symbol of a gene that its name authority gives two, where one of them was typed. */
function twoSymbols({ result, genes }: Facts): Weighed | null {
  const [gene = "", ...more] = genes;
  const symbols = result.symbols[gene]?.split(",") ?? [];
  if (more.length || symbols.length < 2 || !symbols.some((one) => sameName(one, result.query_id.trim()))) return null;
  return {
    code: "two_symbols",
    tone: "fact",
    lead: "One of its symbols",
    text: [`At release ${String(result.to_release)}, this gene has ${inWords(symbols.length)}: ${joined(symbols)}.`],
  };
}

/** A note to check of what the text was read as: at another release, in another spelling, as a number of a database. */
const isReading = ({ code, tone }: ConversionResult["notes"][number]) =>
  tone === "warning" && (READINGS.has(code) || code.startsWith("match_"));
const READINGS = new Set(["read_at_another_release", "bare_number", "number_read", "answers_differ_in_range"]);

/** The notes that a name is another gene's too, or was. */
const OF_OTHER_GENES = new Set(["other_release", "other_reading", "name_elsewhere", "name_now_another_gene"]);

/** The genes that the lines about a name tell of: the answer's, those set apart from it, and all that had the name. */
const genesTold = ({ result, genes, rivals, record }: Facts): Set<string> =>
  new Set(
    [
      ...genes,
      ...result.alternative_locus_genes,
      ...rivals.map((rival) => rival.gene),
      ...(record?.holders.flatMap((holder) => [...holder.ids, ...holder.genes]) ?? []),
    ].map(stableId),
  );

/** That the text leads to a gene which never had it, where it is read at another release: a part of the gene that had it
 *  then is in that one now. Null where no reading does. */
function readThen(f: Facts, dates: ReleaseDates): Weighed | null {
  const told = genesTold(f);
  const reading = f.result.other_readings.find(
    ({ reason, genes }) => reason === "other_release" && genes.some((gene) => !told.has(stableId(gene))),
  );
  if (!reading || !f.genes.length) return null;
  const { releases, genes } = reading;
  const more = genes.filter((gene) => !told.has(stableId(gene)));
  const beside = f.genes.every((gene) => genes.includes(gene));
  return {
    code: "other_release",
    tone: "warning",
    lead: "Another answer at other releases",
    text: [
      `Read at ${datedReleases(Math.min(...releases), Math.max(...releases), dates)}, `,
      f.asked,
      " leads to ",
      ...saidJoined(more.map((gene) => geneSaid(f.names, gene))),
      `${beside ? " as well" : " instead"}. If your data is from then, give its release.`,
    ],
  };
}

/** The notes that the answer's own lines say, so that a page says a thing once. */
function codesSaid(f: Facts): Set<string> {
  const { result } = f;
  const several = f.genes.length > 1;
  const said = new Set(SAID_ABOVE);
  // Whom the name was given to, and when, is said from its record, where that holds the genes of the note.
  const held = genesTold(f);
  for (const gene of f.genes.length ? symbolElsewhere(f) : []) held.add(stableId(gene));
  if (readThen(f, NO_DATES)) said.add("other_release");
  for (const { code, genes } of result.notes)
    if (OF_OTHER_GENES.has(code) && (f.record?.uncounted || genes.every((gene) => held.has(stableId(gene)))))
      said.add(code);
  if (several) said.add("id_kept_content_moved");
  if (several || f.back) said.add("split");
  if (f.here && hereWords(f) !== null) {
    for (const code of SAID_HERE) said.add(code);
    // A number that several databases hold is read as an ID of each, which the note says.
    if (result.from_databases.length > 1) said.delete("number_read");
  }
  if (result.change === "merged" && f.kind !== "entry") said.add("merged");
  if (result.from_databases.length && result.from_databases.every((d) => CLONE_NAMES.test(d)))
    said.add("cross_reference");
  return said;
}

/** What a reader should weigh (tone `warning`) and may want to know (`fact`), each once: what can change which gene is
 *  meant (`first`), then how the text was read, then the rest in IDTrack's order. What the answer's own lines say is left out, and
 *  of an answer that is settled nothing is a warning. `covered`: the first release of the data, which nothing is said to
 *  hold "since", and the last, which "now" means. */
export function weighedOf(result: ConversionResult, dates: ReleaseDates = NO_DATES, covered: Covered = {}): Weighed[] {
  const f = factsOf(result, covered);
  const seen = lastSeenOf(result);
  const said = codesSaid(f);
  const itself = geneOfItself(f);
  const others = othersLine(f, dates);
  // A gene that can be meant is told above; where that was not checked, whichever the line of its other genes names.
  const told = isUnchecked(result) ? idsIn(others?.text ?? []) : f.rivals.map((rival) => stableId(rival.gene));
  const apart = f.genes.length ? symbolElsewhere(f).filter((gene) => !told.includes(stableId(gene))) : [];
  const lines: (Weighed | null)[] = [
    itself === null ? null : inAnotherGene(f, itself),
    openLine(f, dates),
    numberInNameLine(f),
    tieLine(f, dates),
    others,
    readThen(f, dates),
    numberLine(f),
    // Of a bare number IDTrack's own note says where it was last seen, and in which database.
    seen === null || isBareNumber(f) || result.certainty?.because.includes("other_entry")
      ? null
      : lastSeen(result, seen, dates, covered),
    apart.length ? symbolOfOthers(f, apart) : null,
    synonymLine(f, dates),
    twoSymbols(f),
  ];
  // What the text was read as decides everything after it.
  const notes = [...result.notes].sort((a, b) => Number(isReading(b)) - Number(isReading(a)));
  for (const note of notes) {
    if (said.has(note.code)) continue;
    lines.push({
      code: note.code,
      tone: note.tone === "warning" ? "warning" : "fact",
      lead: LEADS[note.code] ?? note.code.replaceAll("_", " "),
      text: ownWords(f, note) ?? [noteWords(note.text)],
    });
  }
  const all = lines.flatMap((line) => (line === null ? [] : [line]));
  if (isSettled(result)) return all.map((line) => ({ ...line, tone: "fact" }));
  // A gene that a warning names is one the reader could mean: where no first line names it, the warning is one of them.
  const named = new Set([...f.genes.map(stableId), ...all.flatMap((line) => (line.first ? idsIn(line.text) : []))]);
  return all.map((line) =>
    line.tone === "warning" && idsIn(line.text).some((id) => !named.has(id)) ? { ...line, first: true } : line,
  );
}

/** The genes that a sentence names by their IDs. */
const idsIn = (said: Said): string[] =>
  said.flatMap((part) => (typeof part === "object" && "id" in part ? [stableId(part.id)] : []));

/** What a reader can give to tell the genes of one text apart: the release, where none was given and one of them alone had
 *  the text at another; the source database, where none was given and not every database has the text for each. */
function whatSettles(f: Facts, setting: Partial<AnswerSetting>): string[] {
  const { best, result } = f;
  const apart = result.from_databases.some((d) => best.some((c) => !c.entry_databases.includes(d)));
  return [
    ...(releasesOfOtherMeanings(result).length ? ["the release or the year of your data"] : []),
    ...(!setting.fromDatabase && f.kind === "entry" && apart ? ["the database the identifier comes from"] : []),
  ];
}

const GO_BY_NUMBER: Said = ["Go by the number: it is what the name was made of."];

/** What to do with an answer that needs a decision of the reader's: null where it needs none. */
export function adviceOf(result: ConversionResult, setting: Partial<AnswerSetting> = {}): Said | null {
  const f = factsOf(result);
  if (result.status === "not_found") {
    const instead = formSaid(result, dataWords(setting))?.instead;
    return instead ? [instead] : null;
  }
  if (result.status === "unknown_version") return ["Leave the version out, or use one that the data has."];
  if (result.status === "unresolved" && result.change === "retired")
    return adviceOfLost(f, setting.inference !== false);
  if (f.genes.length > 1) {
    if (contentMoved(result))
      return [
        `Counts under this ID may belong to ${f.genes.length === 2 ? "either gene" : "any of them"}. Count again on the new annotation or compare the gene models; else keep the row under its old name, and mark it.`,
      ];
    if (f.codes.has("answers_differ_in_range")) return ["Give one release of the range to get one meaning."];
    const copies = areCopies(result);
    const settles = f.entries.length > 1 && !copies ? whatSettles(f, setting) : [];
    if (settles.length) return [`Give ${settles.join(", or ")}.`];
    // Without an ID in the target database there is none to keep or to choose.
    if (withoutId(result) || byWhomWords(f, NO_DATES)) return null;
    return [
      copies
        ? "Keep them all, or take the one that your annotation lists."
        : `Keep ${f.genes.length === 2 ? "both" : "them all"} unless you know which one was measured. Never take the first.`,
    ];
  }
  if (ofNumber(f).length) return GO_BY_NUMBER;
  if (byWhomWords(f, NO_DATES)) return null;
  const [rival] = f.rivals;
  if (result.agreement === "contested" || rival?.claims.includes("symbol_read"))
    return ["Compare the two gene models before you rely on it."];
  if (decidedRoute(result) === "inferred")
    return ["Treat it as a lead. To leave such answers out, turn inferred links off."];
  return null;
}

/** The same where what was asked leads to no gene. */
function adviceOfLost(f: Facts, inference: boolean): Said | null {
  const [rival] = f.rivals;
  const returns = returnOf(f);
  if (returns !== null) return [`Convert to release ${String(returns)}, or to a later one.`];
  const elsewhere = symbolElsewhere(f);
  if (elsewhere.length)
    return [
      "Take ",
      ...saidJoined(
        elsewhere.map((gene) => [{ id: stableId(gene) }]),
        " or ",
      ),
      " if your data go by names. The pages of the IDs show where each lay, and so whether they are one gene.",
    ];
  if (rival?.claims.includes("last_release")) return null;
  // An ID names nobody: only what its gene was called leads on.
  if (rival?.claims.includes("symbol_read"))
    return inference
      ? [
          "Take ",
          ...geneSaid(f.names, rival.gene),
          " if your data go by names. The pages of the IDs show where each lay, and so whether they are one gene.",
        ]
      : ["Allow inferred links to look for one."];
  if (ofNumber(f).length) return GO_BY_NUMBER;
  if (rival) return ["If an author wrote the name, take ", ...geneSaid(f.names, rival.gene), "."];
  if (f.back) return null;
  if (!inference) return ["Allow inferred links to look for one."];
  const [gene, ...more] = lostIds(f);
  return gene === undefined || more.length
    ? null
    : [
        "See on the page of ",
        { id: gene },
        " where it lay",
        carriedNames(f.result).length ? ", or convert the names it carried." : ".",
      ];
}
