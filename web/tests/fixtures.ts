// The recorded answers of the real api (pig and human graphs; a few curated answers of the mouse graph, read by name):
// tests/fixtures/<organism>/index.json lists each request, its status and the file that holds the body exactly as the
// api sent it.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type {
  ConversionResult,
  GraphDescription,
  ReleasesResponse,
  ShowcaseResponse,
  VocabularyResponse,
} from "../src/api/types";

export interface Recorded {
  organism: string;
  name: string;
  method: string;
  path: string;
  query: Record<string, string | number | boolean>;
  status: number;
  file: string;
  /** For a conversion chosen from the scan, every feature its answer shows (`scan_features.py`'s `features_of`). */
  features?: string[];
  raw: string;
}

const ROOT = join(import.meta.dirname, "fixtures");
export const ORGANISMS = ["sus_scrofa", "homo_sapiens"];

export function recorded(organism: string): Recorded[] {
  const index = JSON.parse(readFileSync(join(ROOT, organism, "index.json"), "utf8")) as Omit<
    Recorded,
    "organism" | "raw"
  >[];
  return index.map((entry) => ({ ...entry, organism, raw: readFileSync(join(ROOT, organism, entry.file), "utf8") }));
}

/** Every successful single conversion of both graphs, with its raw text. */
export function conversions(): { entry: Recorded; result: ConversionResult }[] {
  return ORGANISMS.flatMap((organism) =>
    recorded(organism)
      .filter((e) => e.path.endsWith("/convert") && e.status === 200)
      .map((entry) => ({ entry, result: JSON.parse(entry.raw) as ConversionResult })),
  );
}

export function description(organism: string): GraphDescription {
  const entry = recorded(organism).find((e) => e.name === "organism");
  if (!entry) throw new Error(`no description of ${organism}`);
  return JSON.parse(entry.raw) as GraphDescription;
}

export function fixture(organism: string, name: string): Recorded {
  const entry = recorded(organism).find((e) => e.name === name);
  if (!entry) throw new Error(`no fixture ${organism}/${name}`);
  return entry;
}

/**
 * The recorded conversion whose answer shows every feature given (the names of `index.json`'s `features`, e.g.
 * `status:tie` or `step_reason:split`), from the graphs given in their order: for a test that needs a kind of answer
 * rather than one named request. Fails with the features' names when no recorded conversion shows them all.
 */
export function showing(features: string | readonly string[], organisms: readonly string[] = ORGANISMS): Recorded {
  const wanted = typeof features === "string" ? [features] : features;
  for (const organism of organisms) {
    const entry = recorded(organism).find((e) => e.status === 200 && wanted.every((f) => e.features?.includes(f)));
    if (entry) return entry;
  }
  throw new Error(`no recorded conversion of ${organisms.join(", ")} shows ${wanted.join(" and ")}`);
}

/** The api's vocabulary as recorded (it is the same for every graph: idtrack's tables and the api's error codes). */
export function vocabularyResponse(): VocabularyResponse {
  return JSON.parse(fixture("sus_scrofa", "vocabulary").raw) as VocabularyResponse;
}

/** The months of Ensembl's releases as the api sent them (`GET /releases`: IDTrack's table, the same for every graph). */
export function releasesResponse(): ReleasesResponse {
  return JSON.parse(fixture("sus_scrofa", "releases").raw) as ReleasesResponse;
}

/** The human graph's showcase as the api sent it (`GET .../showcase`), and each of its answers by its place. */
export function showcaseResponse(): ShowcaseResponse {
  return showcaseOf("homo_sapiens");
}

/** The graphs whose showcase is recorded: every graph the server holds. */
export const SHOWCASE_ORGANISMS = [
  "homo_sapiens",
  "sus_scrofa",
  "mus_musculus",
  "macaca_mulatta",
  "macaca_fascicularis",
];

/** A graph's showcase as the api sent it. */
export function showcaseOf(organism: string): ShowcaseResponse {
  return JSON.parse(fixture(organism, "showcase").raw) as ShowcaseResponse;
}

/** A graph's showcase's answers (its cases, then its journeys) as the api sent them inside the showcase, each as a
 *  recorded conversion of its query: real answers of a kind the conversions chosen for the fixtures may not show. */
export function showcaseConversions(organism: string): { entry: Recorded; result: ConversionResult }[] {
  const body = showcaseOf(organism);
  return [...body.cases, ...body.journeys].flatMap(({ query, result }) =>
    result
      ? [
          {
            entry: {
              organism,
              name: `showcase ${query.identifier}`,
              method: "GET",
              path: `/organisms/${organism}/convert`,
              query: query.to_database ? { to_database: query.to_database } : {},
              status: 200,
              file: "showcase.json",
              raw: JSON.stringify(result),
            },
            result,
          },
        ]
      : [],
  );
}

export function showcaseAnswers(): { name: string; result: ConversionResult }[] {
  const body = showcaseResponse();
  return [
    ...body.journeys.map((j, i) => ({ name: `homo_sapiens/showcase journey ${i + 1}`, result: j.result })),
    ...body.cases.map((c, i) => ({ name: `homo_sapiens/showcase case ${i + 1} (${c.kind})`, result: c.result })),
  ].filter((a): a is { name: string; result: ConversionResult } => a.result !== null);
}
