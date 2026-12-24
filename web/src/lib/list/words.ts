// The words of a list's page: what was read of the text, what became of each name, and the sentences of the whole.
import { byName } from "../byName";
import { groupedInteger, inWords, plural } from "../numbers";
import { byOrganism, othersWords, spoken } from "../otherOrganism";
import { databaseIdWords } from "../databases";
import { isSynonym } from "../answer/words";
import type { ReleaseDates } from "../releaseDates";
import type { ReleaseRange } from "../values";
import {
  DATED_FROM,
  datedWords,
  fitsWords,
  otherRange,
  rangeOfArgument,
  releasesWords,
  thenWords,
  yearsWords,
  type ListDate,
  type Noun,
} from "./date";
import {
  AT_DATE,
  atDateOf,
  chosenOf,
  copiedBy,
  countedIn,
  countsOf,
  genesOf,
  idsThere,
  isGeneId,
  isToDecide,
  otherDatabase,
  withoutVersion,
  isNameless,
  type Answered,
  type Chosen,
  type Counts,
  type Gene,
  type Kind,
} from "./outcome";
import { NO_GENES, noGeneOf, noGenesIn, withoutNoGenes, type NoGene } from "./noGenes";
import { rowsOfSeveral } from "./rows";
import { looksLikeSpreadsheetDate, SEPARATOR_WORDS, type ListReading } from "./read";
import type { ListRun, MoreIds } from "./run";

const n = groupedInteger;

/** What the page read of a text, in short parts: "column 2, gene_name", "3 repeats". */
export function readingWords(reading: ListReading): string[] {
  const { identifiers, shape, column, header, separator, sets, set, sequences, nameless, lines, rows } = reading;
  const parts: string[] = [];
  if (shape === "table" && column !== null) {
    const title = header?.[column];
    parts.push(`column ${String(column + 1)}${title ? `, ${title}` : ""}`);
  }
  if (shape === "words" && separator) parts.push(`${SEPARATOR_WORDS[separator]}-separated`);
  if (shape === "sets" && set === null && sets.length > 1) parts.push(`all ${n(sets.length)} gene sets`);
  if (shape === "lines" && header?.[0]) parts.push(`under the title ${header[0]}`);
  const twice = identifiers.length - new Set(identifiers).size;
  if (twice) parts.push(plural(twice, "repeat"));
  const several = lines.length ? rowsOfSeveral(rows.map((row) => row.line)) : 0;
  // The rows are counted where their number is not that of the names.
  if (several)
    parts.push(
      `${n(new Set([...rows, ...nameless].map((row) => row.line)).size)} rows, ${n(several)} of them with several`,
    );
  if (nameless.length) parts.push(`${plural(nameless.length, "row")} without ${aNoun(nounOf(identifiers))}`);
  parts.push(...noGeneWords(noGenesIn(identifiers)));
  if (sequences) parts.push("the sequences are left out");
  return parts;
}

/** The longest text shown whole of which an identifier was read (characters). */
const CELL_SHOWN = 48;
/** Such a text cut where a line has no room for a sentence, its beginning kept: that is where its form shows. */
export const shortened = (cell: string) =>
  cell.length > CELL_SHOWN ? `${cell.slice(0, CELL_SHOWN - 1).trimEnd()}…` : cell;

/** The identifiers that a spreadsheet seems to have made dates of, each once with the row it stands on first. */
export function datesRead({ identifiers, rows }: ListReading): { date: string; row: number }[] {
  const held = new Map<string, number>();
  identifiers.forEach((id, i) => {
    if (!held.has(id) && looksLikeSpreadsheetDate(id)) held.set(id, rows[i]?.line ?? i + 1);
  });
  return [...held].map(([date, row]) => ({ date, row }));
}

export const datesReadWords = (dates: number): string =>
  `${n(dates)} ${dates === 1 ? "looks like a date" : "look like dates"} from a spreadsheet`;

export const NO_GENE: Record<NoGene, string> = {
  contaminant: "contaminant",
  decoy: "decoy",
  spike: "spike-in",
  sum: "summary row",
};

/** What stands for no gene, counted: "71 contaminants", "15 spike-ins", "5 summary rows". */
export const noGeneWords = (counts: Record<NoGene, number>): string[] =>
  NO_GENES.flatMap((kind) => (counts[kind] ? [plural(counts[kind], NO_GENE[kind])] : []));

const aNoun = ({ one }: Pick<Noun, "one">) => `${one === "name" ? "a" : "an"} ${one}`;

/** Names, IDs, or either: what a list holds, as its sentences call it. */
export function nounOf(identifiers: readonly string[]): Noun {
  const genes = withoutNoGenes(identifiers);
  const ids = genes.filter((id) => /^ENS[A-Z]*\d{11}(\.\d+)?$/.test(id)).length;
  if (ids === genes.length && ids > 0) return { one: "ID", many: "IDs" };
  return ids === 0 ? { one: "name", many: "names" } : { one: "identifier", many: "identifiers" };
}

/** The kinds as the counts of a result name them, after their number: "843 the same name". */
export function kindWords(kind: Kind, noun: { one: string }): string {
  switch (kind) {
    case "same":
      return noun.one === "identifier" ? "the same" : `the same ${noun.one}`;
    case "renamed":
      return "renamed";
    case "other":
      return "by another name";
    case "moved":
      return "with a new gene ID";
    case "unnamed":
      return "without an official symbol";
    case "found":
      return "given by another kind of ID";
    case "tie":
      return "tied";
    case "lost":
      return "without a gene";
    case "apart":
      return "not meant as genes";
    case "untold":
      return "of unknown certainty";
    case "failed":
      return "not answered";
  }
}

/** What the counts of a result name after their number where another database is asked: the genes of several IDs there,
 *  and those of none. */
export const idsWords = (there: "several" | "none", database: string): string =>
  there === "several" ? `with several ${databaseIdWords(database)}s` : `with no ${databaseIdWords(database)}`;

/** Gene IDs of a tie that may be one gene (../answer/count.ts). */
const SHARE_SYMBOL = "several gene IDs that share a symbol";

const have = (count: number) => (count === 1 ? "has" : "have");

/** The result in one sentence: how many identifiers lead to one gene, and, where another database is asked, for how many
 *  of these genes it has one ID. */
export function resultSentence(counts: Counts, noun: Noun, at: string, database: string | null = null): string {
  const { all, one, open, untold, ids, settledIds } = counts;
  const when = at === "today" ? "Today" : `${capital(at)},`;
  const what = database === null ? "" : databaseIdWords(database);
  if (all === 0) return "No line of this list is a gene.";
  if (all === 1) {
    const single = one || untold.one;
    const genes = single
      ? "one gene"
      : open
        ? "one gene, and another may be the right one"
        : counts.ties || untold.several
          ? counts.shared
            ? SHARE_SYMBOL
            : counts.nameless
              ? "several gene IDs"
              : "several genes"
          : "no gene";
    const there = ids.one ? `, with one ${what}` : ids.several ? `, with several ${what}s` : `, which has no ${what}`;
    return `${when} this ${noun.one} leads to ${genes}${single && what ? there : ""}.`;
  }
  const genes =
    one === all
      ? `each of the ${n(all)} ${noun.many} leads to one gene`
      : one === 0
        ? `none of the ${n(all)} ${noun.many} ${untold.one ? "is known to lead" : "leads"} to one gene`
        : `${n(one)} of ${n(all)} ${noun.many} ${one === 1 ? "leads to one gene" : "lead to one gene each"}`;
  if (!what || !one) return `${when} ${genes}.`;
  const { one: exact, several } = settledIds;
  if (!exact) return `${when} ${genes}; none has ${several ? "just one" : "any"} ${what}.`;
  return `${when} ${genes}; ${exact === one && one > 1 ? "all" : n(exact)} ${have(exact)} one ${what}.`;
}

/** The release asked, as the title says it: "today", or "at Ensembl 100" where the data has later ones. */
export const atWords = (to: number, last: number) => (to === last ? "today" : `at Ensembl ${String(to)}`);

/** The releases a run read its names at: those of the list's date, or as the person said; null: as today. */
export const readRange = ({ ask, date }: Pick<ListRun, "ask" | "date">): ReleaseRange | null =>
  rangeOfArgument(date ? date.readAt : ask.from);

/** The page's title: when the list was written, where that is known, and how much of it has one gene. */
export function titleOf(
  run: Pick<ListRun, "ask" | "date" | "state" | "answered" | "different" | "list" | "waiting">,
  counts: Counts,
  { to, last, dates }: { to: number; last: number; dates: ReleaseDates },
): string {
  const noun = nounOf(run.list.identifiers);
  if (run.state === "running")
    return `${run.waiting ? "Waiting to convert" : "Converting"} ${n(run.different)} ${run.different === 1 ? noun.one : noun.many}…`;
  if (run.state !== "done") return `${n(run.answered)} of ${n(run.different)} ${noun.many} are converted.`;
  const range = readRange(run);
  const date = run.date
    ? datedWords(run.date, dates, noun, last)
    : range
      ? `A list from ${yearsWords(range, dates)}.`
      : "";
  return [date, resultSentence(counts, noun, atWords(to, last), otherDatabase(run))].filter(Boolean).join(" ");
}

/** Parts as a sentence lists them: "a, b and c"; those that are null are left out. */
function listed(parts: readonly (string | null)[]): string {
  const said = parts.filter((part) => part !== null);
  return said.length > 1 ? `${said.slice(0, -1).join(", ")} and ${said.at(-1) ?? ""}` : (said[0] ?? "");
}

/** How many identifiers a sentence names one by one; of more it says their number. */
export const NAMED_AT_MOST = 5;

/** What is left to decide, and what has no gene, each by name while they are few: "Three are for you to decide: TP53.1 can
 *  mean TP53 or TP53BP1, and 2-Sep and 1-Mar look like gene names that a spreadsheet turned into dates. NOT_A_GENE was
 *  not found." */
export function lookWords(
  { all, decide, lost, proposed, failed }: Counts,
  rows: readonly Answered[],
  chosen: Chosen,
  at = "today",
): string {
  const how = (count: number) => (count === all && all > 1 ? "all" : inWords(count));
  const waits = decide > 0 && decide <= NAMED_AT_MOST ? rows.filter((row) => isToDecide(row, chosen)) : [];
  const without = lost - proposed;
  const none =
    without > 0 && without <= NAMED_AT_MOST
      ? rows.filter((row) => row.kind === "lost" && !isToDecide(row, chosen) && !chosenOf(row, chosen))
      : [];
  const asks = waits.length ? eachToDecide(waits) : "";
  return [
    !decide
      ? ""
      : all === 1
        ? asks && `${asks}.`
        : `${capital(how(decide))} ${decide === 1 ? "is" : "are"} for you to decide${asks && `: ${asks}`}.`,
    none.length
      ? `${clauses(eachWithout(none, at))}.`
      : without
        ? `${capital(how(without))}${proposed ? " more" : ""} ${have(without)} no gene.`
        : "",
    failed && all > 1 ? `${capital(how(failed))} ${failed === 1 ? "was" : "were"} not answered.` : "",
  ]
    .filter(Boolean)
    .join(" ");
}

const isDate = (row: Answered) => !row.best.length && row.readings.some((reading) => reading.as?.length);

/** What each row can mean, and the dates of a spreadsheet together. */
function eachToDecide(rows: readonly Answered[]): string {
  const dates = rows.filter(isDate).map(({ id }) => id);
  const parts = [
    ...rows.filter((row) => !isDate(row)).map(meansWords),
    ...(dates.length
      ? [
          `${listed(dates)} ${dates.length === 1 ? "looks like a gene name" : "look like gene names"} that a spreadsheet turned into ${dates.length === 1 ? "a date" : "dates"}`,
        ]
      : []),
  ];
  return clauses(parts);
}

/** Clauses with a subject each, as one sentence: "A can mean B or C, and D was not found". */
const clauses = (parts: readonly string[]): string =>
  parts.length > 1 ? `${parts.slice(0, -1).join(", ")}, and ${parts.at(-1) ?? ""}` : (parts[0] ?? "");

/** What a row that is left to decide can mean: "TP53.1 can mean TP53 or TP53BP1". */
function meansWords(row: Answered): string {
  const { id, best, certainty } = row;
  const rivals = (certainty?.rivals ?? []).map(({ gene }) => gene);
  const genes = [...best, ...rivals];
  // The genes of a tie, in the words of its row.
  if (best.length > 1 && !rivals.length)
    return `${id} ${new Set(best.map(({ name }) => name)).size === 1 ? "is a tie of" : "can mean"} ${tiedWords(best)}`;
  if (genes.length > 1) {
    // Genes of one name are told apart by their IDs.
    const names = genes.map(({ name }) => name?.toLowerCase());
    return `${id} can mean ${eitherWords(
      genes.map(({ gene, name }, i) =>
        name === null || names.indexOf(name.toLowerCase()) !== i || names.lastIndexOf(name.toLowerCase()) !== i
          ? withoutVersion(gene)
          : name,
      ),
    )}`;
  }
  const [only] = genes;
  const called = only ? (only.name ?? withoutVersion(only.gene)) : "";
  if (!best.length) return `${id} has no gene of its own, but can mean ${called}`;
  const why = (certainty?.because ?? []).map((code) => ALONE[code]).find(Boolean);
  return `${id} leads to ${called}${why ? `, but ${why}` : ", which is not certain"}`;
}

/** Why each row has no gene, those of one reason together: "A and B were not found", "C is a mouse ID". */
function eachWithout(rows: readonly Answered[], at: string): string[] {
  const by = new Map<string, string[]>();
  for (const row of rows) {
    const why = row.organism ?? (row.status === "not_found" || row.status === "unknown_version" ? row.status : "");
    by.set(why, [...(by.get(why) ?? []), row.id]);
  }
  return [...by].map(([why, ids]) => {
    const one = ids.length === 1;
    if (why === "not_found") return `${listed(ids)} ${one ? "was" : "were"} not found`;
    if (why === "unknown_version") return `${listed(ids)} ${one ? "has a version" : "have versions"} not in the data`;
    if (why === "") return `${listed(ids)} ${have(ids.length)} no gene ${at}`;
    return `${listed(ids)} ${one ? `is a ${spoken(why)} ID` : `are ${spoken(why)} IDs`}`;
  });
}

/** That it could not be told how sure some of the answers are; empty where all of it is there. */
export function untoldWords({ all, kinds: { untold } }: Pick<Counts, "all" | "kinds">): string {
  if (!untold) return "";
  if (untold === all) return `How sure ${all === 1 ? "the answer is" : "the answers are"} could not be told.`;
  return `For ${inWords(untold)} ${untold === 1 ? "answer" : "answers"}, how sure ${untold === 1 ? "it is" : "they are"} could not be told.`;
}

/** What is said beside the press that asks again for the answers of which it could not be told how sure they are. */
export function againWords(again: ListRun["again"], rows: number): string {
  if (again?.asking) return `Asking again for ${plural(rows, "row")}…`;
  if (again) return "The server could not tell it this time either. Ask again in a while.";
  return `A fault of the server kept back how sure ${plural(rows, "answer is", "answers are")}. The answers themselves are whole.`;
}

/** How many names, of all: "20 of them have", "One of them has", "All of them have"; nothing of a list of one. */
const ofThem = (count: number, all: number) =>
  all === 1 ? "It has" : `${count === all ? "All" : capital(inWords(count))} of them ${count === 1 ? "has" : "have"}`;

/** What became of the names, in one sentence: "Ten of them have another name now, and two have another gene ID." The other
 *  names of genes, which the counts say too, are said here where there is nothing else. */
function calledWords(counts: Counts, now: string): string {
  const said = calledOf(counts, now);
  // Those that stand apart (`untold`) can be such names too.
  return said && counts.kinds.untold ? `At least ${said.charAt(0).toLowerCase()}${said.slice(1)}` : said;
}

function calledOf({ all, kinds: { renamed, moved, other } }: Counts, now: string): string {
  if (renamed) {
    const and = moved ? `, and ${inWords(moved)} ${have(moved)} another gene ID` : "";
    return `${ofThem(renamed, all)} another name ${now}${and}.`;
  }
  if (moved) return `${ofThem(moved, all)} another gene ID ${now}.`;
  if (!other) return "";
  if (all === 1) return "It is another name of its gene.";
  const others = other === 1 ? "is another name of its gene" : "are other names of their genes";
  return `${other === all ? "All" : capital(inWords(other))} of them ${others}.`;
}

/** The sentences under the title: what a person has to look at, or, where that is nothing, what became of the names; what
 *  is not counted, and how the list was read. The counts under them say the rest. `rows`: the answers they speak of. */
export function ledeOf(
  run: Pick<ListRun, "organism" | "ask" | "date" | "different" | "list" | "chosen">,
  counts: Counts,
  { to, last, dates }: Parameters<typeof titleOf>[2],
  rows: readonly Answered[] = [],
): string[] {
  const { identifiers } = run.list;
  const by = byOrganism(identifiers, run.organism);
  if (!by.own.length) return [othersWords(by, identifiers.length)];
  const at = atWords(to, last);
  const now = at === "today" ? "now" : at;
  const noun = nounOf(identifiers);
  const again = identifiers.length - run.different;
  const look = lookWords(counts, rows, run.chosen, at);
  return [
    look || calledWords(counts, now),
    untoldWords(counts),
    // Said once the answers are there, which tell them from the genes.
    counts.kinds.apart ? apartWords(withoutRepeats(identifiers)) : "",
    again ? `${capital(inWords(again))} ${again === 1 ? "repeat is" : "repeats are"} drawn once.` : "",
    ...readWords(run, noun, { at, to, last, dates }),
  ].filter(Boolean);
}

const withoutRepeats = (identifiers: readonly string[]) => [...new Set(identifiers)];

/** That what stands for no gene is not counted: "The spike-in ERCC-00002 is not counted." */
function apartWords(identifiers: readonly string[]): string {
  const [only, ...more] = identifiers.filter((id) => noGeneOf(id) !== null);
  if (only !== undefined && !more.length) return `The ${NO_GENE[noGeneOf(only) ?? "spike"]} ${only} is not counted.`;
  return `${capital(listed(noGeneWords(noGenesIn(identifiers))))} are not counted.`;
}

const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** Of a list longer than the server dates at once: how much of it its date rests on. */
export const sampledWords = ({ sampled }: Pick<ListDate, "sampled">): string[] =>
  sampled ? [`Its date is that of ${n(sampled)} of them, taken evenly.`] : [];

/** How the names of a run are read: by the list's date, as the person said, or as today, and then why. */
function readWords(
  { ask, date, different }: Pick<ListRun, "ask" | "date" | "different">,
  noun: Noun,
  { at, to, last, dates }: { at: string; to: number; last: number; dates: ReleaseDates },
): string[] {
  const meant = to === last ? "as it means today" : `with its meaning ${at}`;
  const today = `${different === 1 ? "it" : "each"} is read ${meant}`;
  const alone = different === 1 ? "It" : `Each ${noun.one}`;
  if (!date) {
    const range = rangeOfArgument(ask.from);
    if (range) return [`${alone} is read at ${releasesWords(range)}, as you said.`];
    return [
      different < DATED_FROM
        ? `Fewer than ${inWords(DATED_FROM)} ${noun.many} cannot date a list, so ${today}.`
        : `${alone} is read ${meant}.`,
    ];
  }
  const { range } = date;
  const of = sampledWords(date);
  if (date.readAt !== null) return [thenWords(noun, date.assembly), ...of];
  if (!range) return [`No release has any of these ${noun.many}, so ${today}.`];
  // It fits other releases than the one asked, and is read as at that one all the same: one press reads it at them.
  if (otherRange(date, to))
    return [`The list’s ${noun.many} ${fitsWords({ ...date, range }, dates, last)}, and ${today}.`, ...of];
  const why = date.allInUse
    ? "The list is up to date"
    : `The list’s ${noun.many} fit ${to === last ? "releases up to today" : "the release asked"}`;
  return [`${why}, so ${today}.`, ...of];
}

/** What the words of a row rest on beside its answer: the run it is of. */
type Of = Pick<ListRun, "chosen" | "ask" | "to">;

const NO_SYMBOL = "no official symbol";
const NO_NAME_TOLD = "its name is not known";

/** The gene of a row as its two columns say it, or the words that stand in their place. */
export type Now =
  /** `id`: its ID in the database asked, or how many it has there; `held`: whether it is one ID. */
  | { gene: Gene; id: string; held: boolean; note: string | null; warned: boolean }
  /** No single gene: a tie, or why there is none; and what the name meant at other times, which can settle it. `waits`:
   *  a person has to see to it, which a line that is no gene by its form does not ask. */
  | { words: string; note: string | null; waits: boolean };

/** What the two columns of a row say. `shown`: the added database whose IDs stand in place of those asked for. */
export function nowOf(row: Answered, run: Of, shown: MoreIds | null = null): Now {
  const own = chosenOf(row, run.chosen);
  const there = (gene: Gene) =>
    shown ? idOf(shown.ids.get(gene.gene) ?? [], shown.database) : idOf(gene.ids, otherDatabase(run));
  if (own) return { gene: own, ...there(own), note: choiceWords(row), warned: false };
  const note = asideWords(row, run, true) || null;
  const [only, ...more] = row.best;
  if (only && more.length) return { words: `tie: ${tiedWords(row.best)}`, note, waits: true };
  if (!only) return { words: ownWords(row, run), note, waits: row.kind !== "apart" };
  return { gene: only, ...there(only), note, warned: isToDecide(row, run.chosen) };
}

/** The ID of a gene in the database asked, or how many it has there: "3 IDs", "no ID". */
function idOf(ids: readonly string[], database: string | null): { id: string; held: boolean } {
  const [only, ...more] = ids;
  if (only !== undefined && !more.length) return { id: only, held: true };
  const what = database !== null && /symbol$/i.test(databaseIdWords(database)) ? "symbol" : "ID";
  return { id: ids.length ? `${n(ids.length)} ${what}s` : `no ${what}`, held: false };
}

/** Whether the name of a row's one gene is only the one Ensembl shows. */
const isShownOnly = ({ best: [only, ...more] }: Answered): boolean =>
  only !== undefined && !more.length && only.name !== null && !only.official;

/** The genes of a tie by their names: "A or B", "A, B or C", "A, B or 4 more"; one without a name by its ID; and by
 *  their number where their names tell none from another. */
function tiedWords(genes: readonly Gene[]): string {
  const names = new Set(genes.map((g) => g.name));
  const [only] = names;
  if (names.size === 1 && !isNameless(genes)) {
    const what = countedIn(genes);
    return `${plural(genes.length, what)} ${only ? `${what === "gene" ? "named" : "of"} ${only}` : "without an official symbol"}`;
  }
  return eitherWords([...genes].sort(byName).map((g) => g.name ?? withoutVersion(g.gene)));
}

/** One of several names: "A", "A or B", "A, B or C", "A, B or 4 more". */
function eitherWords(names: readonly string[]): string {
  const told = [...new Set(names)];
  const shown = told.length > 3 ? [...told.slice(0, 2), `${n(told.length - 2)} more`] : told;
  return shown.length > 1 ? `${shown.slice(0, -1).join(", ")} or ${shown.at(-1) ?? ""}` : (shown[0] ?? "");
}

/** What happened to a name, in a few plain words, and that its gene has no name, which a table shows only as an empty
 *  cell; empty where there is nothing to say. */
export function happened(row: Answered, run: Of): string {
  const [only, ...more] = genesOf(row, run.chosen);
  const nameless =
    only && !more.length && only.name === null ? (only.official === null ? NO_NAME_TOLD : NO_SYMBOL) : "";
  if (chosenOf(row, run.chosen)) return [choiceWords(row), nameless].filter(Boolean).join(" · ");
  const own = ownWords(row, run);
  return [own, nameless === own ? "" : nameless, thereOf(row, run), asideWords(row, run)].filter(Boolean).join(" · ");
}

/** A person's choice, and of how many: the genes of an answer left to decide, or the IDs of one gene. */
function choiceWords(row: Answered): string {
  const genes = row.best.length + (row.certainty?.rivals.length ?? 0);
  const of = genes > 1 ? genes : (row.best[0]?.ids.length ?? 0);
  return of > 1 ? `your choice, of ${n(of)}` : "your choice";
}

/** How many IDs the database asked has of a row's one gene, where that is not one: "3 EntrezGene IDs", "no EntrezGene
 *  ID". */
function thereOf(row: Answered, run: Of): string {
  const database = otherDatabase(run);
  const there = database === null ? null : idsThere(row, run.chosen);
  if (database === null || there === null || there === "one") return "";
  const what = databaseIdWords(database);
  return there === "none" ? `no ${what}` : `${n(row.best[0]?.ids.length ?? 0)} ${what}s`;
}

/** What is said of the dates that can have been one gene alone: before they are taken for it (`left`), and after. */
export function oneGeneDatesWords(count: number, left: boolean): string {
  const dates = plural(count, "date");
  if (left) return `${dates} can have been one gene ${count === 1 ? "alone" : "each"}.`;
  return `${dates} ${count === 1 ? "is read as this gene" : "are read as these genes"}.`;
}

/** What is said of the names that were another gene's at the releases the list fits, `when` (its years), with the two
 *  genes of one of them. */
export function atDateWords(rows: readonly Answered[], { one, many }: Noun, when: string, left: boolean): string {
  const count = rows.length;
  if (!left) return `${capital(inWords(count))} ${count === 1 ? `${one} is` : `${many} are`} read as today’s genes.`;
  // The clearest of them has the name today.
  const clear = [...rows].sort((x, y) => Number(y.kind === "same") - Number(x.kind === "same"));
  const named = clear.flatMap((row) => {
    const [mine, then] = [row.best[0]?.name, atDateOf(row)[0]?.name];
    return mine && then && mine !== then ? [`${row.id} was ${then}’s`] : [];
  });
  const what = count === 1 ? `${one} was` : `${many} were`;
  return `${capital(inWords(count))} ${what} another gene’s in ${when}${named[0] ? `: ${named[0]}` : ""}.`;
}

/** How many of a list's genes have an ID in a column added to it: "1 421 of 1 438 genes". */
export function addedWords({ ids }: Pick<MoreIds, "ids">, genes: ReadonlySet<string>): string {
  const some = [...genes].filter((gene) => ids.get(gene)?.length).length;
  return some === genes.size ? "every gene" : `${n(some)} of ${plural(genes.size, "gene")}`;
}

/** What is said of the ties of gene IDs that still stand beside another gene of their record. */
export function standingWords(count: number, left: boolean): string {
  const one = count === 1;
  if (left)
    return `${plural(count, "tie keeps", "ties keep")} the gene ID you gave, which Ensembl still lists, beside ${one ? "another gene" : "others"} of its record.`;
  return `${plural(count, "gene ID that Ensembl still lists is", "gene IDs that Ensembl still lists are")} kept.`;
}

/** What a row says beside what became of its name: that it was read as a copy, that the gene's name is only Ensembl's,
 *  that a name whose gene is lost is another gene's symbol now, and its warnings (`brief`: in the row itself, whose words
 *  are few). */
function asideWords(row: Answered, { to }: Of, brief = false): string {
  const rival = rivalWords(row, to, brief);
  const warned = warningWords(row, brief, rival !== "");
  // Whom else the name can mean is said once: by the genes that have a claim, by a warning, or by itself.
  const also = rival || row.cautions.some(({ code }) => code === row.also?.code) ? "" : alsoWords(row);
  const original = copiedBy(row);
  return [
    original ? `read as a copy of ${original}` : "",
    isShownOnly(row) ? "Ensembl’s name, no official symbol" : "",
    rival,
    ...(rival && brief ? [] : [warned || knowWords(row), also]),
  ]
    .filter(Boolean)
    .join(" · ");
}

/** What speaks for a gene beside an answer (`claims`), the first of them that applies; a kind of claim that is not known
 *  here is left unsaid, and the gene is named all the same. */
export function claimWords(claims: readonly string[], to: number | null): string {
  const now = to === null ? "now" : `at ${String(to)}`;
  const said: Record<string, string> = {
    [AT_DATE]: "which had the name at the list’s date",
    number_in_name: "to which the number in the name leads",
    symbol_today: `whose symbol it is ${now}`,
    name_today: `which has the name ${now}`,
    named_longest: "which had the name the longest",
    symbol_read: "which has the symbol of the gene read",
    evidence: "which part of the evidence names",
    copy: "which had the name too",
    last_release: "to which it leads from its last release",
  };
  return Object.entries(said).find(([claim]) => claims.includes(claim))?.[1] ?? "";
}

/** Why an answer is left to decide, where no gene is named against it. */
const ALONE: Record<string, string> = {
  ended: "the gene that had the name the longest has ended",
  minority: "fewer than half of its transcripts lead here",
  other_entry: "this gene has another entry in the database",
};

/** The other genes that had a row's name, or have it too, in the words of the page of one answer: "also once the symbol
 *  of LSM8", "also a name of BRIP1"; empty where there is none. A list says them in its rows and a join beside its names. */
export const alsoWords = ({ also }: Pick<Answered, "also">): string => (also ? lowered(also.lead) : "");

const lowered = (lead: string) => lead.charAt(0).toLowerCase() + lead.slice(1);

/** What there is to know of an answer that stands, where no warning of its own says it. The genes that have the name too
 *  are said by themselves (`alsoWords`). */
function knowWords(row: Answered): string {
  const { certainty, also, id } = row;
  if (certainty?.code !== "noted") return "";
  const said = knownOf(row);
  const left = certainty.because.filter(
    (why) => !(also && OTHERS_KNOWN.has(why)) && !(why === "replaced" && isGeneId(id)),
  );
  return left.map((why) => said[why]).find(Boolean) ?? "";
}
const OTHERS_KNOWN = new Set(["another_gene_at_release", "another_gene_today", "another_gene_then"]);

function knownOf({ at, id, way }: Answered): Record<string, string> {
  const noun = nounOf([id]).one;
  return {
    last_seen: at ? `last seen at release ${String(at.last)}` : "",
    other_number: "can be a number of OMIM too",
    another_gene_at_release: `another gene had the ${noun} at the release given too`,
    another_gene_today: `another gene has the ${noun} too`,
    another_gene_then: `another gene had the ${noun} at other releases`,
    many_genes: `a ${noun} of many genes`,
    symbol_read: "the symbol its gene had then is another gene’s now",
    // What a note of IDTrack’s warns of.
    note: way,
    replaced: "its gene has another ID now",
  };
}

/** All there is to know of a row before its answer is used, in full, for a file: its warnings, whom else its name can
 *  mean, and why an answer that stands is worth a look. */
export function knowSentences(row: Answered): string[] {
  const { cautions, also, certainty } = row;
  const said = also && !cautions.some(({ code }) => code === also.code) ? [...cautions, also] : cautions;
  const { best } = row;
  const known = knownOf(row);
  // In a row its count of IDs says it.
  if (!known["note"] && !cautions.length && (best[0]?.ids.length ?? 0) > 1)
    known["note"] = "its gene has several IDs in the database asked";
  const why = (certainty?.code === "noted" ? certainty.because : [])
    .filter((code) => !(also && OTHERS_KNOWN.has(code)) && !cautions.some((caution) => caution.code === code))
    .flatMap((code) => known[code] ?? []);
  return [
    ...said.map(({ lead, text }) => `${lead}. ${text}`),
    ...why.filter(Boolean).map((words) => `${capital(words)}.`),
  ];
}

/** Of an answer that is left to decide, the genes that have a claim beside it: "or HBB, whose symbol it is
 *  at 116"; and of a name without a gene, "maybe HBB, …". */
function rivalWords(row: Answered, to: number | null, brief: boolean): string {
  if (row.certainty?.code !== "to_decide") return "";
  const { rivals, because } = row.certainty;
  const [first, ...more] = rivals;
  if (!first) return because.map((why) => ALONE[why]).find(Boolean) ?? "";
  // Beside an answer, a gene that is called as it is or as the text is told from it by its ID alone.
  const alike = new Set(row.best.flatMap(({ name }) => [row.id, name].map((own) => own?.toLowerCase())));
  const names = rivals.map(({ gene: { gene, name } }) =>
    name === null || alike.has(name.toLowerCase()) ? withoutVersion(gene) : name,
  );
  const then = brief && first.claims.includes(AT_DATE);
  const why = more.length ? "" : then ? "which had the name then" : claimWords(first.claims, to);
  return `${row.best.length ? "or" : "maybe"} ${eitherWords(names)}${why ? `, ${why}` : ""}`;
}

/** The warnings of an answer that is left to decide, which say why. */
const OF_DECISION: ReadonlySet<string> = new Set(["rival", "number_in_name", "other_entry"]);

/** The first of a row's warnings by its few words, and how many more there are; `decided`: the row says why it is
 *  left to decide. */
function warningWords(row: Answered, brief: boolean, decided: boolean): string {
  const [first, ...more] =
    row.kind === "failed" ? [] : row.cautions.filter(({ code }) => !decided || !OF_DECISION.has(code));
  if (!first) return "";
  const lead = lowered(first.lead);
  if (!more.length) return lead;
  return `${lead} · ${brief ? `${n(more.length)} more` : plural(more.length, "more warning")}`;
}

function ownWords(row: Answered, { to }: Of): string {
  switch (row.kind) {
    case "renamed":
      return "renamed";
    case "other":
      return isSynonym(row.match) ? "a synonym" : "another name";
    case "unnamed":
      return isShownOnly(row) ? "" : NO_SYMBOL;
    case "moved":
      return row.change === "merged" ? "merged into another ID" : "new gene ID";
    case "tie":
      return tieOf(row.best);
    case "failed":
      return "not answered";
    case "lost":
      return lostWords(row, to);
    case "apart":
      return `a ${NO_GENE[noGeneOf(row.id) ?? "spike"]}, no gene`;
    case "untold":
      if (row.best.length > 1) return tieOf(row.best);
      return row.best.length ? "" : lostWords(row, to);
    case "same":
    case "found":
      return "";
  }
}

const tieOf = (genes: readonly Gene[]): string => `tie of ${plural(genes.length, countedIn(genes))}`;

function lostWords(row: Answered, to: number | null): string {
  if (row.organism) return `a ${spoken(row.organism)} ID`;
  const symbols = row.readings.flatMap((r) => r.as ?? []);
  if (symbols.length) return `a date: ${eitherWords(symbols)}?`;
  if (row.nearest !== null && to !== null)
    return `no gene; its ID ${row.nearest < to ? "ended" : "began"} at ${String(row.nearest)}`;
  switch (row.status) {
    case "not_found":
      return "not found";
    case "unknown_version":
      return "this version is not in the data";
    default:
      return "no gene";
  }
}

/** What identifiers without a gene are called in the sentence of a methods section, by why they have none. */
function noneWords(row: Answered): [one: string, many: string] {
  const same = (words: string): [string, string] => [words, words];
  if (row.organism) return [`${spoken(row.organism)} ID`, `${spoken(row.organism)} IDs`];
  if (isDate(row)) return ["spreadsheet date", "spreadsheet dates"];
  switch (row.status) {
    case "not_found":
      return same("not found");
    case "unknown_version":
      return same("of an unknown version");
    case "error":
      return same("not converted");
    default:
      return same(row.at ? "linked to no gene" : "without a gene");
  }
}

/** What came of a list, as the sentence of a methods section counts it, by distinct identifier and as the page does: "21
 *  led to one gene each, 1 to several genes and 5 to none (2 not found, 2 spreadsheet dates, 1 mouse ID); 1 was left
 *  undecided, because it can mean another gene too"; and, where another database is asked, what the genes have there. */
export function cameWords(
  rows: readonly Answered[],
  run: Pick<ListRun, "chosen" | "ask">,
): { came: string; there: string } {
  const counts = countsOf(rows, run.chosen);
  const why = new Map<string, { said: [string, string]; count: number }>();
  let several = 0;
  for (const row of rows) {
    if (row.kind === "apart") continue;
    const genes = genesOf(row, run.chosen);
    if (genes.length > 1) several++;
    if (genes.length) continue;
    const said = noneWords(row);
    why.set(said[0], { said, count: (why.get(said[0])?.count ?? 0) + 1 });
  }
  const { chosen, settledIds: ids, all, open, untold, shared, nameless } = counts;
  const one = counts.one + untold.one;
  const none = all - one - open - several;
  const named = several - shared - nameless;
  const reasons = [...why.values()].map(({ said, count }) => `${n(count)} ${said[count === 1 ? 0 : 1]}`).join(", ");
  const asides = [
    ...(chosen ? [`${n(chosen)} of them chosen by hand`] : []),
    ...(untold.one ? [`for ${n(untold.one)} of them how sure it is could not be told`] : []),
  ];
  const parts = [
    `${one === all ? (all === 1 ? "it led to one gene" : "each led to one gene") : `${n(one)} led to one gene${one === 1 ? "" : " each"}`}${asides.length ? ` (${asides.join(", ")})` : ""}`,
    named ? `${n(named)} to several genes` : null,
    shared ? `${n(shared)} to ${SHARE_SYMBOL}` : null,
    nameless ? `${n(nameless)} to several gene IDs` : null,
    none ? `${n(none)} to none (${reasons})` : null,
  ];
  const came = `${listed(parts)}${open ? `; ${n(open)} ${open === 1 ? "was left undecided, because it can mean another gene too" : "were left undecided, because they can mean other genes too"}` : ""}`;
  const database = otherDatabase(run);
  if (database === null || !one) return { came, there: "" };
  const what = databaseIdWords(database);
  const there = [
    ids.one ? `${n(ids.one)} ${have(ids.one)} one ${what}` : null,
    ids.several ? `${n(ids.several)} ${have(ids.several)} several${ids.one ? "" : ` ${what}s`}` : null,
    ids.none ? (ids.one || ids.several ? `${n(ids.none)} ${have(ids.none)} none` : `none has any ${what}`) : null,
  ];
  return { came, there: `Of the ${one === 1 ? "one" : n(one)} with one gene, ${listed(there)}` };
}
