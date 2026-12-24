// The documentation, made from its texts in src/docs/ (DESIGN.md, "The documentation"; README.md says where a text is
// changed). `npm run docs` reads every text, fills its generated tables from the api's OpenAPI document and vocabulary
// (../api/openapi.json, ../api/vocabulary.json) and from the columns of the files that the pages save, and writes
// src/generated/docs/: one file for each page, info.json (the (i)'s texts),
// search.json (the places the site's search finds, the other pages' too: scripts/docs/search.ts, scripts/docs/site.ts)
// and facts.json (what the texts say a server answers, which e2e/docs.spec.ts asks one), and the pages as Markdown for
// /llms-full.txt (../api/idtrack_web_api/documentation.md); and beside them the API's reference
// (scripts/docs/reference.ts) and the citation the api sends (../api/idtrack_web_api/citation.json). `npm run docs:check` fails when a file is not what the texts give. An unknown construct, a
// dead link or an unknown name in a text fails either, with the file and the line.
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { format, resolveConfig } from "prettier";
import { runnerImport } from "vite";
import { DOCS_ORDER } from "../src/docs/order.ts";
import { markdownOf } from "./docs/markdown.ts";
import { buildDocs, type OpenApi, type Sources } from "./docs/build.ts";
import { referenceOf } from "./docs/reference.ts";
import { alsoOfSite, docsFinds, withAlso } from "./docs/search.ts";
import { siteFinds } from "./docs/site.ts";
import type { Vocabulary } from "./docs/tables.ts";
import { withFrames } from "./frames.ts";
import type { DocList } from "../src/lib/docs/types.ts";

const at = (path: string) => fileURLToPath(new URL(path, import.meta.url));
const TEXTS = at("../src/docs/");
const TARGET = at("../src/generated/docs/");
/** The pages as one Markdown text, which the api sends (from the repository's root). */
const MARKDOWN = "api/idtrack_web_api/documentation.md";
const CITATION = "api/idtrack_web_api/citation.json";

const json = async (path: string): Promise<unknown> => JSON.parse(await readFile(path, "utf8")) as unknown;

interface Examples {
  organisms: Record<string, { lists?: { key: string; identifiers: string[] }[] }>;
}

/** The example lists of every organism. */
const listsOf = ({ organisms }: Examples): DocList[] =>
  Object.entries(organisms).flatMap(([organism, { lists = [] }]) =>
    lists.map(({ key, identifiers }) => ({ organism, key, identifiers })),
  );

/** The columns of the files that the pages save, from the code that writes them, which imports as Vite resolves it. */
async function siteFiles(): Promise<Sources["files"]> {
  const { module } = await runnerImport<{ SITE_FILES: Sources["files"] }>(at("../src/lib/docs/siteFiles.ts"), {
    configFile: false,
    logLevel: "error",
  });
  return module.SITE_FILES;
}

/** Everything the documentation is made from, read from the repository. */
export async function sourcesOfRepository(): Promise<Sources> {
  const files = (await readdir(TEXTS)).filter((f) => f.endsWith(".md"));
  const texts = await Promise.all(files.map(async (f) => [f, await readFile(`${TEXTS}${f}`, "utf8")] as const));
  return {
    texts: Object.fromEntries(texts),
    openapi: (await json(at("../../api/openapi.json"))) as OpenApi,
    vocabulary: (await json(at("../../api/vocabulary.json"))) as Vocabulary,
    files: await siteFiles(),
    lists: listsOf((await json(at("../src/generated/examples.json"))) as Examples),
    answers: (await json(`${TEXTS}recorded.json`)) as Sources["answers"],
  };
}

/** How IDTrack is cited, for the api to send (/llms.txt, a table's first lines): the site's own reference and its BibTeX
 *  entry, with `{version}` where the version that answers stands. */
async function citation(): Promise<{ text: string; bibtex: string }> {
  const { module } = await runnerImport<{
    citationOf: (version: { idtrack_version: string }) => string;
    referenceText: (bibtex: string) => string;
  }>(at("../src/lib/citation.ts"), { configFile: false, logLevel: "error" });
  const bibtex = module.citationOf({ idtrack_version: "{version}" });
  return { text: module.referenceText(bibtex), bibtex };
}

async function main() {
  const sources = await sourcesOfRepository();
  const { pages, info, also, facts, examples, names, lists, samples } = buildDocs(sources);
  const others = alsoOfSite("search.md", await readFile(`${TEXTS}search.md`, "utf8"));
  const search = [...withAlso(await withFrames(siteFinds), others), ...withAlso(docsFinds(pages), also)];
  const { reference, recorded, names: endpoints } = referenceOf(await readFile(at("../../api/openapi.json"), "utf8"));
  // A page's data is named as its text is (start.md, start.json).
  const fileOf = new Map<string, string>(DOCS_ORDER.map((p) => [p.page, p.file.replace(/\.md$/, ".json")]));
  const data: Record<string, unknown> = {
    ...Object.fromEntries(pages.map((p) => [fileOf.get(p.page) ?? "", p])),
    "info.json": info,
    "search.json": search,
    "facts.json": { facts, examples, names, lists, samples },
    "../reference.json": reference,
    "../endpoints.json": endpoints,
    ...Object.fromEntries(Object.entries(recorded).map(([slug, answers]) => [`../recorded/${slug}.json`, answers])),
  };
  const options = { ...(await resolveConfig(`${TARGET}info.json`)), parser: "json" as const };
  const texts = await Promise.all(
    Object.entries(data).map(async ([name, document]) => [
      `web/src/generated/${name.startsWith("../") ? name.slice(3) : `docs/${name}`}`,
      await format(JSON.stringify(document), options),
    ]),
  );
  // The same pages as Markdown, which the api sends to programs.
  const cited = await format(JSON.stringify(await citation()), options);
  const documents = Object.fromEntries([...texts, [MARKDOWN, markdownOf(pages)], [CITATION, cited]]) as Record<
    string,
    string
  >;
  const check = process.argv.includes("--check");
  let stale = 0;
  await mkdir(TARGET, { recursive: true });
  await mkdir(`${TARGET}../recorded/`, { recursive: true });
  for (const [name, text] of Object.entries(documents)) {
    const file = at(`../../${name}`);
    const current = await readFile(file, "utf8").catch(() => null);
    if (current === text) continue;
    if (check) {
      stale += 1;
      console.error(`${name} is not what web/src/docs/ and the site's pages give: run \`npm run docs\`.`);
    } else {
      await writeFile(file, text);
      console.log(`wrote ${name}`);
    }
  }
  if (stale) process.exit(1);
  console.log(
    `The documentation is what src/docs/ gives: ${pages.length} pages, ${Object.keys(info).length} (i)s, ${search.length} places to find.`,
  );
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
