// The whole documentation made from its texts: each page's data, the (i)'s texts, the words a place is also found by and
// the facts the end-to-end tests ask a server for. Pure: it is given every text and table and returns what to write, so
// that the tests make the same documentation the build does.
import { DOCS_ORDER } from "../../src/docs/order.ts";
import type { ChangesResponse, VersionResponse } from "../../src/api/types.ts";
import type { Shown } from "../../src/lib/api/cut.ts";
import type { PinnedData } from "../../src/lib/api/pinned.ts";
import { RECORDED, sentBody, urlOf, type ApiRequest } from "../../src/lib/api/request.ts";
import type {
  DocAssembly,
  DocBlock,
  DocInfo,
  DocInline,
  DocList,
  DocName,
  DocNames,
  DocPage,
  DocRequest,
} from "../../src/lib/docs/types.ts";
import { limitWords, wordsOf } from "../../src/lib/docs/words.ts";
import { sharedHeaders, type OpenApiDocument } from "../../src/lib/openapi.ts";
import { type Context, type Fact, namesKey, pairKey, parseText, requestKey } from "./parse.ts";
import {
  type Column,
  type Vocabulary,
  codesTable,
  columnsTable,
  endpointsTable,
  headersTable,
  sentence,
} from "./tables.ts";

/** Everything the documentation is made from. */
export interface Sources {
  /** The texts of src/docs/, by file name. */
  texts: Record<string, string>;
  /** api/openapi.json. */
  openapi: OpenApi;
  /** api/vocabulary.json. */
  vocabulary: Vocabulary;
  /** The columns of the files that the pages save (src/lib/docs/siteFiles.ts). */
  files: Partial<Record<string, Column[]>>;
  /** The example lists of each organism (src/generated/examples.json). */
  lists: DocList[];
  /** src/docs/recorded.json: the recorded answers of the examples; null while they are being recorded. */
  answers: Recorded | null;
}

/** The recorded answers of the examples, by the words of their requests, and what a drawing needs of each graph that gave
 *  them, by its organism. */
export interface Recorded {
  graphs: Record<string, unknown>;
  answers: Record<string, unknown>;
  /** The answers of the names a text draws, by the names. */
  names: Record<string, unknown>;
  /** The dates of the example lists a text draws, by their keys. */
  dates: Record<string, unknown>;
  /** The answers of the names a text draws converted, and of the lists it draws joined, by their words. */
  converted: Record<string, unknown>;
  joined: Record<string, unknown>;
  /** The answers of the API's samples, each cut to what its text shows. */
  shown: Record<string, Shown>;
}

/** The words that name a request of the API and what is shown of its answer: its recorded answer's key. */
export function sampleKey(request: ApiRequest, shows: readonly string[]): string {
  return [`${request.method} ${urlOf("", request)}`, sentBody(request)?.text, shows.join(" ")]
    .filter(Boolean)
    .join(" | ");
}

/** A request of the API a text shows, with what it shows of the answer. */
export interface Sample {
  request: ApiRequest;
  shows: string[];
}

interface Operation {
  operationId: string;
  summary: string;
  tags?: string[];
  parameters?: { name: string }[];
  responses?: Record<string, { content?: Record<string, { example?: unknown; "x-columns"?: Column[] }> }>;
}

/** What is read of the api's OpenAPI document. */
export interface OpenApi {
  components: NonNullable<OpenApiDocument["components"]>;
  paths: Record<string, Record<string, Operation>>;
}

export interface Documentation {
  pages: DocPage[];
  info: Record<string, DocInfo>;
  /** The other words a reader uses for a page or a section, by its address (the search's: scripts/docs/search.ts). */
  also: Record<string, string>;
  facts: Fact[];
  examples: DocRequest[];
  names: DocName[];
  lists: DocList[];
  /** The names it draws converted, and the lists it draws joined. */
  converted: DocNames[];
  joined: [DocNames, DocNames][];
  samples: Sample[];
}

const INFO = "info.md";
const GLOSSARY = "glossary.md";

/** The recorded answer of an endpoint in the OpenAPI document. */
function example(openapi: OpenApi, path: string): unknown {
  return openapi.paths[path]?.["get"]?.responses?.["200"]?.content?.["application/json"]?.example;
}

function columns(openapi: OpenApi, path: string): Column[] {
  const found =
    openapi.paths[path]?.["post"]?.responses?.["200"]?.content?.["text/tab-separated-values"]?.["x-columns"];
  if (!found) throw new Error(`api/openapi.json states no columns of ${path}`);
  return found;
}

/** What repeats an answer, as recorded: the version, and the data of the first organism. */
function pinned(openapi: OpenApi): PinnedData {
  const { idtrack_version: version, graphs } = example(openapi, "/api/v1/version") as VersionResponse;
  const graph = graphs.find((g) => g.organism === RECORDED);
  if (!graph) throw new Error(`/api/v1/version: no recorded graph of ${RECORDED}`);
  return { version, digest: graph.content_digest, release: graph.snapshot_release };
}

/** The recorded table of assemblies: each graph's, the oldest first. */
function assemblies(openapi: OpenApi): DocAssembly[] {
  const answer = example(openapi, "/api/v1/organisms") as {
    organisms: { organism: string; assemblies: { name: string; serves: number[] }[] }[];
  };
  return answer.organisms.flatMap((o) =>
    o.assemblies
      .map((a) => ({
        organism: o.organism,
        assembly: a.name,
        first: Math.min(...a.serves),
        last: Math.max(...a.serves),
      }))
      .sort((a, b) => a.first - b.first),
  );
}

/** The glossary's terms by their names, read before the pages that link to them. */
function glossaryTerms(text: string): Map<string, string> {
  const terms = new Map<string, string>();
  for (const m of text.matchAll(/^- \*\*([^*]+)\*\* \{#([a-z0-9-]+)\}: /gm)) {
    if (m[1] && m[2]) terms.set(m[1].toLowerCase(), m[2]);
  }
  return terms;
}

/** Every place of a page: its sections, headings, rows and terms. */
export function placesOf(page: DocPage): string[] {
  const places: string[] = [];
  const walk = (blocks: DocBlock[]) => {
    for (const block of blocks) {
      if (block.kind === "heading") places.push(block.id);
      else if (block.kind === "table") places.push(...block.rows.flatMap((r) => (r.id === undefined ? [] : [r.id])));
      else if (block.kind === "terms") places.push(...block.items.map((i) => i.id));
      else if (block.kind === "note") walk(block.blocks);
    }
  };
  for (const section of page.sections) {
    places.push(section.id);
    walk(section.blocks);
  }
  return places;
}

/** Every link of a run of text. */
function linksIn(content: readonly DocInline[]): string[] {
  return content.flatMap((piece) => {
    if (typeof piece === "string" || piece.kind === "code" || piece.kind === "limit") return [];
    return piece.kind === "link" ? [piece.to] : linksIn(piece.content);
  });
}

/** The runs of text of a block, in reading order. */
export function runsOf(block: DocBlock): DocInline[][] {
  switch (block.kind) {
    case "text":
      return [block.content];
    case "list":
      return block.items;
    case "heading":
      return [[block.title]];
    case "table":
      return block.rows.flatMap((r) => r.cells);
    case "note":
      return block.blocks.flatMap(runsOf);
    case "answer":
    case "named":
    case "dated":
    case "converted":
    case "joined":
    case "rings":
      return [block.caption];
    case "terms":
      return block.items.map((i) => i.content);
    case "code":
    case "request":
    case "programs":
    case "pinned":
    case "cite":
    case "changes":
    case "assemblies":
      return [];
  }
}

/** The runs of text at the head of a page: its lede and what its drawing says. */
export const headOf = (page: DocPage): DocInline[][] => [page.lede, ...(page.figure ? runsOf(page.figure) : [])];

/** Every address the documentation links to, with where it stands (`answers.md` or the (i)'s key). */
export function linksOf(documentation: Documentation): { from: string; to: string }[] {
  const { pages, info } = documentation;
  const of = (from: string, runs: DocInline[][]) => runs.flatMap((r) => linksIn(r)).map((to) => ({ from, to }));
  return [
    ...pages.flatMap((p) => of(p.path, [...headOf(p), ...p.sections.flatMap((s) => s.blocks.flatMap(runsOf))])),
    ...Object.entries(info).flatMap(([key, i]) => [
      { from: `(i) ${key}`, to: i.to },
      ...of(`(i) ${key}`, i.body.flatMap(runsOf)),
    ]),
  ];
}

/** The (i)'s texts: each section of info.md, its place the key and its last line `More: /docs/page#place`. */
function infoOf(text: string, context: Context): { info: Record<string, DocInfo>; facts: Fact[] } {
  const read = parseText(INFO, text, context);
  const info: Record<string, DocInfo> = {};
  for (const section of read.sections) {
    const last = section.blocks[section.blocks.length - 1];
    const to = last?.kind === "text" ? /^More: (\/docs\S*#[a-z0-9-]+)$/.exec(wordsOf(last.content))?.[1] : undefined;
    if (to === undefined) throw new Error(`${INFO}: '${section.title}' ends with the line 'More: /docs/page#place'`);
    info[section.id] = { title: section.title, body: section.blocks.slice(0, -1), to, more: "" };
  }
  return { info, facts: read.facts };
}

/** Make the documentation. Throws on the first fault: an unknown construct, a directive or a term that is not there, a
 *  link of the documentation to a place that is gone, an (i) without a section. */
export function buildDocs(sources: Sources): Documentation {
  const { texts, openapi, vocabulary, files, answers } = sources;
  const text = (file: string) => {
    const held = texts[file];
    if (held === undefined) throw new Error(`src/docs/${file} is not there`);
    return held;
  };
  const terms = glossaryTerms(text(GLOSSARY));
  const bounds = example(openapi, "/api/v1/limits") as Record<string, unknown>;
  let info: Record<string, DocInfo> = {};
  const examples: DocRequest[] = [];
  const names: DocName[] = [];
  const lists: DocList[] = [];
  const converted: DocNames[] = [];
  const joined: [DocNames, DocNames][] = [];
  const samples: Sample[] = [];
  const directives: Record<string, (argument: string) => DocBlock[] | null> = {
    codes: (argument) => {
      const table = codesTable(vocabulary, argument);
      return table && [table];
    },
    columns: (argument) => {
      const path = { batch: "/api/v1/organisms/{organism}/convert/batch", join: "/api/v1/organisms/{organism}/join" }[
        argument
      ];
      if (path !== undefined)
        return [
          columnsTable(columns(openapi, path), argument, `\`x-columns\` of \`POST ${path}\` in the OpenAPI document`),
        ];
      const file = files[argument];
      return file ? [columnsTable(file, argument, null)] : null;
    },
    endpoints: (argument) => {
      const table = endpointsTable(openapi.paths, argument);
      return table && [table];
    },
    headers: (argument) => (argument ? null : [headersTable(sharedHeaders({ components: openapi.components }))]),
    programs: (argument) => (argument ? null : [{ kind: "programs" }]),
    pinned: (argument) => (argument ? null : [{ kind: "pinned", recorded: pinned(openapi) }]),
    cite: (argument) => (argument ? null : [{ kind: "cite" }]),
    promise: (argument) => {
      if (argument) return null;
      const { promise } = example(openapi, "/api/v1/changes") as ChangesResponse;
      return [{ kind: "list", ordered: false, items: promise.map(sentence) }];
    },
    changes: (argument) =>
      argument ? null : [{ kind: "changes", recorded: example(openapi, "/api/v1/changes") as ChangesResponse }],
    assemblies: (argument) => (argument ? null : [{ kind: "assemblies", recorded: assemblies(openapi) }]),
    info: (argument) => info[argument]?.body ?? null,
  };
  const context = (path: string): Context => ({
    path,
    graph: (organism) => answers?.graphs[organism] ?? null,
    term: (name) => terms.get(name.toLowerCase()) ?? null,
    limit: (name) => {
      const value = bounds[name];
      return typeof value === "number" ? limitWords(name, value) : null;
    },
    answer: (request) => {
      examples.push(request);
      return answers === null ? null : answers.answers[requestKey(request)];
    },
    named: (name) => {
      names.push(name);
      return answers === null ? null : answers.names[name.name];
    },
    list: (key) => sources.lists.find((l) => l.key === key) ?? null,
    dating: (list) => {
      lists.push(list);
      return answers === null ? null : answers.dates[list.key];
    },
    converted: (list) => {
      converted.push(list);
      return answers === null ? null : answers.converted[namesKey(list)];
    },
    joined: (a, b) => {
      joined.push([a, b]);
      return answers === null ? null : answers.joined[pairKey(a, b)];
    },
    endpoint: (method, path) => {
      const found = openapi.paths[path]?.[method.toLowerCase()];
      return found ? { operation: found.operationId, parameters: (found.parameters ?? []).map((p) => p.name) } : null;
    },
    shown: (request, shows) => {
      samples.push({ request, shows });
      // Nothing is shown of an answer that is being recorded.
      return answers === null ? { kind: "json", text: "" } : answers.shown[sampleKey(request, shows)];
    },
    directive: (name, argument) => directives[name]?.(argument) ?? null,
  });
  const read = infoOf(text(INFO), context(""));
  info = read.info;
  const facts = [...read.facts];
  const pages: DocPage[] = [];
  const also: Record<string, string> = {};
  for (const { page, path, title, file } of DOCS_ORDER) {
    const { facts: stated, also: words, ...read } = parseText(file, text(file), context(path));
    facts.push(...stated);
    for (const [place, said] of Object.entries(words)) also[place ? `${path}#${place}` : path] = said;
    pages.push({ page, path, title, ...read });
  }
  const places = new Map(pages.map((p) => [p.path, new Set(placesOf(p))]));
  const sectionTitle = new Map<string, string>(
    pages.flatMap((p) =>
      p.sections.flatMap((s) => [
        [`${p.path}#${s.id}`, s.title] as const,
        ...s.blocks.flatMap((b) => (b.kind === "heading" ? [[`${p.path}#${b.id}`, b.title] as const] : [])),
      ]),
    ),
  );
  for (const [key, entry] of Object.entries(info)) {
    const title = sectionTitle.get(entry.to);
    if (title === undefined) throw new Error(`${INFO}: the (i) '${key}' leads to ${entry.to}, which is no section`);
    entry.more = `Documentation: ${title}`;
  }
  const documentation = { pages, info, also, facts, examples, names, lists, converted, joined, samples };
  for (const { from, to } of linksOf(documentation)) {
    const [path = "", anchor] = to.split("#");
    const held = places.get(path);
    if (held && anchor !== undefined && !held.has(anchor)) throw new Error(`${from}: the link ${to} leads to no place`);
  }
  return documentation;
}
