// The pages of a gene ID on Ensembl's own sites: its history, and the ID as a release had it.
import { geneAsked, isGeneId } from "./genePage";
import { dateOf, monthYear, type ReleaseDates } from "./releaseDates";

/** The path of a species at Ensembl's site: the organism's name with a capital. */
export const ensemblSpecies = (organism: string): string => organism.charAt(0).toUpperCase() + organism.slice(1);

/** Ensembl's own page of a gene ID's history. */
export function ensemblHistoryHref(organism: string, id: string): string | null {
  if (!isGeneId(id)) return null;
  return `https://www.ensembl.org/${ensemblSpecies(organism)}/Gene/Idhistory?g=${encodeURIComponent(geneAsked(id).stable)}`;
}

/** The releases whose sites Ensembl keeps for good; any other stays for five years. */
const KEPT_SITES: ReadonlySet<number> = new Set([54, 75, 77, 80]);
const SITE_YEARS = 5;

/** The page of a gene ID as Ensembl had it at a release, on that release's own site; null where Ensembl serves no site of
 *  it, or it was not dated. */
export function ensemblGeneHref(
  organism: string,
  id: string,
  release: number,
  dates: ReleaseDates,
  today = new Date(),
): string | null {
  const date = dateOf(dates, release);
  if (!date || !isGeneId(id)) return null;
  const isServed = KEPT_SITES.has(release) || new Date(date.year + SITE_YEARS, date.month - 1) > today;
  const site = monthYear(date).replace(" ", "").toLowerCase();
  return isServed
    ? `https://${site}.archive.ensembl.org/${ensemblSpecies(organism)}/Gene/Summary?g=${encodeURIComponent(geneAsked(id).stable)}`
    : null;
}
