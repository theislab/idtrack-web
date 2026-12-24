// A gene ID's page (`/organisms/<organism>/genes/<gene ID>`): its address. What the page writes of the api's answer is in
// lib/geneWords.ts.

import { href } from "./router";

/** An Ensembl gene ID, with or without its version (the identifier scheme: `ENS<species>G<11 digits>[.<version>]`). */
const GENE_ID = /^ENS[A-Z]*G\d{11}(\.\d+)?$/;

/** Whether a string is an Ensembl gene ID (with or without its version): the IDs whose page the site links. */
export function isGeneId(id: string): boolean {
  return GENE_ID.test(id);
}

/** The address of a gene ID's page: `/organisms/<organism>/genes/<id>`. The ID as given: without its version the page
 *  of the ID, with it the same page with that version marked. */
export function geneHref(organism: string, id: string): string {
  return `/organisms/${encodeURIComponent(organism)}/genes/${encodeURIComponent(id)}`;
}

/** The ID without its version, and the version an address marks (null: none). */
export function geneAsked(id: string): { stable: string; version: string | null } {
  const match = /^(.*?)\.(\d+)$/.exec(id);
  return match?.[1] && match[2]
    ? { stable: match[1], version: `${match[1]}.${match[2]}` }
    : { stable: id, version: null };
}

/** Where a text leads: a gene ID to its page, a name to its own; null for an empty field. */
export function lookUpHref(organism: string, text: string): string | null {
  const typed = text.trim();
  if (!typed) return null;
  const id = typed.toUpperCase();
  return isGeneId(id) ? geneHref(organism, id) : href("/names", { organism, name: typed });
}
