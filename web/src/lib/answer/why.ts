// Why an answer is what it is, read off its own fields: where the identifier was read, what each kind of evidence says,
// and which genes were reached beside the answer. The kinds and their standing are lib/statements.ts's; here are the
// page's words for them. Pure functions of the answer.
import type { Candidate, ConversionResult, EvidenceRow, GenePlace } from "../../api/types";
import { plural } from "../numbers";
import { dateOf, longMonthYear, type ReleaseDates } from "../releaseDates";
import { placeClassOf, statementRows, type Standing } from "../statements";
import { titleOf, type Vocabulary } from "../vocabulary";
import { byAnswer } from "./returned";
import { isAnswersCopy, isRecord } from "./record";
import { joined } from "./said";
import { isUntold } from "./untold";
import { byProteins, routeOfGene, countedOf } from "./words";

/** The words of each kind of statement (the vocabulary's `statements`) in a sentence about the gene read. */
const KINDS: Partial<Record<string, string>> = {
  record: "Ensembl’s gene history",
  content: "its transcripts",
  place: "its place on the genome",
  keys: "the records of other databases",
  shared_identifier: "a shared identifier",
};

const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** How a kind of statement that names some genes stands to the answer; `tied`: how many of them are of the tie, counted as
 *  `noun`. In a tie nothing decided, so none is said to have. */
function standingWords(standing: Standing, genes: number, tied: number, noun: string): string {
  if (standing === "decided") return "names the answer, and decided it";
  if (standing === "same") return "names the answer";
  if (standing === "all_tied") return `names every ${noun} of the tie`;
  if (standing === "some_tied") return `names ${tied === 1 ? `one ${noun}` : `${String(tied)} ${noun}s`} of the tie`;
  return genes > 1 ? "names other genes" : "names another gene";
}

export interface EvidenceLine {
  kind: string;
  who: string;
  /** Whether it names the answer whole, a part of a tie, another gene, or none; `beside`: what speaks of a gene without
   *  a vote. */
  names: "answer" | "part" | "other" | "beside" | "none";
  says: string;
  genes: string[];
}

export interface Evidence {
  /** Every kind in IDTrack's order, those that name no gene here too. */
  lines: EvidenceLine[];
  /** What Ensembl's gene history alone gives, where that is not the answer; null else. */
  record: string[] | null;
}

const sameGenes = (a: readonly string[], b: readonly string[]) =>
  a.length === b.length && [...a].sort().join() === [...b].sort().join();

/** What rows without a vote say, of the first gene they are about: the records that it shares with the gene read, or that
 *  it lies nearest. They are told, and that nothing was decided by them; null where there are none. */
function asideSaid(result: ConversionResult, rows: readonly EvidenceRow[]): { says: string; genes: string[] } | null {
  const about = (gene: string | undefined) => rows.filter((row) => row.gene === gene && ASIDE[row.kind]);
  const own = about(result.answer_genes.find((gene) => about(gene).length));
  const told = own.length ? own : about(rows.find((row) => ASIDE[row.kind])?.gene);
  const [row] = told;
  if (!row) return null;
  const whose = own.length ? "the answer" : "another gene";
  const shared = new Set(told.flatMap((one) => (one.kind === "record_key" ? one.objects : []))).size;
  return {
    says: shared
      ? `share ${plural(shared, "entry", "entries")} with ${whose}, but were not used to decide`
      : `${row.kind === "part" ? "overlaps" : "is nearest to"} ${whose}, but was not used to decide`,
    genes: own.length ? [] : [row.gene],
  };
}

/** What each kind of evidence says, in IDTrack's order; null where nothing had to be weighed: an answer read at its own
 *  release, or none. */
export function evidenceOfAnswer(result: ConversionResult, vocabulary: Vocabulary): Evidence | null {
  if (!result.evidence.length || result.decided_by === "same_release") return null;
  const rows = statementRows(result, vocabulary);
  if (!rows.length) return null;
  const lines: EvidenceLine[] = [];
  const noun = countedOf(result);
  for (const { kind, standing, genes, rows: weighed } of rows) {
    const who = KINDS[kind] ?? titleOf(vocabulary, "statements", kind);
    const many = kind === "content" || kind === "keys";
    if (standing === "nothing" || standing === "silent") {
      const aside = asideSaid(result, weighed);
      if (aside) lines.push({ kind, who: capital(who), names: "beside", ...aside });
      else
        lines.push({
          kind,
          who: capital(who),
          names: "none",
          // IDTrack asks a shared identifier last, where nothing else names a gene.
          says:
            kind === "shared_identifier" && result.answer_genes.length
              ? "was not needed"
              : `name${many ? "" : "s"} no gene here`,
          genes: [],
        });
      continue;
    }
    const by =
      kind === "content" && genes.length === 1 ? result.candidates.find((c) => c.gene === genes[0]) : undefined;
    const share = by?.content
      ? `: ${byProteins(result, by) ? "the proteins of " : ""}${String(by.content[0])} of ${plural(by.content[1], "transcript")}`
      : "";
    const tied = genes.filter((gene) => result.answer_genes.includes(gene)).length;
    const said = standingWords(standing, genes.length, tied, noun);
    lines.push({
      kind,
      who: capital(who),
      names: standing === "some_tied" ? "part" : standing === "other" ? "other" : "answer",
      says: `${many ? said.replace(/^names/, "name") : said}${share}`,
      genes,
    });
  }
  // What the history alone gives is said once: not where its line above names the same genes, and nothing of what it
  // names for another gene the text was also read as.
  const elsewhere = new Set(
    result.candidates.filter((c) => !result.answer_read.includes(c.entry_gene)).map((c) => c.gene),
  );
  const record = result.record_answer?.filter((gene) => !elsewhere.has(gene) || result.answer_genes.includes(gene));
  const said = lines.find((line) => line.kind === "record")?.genes ?? [];
  return {
    lines,
    record: record?.length && !sameGenes(record, result.answer_genes) && !sameGenes(record, said) ? record : null,
  };
}

/** Where the identifier was read, and why there: "Release 93 (July 2018), as given". */
export function readAtWords(result: ConversionResult, dates: ReleaseDates): string | null {
  const { read_at: read, read_at_given: given, to_release: to } = result;
  if (!read) return null;
  const release = (n: number) => {
    const date = dateOf(dates, n);
    return `${String(n)}${date ? ` (${longMonthYear(date)})` : ""}`;
  };
  const where =
    read.first === read.last
      ? `Release ${release(read.first)}`
      : `Releases ${release(read.first)} to ${release(read.last)}`;
  if (given && result.read_at_fallback) {
    const said =
      given.first === given.last
        ? `release ${String(given.first)}`
        : `releases ${String(given.first)} to ${String(given.last)}`;
    return `${where}: ${said}, as given, ${given.first === given.last ? "does" : "do"} not have it`;
  }
  if (given) return `${where}, as given`;
  if (read.first <= to && to <= read.last) return `${where}, the target release: no history was followed`;
  return `${where}, the nearest that gives it a gene`;
}

/** What names a gene beside the answer without a vote, in words. */
const ASIDE: Partial<Record<string, string>> = {
  nearest_place: "is nearest to it",
  part: "overlaps its place",
  record_key: "has records it had",
};

const REACHED: Partial<Record<string, string>> = {
  same_id: "the same gene ID",
  gene_record: "Ensembl’s gene history",
  transcript_record: "its transcripts",
  inferred: "an inferred link",
};

export interface ReachedGene {
  gene: string;
  best: boolean;
  /** What leads to it, or what alone names it. */
  by: string;
  /** How many of the transcripts it holds ("3 of 5"); null where they were not counted. */
  held: string | null;
  /** Where it lies against the gene read ("identical", "overlap"); null where nothing says. */
  place: string | null;
}

/** Every gene the search reached, once, the answer's first. */
export function reachedGenes(result: ConversionResult, vocabulary: Vocabulary): ReachedGene[] {
  const seen = new Map<string, Candidate>();
  for (const c of byAnswer(result)) if (!seen.has(c.gene)) seen.set(c.gene, c);
  return [...seen.values()].map((c) => {
    const aside = [...new Set(result.evidence.filter((e) => e.gene === c.gene && !e.votes).map((e) => e.kind))];
    const place = placeClassOf(result, c.gene, vocabulary);
    const route = routeOfGene(result, c);
    return {
      gene: c.gene,
      best: c.best,
      by: route
        ? (REACHED[route] ?? titleOf(vocabulary, "routes", route))
        : aside.length
          ? joined(aside.map((kind) => ASIDE[kind] ?? titleOf(vocabulary, "evidenceKinds", kind)))
          : "",
      held: c.content ? `${String(c.content[0])} of ${String(c.content[1])}` : null,
      place: place === null ? null : titleOf(vocabulary, "placeClasses", place),
    };
  });
}

export interface PlaceLine {
  gene: string;
  release: number;
  place: GenePlace;
}

/** Where the gene read and the genes of the answer lie, each at its own release, as the path's nodes hold it. */
export function placesOf(result: ConversionResult): PlaceLine[] {
  const nodes = new Map((result.path?.nodes ?? []).map((node) => [node.id, node.places]));
  const lines: PlaceLine[] = [];
  const add = (gene: string, release: number | undefined) => {
    if (release === undefined || lines.some((l) => l.gene === gene && l.release === release)) return;
    const place = nodes.get(gene)?.find((p) => p.releases.some(([first, last]) => first <= release && release <= last));
    if (place) lines.push({ gene, release, place });
  };
  const best = result.candidates.filter((c) => c.best);
  for (const c of best) add(c.entry_gene, result.read_at?.last);
  for (const c of best) add(c.gene, result.to_release);
  return lines;
}

/** The other genes that IDTrack sets apart from its candidates: those on patches, haplotypes, alternative loci or Y, and
 *  records of LRG. */
const apartFrom = (result: ConversionResult): string[] =>
  result.alternative_locus_genes.filter((gene) => !result.answer_genes.includes(gene));

/** A copy of the answer's gene, and no record of LRG beside it. */
const isCopy = (result: ConversionResult, gene: string) => !isRecord(gene) && isAnswersCopy(result, gene);

/** The copies beside the gene of an answer, as the line under its ID counts them; null where there are none. */
export function copiesBeside(result: ConversionResult): string | null {
  const copies = apartFrom(result).filter((gene) => isCopy(result, gene)).length;
  if (!copies) return null;
  return copies === 1 ? "a copy on a haplotype, a patch or Y" : `${String(copies)} copies on haplotypes, patches or Y`;
}

/** The genes the identifier also leads to, which IDTrack sets apart from its candidates, and what they are; null where
 *  there are none but the answer itself. */
export function setApart(result: ConversionResult): { genes: string[]; what: string } | null {
  const genes = apartFrom(result);
  if (!genes.length) return null;
  const records = genes.filter(isRecord).length;
  const beside = genes.length - records;
  const copies = genes.every((gene) => isRecord(gene) || isCopy(result, gene));
  // What the others are to the answer's gene, their symbols say.
  const [one, many] = copies
    ? ["copy", "copies"]
    : isUntold(result, "symbols")
      ? ["gene ID", "gene IDs"]
      : ["gene", "genes"];
  const what = joined([
    ...(beside
      ? [
          beside === 1
            ? `a ${one} on a patch, a haplotype, an alternative locus or Y`
            : `${many} on patches, haplotypes, alternative loci or Y`,
        ]
      : []),
    ...(records ? [records === 1 ? "an LRG record" : "LRG records"] : []),
  ]);
  return { genes, what: `${what}, not ${genes.length === 1 ? "a candidate" : "candidates"}` };
}
