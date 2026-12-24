// What an answer says of its name, held against the record of that name: every clause of its sentences that says whose
// symbol, name or synonym a text is or was is read back from the words, and each has to be so in the data. The tests hold
// the recorded answers to it (told.test.ts), and scripts/told.ts the answers of a server to names drawn from its graph.
import type { ConversionResult, GenesNamedResponse } from "../src/api/types";
import { nameSaid, recordOfName, symbolWords, type Covered } from "../src/lib/answer/record";
import { textOf, type Said } from "../src/lib/answer/said";
import { becameOf, howOf, statusOf, sureOf, weighedOf, type AnswerSetting } from "../src/lib/answer/words";
import { stableId } from "../src/lib/path/steps";
import type { ReleaseDates } from "../src/lib/releaseDates";

export { datesOf } from "../src/lib/releaseDates";

const KINDS = ["symbol", "name", "synonym", "identifier"] as const;
type Kind = (typeof KINDS)[number];

/** One gene ID that had the text: the releases, by what it was and the database, and the genes it leads to. `part`: only a
 *  transcript or a protein of the gene had it. `life`: the gene's own life tells it, and no link of the text. */
export interface Had {
  id: string;
  given: { kind: Kind; database: string; releases: Set<number>; part?: boolean; life?: true }[];
  genes: string[];
}

const spread = (runs: readonly (readonly number[])[]) =>
  runs.flatMap(([first = 0, last = -1]) => Array.from({ length: last - first + 1 }, (_, i) => first + i));

/** The record that an answer carries itself. */
export const recordOfAnswer = ({ query_id: text, had_by: had, path }: ConversionResult): Had[] =>
  (had?.genes ?? []).map((bearer) => ({
    id: bearer.gene,
    given: [
      ...bearer.given_by.map(({ kind, database, releases, of }) => ({
        kind,
        database,
        part: of !== "gene",
        releases: new Set(spread(releases)),
      })),
      // A gene outside the reference sequence can have had the symbol while one on it had it: its life says so.
      ...symbolsIn(path?.lives ?? [], bearer.gene, text.trim()),
    ],
    genes: (bearer.genes ?? []).map(stableId),
  }));

/** The runs of releases at which a text was a gene's symbol, in the lives of an answer or of a look-up. */
const symbolsIn = (lives: GenesNamedResponse["lives"], id: string, text: string) =>
  lives
    .filter((life) => life.gene === id)
    .flatMap(({ names }) => names.filter((one) => one.name.toUpperCase() === text.toUpperCase()))
    .map(({ database, releases }) => ({
      kind: "symbol" as const,
      database,
      releases: new Set(spread(releases)),
      life: true as const,
    }));

/** The record that the look-up of the name gives, read from its rows and the symbols of its genes, without the grouping
 *  that the answer carries. */
export function recordOfLookUp(name: string, { matches, lives, genes }: GenesNamedResponse): Had[] {
  // The lives of a name that many genes had are of some of them; which databases give symbols, they tell of all.
  const authorities = new Set(lives.flatMap((life) => life.names.map((one) => one.database)));
  const ids = [...new Set(matches.map((match) => stableId(match.gene)))];
  const kindOf = ({ database, synonym }: GenesNamedResponse["matches"][number]): Kind[] => {
    if (synonym) return ["synonym"];
    if (/^\d+$/.test(name)) return ["identifier"];
    return authorities.has(database) ? ["symbol", "name"] : ["name"];
  };
  return ids.map((id) => ({
    id,
    given: [
      ...symbolsIn(lives, id, name),
      ...matches
        .filter((match) => stableId(match.gene) === id)
        .flatMap((match) =>
          kindOf(match).map((kind) => ({ kind, database: match.database, releases: new Set(match.releases) })),
        ),
    ],
    genes: genes.find((one) => one.gene === id)?.genes.map((gene) => stableId(gene.gene)) ?? [],
  }));
}

// --- The words read back --------------------------------------------------------------------------------------------

/** A sentence with its marked words told apart: ‹X› what was typed, ‹#ENSG…› an ID, ‹=ABC› a symbol. */
const marked = (said: Said): string =>
  said
    .map((word) =>
      typeof word === "string" ? word : "asked" in word ? "‹X›" : "id" in word ? `‹#${word.id}›` : `‹=${word.symbol}›`,
    )
    .join("");

const GENE = "(?:‹=[^›]+› \\(‹#[^›]+›\\)|‹[#=][^›]+›)";
const GENES = `(?<genes>${GENE}(?:(?:, | and )${GENE})*)(?: under (?<ids>\\d+) gene IDs)?`;
const RUNS = "\\d+(?:(?: to |, | and )\\d+)*";
const YEARS = "(?: \\((?:[A-Z][a-z]+ )?\\d{4}(?: (?:to|and) \\d{4})?\\))?";
const WHEN = `(?:[Aa]t releases? (?<runs>${RUNS})${YEARS}|between releases (?<between>\\d+ and \\d+)${YEARS}|since release (?<since>\\d+)${YEARS}(?:, but not at releases? (?<but>${RUNS})|(?<breaks>, with breaks))?|until release (?<until>\\d+)${YEARS}|from release (?<from>\\d+)${YEARS})`;
/** The same without the names of its parts, for a form that has it twice. */
const WHENEVER = WHEN.replace(/\(\?<\w+>/g, "(?:");
const TEXT = "(?:‹X›|‹=[^›]+›|[Ii]t)";
/** What a clause can say a text is to a gene, and the kinds of the record it stands for. */
const AS: Record<string, Kind[]> = {
  "the symbol of": ["symbol"],
  "a former symbol of": ["symbol"],
  "a synonym of": ["synonym"],
  "another name of": ["name", "synonym", "identifier", "symbol"],
  "a name of": ["name", "synonym", "identifier"],
  "Ensembl’s name for": ["name"],
};
const AS_WHAT = `(?<as>${Object.keys(AS).join("|")})`;
const CALLED = "(?:the gene (?:now )?called )?";
const FORMS = [
  `${WHEN},? (?:it|‹X›) (?:was|is|is still|is also) ${AS_WHAT} ${CALLED}${GENES}`,
  `${TEXT} (?<verb>is still|is now|is also|is|was once|was|has been) ${AS_WHAT} ${CALLED}${GENES}(?: now)?(?: ${WHEN})?`,
  `(?<verb>gives?|gave) (?:the name )?${TEXT} to ${GENES}(?: ${WHEN})?`,
  `(?<verb>lists?|listed) ${TEXT} (?<as>as a synonym of) ${GENES}(?: ${WHEN})?`,
].map((form) => new RegExp(form, "g"));

/** What a clause says of a gene besides: that the text was, or has been, a name of it at other releases too. */
const BESIDES = new RegExp(
  `(?<whom>${GENE}(?:(?:, | and )${GENE})*)(?<then>(?: ${WHENEVER})?), and (?:(?<been>has been )?a name of (?:it|them) (?<when>${WHENEVER})|(?<today>is another name of it now))`,
  "g",
);

/** One clause read back: whose the text is or was, as what, and when. */
interface Claim {
  words: string;
  kinds: Kind[];
  genes: string[];
  /** Under how many gene IDs the one gene had it, where that is said. */
  ids: number | null;
  now: boolean;
  at: number[];
  between: number[] | null;
  since: number | null;
  /** The releases since then at which it was not; null: some, not told which. */
  not: number[] | null;
  until: number | null;
  from: number | null;
}

const releasesIn = (text: string): number[] =>
  text.split(/, | and /).flatMap((run) => {
    if (!run) return [];
    const [first = 0, last = first] = run.split(" to ").map(Number);
    return spread([[first, last]]);
  });

const genesIn = (text: string): string[] =>
  [...text.matchAll(new RegExp(GENE, "g"))].map(
    ([one]) => (/‹#([^›]+)›/.exec(one) ?? /‹=([^›]+)›/.exec(one))?.[1] ?? one,
  );

/** The clauses of a sentence about whose the text is, each read by the first form that fits it: "At release 72 it is"
 *  says nothing of now. */
function claimsOf(said: Said): Claim[] {
  let text = marked(said).replaceAll(BESIDES, (...found) => {
    const { whom = "", then = "", been, when = "", today } = found.at(-1) as Partial<Record<string, string>>;
    if (today) return `${whom}${then}; it is another name of ${whom} now`;
    return `${whom}${then}; it ${been || when.startsWith("since") ? "has been" : "was"} another name of ${whom} ${when}`;
  });
  const found: Claim[] = [];
  for (const form of FORMS) {
    for (const { 0: words, groups = {} } of text.matchAll(form)) {
      const { verb = "", as = "", genes = "", ids, runs, between, since, until, from, but, breaks } = groups;
      const what = as.replace(/^as /, "");
      found.push({
        words,
        kinds: what ? (AS[what] ?? []) : ["name", "synonym", "identifier"],
        genes: genesIn(genes),
        ids: ids === undefined ? null : Number(ids),
        now:
          what !== "a former symbol of" &&
          (/^(is|gives?$|lists?$)/.test(verb) || (verb === "has been" && since !== undefined)),
        at: runs === undefined ? [] : releasesIn(runs),
        between: between === undefined ? null : releasesIn(between),
        since: since === undefined ? null : Number(since),
        not: breaks === undefined ? releasesIn(but ?? "") : null,
        until: until === undefined ? null : Number(until),
        from: from === undefined ? null : Number(from),
      });
    }
    text = text.replace(form, "");
  }
  return found;
}

// --- Held against the record ----------------------------------------------------------------------------------------

/** Every gene ID that a word of a sentence can stand for: the ID itself, and those that lead to the gene. */
function idsOf(word: string, record: readonly Had[], symbols: ConversionResult["symbols"]): Had[] {
  const called = Object.entries(symbols).filter(
    ([gene, symbol]) => symbolWords(symbol, word) === word || stableId(gene) === word,
  );
  const today = new Set([word, ...called.map(([gene]) => stableId(gene))]);
  return record.filter((had) => today.has(had.id) || had.genes.some((gene) => today.has(gene)));
}

const releasesOf = (had: readonly Had[], kinds: readonly Kind[]): Set<number> =>
  new Set(had.flatMap(({ given }) => given.filter((g) => kinds.includes(g.kind)).flatMap((g) => [...g.releases])));

/** What a sentence is held to beside the record: the symbols of its genes, and the release that is "now". */
interface Named {
  symbols: ConversionResult["symbols"];
  now: number;
}

/** What is wrong with a clause; null: it is so. */
function faultOf(claim: Claim, record: readonly Had[], { symbols, now }: Named): string | null {
  for (const gene of claim.genes) {
    const had = releasesOf(idsOf(gene, record, symbols), claim.kinds);
    const wrong = (what: string) => `${claim.words}: ${gene} ${what}`;
    if (!had.size) return wrong("never had it so");
    if (claim.ids !== null) {
      const under = idsOf(gene, record, symbols).filter((one) =>
        claim.at.every((at) => releasesOf([one], claim.kinds).has(at)),
      );
      if (under.length !== claim.ids) return wrong(`had it then under ${String(under.length)} gene IDs`);
    }
    if (claim.now && !had.has(now)) return wrong(`has it so no more at ${String(now)}`);
    const not = claim.at.filter((at) => !had.has(at));
    if (not.length) return wrong(`had it not at ${not.join(", ")}`);
    if (claim.since !== null) {
      const gaps = spread([[claim.since, now]]).filter((at) => !had.has(at));
      if (claim.not === null ? !gaps.length : gaps.join() !== claim.not.join())
        return wrong(`had it not at ${gaps.join(", ") || "none"}`);
    }
    for (const at of [claim.until, claim.from])
      if (at !== null && !had.has(at)) return wrong(`had it not at ${String(at)}`);
  }
  // Of several genes together: one had it at the first of the two releases, and one at the last.
  const together = releasesOf(
    claim.genes.flatMap((gene) => idsOf(gene, record, symbols)),
    claim.kinds,
  );
  const not = (claim.between ?? []).filter((at) => !together.has(at));
  if (not.length) return `${claim.words}: none had it at ${not.join(", ")}`;
  return null;
}

/** What was found of a text's sentences: how many clauses were read back from them, and what is wrong. */
export interface Found {
  claims: number;
  faults: string[];
}

const heldTo = (sentences: readonly Said[], record: readonly Had[], named: Named): Found => {
  const claims = sentences.flatMap(claimsOf);
  return { claims: claims.length, faults: claims.flatMap((claim) => faultOf(claim, record, named) ?? []) };
};

/** What an answer says of its name that a record does not bear out: the record and the symbols can be those of another
 *  answer to the same question, which knows more. */
export const nameOfAnswerHeldTo = (
  result: ConversionResult,
  { record, symbols }: { record: readonly Had[]; symbols: ConversionResult["symbols"] },
  setting: AnswerSetting,
  covered: Required<Covered>,
): Found =>
  heldTo([becameOf(result, setting), ...weighedOf(result, setting.dates, covered).map((line) => line.text)], record, {
    symbols,
    now: covered.latest,
  });

/** What an answer says that its record does not bear out, and what its record knows that it does not say. */
export function answerHeldTo(
  result: ConversionResult,
  record: readonly Had[],
  setting: AnswerSetting,
  covered: Required<Covered>,
): Found {
  const head = becameOf(result, setting);
  const lines = weighedOf(result, setting.dates, covered);
  const found = nameOfAnswerHeldTo(result, { record, symbols: result.symbols }, setting, covered);
  const wordsOf = (some: typeof lines) => some.map((line) => `${line.lead}. ${textOf(line.text)}`);
  const status = [howOf(result, setting), sureOf(result)].map((said) => textOf(said ?? []));
  const first = [textOf(head), ...status, ...wordsOf(lines.filter((line) => line.first))].join(" ");
  const all = [first, ...wordsOf(lines)].join(" ");
  const faults = [
    ...found.faults,
    ...unsaidOf(result, record, first, all),
    ...yearsUntoldOf(result, record, lines, covered.latest),
    ...tooSureOf(result, textOf(sureOf(result, covered) ?? []), lines),
    ...passageOf(result, textOf(head)),
    ...lines.flatMap(({ lead, text }) => miscountedOf(result, record, lead, textOf(text))),
    ...tieMiscountedOf(result, [statusOf(result, setting), all]),
    ...belowOf(result, first, lines),
  ];
  return { ...found, faults };
}

/** The releases at which another gene had the text, and of which the line that names it says nothing. Of one that has it
 *  still, a line says so and tells no years, but for the release asked. An older ID that led to other genes too is told
 *  as one of its own; and a gene outside the reference sequence is told from when a link of the text leads to it: before,
 *  it was a copy of the gene that had the symbol on it. */
function yearsUntoldOf(
  { read_at_given: asked, symbols }: ConversionResult,
  record: readonly Had[],
  lines: ReturnType<typeof weighedOf>,
  now: number,
): string[] {
  const own = record
    .filter((had) => had.genes.length < 2)
    .map((had) => ({ ...had, given: had.given.filter((by) => !by.part && !by.life) }));
  return lines
    .filter(({ lead }) => /^(?:Also |At release .* also )/.test(lead))
    .flatMap(({ lead, text }) => {
      const claims = claimsOf(text);
      const faults: string[] = [];
      for (const gene of new Set(claims.flatMap((claim) => claim.genes))) {
        const of = claims.filter((claim) => claim.genes.includes(gene));
        const ends = of.flatMap(({ at, between }) => [...at, ...(between ?? [])]);
        const told = new Set(
          of.flatMap(({ at, between, since, until, from }) => [
            ...at,
            ...(between ? spread([between]) : []),
            ...(since === null ? [] : spread([[since, now]])),
            ...(until === null ? [] : spread([[Math.min(...ends), until]])),
            ...(from === null ? [] : spread([[from, Math.max(...ends)]])),
          ]),
        );
        const had = [...releasesOf(idsOf(gene, own, symbols), KINDS)];
        const untold = of.some((claim) => claim.now) ? [] : had.filter((at) => !told.has(at));
        if (untold.length) faults.push(`${textOf(text)}: ${gene} had it at ${untold.join(", ")} too`);
        const then = asked === null ? [] : had.filter((at) => asked.first <= at && at <= asked.last);
        if (then.some((at) => !told.has(at)) && !/\breleases? \d/i.test(lead))
          faults.push(`"${lead}", and ${gene} had it at the release asked`);
      }
      return faults;
    });
}

/** Where an answer is said to have nothing against it, and a line of it names another gene of the text. */
function tooSureOf({ certainty }: ConversionResult, sure: string, lines: ReturnType<typeof weighedOf>): string[] {
  if (!/nothing speaks against it/i.test(sure)) return [];
  const beside = lines.filter(
    (line) => line.first === true || /^(?:Also (?!listed among)|Its number leads )/.test(line.lead),
  );
  return [
    ...beside.map((line) => `"${sure}", over "${line.lead}"`),
    ...(certainty?.code === "settled" ? [] : [`"${sure}", of an answer that is not settled`]),
  ];
}

/** Where the first sentence says that transcripts are in a gene which others of that gene have replaced, or the other way
 *  round; and where it leaves unsaid whose link a database's entry had. */
export function passageOf({ answer_genes: genes, evidence }: ConversionResult, head: string): string[] {
  const kinds = new Set(evidence.filter((row) => row.votes && genes.includes(row.gene)).map((row) => row.kind));
  const kept = kinds.has("kept_transcript") || kinds.has("kept_translation");
  const replaced = kinds.has("transcript_history") || kinds.has("translation_history");
  return [
    ...(kinds.size && !kept && /transcripts? (?:is|are|was|were)(?: now)? in /.test(head)
      ? [`"${head}", and none of them is`]
      : []),
    ...(kinds.size && !replaced && /transcripts? (?:\w+ )?replaced/.test(head) ? [`"${head}", and none was`] : []),
    ...(head.includes(" belonged to ") ? [`"${head}", by whom?`] : []),
  ];
}

/** Where a line about the others of a name counts gene IDs as genes: the genes are counted here by their symbols, as they
 *  are called today, and by their IDs only where they have none. */
export function miscountedOf(
  { answer_genes: genes, symbols }: ConversionResult,
  record: readonly Had[],
  lead: string,
  text: string,
) {
  // A text that was read out of a longer one has no record under its own letters.
  if (!record.length || !/^(?:Also|Ensembl links it to) /.test(lead)) return [];
  const symbolOf = (id: string) => Object.entries(symbols).find(([gene]) => stableId(gene) === id)?.[1];
  const calledOf = (had: Had) => (had.genes.length ? had.genes : [had.id]).map((id) => symbolOf(id) ?? id);
  const own = new Set(genes.map((gene) => symbols[gene] ?? stableId(gene)));
  const beside = record.filter((had) => !had.genes.some((id) => genes.some((gene) => stableId(gene) === id)));
  const others = new Set(beside.map((had) => calledOf(had).join()).filter((called) => !own.has(called)));
  const most = (words: string, form: RegExp) =>
    Math.max(0, ...[...words.matchAll(form)].map(([, n]) => Number(n ?? 1)));
  const said = Math.max(most(lead, /\b(\d+) other genes\b/g), most(lead, /\banother gene\b(?! ID)/g));
  const faults = said > others.size ? [`"${lead}", of ${String(others.size)} by their symbols`] : [];
  // An older ID leads to some genes of today; the others that are counted had the text themselves.
  const called = new Set(record.map((had) => calledOf(had).join()));
  const reached = Math.max(0, ...record.map((had) => new Set(calledOf(had)).size));
  const told = Math.max(
    most(text, /(?<!leads? to )\b(\d+) (?:more )?genes\b/g),
    most(text, /\bone more gene\b(?! ID)/g),
  );
  if (told > called.size) faults.push(`"${text}", of ${String(called.size)} by their symbols`);
  if (most(text, /\bleads? to (\d+) genes\b/g) > reached) faults.push(`"${text}", which leads to ${String(reached)}`);
  const [, whom] = /^Also (?:once )?an? (?:ID|name) of ([^ ,]+)(?:,? (?:at|within) releases? .*)?$/.exec(lead) ?? [];
  if (whom !== undefined && own.has(whom)) faults.push(`"${lead}", which is the answer's own gene`);
  return faults;
}

/** Where the words of a tie count its gene IDs as more genes than they have symbols: those without one count as a gene
 *  each. */
export function tieMiscountedOf({ answer_genes: genes, symbols }: ConversionResult, said: readonly string[]): string[] {
  const called = new Set(genes.map((gene) => symbols[gene] ?? stableId(gene))).size;
  if (called === genes.length) return [];
  const counts = new RegExp(`\\b(?:${String(genes.length)} genes|both genes)\\b`);
  const several = /\b(?:more than one gene(?! ID)|different genes)\b/;
  return said
    .filter((words) => counts.test(words) || (called === 1 && several.test(words)))
    .map((words) => `"${words}", of ${String(called)} by their symbols`);
}

/** The warnings under the drawing that name a gene which nothing over it names. */
function belowOf(
  { answer_genes: genes, had_by: had }: ConversionResult,
  first: string,
  lines: ReturnType<typeof weighedOf>,
) {
  const own = new Set(genes.map(stableId));
  if (!genes.length || !had) return [];
  return lines
    .filter((line) => !line.first && line.tone === "warning")
    .flatMap((line) =>
      line.text.flatMap((part) => (typeof part === "object" && "id" in part ? [stableId(part.id)] : [])),
    )
    .filter((id) => !own.has(id) && !first.includes(id))
    .map((id) => `${id} is named under the drawing alone`);
}

/** What the page of a name says of it that the look-up does not bear out. */
export function nameHeldTo(name: string, found: GenesNamedResponse, dates: ReleaseDates, covered: Covered): Found {
  const symbols = Object.fromEntries(
    found.genes.flatMap((one) => one.genes.flatMap((gene) => (gene.symbol ? [[gene.gene, gene.symbol]] : []))),
  );
  return heldTo(nameSaid(recordOfName(name, found, covered), dates), recordOfLookUp(name, found), {
    symbols,
    now: found.last_release,
  });
}

/** Where a row of a list says of a name what its page does not: how sure it is, and what became of the name. */
export function apart(page: ConversionResult, row: ConversionResult, setting: AnswerSetting): string[] {
  const faults: string[] = [];
  if (JSON.stringify(row.certainty) !== JSON.stringify(page.certainty))
    faults.push("another certainty than its page's");
  // Which identifier a successor carried is evidence, which a list leaves out, as it does whether an older version is one
  // of a transcript or of a protein, and which of the genes read had the transcripts that ended: a row says both.
  const [one, other] = [page, row].map((result) =>
    textOf(becameOf(result, setting))
      .replace(/(carried the same identifier)s?(?:, (?!and )[^,;.]+)?/, "$1")
      .replace(/(older version of) a (?:transcript|protein) of /, row.had_by ? "$&" : "$1 an ID of "),
  );
  const both = / ((?:is|are|was|were)(?: now)? in) (.+?), or ((?:(?:was|were) )?replaced.* transcripts?) there/;
  const readings = [other, other?.replace(both, " $1 $2"), other?.replace(both, " $3 of $2")];
  if (!readings.includes(one)) faults.push(`"${String(other)}", and on its page "${String(one)}"`);
  return faults;
}

/** Of the genes that had the text beside the answer's: that none is left unsaid where the answer is not settled, one with
 *  a claim to it on the first screen, and that no answer is settled where another gene has the text as its symbol, or had
 *  it where the answer's had not. */
function unsaidOf(result: ConversionResult, record: readonly Had[], first: string, all: string): string[] {
  const { answer_genes: genes, certainty, symbols, to_release: target, read_at_given: given } = result;
  if (!certainty) return [];
  const own = new Set(genes.map(stableId));
  const names = new Set(genes.map((gene) => symbols[gene]).filter(Boolean));
  const apart = new Set([...result.alternative_locus_genes, ...result.y_copies].map(stableId));
  const symbolOf = (id: string) => Object.entries(symbols).find(([gene]) => stableId(gene) === id)?.[1];
  // Another gene: of today, not the answer's, and not the same one on another sequence.
  const isOther = (id: string) => {
    const symbol = symbolOf(id);
    return !own.has(id) && !(apart.has(id) && (symbol === undefined || names.has(symbol)));
  };
  const others = record.filter((had) => had.genes.some(isOther) && !had.genes.some((gene) => own.has(gene)));
  // What only a transcript or a protein had is one entry's, whatever sequence it was attached to: it counts for no other
  // gene here, and is told beside the evidence.
  const ofGenes = (some: readonly Had[], kinds: readonly Kind[]) =>
    releasesOf(
      some.map((had) => ({ ...had, given: had.given.filter((by) => !by.part) })),
      kinds,
    );
  const mine = ofGenes(
    record.filter((had) => own.has(had.id) || had.genes.some((gene) => own.has(gene))),
    KINDS,
  );
  // Many genes are counted, not named: "or 2 others", "and 12 more genes had it".
  const says = (words: string, ids: readonly string[]) =>
    ids.some((id) => words.includes(id) || words.includes(symbolOf(id) ?? id)) ||
    /\b(?:more|other|\d+) (?:gene IDs?|genes?)\b|\bor \w+ others\b/.test(words);
  const faults: string[] = [];
  for (const other of others) {
    const held = ofGenes([other], KINDS);
    const alone = [...held].filter(
      (at) => !mine.has(at) && (given === null || (given.first <= at && at <= given.last)),
    );
    const isSymbol = result.symbol_of.some(
      (gene) => stableId(gene) === other.id || other.genes.includes(stableId(gene)),
    );
    if (certainty.code === "settled" && (isSymbol || alone.length))
      faults.push(`settled, and ${other.id} had it alone at ${alone.join(", ")}`);
    const asked = given === null ? [] : [...held].filter((at) => given.first <= at && at <= given.last);
    if (certainty.code === "settled" && (held.has(target) || asked.length))
      faults.push(`settled, and ${other.id} had it at ${String(asked[0] ?? target)} too`);
    if (certainty.code !== "settled" && (held.has(target) || alone.length) && !says(all, [other.id, ...other.genes]))
      faults.push(`${certainty.code}, and ${other.id} is not named`);
  }
  for (const { gene } of certainty.rivals)
    if (!says(`${first} ${statusOf(result)}`, [stableId(gene)]))
      faults.push(`its rival ${gene} is not on the first screen`);
  return faults;
}
