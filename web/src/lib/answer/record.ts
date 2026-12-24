// Who had a name: every gene a database gave a text to, as its symbol, as another name, as a synonym or as an ID, and
// over which releases. The api answers it (`had_by`) with every conversion and with the look-up of a name, the same
// whatever release is asked, and every sentence of the site about another gene of a name is made here, so that the page
// of an answer, a row of a list and the page of the name cannot tell it differently. Pure.
import type { ConversionResult, GenesNamedResponse } from "../../api/types";
import { anIdWords, databaseLabel } from "../databases";
import { runsOfReleases } from "../nameRows";
import { groupedInteger, inWords, releaseRanges } from "../numbers";
import { stableId } from "../path/steps";
import { dateOf, longMonthYear, NO_DATES, type ReleaseDates } from "../releaseDates";
import type { ReleaseRange } from "../values";
import { countedAs } from "./count";
import { joined, saidJoined, unique, visibleCharacters, type Said, type Word } from "./said";
import { isUntold } from "./untold";

type HadBy = NonNullable<ConversionResult["had_by"]>;
export type NameKind = "symbol" | "name" | "identifier" | "synonym";

/** What one database gave a text as, and at which releases. */
interface Gift {
  /** The gene ID that had it, without version. */
  id: string;
  kind: NameKind;
  database: string;
  /** Whether it stands with the gene, or with one of its transcripts or proteins. */
  of: string;
  releases: ReadonlySet<number>;
}

/** A gene that had a text. One gene can have had it under several gene IDs, one after another: they are one holder, by
 *  what each leads to at the target release. */
export interface Holder {
  /** The genes its IDs lead to at the target release, with their versions; none where the gene has no successor. */
  genes: readonly string[];
  /** The gene IDs under which it had the text, without versions, the first one first. */
  ids: readonly string[];
  gifts: readonly Gift[];
}

/** Everything a sentence about a name needs. */
export interface NameRecord {
  /** The text, as it was asked. */
  text: string;
  target: number;
  /** The release or the releases that the question gives; null: none. */
  asked: ReleaseRange | null;
  /** The first release of the data: what a gene had then it can have had before. */
  began: number;
  /** The last release of the data, of which alone a sentence says "now"; null where that is not known, and every sentence
   *  says when. */
  now: number | null;
  /** The databases whose synonyms the data hold only up to a release before the last one, with that release: one that
   *  ends there was not given up by its database. */
  synonymsUntil: Readonly<Record<string, number>>;
  holders: readonly Holder[];
  /** How many gene IDs had the text, where they are too many to be told one by one; else 0. */
  uncounted: number;
  symbolOf: (gene: string) => string | null;
  /** The symbols could not be told: a gene is then known by its ID alone, and may be one of several IDs of one gene. */
  nameless: boolean;
}

/** What the data hold, where it is known: their first and last release, and which databases' synonyms end before. */
export interface Covered {
  began?: number;
  latest?: number;
  synonymsUntil?: Readonly<Record<string, number>>;
}

export const coveredBy = ({
  releases,
  synonyms_until: synonymsUntil,
}: {
  releases: readonly number[];
  synonyms_until: Readonly<Record<string, number>>;
}): Required<Covered> => ({
  began: Math.min(...releases),
  latest: Math.max(...releases),
  synonymsUntil,
});

const releasesIn = (runs: readonly (readonly number[])[]): number[] =>
  runs.flatMap(([first = 0, last = first]) => Array.from({ length: last - first + 1 }, (_, i) => first + i));

/** The genes that had a text, each once. What a gene had only by one of its transcripts or proteins counts where no gene
 *  had the text itself as the same, as an accession of a transcript: an early release gave a protein the names of its
 *  neighbours. */
function holdersOf({ genes }: HadBy): Holder[] {
  const own = new Set(genes.flatMap(({ given_by }) => given_by.filter((by) => by.of === "gene").map((by) => by.kind)));
  const held = new Map<string, { genes: readonly string[]; ids: string[]; gifts: Gift[] }>();
  for (const { gene, given_by, genes: today } of genes) {
    const gifts = given_by
      .filter((by) => by.of === "gene" || !own.has(by.kind))
      .map((by): Gift => ({ ...by, id: gene, releases: new Set(releasesIn(by.releases)) }));
    if (!gifts.length) continue;
    const key = today?.length ? [...today].sort().join() : gene;
    const known = held.get(key) ?? { genes: today ?? [], ids: [], gifts: [] };
    known.ids.push(gene);
    known.gifts.push(...gifts);
    held.set(key, known);
  }
  return [...held.values()];
}

/** The record of the text of an answer; null where the text is no name (a gene ID), or the answer is settled and came
 *  without its evidence, as a list asks for it. The target release is not the last one where a gene had the text later. */
export function recordOf(
  result: ConversionResult,
  { began = 0, latest, synonymsUntil = {} }: Covered = {},
): NameRecord | null {
  const { had_by: had, query_id: query, to_release: target, symbols } = result;
  if (!had?.count) return null;
  const text = visibleCharacters(query.trim());
  const holders = holdersOf(had);
  const later = holders.some(({ gifts }) => gifts.some(({ releases }) => Math.max(...releases) > target));
  return {
    text,
    target,
    asked: result.read_at_given,
    began,
    now: latest ?? (later ? null : target),
    synonymsUntil,
    holders,
    uncounted: had.genes.length ? 0 : had.count,
    symbolOf: (gene) => symbolWords(symbols[gene], text),
    nameless: isUntold(result, "symbols"),
  };
}

/** The record of a name that was looked up. */
export function recordOfName(
  text: string,
  { had_by: had, genes, last_release: target }: Pick<GenesNamedResponse, "had_by" | "genes" | "last_release">,
  { began = 0, synonymsUntil = {} }: Covered,
): NameRecord {
  const symbols = new Map(genes.flatMap((one) => one.genes.map((gene) => [gene.gene, gene.symbol] as const)));
  return {
    text,
    target,
    asked: null,
    began,
    now: target,
    synonymsUntil,
    holders: holdersOf(had),
    uncounted: had.genes.length ? 0 : had.count,
    symbolOf: (gene) => symbolWords(symbols.get(gene), text),
    nameless: false,
  };
}

/** A gene's symbols ("A,B" where its database gives several); of these the one that is the text itself, where one is. */
export function symbolWords(symbol: string | null | undefined, text: string): string | null {
  const all = symbol?.split(",") ?? [];
  return all.length ? (all.find((one) => sameLetters(one, text)) ?? joined(all)) : null;
}

// --- What a gene had a text as --------------------------------------------------------------------------------------

/** The releases at which a gene had the text, of one kind or of any. */
export function releasesOf({ gifts }: Holder, kind?: NameKind): number[] {
  const all = gifts.filter((gift) => kind === undefined || gift.kind === kind).flatMap((gift) => [...gift.releases]);
  return [...new Set(all)].sort((a, b) => a - b);
}

const hasAt = (holder: Holder, release: number | null): boolean =>
  release !== null && holder.gifts.some((gift) => gift.releases.has(release));

/** Whether a gene has the text at the last release of the data, and at the one the answer is for. */
export const hasNow = (holder: Holder, { now }: NameRecord): boolean => hasAt(holder, now);
export const hasAtTarget = (holder: Holder, { target }: NameRecord): boolean => hasAt(holder, target);

/** Whether a database's word for a gene ends only where the data hold no more of its synonyms. */
export const endsWithItsDatabase = (
  { kind, database, releases }: Pick<Gift, "kind" | "database" | "releases">,
  { now, synonymsUntil }: Pick<NameRecord, "now" | "synonymsUntil">,
): boolean => {
  const until = synonymsUntil[database];
  return kind === "synonym" && until !== undefined && (now === null || until < now) && Math.max(...releases) >= until;
};

const KINDS: readonly NameKind[] = ["symbol", "name", "identifier", "synonym"];

/** What a gene is said to have had the text as: its symbol, if it ever was; else what it is now; else what it was the
 *  longest. */
function mainKind(holder: Holder, { now }: NameRecord): NameKind {
  const kinds = KINDS.filter((kind) => holder.gifts.some((gift) => gift.kind === kind));
  if (kinds[0] === "symbol") return "symbol";
  const today = kinds.find((kind) => now !== null && releasesOf(holder, kind).includes(now));
  return today ?? kinds.sort((a, b) => releasesOf(holder, b).length - releasesOf(holder, a).length)[0] ?? "name";
}

/** What a text was to a gene ID at some releases, the strongest of it; null where that is not known of it. */
export function kindAt({ holders }: NameRecord, id: string, first: number, last: number): NameKind | null {
  const gifts = holders.flatMap((holder) => holder.gifts).filter((gift) => gift.id === id);
  const then = gifts.filter(({ releases }) => [...releases].some((at) => first <= at && at <= last));
  return KINDS.find((kind) => then.some((gift) => gift.kind === kind)) ?? null;
}

/** Whether a gene has the text as its symbol, or had. */
export const wasSymbol = (holder: Holder): boolean => releasesOf(holder, "symbol").length > 0;

// --- Who gives a name, and when -------------------------------------------------------------------------------------

/** Ensembl's own names of genes after the clone they lie on: no other database holds them. */
export const CLONE_NAMES = /^Clone_based/i;
const HUMAN_GENE = /^ENSG\d/;

/** Whose a database is: "HGNC" of "HGNC Symbol". */
export const ownerOf = (database: string): string =>
  databaseLabel(database)
    .replace(/ (?:gene name|gene|symbol)$/i, "")
    .replace(/^UniProtKB$/, "UniProt");

/** Who gives a gene a name, by the database that holds it. Ensembl names the genes of a clone, and it is Ensembl that
 *  carries HGNC's symbols, which are of human genes, over to other organisms. */
export function giverOf(database: string, gene: string): string {
  const giver = ownerOf(database);
  return CLONE_NAMES.test(database) || (giver === "HGNC" && !HUMAN_GENE.test(gene)) ? "Ensembl" : giver;
}

/** Releases as they are said: "release 104 (May 2021)", "releases 57 to 75 (2010 to 2014)". */
export function datedReleases(first: number, last: number, dates: ReleaseDates): string {
  const from = dateOf(dates, first);
  if (first === last) return `release ${String(first)}${from ? ` (${longMonthYear(from)})` : ""}`;
  const between = last === first + 1 ? "and" : "to";
  return `releases ${String(first)} ${between} ${String(last)}${yearsOf(first, last, dates)}`;
}

/** The years of two releases, in parentheses. */
function yearsOf(first: number, last: number, dates: ReleaseDates): string {
  const [from, to] = [dateOf(dates, first), dateOf(dates, last)];
  if (!from || !to) return "";
  return from.year === to.year ? ` (${String(from.year)})` : ` (${String(from.year)} to ${String(to.year)})`;
}

/** When something held, over ascending releases: "at releases 48 to 87 (2007 to 2016)"; one gap is said, and of more of
 *  them, or where not all that is spoken of held at each (`apart`), the first release and the last alone, "between". */
export function heldWhen(releases: readonly number[], dates: ReleaseDates, apart = false): string {
  const [first, last] = [releases[0], releases.at(-1)];
  if (first === undefined || last === undefined) return "at other releases";
  const runs = releaseRanges(releases).split(", ");
  if (runs.length === 1 && (!apart || first === last)) return `at ${datedReleases(first, last, dates)}`;
  if (apart || runs.length > 2)
    return `between releases ${String(first)} and ${String(last)}${yearsOf(first, last, dates).replace(" to ", " and ")}`;
  return `at releases ${joined(runs.map((run) => run.replace("–", " to ")))}${yearsOf(first, last, dates)}`;
}

// --- Its sentences --------------------------------------------------------------------------------------------------

/** Whether two texts are one but for the case of their letters. */
export const sameLetters = (a: string, b: string): boolean => a.toUpperCase() === b.toUpperCase();

/** A gene by its symbol and its ID; by its ID alone where it has no symbol, or that is the text itself. */
export function geneSaid({ symbolOf, text }: Pick<NameRecord, "symbolOf" | "text">, gene: string): Said {
  const symbol = symbolOf(gene);
  const id: Word = { id: stableId(gene) };
  return symbol && !sameLetters(symbol, text) ? [{ symbol }, " (", id, ")"] : [id];
}

/** The gene IDs named before the others are counted, and the genes they lead to. */
const NAMED = 3;

const someSaid = (all: readonly Said[], what: string): Said =>
  all.length > NAMED ? [`${groupedInteger(all.length)} ${what}`] : saidJoined(all);

/** What some genes of a record are counted as, by their symbols (null: a holder that is no one gene of today); `beside`:
 *  all that the same sentence counts. */
function countedIn(record: NameRecord, genes: readonly (string | null)[], beside = genes): "gene" | "gene ID" {
  const symbolsOf = (some: typeof genes) => some.map((gene) => (gene === null ? null : record.symbolOf(gene)));
  return record.nameless ? "gene ID" : countedAs(symbolsOf(genes), symbolsOf(beside));
}

/** Genes of today, named or counted: "LILRB2 under 4 gene IDs" where all have one symbol. */
function genesSaid(record: NameRecord, genes: readonly { gene: string | null; who: Said }[]): Said {
  const ids = genes.map(({ gene }) => gene);
  const who = someSaid(
    genes.map((one) => one.who),
    `${countedIn(record, ids)}s`,
  );
  const [symbol, ...more] = unique(ids.map((gene) => (gene === null ? "" : (record.symbolOf(gene) ?? ""))));
  if (genes.length <= NAMED || !symbol || more.length || sameLetters(symbol, record.text)) return who;
  return [{ symbol }, " under ", ...who];
}

/** That a gene whose symbol the text was has it still, by another database or as a synonym: after a clause that ends with
 *  that gene, or with the genes that its older ID leads to. */
function stillSaid(record: NameRecord, { genes, gifts }: Holder, older: boolean): string {
  if (!older) return ", and is another name of it now";
  const have = new Set(gifts.filter((gift) => hasNow({ genes, ids: [], gifts: [gift] }, record)).map(({ id }) => id));
  const which = genes.length === 1 ? "that gene" : have.size < genes.length ? "one of them" : "them";
  return `, and is another name of ${which} now`;
}

/** A holder as a sentence names it: the gene of today; where its ID is another by now, the IDs that had the text as these
 *  kinds (`ids`), and in a clause that ends the statement what those lead to. */
function holderSaid(
  record: NameRecord,
  { genes, gifts }: Holder,
  kinds: readonly NameKind[],
): { who: Said; leads: Said; ids: string[] } {
  const ids = unique(gifts.filter((gift) => kinds.includes(gift.kind)).map((gift) => gift.id));
  const [gene] = genes;
  if (gene !== undefined && genes.length === 1 && ids.includes(stableId(gene)))
    return { who: geneSaid(record, gene), leads: [], ids: [] };
  const lead = ids.length > 1 ? "lead" : "leads";
  return {
    who: someSaid(
      ids.map((id) => [{ id }]),
      "gene IDs",
    ),
    leads: genes.length
      ? [
          `, which ${lead} to `,
          ...genesSaid(
            record,
            genes.map((one) => ({ gene: one, who: geneSaid(record, one) })),
          ),
        ]
      : [`, which ${lead} to no gene of release ${String(record.target)}`],
    ids,
  };
}

/** One statement about a gene of the text; those that say the same of several genes are one. */
interface Clause {
  kind: NameKind;
  /** The kinds that it tells of. */
  kinds: readonly NameKind[];
  now: boolean;
  givers: string;
  when: string;
  /** Of a symbol, when the gene had the text as another name beside that, where these are other releases: what a table of
   *  such a release says of it is no less true. */
  besides: string;
  /** Whether the gene still has the text, beside a symbol that it was. */
  still: boolean;
  /** Of a synonym: the databases whose synonyms all end there, by which nobody gave it up. */
  ends: string;
  /** The text in the letters of the gene's symbol of today, where it was asked in others. */
  spelt: string | null;
  releases: readonly number[];
}

function clauseOf(record: NameRecord, holder: Holder, dates: ReleaseDates): Clause {
  const { now: last } = record;
  const main = mainKind(holder, record);
  const all = releasesOf(holder);
  const now = last !== null && releasesOf(holder, main).includes(last);
  // What a gene has no more, and never had as its symbol, is told of all its databases at once.
  const mixed = !now && main !== "symbol" && all.length > releasesOf(holder, main).length;
  const kind = mixed ? "name" : main;
  const kinds = mixed ? KINDS : [kind];
  const releases = mixed ? all : releasesOf(holder, kind);
  const gifts = holder.gifts.filter((gift) => kinds.includes(gift.kind) && (!now || gift.releases.has(last)));
  const givers =
    kind === "identifier"
      ? gifts.map((g) => anIdWords(g.database))
      : gifts.map((g) => giverOf(g.database, holder.ids[0] ?? ""));
  const [gene] = holder.genes;
  // Two IDs of one gene can have had it one after the other: of each alone the releases of both are not true.
  const { ids } = holderSaid(record, holder, kinds);
  const apart = ids.some(
    (id) => releasesOf({ ...holder, gifts: gifts.filter((g) => g.id === id) }).length < releases.length,
  );
  const symbol = kind === "symbol" && now && gene !== undefined ? record.symbolOf(gene) : null;
  // Of a symbol of today, since when, where other genes had the text too.
  const since = record.holders.length > 1 ? sinceWords(releases, record.began, dates) : "";
  const still = !now && kind === "symbol" && hasNow(holder, record);
  // An older ID is told of alone: what another ID of the gene had is not true of it.
  const own = ids.length ? holder.gifts.filter((gift) => ids.includes(gift.id)) : holder.gifts;
  const held = releasesOf({ ...holder, gifts: own });
  const has = last !== null && held.includes(last);
  // Of a symbol of today, only where the release asked is one at which it was no symbol yet.
  const { asked } = record;
  const before = asked !== null && hadThen({ ...holder, gifts: own }, asked) && !hadThen(holder, asked, "symbol");
  const besides =
    kind === "symbol" && (!now || (since && before))
      ? besidesWords(releases, held, { has, several: ids.length > 1 }, dates)
      : "";
  return {
    kind,
    kinds,
    now,
    givers: joined(unique(givers).slice(0, 3)),
    when: !now ? heldWhen(releases, dates, apart) : kind === "symbol" ? since : "",
    besides,
    still: still && !(has && besides),
    ends: now ? "" : endsOf(gifts, record, releases),
    spelt: symbol !== null && symbol !== record.text && sameLetters(symbol, record.text) ? symbol : null,
    releases,
  };
}

/** When a gene had a text that was its symbol (`symbol`) as another name too (`all`), where that is more; `has`: it has
 *  the text still; `several`: the sentence names gene IDs of it, of which each alone need not have had it all that time. */
function besidesWords(
  symbol: readonly number[],
  all: readonly number[],
  { has, several }: { has: boolean; several: boolean },
  dates: ReleaseDates,
): string {
  const [first = 0, last = 0] = [all[0], all.at(-1)];
  const earlier = first < (symbol[0] ?? 0);
  if (several && (has || (!earlier && last === symbol.at(-1)))) return "";
  if (several) return `, and a name of them ${heldWhen(all, dates, true)}`;
  if (has) {
    const been = symbol.at(-1) === last ? "a name of it" : "has been a name of it";
    return earlier ? `, and ${been} ${sinceWords(all, 0, dates)}` : "";
  }
  if (all.length === symbol.length) return "";
  const whole = runsOfReleases(all).length === 1;
  const when =
    whole && !earlier
      ? `until ${datedReleases(last, last, dates)}`
      : whole && last === symbol.at(-1)
        ? `from ${datedReleases(first, first, dates)}`
        : heldWhen(all, dates);
  return `, and a name of it ${when}`;
}

/** Who listed a synonym up to the last release that holds theirs, where that is the last at which the gene had it. */
function endsOf(gifts: readonly Gift[], record: NameRecord, releases: readonly number[]): string {
  const open = gifts.filter((gift) => gift.releases.has(releases.at(-1) ?? 0) && endsWithItsDatabase(gift, record));
  return joined(unique(open.map((gift) => ownerOf(gift.database))));
}

/** Since when something holds, over ascending releases up to the last: with the one time at which it did not, or "with
 *  breaks"; nothing where it did from the first release of the data. */
function sinceWords(releases: readonly number[], began: number, dates: ReleaseDates): string {
  const [first, second, ...more] = runsOfReleases(releases);
  if (first === undefined || first[0] <= began) return "";
  const year = dateOf(dates, first[0])?.year;
  const since = `since release ${String(first[0])}${year === undefined ? "" : ` (${String(year)})`}`;
  if (second === undefined) return since;
  return more.length
    ? `${since}, with breaks`
    : `${since}, but not at ${datedReleases(first[1] + 1, second[0] - 1, NO_DATES)}`;
}

const isPlural = (givers: string) => / and |, |^databases$/.test(givers);

/** A clause about its genes: `text` where the sentence has not named it, else "it". */
function clauseSaid({ kind, now, givers, when }: Clause, text: Word | null, who: Said): Said {
  const after = when ? ` ${when}` : "";
  const it = text ?? "it";
  const many = isPlural(givers);
  switch (kind) {
    case "symbol": {
      const verb = now ? (when ? "has been" : "is") : "was";
      return [it, ` ${verb} the symbol of `, ...who, after];
    }
    case "name":
      return [
        `${givers} ${now ? (many ? "give" : "gives") : "gave"} ${text ? "the name " : ""}`,
        it,
        " to ",
        ...who,
        after,
      ];
    case "synonym":
      return [`${givers} ${now ? (many ? "list" : "lists") : "listed"} `, it, " as a synonym of ", ...who, after];
    case "identifier":
      return [it, ` ${now ? "is" : "was"} ${givers} of `, ...who, after];
  }
}

/** How many statements a sentence holds; of more, one fewer, and the genes of the others are counted. */
const CLAUSES_SAID = 3;

/** What the record says of some of the genes of a text, in one sentence: "HGNC lists BACH1 as a synonym of BRIP1
 *  (ENSG00000136492)." Those of `before` come first, in its order, then those whose symbol it was, then those that have
 *  it now, then by how long. */
export function toldOf(
  record: NameRecord,
  holders: readonly Holder[],
  dates: ReleaseDates,
  before: readonly (readonly Holder[])[] = [],
): Said {
  const same = new Map<
    string,
    { clause: Clause; rank: number; genes: { gene: string | null; who: Said; leads: Said }[]; still: string }
  >();
  for (const holder of holders) {
    const clause = clauseOf(record, holder, dates);
    const said = holderSaid(record, holder, clause.kinds);
    const place = before.findIndex((group) => group.includes(holder));
    const rank = place < 0 ? before.length : place;
    // Statements that say the same of genes of today are one; what an older ID leads to is said of it alone.
    const key = [
      rank,
      clause.kind,
      clause.now,
      clause.givers,
      clause.when,
      // "It" is one gene: of those that had the text otherwise too, each has a statement of its own.
      (clause.still || clause.besides) && holder.ids,
      clause.spelt,
      clause.ends,
      said.leads.length && holder.ids,
    ];
    const still = clause.still ? stillSaid(record, holder, said.leads.length > 0) : "";
    const known = same.get(key.join("|")) ?? { clause, rank, genes: [], still };
    known.genes.push({ ...said, gene: geneOf(holder) });
    same.set(key.join("|"), known);
  }
  const weight = ({ kind, now, releases }: Clause) =>
    (kind === "symbol" ? 2000 : 0) + (now ? 1000 : 0) + releases.length;
  const all = [...same.values()].sort((a, b) => a.rank - b.rank || weight(b.clause) - weight(a.clause));
  const said = all.length > CLAUSES_SAID ? CLAUSES_SAID - 1 : all.length;
  // That a database's synonyms end there is said once, and not before what an older ID leads to.
  const ending = all.slice(0, said).findIndex(({ clause, genes }) => clause.ends && !genes[0]?.leads.length);
  const more = all.slice(said).flatMap(({ genes }) => genes.map(({ gene }) => gene));
  const what = countedIn(
    record,
    more,
    all.flatMap(({ genes }) => genes.map(({ gene }) => gene)),
  );
  return [
    ...all.slice(0, said).flatMap(({ clause, genes, still }, i): Said => {
      const who = genesSaid(record, genes);
      // A symbol of today that is written otherwise stands in its own letters.
      const text: Word | null = clause.spelt ? { symbol: clause.spelt } : i ? null : { asked: record.text };
      const words = clauseSaid(clause, text, who);
      const ends = i === ending ? `, the last with ${clause.ends} synonyms` : "";
      return [
        i ? "; " : "",
        ...(i ? words : capitalSaid(words)),
        clause.besides,
        ...(genes[0]?.leads ?? []),
        still,
        ends,
      ];
    }),
    more.length
      ? `; and ${more.length === 1 ? `one more ${what}` : `${groupedInteger(more.length)} more ${what}s`} had it`
      : "",
    ".",
  ];
}

/** What a gene had the text as, and when, without the gene: genes of which it is the same had the text alike. */
export function toldAlike(record: NameRecord, holder: Holder, dates: ReleaseDates): string {
  const { kind, now, givers, when, besides, still } = clauseOf(record, holder, dates);
  return [kind, now, givers, when, besides, still].join("|");
}

const capitalSaid = ([first = "", ...rest]: Said): Said => [
  typeof first === "string" ? first.charAt(0).toUpperCase() + first.slice(1) : first,
  ...rest,
];

/** The one gene of today that a holder is; null: it is none, or several. */
const geneOf = ({ genes: [gene, ...more] }: Holder): string | null => (more.length ? null : (gene ?? null));

const releasesSaid = ({ first, last }: ReleaseRange): string =>
  first === last ? `at release ${String(first)}` : `within releases ${String(first)} to ${String(last)}`;

/** Whether a gene is called as the answer's is: only its ID tells the two apart. */
export const hasSymbolOf = ({ symbolOf }: NameRecord, { genes }: Holder, own: readonly string[]): boolean =>
  genes.length > 0 && genes.every((gene) => own.includes(symbolOf(gene) ?? ""));

/** The genes of a text in a few words: "BRIP1", "SLC45A2 and AURKB", "3 other genes". */
export function namesOf(record: NameRecord, holders: readonly Holder[]): string {
  const symbols = holders.flatMap(({ genes }) => (genes.length === 1 ? (record.symbolOf(genes[0] ?? "") ?? []) : []));
  if (
    symbols.length === holders.length &&
    holders.length <= 2 &&
    !symbols.some((symbol) => sameLetters(symbol, record.text))
  )
    return joined(symbols);
  const what = countedIn(record, holders.map(geneOf));
  return holders.length === 1 ? `another ${what}` : `${groupedInteger(holders.length)} other ${what}s`;
}

/** Whether a gene had a text at one of some releases. */
export const hadThen = (holder: Holder, { first, last }: ReleaseRange, kind?: NameKind): boolean =>
  releasesOf(holder, kind).some((at) => first <= at && at <= last);

/** What some genes beside an answer are to its text, over their sentence: "Also a name of BRIP1", "Also once the
 *  symbol of HBD". Those that had it at the release asked come before the others: "Also a name of BRIP1 at release 95".
 *  One that has a symbol of the answer (`own`) is no other gene but another ID of it, and is told as that where there is
 *  no other gene: "Also once under 4 other gene IDs of LILRB2". */
export function leadOf(record: NameRecord, beside: readonly Holder[], own: readonly string[]): string {
  const given = record.asked;
  const then = given === null ? [] : beside.filter((holder) => hadThen(holder, given));
  const all = then.length ? then : beside;
  const apart = all.filter((holder) => !hasSymbolOf(record, holder, own));
  const holders = apart.length ? apart : all;
  const ids = holders.length === 1 ? "another gene ID" : `${groupedInteger(holders.length)} other gene IDs`;
  const now = holders.some((holder) => hasNow(holder, record));
  const symbols = unique(holders.flatMap(({ genes }) => genes.flatMap((gene) => record.symbolOf(gene) ?? [])));
  const isText = symbols.some((symbol) => sameLetters(symbol, record.text));
  const asked = given !== null && then.length > 0 ? releasesSaid(given) : null;
  const [once, at] = asked === null ? [now ? "" : "once ", ""] : ["", now ? `, ${asked} too` : ` ${asked}`];
  if (!apart.length && !isText) return `Also ${once}under ${ids} of ${joined(symbols)}${at}`;
  const kinds = new Set(holders.map((holder) => mainKind(holder, record)));
  const isSymbol = holders.every(
    (holder) =>
      wasSymbol(holder) &&
      releasesOf(holder, "symbol").some((release) => release === record.now) === now &&
      (asked === null || given === null || hadThen(holder, given, "symbol")),
  );
  const what = isSymbol ? "the symbol" : kinds.has("identifier") ? "an ID" : "a name";
  const whom = apart.length ? namesOf(record, holders) : ids;
  if (now || asked !== null) return `Also ${what} of ${whom}${at}`;
  // Whether a database lists it still is not known where the data hold no more of its synonyms.
  const open = !isSymbol && holders.some((holder) => clauseOf(record, holder, NO_DATES).ends);
  return open ? `Also listed for ${whom}` : `Also once ${what} of ${whom}`;
}

/** The same of one gene in a few words, for the second half of an answer's first sentence: "at releases 50 to 98 it was
 *  the symbol of H3-3B"; of `text`, where "it" would be the gene before it: "C8orf78 is now a synonym of FER1L6-AS2",
 *  "CTSG was once the symbol of CMA1". */
export function briefOf(record: NameRecord, holder: Holder, text: Word | null): Said {
  const { kind, now, givers, releases, ends } = clauseOf(record, holder, NO_DATES);
  const [gene] = holder.genes;
  const symbol = gene === undefined ? null : record.symbolOf(gene);
  const who: Word =
    symbol === null || sameLetters(symbol, record.text) ? { id: stableId(gene ?? holder.ids[0] ?? "") } : { symbol };
  const what =
    kind === "symbol" ? "the symbol" : kind === "identifier" ? givers : kind === "name" ? "a name" : "a synonym";
  if (now) return [text ?? "it", ` is now ${what} of `, who];
  if (text && ends) return [text, ` was ${what} of `, who, ` at release ${String(releases.at(-1))}`];
  return text ? [text, ` was once ${what} of `, who] : [`${heldWhen(releases, NO_DATES)} it was ${what} of `, who];
}

/** What a text that is an accession is of, by the databases: a transcript or a protein of its gene; null: of the gene. */
export function partOf({ holders }: NameRecord): "transcript" | "protein" | null {
  const of = new Set(holders.flatMap(({ gifts }) => gifts.map((gift) => gift.of)));
  return of.has("gene") ? null : of.has("transcript") ? "transcript" : of.has("translation") ? "protein" : null;
}

// --- Beside an answer -----------------------------------------------------------------------------------------------

/** A gene's record of LRG, which stands for the gene. */
export const isRecord = (gene: string): boolean => gene.startsWith("LRG_");

/** Whether a gene that an answer sets apart is the answer's own on another sequence: the identifier leads to both, and no
 *  symbol of its own says that it is another gene, as HLA-DRB4 beside HLA-DRB1. Without their symbols nothing says so. */
export function isAnswersCopy(result: ConversionResult, gene: string): boolean {
  const { symbols, answer_genes: genes } = result;
  if (isRecord(gene)) return true;
  if (isUntold(result, "symbols")) return false;
  const own = genes.flatMap((of) => symbols[of]?.split(",") ?? []);
  const symbol = symbols[gene];
  return !symbol || symbol.split(",").some((one) => own.includes(one));
}

/** The genes that had the text and are none of the answer's, nor a copy of one of them on another sequence. */
export function othersOf(result: ConversionResult, record: NameRecord): Holder[] {
  const copies = result.alternative_locus_genes.filter((gene) => isAnswersCopy(result, gene));
  const own = new Set([...result.answer_genes, ...copies, ...result.y_copies, ...result.answer_read].map(stableId));
  return record.holders.filter(({ genes, ids }) => ![...genes.map(stableId), ...ids].some((gene) => own.has(gene)));
}

/** The holders that are genes of the answer. */
export const ownOf = (result: ConversionResult, record: NameRecord): Holder[] =>
  record.holders.filter(({ genes }) => genes.some((gene) => result.answer_genes.includes(gene)));

/** The last release at which each gene of a text was meant by it alone, where it was so: it was the symbol of that gene
 *  and of no other, or no other gene had it at all. A question of that release has one answer. */
export function aloneAt({ holders }: NameRecord): Map<Holder, number> {
  const lastAlone = (kind?: NameKind) => {
    const held = holders.map((holder) => releasesOf(holder, kind));
    const count = new Map<number, number>();
    for (const release of held.flat()) count.set(release, (count.get(release) ?? 0) + 1);
    return held.map((releases) => releases.findLast((release) => count.get(release) === 1));
  };
  const [bySymbol, byAny] = [lastAlone("symbol"), lastAlone()];
  return new Map(
    holders.flatMap((holder, i) => {
      const last = bySymbol[i] ?? byAny[i];
      return last === undefined ? [] : [[holder, last] as const];
    }),
  );
}

/** The holder that a gene of today is, by itself where it had the text under an ID of its own. */
export const holderOf = ({ holders }: NameRecord, gene: string): Holder | undefined =>
  holders.filter(({ genes }) => genes.includes(gene)).sort((a, b) => a.genes.length - b.genes.length)[0];

// --- As a table -----------------------------------------------------------------------------------------------------

/** One line of the record: what a gene had the text as, who gave it, and at which releases. */
export interface HeldLine {
  holder: Holder;
  /** The gene IDs under which it was that, without versions. */
  ids: string[];
  kind: NameKind;
  givers: string[];
  releases: number[];
}

/** The whole record, gene by gene: those of `first` before the others, then those that have the text now, then by how
 *  long; of one gene its symbol before its other names. */
export function heldLines(record: NameRecord, first: readonly Holder[]): HeldLine[] {
  const weight = (holder: Holder) =>
    (first.includes(holder) ? 2000 : 0) + (hasNow(holder, record) ? 1000 : 0) + releasesOf(holder).length;
  return [...record.holders]
    .sort((a, b) => weight(b) - weight(a))
    .flatMap((holder) =>
      KINDS.flatMap((kind) => {
        const gifts = holder.gifts.filter((gift) => gift.kind === kind);
        if (!gifts.length) return [];
        const givers = unique(gifts.map((gift) => giverOf(gift.database, holder.ids[0] ?? "")));
        return [
          { holder, ids: unique(gifts.map((gift) => gift.id)), kind, givers, releases: releasesOf(holder, kind) },
        ];
      }),
    );
}

// --- The page of a name ---------------------------------------------------------------------------------------------

/** What became of a name that was looked up, in one sentence, from the fullest to the shortest: the same words as an
 *  answer has for its other genes, then without the years, then the genes alone. */
export function nameSaid(record: NameRecord, dates: ReleaseDates): Said[] {
  const { holders, uncounted } = record;
  if (uncounted)
    return [[`${groupedInteger(uncounted)} gene IDs have had the name: it names a kind of gene, not one.`]];
  const [only, ...more] = holders;
  if (!only) return [["No gene of this data has the name, in any letter case."]];
  const told = toldOf(record, holders, dates);
  const undated = toldOf(record, holders, NO_DATES);
  if (!more.length) {
    const ids = only.ids.length;
    return [...(ids < 2 ? [] : [[...told, ` That gene has had it under ${inWords(ids)} gene IDs.`]]), told, undated];
  }
  const genes = holders.map((holder) => ({
    gene: geneOf(holder),
    who: holderSaid(record, holder, clauseOf(record, holder, NO_DATES).kinds).who,
  }));
  // The gene whose symbol it is today is not one of those it has only been a name of.
  const own = holders.map((holder) =>
    holder.gifts.some((gift) => gift.kind === "symbol" && hasNow({ ...holder, gifts: [gift] }, record)),
  );
  const [its, others] = [true, false].map((which) => genes.filter((_, i) => own[i] === which));
  const parts: Said[] = [
    ...(its?.length ? [[" is the symbol of ", ...genesSaid(record, its)]] : []),
    ...(others?.length ? [[" has been a name of ", ...genesSaid(record, others)]] : []),
  ];
  return [told, undated, [{ asked: record.text }, ...parts.flatMap((part, i) => [i ? " and" : "", ...part]), "."]];
}
