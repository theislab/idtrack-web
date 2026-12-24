// What became of each name of a list, in the few kinds the page counts, filters and exports by, read from the api's
// answers. Only what the page shows and writes is held (a list has tens of thousands of answers, and each is several
// kilobytes as sent); a row that is opened asks for its whole answer again.
import type { ConversionResult } from "../../api/types";
import { isEnsembl } from "../databases";
import { noGeneOf } from "./noGenes";
import { withoutId } from "../noTarget";
import { bearersOf, stretchesOf, type Bearer, type Stretches } from "./bearers";
import type { Run } from "./date";
import { countedAs } from "../answer/count";
import type { Covered } from "../answer/record";
import { joined, textOf } from "../answer/said";
import { isUntold as isPartUntold } from "../answer/untold";
import {
  adviceOf,
  decidedRoute,
  isGeneName,
  isRenamed,
  isSynonym,
  linkOf,
  sureOf,
  weighedOf,
  type Weighed,
} from "../answer/words";
import type { ReleaseDates } from "../releaseDates";
import type { ReleaseRange } from "../values";

/** A gene an answer names: its ID, its name at the release asked, and its IDs in the database asked, which are its own
 *  where Ensembl's genes are asked, and none where that database holds none of it. */
export interface Gene {
  gene: string;
  /** Its official symbol; without one, the name Ensembl shows for it (`official` is false); null where it has neither, or
   *  where the server could not tell what it is called (`official` is null). */
  name: string | null;
  official: boolean | null;
  ids: readonly string[];
  /** Its number at the organism's name authority (`HGNC:1101`), of a gene of the answer that has one. */
  number?: string;
}

/** Another database asked in place of Ensembl's genes; null for these. */
export const otherDatabase = ({ ask }: { ask: { database: string | null } }): string | null =>
  ask.database && !isEnsembl(ask.database) ? ask.database : null;

/** Whether the genes were asked by their IDs without versions: then every file has them so. */
export const withoutVersions = ({ ask }: { ask: { database: string | null } }): boolean =>
  ask.database === "base_ensembl_gene";

/** What a name without an answer can have meant, each a choice: the symbol a spreadsheet's date was, or, with `as` null,
 *  a gene that has the name as a synonym. */
export interface Reading extends Gene {
  as: string | null;
}

/** Another gene that has a claim to the name, and what speaks for it (`claims` of the vocabulary). */
export interface Rival {
  gene: Gene;
  claims: readonly string[];
}

/** Whether an answer can be gone on with, as the api judges it: `settled`, `noted` (settled, with something to know) or
 *  `to_decide`. The list has no judgement of its own: its rows, its counts and its files all rest on this one. */
export interface Certainty {
  code: string;
  because: readonly string[];
  rivals: readonly Rival[];
}

/** A warning that bears on an answer: a few words, and its sentence. */
export interface Caution {
  code: string;
  lead: string;
  text: string;
}

export interface Answered {
  id: string;
  /** The identifier the graph holds, as it was read; null where it holds none. */
  as: string | null;
  match: string | null;
  at: ReleaseRange | null;
  status: ConversionResult["status"];
  change: ConversionResult["change"];
  route: ConversionResult["route"];
  decidedBy: ConversionResult["decided_by"];
  agreement: ConversionResult["agreement"];
  /** The genes the identifier leads to, each once: one, or those of a tie; also where the database asked has no ID of
   *  them. */
  best: Gene[];
  /** The other genes the evidence leads to, listed under the answer. */
  others: Gene[];
  /** The genes of a name without an answer that a person can choose instead. */
  readings: Reading[];
  /** For a name without a gene: the release nearest to the one asked at which its gene was listed. */
  nearest: number | null;
  /** How sure the answer is; null where there is no gene and none to propose, or where it could not be told (the kind
   *  `untold`). */
  certainty: Certainty | null;
  /** What a reader should see before using the answer. */
  cautions: Caution[];
  /** The other genes of the name, in the words of the page of one answer ("Also once the symbol of LSM8"), whether they
   *  warn (then it is among `cautions` too) or are only good to know; null where that page says nothing of them. */
  also: Caution | null;
  /** In a few words what a note of IDTrack's says of the way to the gene, where it warns of it and no caution does; empty
   *  where there is none. */
  way: string;
  /** Every gene that had the name, where another than the answer's did (./bearers.ts). */
  bearers: readonly Bearer[];
  /** The organism whose identifier it is, where it is another's. */
  organism: string | null;
  kind: Kind;
}

/** What became of an identifier's gene, in the order the page counts it: the same name or ID today; another symbol, where
 *  the one given was the gene's, by the rule of the page of one answer ("GNB2L1 is now RACK1."); another name of the gene
 *  that its symbol did not follow: a synonym, the name of a clone, a symbol that is another gene's now; a gene that has no
 *  official symbol today; another ID; the gene of an identifier of another kind (a transcript, an accession); a tie of
 *  several genes; no gene; a line that stands for no gene by its form (./noGenes.ts); IDTrack's answer whole, but without
 *  what the api adds of how sure it is, which a fault of the server kept back: neither settled nor to decide, until it is
 *  asked again; no answer from the server. A row is of one kind, by its genes alone: how many IDs another
 *  database has of its one gene is counted beside the kind (`idsThere`), because a renamed gene of three IDs is still a
 *  renamed gene, and none of it is a tie. */
export const KINDS = [
  "same",
  "renamed",
  "other",
  "moved",
  "unnamed",
  "found",
  "tie",
  "lost",
  "apart",
  "untold",
  "failed",
] as const;
export type Kind = (typeof KINDS)[number];

/** How many IDs the database asked has of the one gene of a row: one, several, or none; null for a row without one
 *  gene. */
export type There = "one" | "several" | "none";

/** An ID without its version. */
export const withoutVersion = (id: string) => (/^ENS[A-Z]*\d+\.\d+$/.test(id) ? id.slice(0, id.indexOf(".")) : id);

export const isGeneId = (id: string) => /^ENS[A-Z]*G\d+(\.\d+)?$/.test(id);

/** The databases that call a gene after the clone its sequence was read from. */
const CLONES = /clone|vega gene/i;

/** The parts of an answer that the api adds and a list rests on: how sure it is, and the symbols of its genes. */
const isWithout = (result: ConversionResult) =>
  isPartUntold(result, "certainty") || (isPartUntold(result, "symbols") && result.answer_genes.length > 0);

function kindOf(given: string, result: ConversionResult, best: readonly Gene[]): Kind {
  if (result.status === "error") return "failed";
  const [only] = best;
  if (!only && result.status === "not_found" && noGeneOf(given)) return "apart";
  if (isWithout(result)) return "untold";
  if (!only) return "lost";
  if (best.length > 1) return "tie";
  if (isGeneId(given)) return withoutVersion(given) === withoutVersion(only.gene) ? "same" : "moved";
  // A database can give a gene several symbols ("A,B").
  const names = only.name?.toLowerCase().split(",") ?? [];
  // The name may be written otherwise than the graph holds it (in full-width letters, with a mark that is not seen).
  if ([given, result.graph_id].some((id) => id !== null && names.includes(id.toLowerCase()))) return "same";
  if (!isGeneName(result) && !result.from_databases.some((d) => CLONES.test(d))) return "found";
  if (!only.official) return "unnamed";
  if (isRenamed(result)) return "renamed";
  // The gene that had the name was retired, and the one that took its place never had it.
  return result.change === "replaced" && !isSynonym(result.match) ? "moved" : "other";
}

/** The warnings that say how a name was spelled or found, and change nothing of what the answer is worth: a list of old
 *  names is full of them. */
const CALM = /^(match_|error$)/;

/** Whether a line of the page of one answer bears on a row. A tie and a name without a gene are rows to look at by
 *  themselves, and say so; whom else the name can mean settles them, and stands with them. */
const bears = (line: Weighed, genes: number): boolean =>
  line.tone === "warning" && (line.first === true || (genes === 1 && !CALM.test(line.code)));

/** The lines that the page of one answer has of the other genes of a name. */
const OF_OTHERS = new Set(["other_release", "also_given"]);

/** What that page says of them, whether it is a warning there or a fact. */
export function alsoOf(lines: readonly Weighed[]): Caution | null {
  const line = lines.find(({ code, first }) => first === true && OF_OTHERS.has(code));
  return line ? { code: line.code, lead: line.lead, text: textOf(line.text) } : null;
}

/** The warnings that bear on an answer, in the words of the page of one answer, with the two that page says in its own
 *  lines: evidence that names another gene, and a link that is inferred. */
function cautionsOf(result: ConversionResult, genes: number, lines: readonly Weighed[]): Caution[] {
  const weighed = lines
    .filter((line) => bears(line, genes))
    .map((w) => ({ code: w.code, lead: w.lead, text: textOf(w.text) }));
  if (genes > 1) return weighed;
  const said: Caution[] = [];
  const advice = textOf(adviceOf(result) ?? []);
  if (!genes) {
    // The page says of a lost name whose name it is now in its first sentence, and here the advice names that gene.
    const names = result.certainty?.rivals.map(({ gene }) => result.symbols[gene] ?? withoutVersion(gene)) ?? [];
    if (names.length && advice)
      said.push({ code: "rival", lead: `Also a name of ${joined(names, "or")}`, text: advice });
    return [...said, ...weighed];
  }
  if (result.agreement === "contested")
    said.push({ code: "contested", lead: "Evidence names another gene", text: textOf(sureOf(result) ?? [advice]) });
  if (decidedRoute(result) === "inferred")
    said.push({ code: "inferred", lead: capital(linkOf(result) ?? "inferred link"), text: advice });
  return [...said, ...weighed];
}

/** The way to a gene that Ensembl's own record of it does not give alone: by its transcripts, or by one of the genes it
 *  was split into. */
function wayOf(result: ConversionResult): string {
  if (decidedRoute(result) === "transcript_record") return "found by its transcripts";
  return result.notes.some(({ code, tone }) => code === "split" && tone === "warning") ? "Ensembl split its gene" : "";
}

/** What an opened row says before its answer is used: its own cautions, and the lines of its whole answer, with the years
 *  and the genes to open, in the place of the row's short ones. */
export function linesOfRow(
  row: Answered,
  result: ConversionResult,
  dates: ReleaseDates,
  covered: Covered,
): Omit<Weighed, "tone">[] {
  const lines = weighedOf(result, dates, covered).filter((line) => line.first === true || bears(line, row.best.length));
  // The whole answer is asked anew: it can tell what the list's own could not.
  const own = row.cautions.filter(({ code }) => OF_A_ROW.has(code) && (code !== UNTOLD || isWithout(result)));
  return [...own.map((caution) => ({ ...caution, text: [caution.text] })), ...lines];
}
const UNTOLD = "untold";
const OF_A_ROW = new Set(["contested", "inferred", "other_calendar", UNTOLD]);

/** That a fault of the server kept back what the row would say of its answer. */
const untoldOf = (kind: Kind, result: ConversionResult): Caution[] =>
  kind === "untold"
    ? [
        {
          code: UNTOLD,
          lead: isPartUntold(result, "certainty") ? "How sure is not known" : "The names are not known",
          text: `A fault of the server kept back ${[
            isPartUntold(result, "certainty") ? "how sure this answer is" : "",
            isPartUntold(result, "symbols") && result.candidates.length ? "what its genes are called" : "",
          ]
            .filter(Boolean)
            .join(", and ")}. The answer itself is whole.`,
        },
      ]
    : [];

/** Why a date that no symbol is made into is one all the same. */
const calendarOf = ({ other_calendar: other }: Asked): Caution[] =>
  other === undefined
    ? []
    : [
        {
          code: "other_calendar",
          lead: `In Excel’s other calendar ${other}`,
          text: "Excel counts days from 1900 or from 1904. A sheet that went from one calendar to the other shows its dates four years and a day off.",
        },
      ];

const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** The databases that give a gene its official symbol: a gene of a sequence beside the reference has it there, and the
 *  answer tells it as the name Ensembl shows. */
const OFFICIAL = /\bsymbol$/i;

function nameOf(
  result: ConversionResult,
  gene: string,
  symbol = result.symbols[gene] ?? null,
): Pick<Gene, "name" | "official"> {
  const own = result.display_names[gene];
  if (symbol !== null) return { name: symbol, official: true };
  if (!own) return { name: null, official: isPartUntold(result, "symbols") ? null : false };
  return { name: own.name, official: OFFICIAL.test(own.database) };
}

/** The genes an identifier leads to, each once with its IDs in the database asked, or with none. */
function genesHeld(result: ConversionResult): Gene[] {
  const { candidates } = result;
  const none = withoutId(result);
  return result.answer_genes.map((gene) => {
    const own = candidates.filter((c) => c.best && c.gene === gene);
    const number = result.authority_ids[gene]?.id;
    return {
      gene,
      ...nameOf(result, gene, own[0]?.symbol),
      ids: none ? [] : [...new Set(own.map((c) => c.target))],
      ...(number === undefined ? {} : { number }),
    };
  });
}

/** An answer as a list asks for it: `other_calendar` is the date that the cell is in the other of Excel's calendars, where
 *  a symbol was made into that one and none into the date as it stands. */
export type Asked = ConversionResult & { other_calendar?: string };

/** `covered`: the releases of the data, of which "now" is the last. */
export function answeredOf(result: Asked, covered: Covered = {}): Answered {
  const best = genesHeld(result);
  const held = new Set(best.map((g) => g.gene));
  const alone = (gene: string): Gene => ({ gene, ...nameOf(result, gene), ids: [gene] });
  const kind = kindOf(result.query_id.trim(), result, best);
  const lines = kind === "apart" ? [] : weighedOf(result, undefined, covered);
  return {
    id: result.query_id,
    as: result.graph_id,
    match: result.match,
    at: result.graph_id === null ? null : result.read_at,
    status: result.status,
    change: result.change,
    route: decidedRoute(result),
    decidedBy: result.decided_by,
    agreement: result.agreement,
    best,
    others: [...new Set(result.candidates.map((c) => c.gene))].filter((gene) => !held.has(gene)).map(alone),
    readings: best.length
      ? []
      : result.other_readings.flatMap(({ reason, genes, graph_id }) =>
          reason === "spreadsheet_date" || reason === "synonym_of_another_gene"
            ? genes.map((gene) => ({ ...alone(gene), as: reason === "spreadsheet_date" ? graph_id : null }))
            : [],
        ),
    nearest: best.length ? null : nearestWithGene(result),
    certainty: kind === "apart" ? null : certaintyOf(result, alone),
    cautions:
      kind === "apart"
        ? []
        : [...untoldOf(kind, result), ...calendarOf(result), ...cautionsOf(result, best.length, lines)],
    also: alsoOf(lines),
    way: wayOf(result),
    bearers: bearersOf(result, (gene) => nameOf(result, gene).name),
    organism: result.other_organism,
    kind,
  };
}

/** The claim of a gene that had the name at the list's own date, of a list that is read as today. */
export const AT_DATE = "name_at_date";

function certaintyOf({ certainty }: ConversionResult, alone: (gene: string) => Gene): Certainty | null {
  return (
    certainty && { ...certainty, rivals: certainty.rivals.map(({ gene, claims }) => ({ gene: alone(gene), claims })) }
  );
}

/** An identifier the server could not answer in any request: its row says so, and the list goes on. */
export function unanswered(id: string, why: string): Answered {
  return {
    id,
    as: null,
    match: null,
    at: null,
    status: "error",
    change: null,
    route: null,
    decidedBy: null,
    agreement: null,
    best: [],
    others: [],
    readings: [],
    nearest: null,
    certainty: null,
    also: null,
    way: "",
    bearers: [],
    cautions: [{ code: "error", lead: "Not answered", text: why }],
    organism: null,
    kind: "failed",
  };
}

/** The identifier a row was read as the copy of ("TBCE" of "TBCE-1", as single-cell tools write a repeated name), or
 *  null. */
export const copiedBy = (row: Answered): string | null => (row.match?.startsWith("copy:") ? row.as : null);

/** The release nearest to the one asked at which Ensembl listed a gene that a name without an answer was read on: where
 *  its ID ended, or, on the way back to an older release, where it began. The lives of an explained answer are also those
 *  of the genes the name is only a synonym of: these are not the name's own, and the warning names them. */
function nearestWithGene(result: ConversionResult): number | null {
  const { read_at: read, to_release: to, notes, path } = result;
  if (!read || !path) return null;
  const others = new Set(notes.filter((n) => n.code === "other_reading").flatMap((n) => n.genes.map(withoutVersion)));
  const ends = path.lives
    .filter((life) => !others.has(withoutVersion(life.gene)))
    .filter((life) => life.asked.some(([first, last]) => first <= read.last && read.first <= last))
    .flatMap((life) => life.active.flat());
  if (ends.every((release) => release < to)) return ends.length ? Math.max(...ends) : null;
  return ends.every((release) => release > to) ? Math.min(...ends) : null;
}

/** What was chosen in rows that leave a choice: the identifier, and the ID of the gene taken; or, of one gene that has
 *  several IDs in the database asked, the ID taken. */
export type Chosen = Readonly<Record<string, string>>;

/** One thing a person can take for a row. */
export interface Choice {
  /** What is kept of it (`Chosen`). */
  key: string;
  gene: Gene;
  /** Of a name without an answer, what it was then: the symbol of a date, or null, a synonym of the gene. */
  as: string | null;
}

const rivalsOf = (row: Answered): Gene[] => row.certainty?.rivals.map(({ gene }) => gene) ?? [];

/** The genes beside an answer, which another choice would take: those with a claim to its name, and those of its other
 *  readings. */
export const besideOf = (row: Answered): Gene[] => [...rivalsOf(row), ...row.readings];

/** An answer with the IDs that the genes beside it have in the database asked, by their gene IDs: the api gives the
 *  answer's own alone. */
export function withIds(row: Answered, ids: ReadonlyMap<string, readonly string[]>): Answered {
  const there = <T extends Gene>(gene: T): T => ({ ...gene, ids: [...(ids.get(gene.gene) ?? [])] });
  const certainty = row.certainty && {
    ...row.certainty,
    rivals: row.certainty.rivals.map(({ gene, claims }) => ({ gene: there(gene), claims })),
  };
  return { ...row, certainty, readings: row.readings.map(there) };
}

/** What a person can choose among: the genes of an answer that is left to decide, with those that have a claim beside
 *  it; the several IDs of one gene; or the genes of a date. */
export function choicesOf(row: Answered): Choice[] {
  const [only, ...more] = row.best;
  const rivals = rivalsOf(row);
  if (more.length || (only && rivals.length))
    return [...row.best, ...rivals].map((gene) => ({ key: gene.gene, gene, as: null }));
  if (only)
    return only.ids.length > 1 ? only.ids.map((id) => ({ key: id, gene: { ...only, ids: [id] }, as: null })) : [];
  const read = row.readings.map(({ as, ...gene }) => ({ key: gene.gene, gene, as }));
  const held = new Set(read.map(({ key }) => key));
  return [...read, ...rivals.filter(({ gene }) => !held.has(gene)).map((gene) => ({ key: gene.gene, gene, as: null }))];
}

/** The genes that had the name of a row at its list's date. */
export const atDateOf = (row: Answered): Gene[] =>
  row.certainty?.rivals.flatMap(({ gene, claims }) => (claims.includes(AT_DATE) ? [gene] : [])) ?? [];

/** The names that were another gene's at the list's date and have one gene today: each with that one. */
export function ofTodayIn(rows: Iterable<Answered>): [id: string, key: string][] {
  return [...rows].flatMap((row) => {
    const [only, ...more] = row.best;
    return only && !more.length && atDateOf(row).length ? [[row.id, only.gene] as [string, string]] : [];
  });
}

/** The dates that can have been one gene alone, whatever symbol a spreadsheet made them of: each with its choice. */
export function datesOf(rows: Iterable<Answered>): [id: string, key: string][] {
  return [...rows].flatMap((row) => {
    const [only, ...more] = row.kind === "lost" ? choicesOf(row) : [];
    return only?.as && !more.length ? [[row.id, only.key] as [string, string]] : [];
  });
}

/** The ties of a gene ID of which one gene still has it, beside another that its record leads to as well: each with that
 *  gene. A person who keeps the IDs that stand keeps them all. */
export function standingOf(rows: Iterable<Answered>): [id: string, key: string][] {
  return [...rows].flatMap((row) => {
    if (row.kind !== "tie" || !isGeneId(row.id)) return [];
    const own = row.best.find(({ gene }) => withoutVersion(gene) === withoutVersion(row.id));
    return own ? [[row.id, own.gene] as [string, string]] : [];
  });
}

/** The gene chosen for a row, where one was. */
export function chosenOf(row: Answered, chosen: Chosen): Gene | null {
  const taken = Object.hasOwn(chosen, row.id) ? chosen[row.id] : undefined;
  if (taken === undefined) return null;
  const [only, ...more] = row.best;
  if (only && !more.length && only.gene !== taken && only.ids.includes(taken))
    return only.ids.length > 1 ? { ...only, ids: [taken] } : null;
  return [...row.best, ...rivalsOf(row), ...row.readings].find((g) => g.gene === taken) ?? null;
}

/** The genes of a row as every table and copy gives them: the one chosen, else the answer. */
export function genesOf(row: Answered, chosen: Chosen): Gene[] {
  const own = chosenOf(row, chosen);
  return own ? [own] : row.best;
}

/** What some genes of a row are counted as (../answer/count.ts), by their official symbols: a name that Ensembl alone
 *  shows, such as Y_RNA, is one of many genes. Genes of which it could not be told what they are called are counted as
 *  gene IDs. */
export const countedIn = (genes: readonly Gene[]): "gene" | "gene ID" =>
  isNameless(genes) || shareSymbol(genes) ? "gene ID" : "gene";

/** Whether some genes of a row have a symbol in common, and so may be one gene. */
export const shareSymbol = (genes: readonly Gene[]): boolean =>
  countedAs(genes.map(({ name, official }) => (official ? name : null))) === "gene ID";

/** Whether it could not be told what some genes are called. */
export const isNameless = (genes: readonly Gene[]): boolean => genes.some(({ official }) => official === null);

/** The releases a row's name was found at, by whose it was: the gene's that its tables give, and other genes'. */
export function stretchesIn(found: readonly Run[] | null, row: Answered | null, chosen: Chosen): Stretches {
  if (!row?.bearers.length) return { own: found ?? [], others: [], whose: [] };
  return stretchesOf(found ?? [], row.bearers, chosenOf(row, chosen)?.gene ?? null);
}

/** How many IDs the database asked has of a row's one gene. */
export function idsThere(row: Answered, chosen: Chosen): There | null {
  const [only, ...more] = genesOf(row, chosen);
  if (!only || more.length) return null;
  return only.ids.length === 1 ? "one" : only.ids.length ? "several" : "none";
}

/** Whether what the api adds to a row's answer could not be told. */
export const isUntold = (row: Answered): boolean => row.kind === "untold";

/** Whether a row waits for a person: its answer is left to decide, and nobody has chosen its gene. */
export const isToDecide = (row: Answered, chosen: Chosen): boolean =>
  row.certainty?.code === "to_decide" && !chosenOf(row, chosen);

/** Whether a row stands, with something to know of it. */
export const isNoted = (row: Answered, chosen: Chosen): boolean =>
  row.certainty?.code === "noted" && !chosenOf(row, chosen);

/** The claims by which the name is another gene's today: such an answer is the likeliest to be another gene's. */
const TODAY = new Set(["symbol_today", "name_today"]);

/** How much a row that is left to decide can change of what a list says, the most first: one gene that can be the wrong
 *  one, before a tie or a missing gene, which nobody takes for an answer; and among them those whose name was another
 *  gene's at the list's date, then those whose name is another gene's today, then those with the most claims. */
export function weightOf(row: Answered, chosen: Chosen): number {
  if (!isToDecide(row, chosen)) return 0;
  const claims = row.certainty?.rivals[0]?.claims ?? [];
  const wrong = row.best.length === 1 ? 100 : row.best.length ? 50 : 20;
  return (atDateOf(row).length ? 200 : 0) + wrong + (claims.some((claim) => TODAY.has(claim)) ? 10 : 0) + claims.length;
}

/** The parts of a list a person can look at: the rows that wait for a decision, those that stand with something to know,
 *  those a person has chosen a gene for, one kind, the genes of several IDs or of none in the database asked, the rows that share a gene
 *  (./shared.ts, which needs them all to tell), or all. */
export type View = "decide" | "know" | "all" | "chosen" | "several" | "none" | "shared" | Kind;

export interface Counts {
  /** Every row that can stand for a gene. */
  all: number;
  /** Rows with one gene that nobody has to decide any more: settled, or chosen by the person. */
  one: number;
  /** Rows with one gene, of which another gene can be the right one. */
  open: number;
  /** Rows of which it could not be told how sure they are, by the genes they lead to: none of them is among those above,
   *  nor among the ties and those without a gene. */
  untold: Record<"one" | "several" | "none", number>;
  /** Every row with one gene, by how many IDs the database asked has of the gene. */
  ids: Record<There, number>;
  /** The same of those alone whose gene nobody has to decide. */
  settledIds: Record<There, number>;
  chosen: number;
  /** Rows left to decide: `open`, the ties, and those without a gene where one can be proposed. */
  decide: number;
  /** Rows that stand, with something to know. */
  know: number;
  ties: number;
  /** The rows of several gene IDs that share a symbol, which may be one gene. */
  shared: number;
  /** The rows of several gene IDs of which it could not be told what they are called. */
  nameless: number;
  /** Rows without a gene, and those of them that can be decided. */
  lost: number;
  proposed: number;
  failed: number;
  /** Every row that no gene was chosen for, by its kind: with the chosen, they are all. */
  kinds: Record<Kind, number>;
}

/** The counts over the rows of a list. */
export function countsOf(rows: readonly Answered[], chosen: Chosen): Counts {
  const counts: Counts = {
    all: rows.filter((row) => row.kind !== "apart").length,
    one: 0,
    ids: { one: 0, several: 0, none: 0 },
    settledIds: { one: 0, several: 0, none: 0 },
    chosen: 0,
    open: 0,
    untold: { one: 0, several: 0, none: 0 },
    decide: 0,
    know: 0,
    ties: 0,
    shared: 0,
    nameless: 0,
    lost: 0,
    proposed: 0,
    failed: 0,
    kinds: {
      same: 0,
      renamed: 0,
      other: 0,
      moved: 0,
      unnamed: 0,
      found: 0,
      tie: 0,
      lost: 0,
      apart: 0,
      untold: 0,
      failed: 0,
    },
  };
  for (const row of rows) {
    const there = idsThere(row, chosen);
    const waits = isToDecide(row, chosen);
    const own = chosenOf(row, chosen);
    if (there) counts.ids[there]++;
    if (there && !waits) counts.settledIds[there]++;
    if (!own && isUntold(row)) counts.untold[there ? "one" : row.best.length ? "several" : "none"]++;
    else if (there) counts[waits ? "open" : "one"]++;
    if (waits) counts.decide++;
    if (isNoted(row, chosen)) counts.know++;
    if (own) {
      counts.chosen++;
      continue;
    }
    counts.kinds[row.kind]++;
    if (shareSymbol(row.best)) counts.shared++;
    if (row.best.length > 1 && isNameless(row.best)) counts.nameless++;
    if (row.kind === "tie") {
      counts.ties++;
    } else if (row.kind === "failed") counts.failed++;
    else if (row.kind === "lost") {
      counts.lost++;
      if (waits) counts.proposed++;
    }
  }
  return counts;
}

export function inView(row: Answered, view: Exclude<View, "shared">, chosen: Chosen): boolean {
  switch (view) {
    case "all":
      return true;
    case "decide":
      return isToDecide(row, chosen);
    case "know":
      return isNoted(row, chosen);
    case "several":
    case "none":
      return idsThere(row, chosen) === view;
    case "chosen":
      return chosenOf(row, chosen) !== null;
    default:
      return row.kind === view && !chosenOf(row, chosen);
  }
}
