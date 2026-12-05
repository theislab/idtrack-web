// A gene id's page (`/organisms/<organism>/genes/<gene id>`): its address, and what the page draws and writes of the
// api's answer (`GET /organisms/{organism}/genes/{gene}`, IDTrack's `GeneLife`) and nothing else. The id's runs of
// releases, its new versions and its retirement are the thread a lineage field draws; Ensembl's events into it and
// from it are the path drawing's history steps, grouped where they meet the id's thread at one release step (a fan,
// as a field draws one knot where its curves meet). Pure functions of the answer.
import type { GeneLife, GenePlace, PathStep } from "../api/types";
import { historyKind, type KnotKind } from "./path/lineage";
import { crossesAssembly } from "./path/assembly";

/** An Ensembl gene id, with or without its version (the identifier scheme: `ENS<species>G<11 digits>[.<version>]`). */
const GENE_ID = /^ENS[A-Z]*G\d{11}(\.\d+)?$/;

/** Whether a string is an Ensembl gene id (with or without its version): the ids whose page the site links. */
export function isGeneId(id: string): boolean {
  return GENE_ID.test(id);
}

/** The address of a gene id's page: `/organisms/<organism>/genes/<id>`. The id as given: without its version the page
 *  of the id, with it the same page with that version marked. */
export function geneHref(organism: string, id: string): string {
  return `/organisms/${encodeURIComponent(organism)}/genes/${encodeURIComponent(id)}`;
}

/** The id without its version, and the version an address marks (null: none). */
export function geneAsked(id: string): { stable: string; version: string | null } {
  const match = /^(.*?)\.(\d+)$/.exec(id);
  return match?.[1] && match[2]
    ? { stable: match[1], version: `${match[1]}.${match[2]}` }
    : { stable: id, version: null };
}

/** Release ranges as the page writes them: `62–75`, `80`, joined by commas. */
export function rangesText(ranges: readonly (readonly number[])[]): string {
  return ranges.map(([a = 0, b = a]) => (a === b ? `${a}` : `${a}–${b}`)).join(", ");
}

/** The version's suffix as a drawing labels it (`.2`). */
export function versionSuffix(gene: string): string {
  return /\.\d+$/.exec(gene)?.[0] ?? gene;
}

/** One link of Ensembl's history between this id and another gene id, as the page draws and lists it. */
export interface GeneLink {
  side: "before" | "after";
  /** The other gene id with its version, and without. */
  other: string;
  otherStable: string;
  /** This id's version at the link. */
  own: string;
  step: PathStep;
}

/** The links where they meet this id's thread: one release step on one side, every link of it (a fan where they are
 *  several), its mark (a split or merge's disc, else a replacement's tick) and whether it crosses an assembly. */
export interface GeneFan {
  side: "before" | "after";
  /** The release step: Ensembl's old and new release of the event. */
  old: number;
  next: number;
  kind: KnotKind;
  crossing: boolean;
  links: GeneLink[];
}

/** A mark on the id's own thread: a new version, or a re-mapping of a version to itself. */
export interface OwnMark {
  old: number;
  next: number;
  kind: KnotKind;
  crossing: boolean;
  step: PathStep;
}

/** What the page shows of one answer. */
export interface GeneView {
  gene: string;
  /** The runs of releases at which some version of the id is listed. */
  runs: [number, number][];
  /** The first release that lists it no longer (null: listed at the graph's last release). */
  retired: number | null;
  /** Each version's runs of releases, for its label over its stretch. */
  versions: { gene: string; runs: [number, number][] }[];
  own: OwnMark[];
  fans: GeneFan[];
  /** Every other gene id linked, each once, the earlier side first, in the order of releases. */
  others: { id: string; side: "before" | "after" }[];
}

function linkOf(side: "before" | "after", step: PathStep): GeneLink {
  const other = (side === "before" ? step.source : step.target) ?? "";
  const own = (side === "before" ? step.target : step.source) ?? "";
  return { side, other, otherStable: geneAsked(other).stable, own, step };
}

/** The view of an answer: its runs, versions, own marks and the fans of links on either side. */
export function geneView(life: GeneLife): GeneView {
  const fans: GeneFan[] = [];
  for (const side of ["before", "after"] as const) {
    const byStep = new Map<string, GeneFan>();
    for (const step of life[side]) {
      const old = step.old_release ?? 0;
      const next = step.new_release ?? old + 1;
      const key = `${String(old)}|${String(next)}`;
      let fan = byStep.get(key);
      if (!fan) {
        fan = { side, old, next, kind: "replacement", crossing: false, links: [] };
        byStep.set(key, fan);
        fans.push(fan);
      }
      fan.links.push(linkOf(side, step));
      if (historyKind(step, false) === "event") fan.kind = "event";
      if (crossesAssembly(step)) fan.crossing = true;
    }
  }
  const own = life.within.map((step) => {
    const old = step.old_release ?? 0;
    return {
      old,
      next: step.new_release ?? old + 1,
      kind: historyKind(step, true),
      crossing: crossesAssembly(step),
      step,
    };
  });
  const others: GeneView["others"] = [];
  const seen = new Set<string>();
  for (const fan of fans)
    for (const link of fan.links)
      if (!seen.has(`${link.side}|${link.otherStable}`)) {
        seen.add(`${link.side}|${link.otherStable}`);
        others.push({ id: link.otherStable, side: link.side });
      }
  return {
    gene: life.gene,
    runs: life.active.map(([a, b]) => [a, b]),
    retired: life.retired,
    versions: life.versions.map((v) => ({ gene: v.gene, runs: v.active.map(([a, b]) => [a, b]) })),
    own,
    fans,
    others,
  };
}

/** The head's one line of releases: "listed at releases 62–75; no longer from 76" (or "…, and still at 116"). */
export function listedText(life: GeneLife, last: number): string {
  const runs = rangesText(life.active);
  if (!life.active.length) return "listed at no release of the graph";
  const where = `listed at release${life.active.length === 1 && life.active[0]?.[0] === life.active[0]?.[1] ? "" : "s"} ${runs}`;
  return life.retired === null
    ? `${where}, the graph's last ${String(last)} among them`
    : `${where}; no longer from ${String(life.retired)}`;
}

/** The sentence a screen reader hears for the figure: the id's releases, its versions and its links by side. */
export function geneSummary(life: GeneLife, view: GeneView): string {
  const versions = `${String(life.versions.length)} version${life.versions.length === 1 ? "" : "s"}`;
  const side = (s: "before" | "after") => view.others.filter((o) => o.side === s).length;
  const before = side("before");
  const after = side("after");
  return (
    `${life.gene} is listed at releases ${rangesText(life.active)}${life.retired === null ? "" : `, no longer from ${String(life.retired)}`}, ` +
    `in ${versions}; ` +
    `${before ? `${String(before)} gene id${before === 1 ? "" : "s"} passed into it` : "no other gene id passed into it"} and ` +
    `${after ? `it passed to ${String(after)} gene id${after === 1 ? "" : "s"}` : "it passed to no other gene id"} in Ensembl's history.`
  );
}

/** A row of the versions' table: a version, its releases, those outside the reference sequence, and one place. */
export interface VersionRow {
  gene: string;
  active: string;
  nonReference: string;
  place: GenePlace | null;
}

/** The rows of the versions' table: one per place of a version (a version without a place: one row). */
export function versionRows(life: GeneLife): VersionRow[] {
  return life.versions.flatMap((v): VersionRow[] => {
    const active = rangesText(v.active);
    const nonReference = rangesText(v.non_reference);
    return v.places.length
      ? v.places.map((place) => ({ gene: v.gene, active, nonReference, place }))
      : [{ gene: v.gene, active, nonReference, place: null }];
  });
}
