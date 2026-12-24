// A gene's page in words (pages/GenePage.tsx), made from the api's answer (`GET …/genes/{gene}`): what became of the gene
// in a sentence, and its places with the versions that lie there as one. Pure.
import type { GeneLife, GenePlace, GeneRuns } from "../api/types";
import { giverOf } from "./answer/record";
import { covers, joinedRuns, type Run } from "./life/model";
import { releases as at, runsSaid } from "./life/words";
import { nameRows, ownNames, type DatabaseKinds } from "./nameRows";
import { inWords, releaseRanges } from "./numbers";
import { stableId } from "./path/steps";

/** What the gene's plate draws, and the button that turns it into tables: there before the answer comes. */
export const GENE_CLAIM = "What the data has on the gene, release by release";
export const AS_TABLE = "As a table";

/** The gene's symbol at the last release that lists it, or null. */
export function lastSymbol(life: GeneRuns | undefined): string | null {
  const last = life?.active[life.active.length - 1]?.[1];
  return (
    life?.names.find((n) => last !== undefined && n.releases.some(([a, b]) => a <= last && last <= b))?.name ?? null
  );
}

/** Why an ID has no page, in a sentence: the data holds the gene in other versions (`held`, as the api lists them), or no
 *  such gene ID at all. `species` is the organism in words ("human"). */
export function noGeneSentence(asked: string, held: readonly string[], species: string): string {
  const versions = held.map((id) => Number(/\.(\d+)$/.exec(id)?.[1])).filter((v) => !Number.isNaN(v));
  const version = /^(.*)\.(\d+)$/.exec(asked);
  if (!version || !versions.length) return `The ${species} data has no such gene ID.`;
  return `The ${species} data has ${version[1] ?? ""} in version${versions.length === 1 ? "" : "s"} ${releaseRanges(
    versions,
  )
    .replaceAll("–", " to ")
    .replace(/, ([^,]+)$/, " and $1")}, not in version ${version[2] ?? ""}.`;
}

const heldIn = (runs: readonly Run[]) => runs.reduce((n, [from, to]) => n + to - from + 1, 0);

/** What is said of a gene without a symbol: the name that another database gave it longest, of those it has at its last
 *  release, "It has no official symbol in this data; NCBI names it GBA1LP." */
function unnamedSentence(gene: GeneLife, kinds: DatabaseKinds): string {
  const last = gene.active[gene.active.length - 1]?.[1];
  const [name] = nameRows(ownNames(gene, kinds), kinds.accessions)
    .filter((row) => !row.id)
    .flatMap(({ name, attached }) => attached.map((one) => ({ name, ...one })))
    .filter(({ synonym, runs }) => !synonym && last !== undefined && covers(runs, last))
    .sort((a, b) => heldIn(b.runs) - heldIn(a.runs));
  const none = "It has no official symbol in this data";
  if (!name) return `${none}.`;
  return `${none}; ${giverOf(name.database, gene.gene)} ${gene.retired === null ? "names" : "named"} it ${name.name}.`;
}

/** The most names a sentence says one after another. */
const SAID = 4;

/** Its names over the releases, in one sentence: "Named GNB2L1 in releases 48 to 84, then RACK1 in 85 to 116." */
function namedSentence(life: GeneRuns, unnamed: string): string {
  const runs = life.names
    .flatMap(({ name, releases }) => releases.map(([from, to]) => ({ name, from, to })))
    .sort((a, b) => a.from - b.from || a.to - b.to);
  const names = [...new Set(runs.map((r) => r.name))];
  const [only] = names;
  if (only === undefined) return unnamed;
  if (names.length === 1) return `Its only symbol is ${only}, in ${at(runs.map((r): Run => [r.from, r.to]))}.`;
  const apart = runs.every((r, i) => i === 0 || (runs[i - 1]?.to ?? 0) < r.from);
  if (runs.length > SAID || !apart)
    return `It has had ${inWords(names.length)} symbols, the latest ${lastSymbol(life) ?? runs[runs.length - 1]?.name ?? ""}.`;
  // A name with a gap in it is said once, with the runs it has.
  const said: { name: string; runs: Run[] }[] = [];
  for (const { name, from, to } of runs) {
    const last = said[said.length - 1];
    if (last?.name === name) last.runs.push([from, to]);
    else said.push({ name, runs: [[from, to]] });
  }
  return `Named ${said.map((s, i) => `${s.name} in ${i ? runsSaid(s.runs) : at(s.runs)}`).join(", then ")}.`;
}

/** The same without the releases: "Its only symbol is RACK1." */
function namedShortly(life: GeneRuns, unnamed: string): string {
  const names = new Set(life.names.map((n) => n.name));
  const latest = lastSymbol(life) ?? life.names[life.names.length - 1]?.name;
  if (latest === undefined) return unnamed;
  return names.size === 1
    ? `Its only symbol is ${latest}.`
    : `It has had ${inWords(names.size)} symbols, the latest ${latest}.`;
}

/** When Ensembl lists it, in one sentence. */
function listedSentence(gene: GeneLife, releases: readonly number[]): string {
  if (!gene.active.length) return "No release of this data lists it.";
  const [run] = gene.active;
  if (gene.active.length === 1 && run?.[0] === releases[0] && gene.retired === null)
    return "Every release of this data lists it.";
  if (gene.retired === null) return `Ensembl lists it in ${at(gene.active)}.`;
  // What its record says of the end: the gene IDs it passed into then, or none ever.
  const { retired } = gene;
  const next = new Set(gene.after.filter((s) => s.new_release === retired).map((s) => stableId(s.target))).size;
  const end = next
    ? `, when it passed into ${inWords(next)} other gene ${next === 1 ? "ID" : "IDs"}`
    : gene.after.length
      ? ""
      : ", with no successor on record";
  return `Ensembl lists it in ${at(gene.active)} and no longer from ${String(retired)}${end}.`;
}

/** The same in the fewest words, of any gene: what it is today. */
function listedShortly(gene: GeneLife, listed: string): string {
  if (gene.retired !== null) return `Ensembl no longer lists it from release ${String(gene.retired)}.`;
  return gene.active.length > 1 ? "Ensembl lists it today, but not in every release before." : listed;
}

/** What the page's head says of the gene, from the fullest to the shortest: what a shorter one leaves out stands on the
 *  plate. */
export function geneSentences(gene: GeneLife, releases: readonly number[], kinds: DatabaseKinds): string[] {
  const [life] = gene.lives;
  const unnamed = unnamedSentence(gene, kinds);
  const listed = listedSentence(gene, releases);
  return [
    ...new Set([
      ...(life ? [`${namedSentence(life, unnamed)} ${listed}`, `${namedShortly(life, unnamed)} ${listed}`] : []),
      listed,
      listedShortly(gene, listed),
    ]),
  ];
}

/** The fullest of them as it stands in a text, after a sentence that names the gene. */
export const geneFound = (...of: Parameters<typeof geneSentences>): string =>
  (geneSentences(...of)[0] ?? "").replace(/^Named /, "It was named ");

/** Where a gene lay: one place, the versions that lay there and the releases at which they did. */
export interface PlaceRow {
  place: GenePlace | null;
  versions: string[];
  releases: Run[];
  /** One of its versions is the one the address names. */
  marked: boolean;
}

const samePlace = (a: GenePlace, b: GenePlace) =>
  a.assembly === b.assembly &&
  a.region === b.region &&
  a.start === b.start &&
  a.end === b.end &&
  a.strand === b.strand &&
  a.reference === b.reference;

/** The places of a gene in the order of their releases, a row a place: a new version that lies where the one before it
 *  lay is no new row. */
export function placeRows(gene: Pick<GeneLife, "versions">, marked: string | null): PlaceRow[] {
  const rows: PlaceRow[] = [];
  for (const v of gene.versions) {
    const number = /\.(\d+)$/.exec(v.gene)?.[1] ?? v.gene;
    for (const place of v.places.length ? v.places : [null]) {
      const releases = place ? place.releases : v.active;
      const held = rows.find((r) => (r.place && place ? samePlace(r.place, place) : r.place === place));
      if (held) {
        if (!held.versions.includes(number)) held.versions.push(number);
        held.releases = joinedRuns([...held.releases, ...releases]);
        held.marked ||= v.gene === marked;
      } else rows.push({ place, versions: [number], releases: joinedRuns(releases), marked: v.gene === marked });
    }
  }
  return rows.sort((a, b) => (a.releases[0]?.[0] ?? 0) - (b.releases[0]?.[0] ?? 0));
}
