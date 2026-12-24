// Answers of the api, made for the tests of lists.
import type { ConversionResult, GenesNamedResponse } from "../src/api/types";
import { answeredOf } from "../src/lib/list/outcome";
import type { ListRun } from "../src/lib/list/run";

/** The path of an answer whose gene's ID Ensembl listed, and found under the name, over these releases alone. */
export const listed = (gene: string, first: number, last: number) =>
  ({
    lives: [{ gene, active: [[first, last]], asked: [[first, last]], synonym: [] }],
  }) as unknown as ConversionResult["path"];

export type HadBy = GenesNamedResponse["had_by"];
export const HGNC = "HGNC Symbol";
export const NCBI = "NCBI gene (formerly Entrezgene)";

/** What a gene had a text as, over these releases. */
export const gift = (
  kind: HadBy["genes"][number]["given_by"][number]["kind"],
  releases: [number, number][],
  database = HGNC,
  of = "gene",
) => ({
  kind,
  database,
  of,
  releases,
});
/** A gene ID that had the text; it leads to itself where nothing else is said. */
export const bearer = (gene: string, given: ReturnType<typeof gift>[], genes: string[] = [`${gene}.1`]) => ({
  gene,
  given_by: given,
  genes,
});
/** Every gene that had a text, as an answer to it tells them. */
export const had = (...genes: ReturnType<typeof bearer>[]) => ({ count: genes.length, genes }) as unknown as HadBy;

/** How sure an answer is, as the api says it: each rival by its gene and its claims. */
export const certainty = (
  code: "settled" | "noted" | "to_decide" | null,
  because: string[] = [],
  rivals: Record<string, string[]> = {},
) =>
  (code && {
    code,
    because,
    rivals: Object.entries(rivals).map(([gene, claims]) => ({ gene, claims })),
  }) as ConversionResult["certainty"];

/** An answer as the api sends one, of these genes: [gene, name, best]. */
export function result(
  id: string,
  genes: [string, string | null, boolean?][],
  more: Partial<ConversionResult> = {},
): ConversionResult {
  const best = genes.filter(([, , b]) => b !== false).length;
  return {
    query_id: id,
    graph_id: genes.length ? id : null,
    match: genes.length ? "exact" : null,
    known_versions: [],
    read_at: { first: 74, last: 75 },
    read_at_given: { first: 74, last: 75 },
    read_at_fallback: false,
    from_databases: ["HGNC Symbol"],
    to_release: 116,
    final_database: "ensembl_gene",
    answers_requested_database: best > 0,
    candidates: genes.map(([gene, symbol, b = true]) => ({
      gene,
      target: gene,
      entry_gene: gene,
      entry_databases: ["HGNC Symbol"],
      symbol,
      best: b,
      authority: (more.match ?? "exact") === "exact",
      links: ["same_id"],
      route: "same_id",
      content: null,
    })),
    status: best === 0 ? "unresolved" : best > 1 ? "tie" : "converted",
    route: "same_id",
    change: "unchanged",
    notes: [],
    symbols: Object.fromEntries(genes.flatMap(([gene, symbol]) => (symbol ? [[gene, symbol]] : []))),
    display_names: {},
    symbol_of: [],
    answer_genes: genes.filter(([, , b]) => b !== false).map(([gene]) => gene),
    answer_read: [],
    no_target_genes: [],
    origins_for: [],
    origins_against: [],
    other_readings: [],
    other_meanings: [],
    had_by: null,
    symbols_read: [],
    alternative_locus_genes: [],
    y_copies: [],
    authority_ids: {},
    form: null,
    current_version: null,
    other_organism: null,
    decided_by: null,
    not_added: [],
    agreement: null,
    certainty: certainty(best === 0 ? null : best > 1 ? "to_decide" : "settled", best > 1 ? ["tie"] : []),
    ...more,
  } as unknown as ConversionResult;
}

/** The run of a list of these answers, whole where nothing else is said. */
export function listRun(results: readonly ConversionResult[], over: Partial<ListRun> = {}): ListRun {
  const answers = new Map(results.map((r) => [r.query_id, answeredOf(r)]));
  return {
    id: "x",
    organism: "homo_sapiens",
    list: { name: "my genes.csv", identifiers: results.map((r) => r.query_id), table: null, lines: null },
    ask: { from: "74-75", to: null, database: null, source: null, inference: true },
    date: null,
    state: "done",
    answers,
    answered: answers.size,
    different: answers.size,
    waiting: null,
    asked: null,
    error: null,
    requests: [{ identifiers: answers.size, requestId: "r1" }],
    searched: 0,
    full: null,
    digest: "abc",
    to: 116,
    at: "2026-12-23T08:00:00Z",
    chosen: {},
    more: [],
    shown: null,
    adding: null,
    again: null,
    renewed: false,
    ...over,
  };
}
