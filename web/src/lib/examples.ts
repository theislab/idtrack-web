// The site's examples: the identifiers, lists and names its pages offer, chosen by hand. They are the api's data, one
// file per organism (api/idtrack_web_api/example_data/), read here from the copy that `npm run examples` makes
// (scripts/examples.ts); no page types an example of its own. Each was checked on one graph, whose content digest the
// file names: a graph of other content gets no example, only a plain name for its empty fields, since a text states what
// an answer says. The answers a page draws before a visitor has asked are in lib/recordedAnswers.ts.
import { useMemo } from "react";
import type { GraphDescription } from "../api/types";
import { plainConversion, type ConvertParameters } from "./convertParameters";
import file from "../generated/examples.json" with { type: "json" };

/** A conversion as `/convert` takes it (null: the api's default). */
export interface ExampleRequest {
  identifier: string;
  from_release: number | null;
  to_release: number | null;
  to_database: string | null;
}

/** An example of one identifier. */
export interface Example extends ExampleRequest {
  key: string;
}

/** One whose answer a page draws before anything is asked: what the answer is. */
export interface DrawnExample extends Example {
  status: string;
  /** The best answers as the answer names them (a tie has several, an unresolved identifier none). */
  targets: string[];
}

/** One that *How IDs change* draws: with a label of a few words and one to three sentences. */
export interface ToldExample extends DrawnExample {
  label: string;
  text: string;
}

/** An example list, with the release it is read at (`infer`: at the releases it dates to) and its target database. */
export interface ExampleList {
  key: string;
  label: string;
  text: string;
  identifiers: string[];
  from_release: number | "infer" | null;
  to_database: string | null;
}

/** The example of two lists: the same genes as two releases named them. */
export interface ExamplePair {
  text: string;
  a: string[];
  b: string[];
  from_release_a: number;
  from_release_b: number;
}

/** A question of the home: an example that is read at a release, and what its answer shows in a few words, said after
 *  that release and its year: "GNB2L1 from release 84 (2016), renamed since". */
export interface HomeQuestion extends Example {
  shows: string;
}

/** The gene the home's picture follows: one ID in every release of the graph, whose name changed. */
export interface FollowedGene {
  gene: string;
  /** The databases its name is read from, at each release the first that gives one. */
  databases: string[];
}

/** What a database beside Ensembl holds for an answer: the word for it, the first of its IDs and how many more. */
export interface Beside {
  label: string;
  id: string;
  more: number;
}

/** What stands under Convert's form: a gene ID that was replaced, whose answer is the same from every release (so it can
 *  be drawn at the one a visitor turns to), the IDs of its answer elsewhere, and others to try, each with a few words. */
export interface ConvertExample {
  example: DrawnExample;
  beside: Beside[];
  toTry: (Example & { says: string })[];
}

export interface Examples {
  /** What Convert shows before anything was asked (null: nothing is of this graph). */
  convert: ConvertExample | null;
  /** Those *How IDs change* draws: one for each kind of thing that happens to an ID (lib/recordedAnswers.ts has their
   *  answers, and that of Convert's example). */
  explore: ToldExample[];
  /** The API's first request, and identifiers whose answer a release changes: with the release, and without it. */
  apiFirst: { first: Example; releaseChanges: { then: Example; now: Example }[] } | null;
  /** The questions the home asks beside its field. */
  home: HomeQuestion[];
  lists: ExampleList[];
  pair: ExamplePair | null;
  /** Names with the genes they named (the first is drawn, lib/recordedAnswers.ts has its answer). */
  names: { name: string; text: string }[];
  /** What the empty fields show (empty: nothing to show). */
  placeholders: { identifier: string; list: string[]; name: string; gene: string };
}

interface OrganismFile {
  checked_on: string;
  last_release: number;
  convert: { key: string; beside: Beside[]; to_try: { key: string; says: string }[] };
  explore: string[];
  api_first: { first: string; release_changes: string[][] };
  home: { key: string; shows: string }[];
  followed: FollowedGene;
  conversions: Record<string, ExampleRequest & Partial<Omit<ToldExample, keyof Example>>>;
  lists: ExampleList[];
  pair: ExamplePair | null;
  names: Examples["names"];
  placeholders: Examples["placeholders"];
  plain: PlainExample;
}

const ORGANISMS = file.organisms as unknown as Partial<Record<string, OrganismFile>>;

/** The examples of a graph that has none: its fields show the organism's plain name, or nothing. */
function without(data: OrganismFile | undefined): Examples {
  const { identifier, gene } = data?.plain ?? { identifier: "", gene: "" };
  return {
    convert: null,
    explore: [],
    apiFirst: null,
    home: [],
    lists: [],
    pair: null,
    names: [],
    placeholders: { identifier, list: [identifier, gene].filter(Boolean), name: identifier, gene },
  };
}

/** The examples of a graph (null: none is in view). */
export function examplesOf(graph: Pick<GraphDescription, "organism" | "content_digest"> | null): Examples {
  const data = graph ? ORGANISMS[graph.organism] : undefined;
  if (!data || !graph || !isCheckedGraph(graph)) return without(data);
  const example = (key: string): Example => {
    const entry = data.conversions[key];
    if (!entry) throw new Error(`no example '${key}'`);
    return { key, ...entry };
  };
  const told = (key: string): ToldExample => ({ label: "", text: "", status: "", targets: [], ...example(key) });
  return {
    convert: {
      example: told(data.convert.key),
      beside: data.convert.beside,
      toTry: data.convert.to_try.map(({ key, says }) => ({ ...example(key), says })),
    },
    explore: data.explore.map(told),
    apiFirst: {
      first: example(data.api_first.first),
      releaseChanges: data.api_first.release_changes.map(([then = "", now = ""]) => ({
        then: example(then),
        now: example(now),
      })),
    },
    home: data.home.map(({ key, shows }) => ({ ...example(key), shows })),
    lists: data.lists,
    pair: data.pair,
    names: data.names,
    placeholders: data.placeholders,
  };
}

/** `examplesOf`, kept while the graph in view is the same. */
export function useExamples(graph: GraphDescription | null): Examples {
  return useMemo(() => examplesOf(graph), [graph]);
}

/** A gene's name and its gene ID, which every graph of the organism holds. */
export interface PlainExample {
  identifier: string;
  gene: string;
}

/** The plain name of an organism; null for one without examples. */
export function plainOf(organism: string): PlainExample | null {
  return ORGANISMS[organism]?.plain ?? null;
}

/** The organisms with a plain name and gene ID, whether the server holds them or not. */
export const plainOrganisms = (): string[] => Object.keys(ORGANISMS);

/** The gene the home's picture follows in an organism's graph (null: drawn without one). It is asked of the server, and
 *  its names are those of the answer, so it holds on every graph of the organism that lists the gene. */
export function followedIn(organism: string): FollowedGene | null {
  return ORGANISMS[organism]?.followed ?? null;
}

/** The organism the API's requests ask where no graph is in view: the first of the files' order that the server holds,
 *  else the first it holds. */
export function exampleOrganism(held: readonly string[]): string {
  return (
    Object.keys(ORGANISMS).find((organism) => held.includes(organism)) ?? held[0] ?? Object.keys(ORGANISMS)[0] ?? ""
  );
}

/** An example's request as the Convert page asks it. */
export function parametersOf(example: ExampleRequest): ConvertParameters {
  return {
    ...plainConversion(example.identifier),
    fromRelease: example.from_release,
    toRelease: example.to_release,
    finalDatabase: example.to_database,
  };
}

/** The graphs the examples were checked on, by organism and content. */
export function checkedGraphs(): Pick<GraphDescription, "organism" | "content_digest" | "snapshot_release">[] {
  return Object.entries(ORGANISMS).flatMap(([organism, data]) =>
    data ? [{ organism, content_digest: data.checked_on, snapshot_release: data.last_release }] : [],
  );
}

/** Whether a graph is the one its organism's examples were checked on. */
export function isCheckedGraph(graph: Pick<GraphDescription, "organism" | "content_digest">): boolean {
  const checked = ORGANISMS[graph.organism]?.checked_on;
  return checked !== undefined && checked === graph.content_digest;
}
