// How IDTrack is cited, and what a page is signed with: the reference to the software (its documentation's citation, with the version that answered) as
// text, BibTeX and RIS; and the sentence for a methods section that states a page of IDTrack's records, so that a reader
// can repeat it (this site's address, the version, the data's digest, the day); and the words for the data and the day
// that every signing line and sentence shares. The sentence of one answer is lib/answer/take.ts's, a list's
// lib/list/export.ts's. Every value is the graph's description's or `/version`'s.
import type { GraphDescription, VersionResponse } from "../api/types";
import idtrack from "../generated/idtrack.json" with { type: "json" };
import { sourceInMethods, weInMethods } from "./methods";
import { commonName, organismName } from "./organismNames";

/** IDTrack's citation as its documentation gives it, with the version of the IDTrack that answered where the server
 *  names one (the documentation asks for the version used). */
export function citationOf(version: Pick<VersionResponse, "idtrack_version"> | null): string {
  const { bibtex } = idtrack.citation;
  return version ? bibtex.replace(/version = \{[^}]*\}/, `version = {${version.idtrack_version}}`) : bibtex;
}

/** The fields of a BibTeX entry (`key = {value}`, one a line, as IDTrack's documentation writes its citation). */
function bibtexFields(bibtex: string): Record<string, string> {
  const fields: Record<string, string> = {};
  for (const match of bibtex.matchAll(/^\s*([a-z]+)\s*=\s*\{(.*)\},?\s*$/gm)) {
    const [, key, value] = match;
    if (key && value !== undefined) fields[key] = value;
  }
  return fields;
}

/** The reference as one line of text, from the BibTeX entry's own fields ("Inecik, K. (2026). IDTrack: … (version
 *  0.1.2) [Software]. https://…"). */
export function referenceText(bibtex: string): string {
  const f = bibtexFields(bibtex);
  const authors = (f["author"] ?? "")
    .split(/\s+and\s+/)
    .filter(Boolean)
    .map((name) => {
      const [family = "", given = ""] = name.split(",").map((part) => part.trim());
      const initials = given
        .split(/\s+/)
        .filter(Boolean)
        .map((g) => `${g.charAt(0)}.`)
        .join(" ");
      return initials ? `${family}, ${initials}` : family;
    })
    .join(", ");
  const version = f["version"] ? ` (version ${f["version"]})` : "";
  const url = f["url"] ? ` ${f["url"]}` : "";
  return `${authors} (${f["year"] ?? "n.d."}). ${f["title"] ?? ""}${version} [Software].${url}`;
}

/** The reference in RIS (EndNote, Zotero, Mendeley, Word's managers), from the BibTeX entry's own fields: a computer
 *  program (`TY  - COMP`), its authors, title, year, version (`ET`) and address. */
export function referenceRis(bibtex: string): string {
  const f = bibtexFields(bibtex);
  const lines = ["TY  - COMP"];
  for (const author of (f["author"] ?? "").split(/\s+and\s+/).filter(Boolean)) lines.push(`AU  - ${author.trim()}`);
  if (f["title"]) lines.push(`TI  - ${f["title"]}`);
  if (f["year"]) lines.push(`PY  - ${f["year"]}`);
  if (f["version"]) lines.push(`ET  - ${f["version"]}`);
  if (f["url"]) lines.push(`UR  - ${f["url"]}`);
  lines.push("ER  - ");
  return `${lines.join("\n")}\n`;
}

/** "human data, Ensembl 48 to 116": what a page was read from. */
export function dataWords(description: Pick<GraphDescription, "organism" | "releases">): string {
  const first = Math.min(...description.releases);
  const last = Math.max(...description.releases);
  const name = commonName(description.organism) ?? organismName(description.organism);
  return `${name} data, Ensembl ${first === last ? String(first) : `${String(first)} to ${String(last)}`}`;
}

/** What a page of IDTrack's records is of (a name's genes, a gene's history), and what it says of it, in sentences. */
export interface CitedPage {
  of: "name" | "gene";
  /** The name or the gene ID. */
  asked: string;
  found: string;
}

/** The text for a methods section that states a page of IDTrack's records: what was looked up, in which releases and
 *  where, and what the page found. */
export function citedRecord({
  page: { of, asked, found },
  description,
  version,
  address,
  day,
}: {
  page: CitedPage;
  description: Pick<GraphDescription, "organism" | "releases" | "content_digest">;
  version: Pick<VersionResponse, "idtrack_version">;
  address: string;
  day: Date;
}): string {
  const { organism, releases, content_digest: digest } = description;
  const [did, over] = of === "name" ? ["looked up the name", "in"] : ["followed", "through"];
  return `${weInMethods(version)} ${did} ${asked} (${organismName(organism)}) ${over} Ensembl releases ${String(releases[0])} to ${String(releases.at(-1))} ${sourceInMethods({ address, digest, day })}. ${found}`;
}
