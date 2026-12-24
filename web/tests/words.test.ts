// The site's words (DESIGN.md, "The documentation"; the glossary, src/docs/glossary.md, defines each): one word for one
// thing, held over the texts the site writes itself. A row the api or IDTrack writes (a code's meaning, a column's
// description) keeps its own words. A file whose texts are set joins `TEXTS`.
import { createElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import examples from "../src/generated/examples.json";
import { AboutPage } from "../src/pages/AboutPage";
import { AccessibilityPage } from "../src/pages/site/AccessibilityPage";
import { LegalPage } from "../src/pages/site/LegalPage";
import { LicencesPage } from "../src/pages/site/LicencesPage";
import { PrivacyPage } from "../src/pages/site/PrivacyPage";
import { OrganismsProvider } from "../src/lib/organisms";
import { metaOf } from "../src/lib/pageMeta";
import { PAGES } from "../src/lib/pages";

/** Words that stood beside another for the same thing: they are out of the pages' own strings too. */
const REPLACED: [RegExp, string][] = [
  [/\bdata (?:hold|have|keep|run|know|do|give)\b/i, "the data holds, has"],
  [/\bIDs elsewhere\b/i, "In other databases"],
  [/\bNCBI(?:'s|’s)? numbers?\b/, "NCBI Gene ID"],
  [/\bloaded here\b/i, "holds"],
  [/\bgone today\b|\b(?:is|are) gone\./i, "retired"],
];
/** What is never written, and what is written instead. */
const NEVER: [RegExp, string][] = [
  [/\b[Ii]ds?\b/, "ID, IDs"],
  [/\bstable (?:gene )?IDs?\b/i, "gene ID"],
  [/\bbridge[sd]?\b/i, "inferred link"],
  [/\binferences?\b/i, "inferred link"],
  [/\bshared IDs?\b/i, "shared identifier"],
  [/\bbatch(?:es)?\b/i, "list"],
  [/\b(?:release|database|organism)s? asked\b/i, "target release, target database"],
  [/\b(?:story|stories|journeys?|lineages?|walk(?:s|ed)?|threads?|showcases?)\b/i, "example, path"],
  [/\btranslations?\b/i, "protein"],
  [/\bcautions?\b/i, "warning, note"],
  [/\battach(?:ed|ments?)\b/i, "entry"],
  [/\brefusals?\b/i, "error"],
  [/\bstrings?\b/i, "text, identifier"],
  [/\bsaturated\b/i, "busy"],
  ...REPLACED,
];
/** The word "graph" is for the page of the data behind the answers, the API and what a citation names. */
const GRAPH: [RegExp, string] = [/\bgraphs?\b/i, "data"];
const GRAPH_PLACES = [
  "graph.md",
  "limits.md",
  "glossary.md",
  "answers.md",
  "info.md",
  "the title of /docs/graph",
  "/docs/graph",
  "api.md",
  "reference.md",
  "AboutPage",
];

const DOCS = join(import.meta.dirname, "..", "src", "docs");

/** A documentation text without what is no prose: code, directives, addresses and the marks of a place, a single word
 *  between quotation marks, which is spoken of (IDTrack's own word for a thing) and not used, and the other words a
 *  reader has for a place, which the search knows because the text does not write them. */
const proseOf = (text: string) =>
  text
    .replaceAll(/^```[\s\S]*?^```$/gm, "")
    .replaceAll(/^ *also: .*$|^- \/\S*: .*$/gm, "")
    .replaceAll(/`[^`\n]*`|\{[^}\n]*\}|\]\([^)\n]*\)|"[a-z]+"|^More: .*$/gm, " ");

/** The labels and sentences of an organism's examples (src/generated/examples.json), a line each. */
const saidOf = (file: unknown): string[] =>
  typeof file === "object" && file !== null
    ? Object.entries(file).flatMap(([key, value]) =>
        ["label", "text", "shows"].includes(key) && typeof value === "string" ? [value] : saidOf(value),
      )
    : [];

const TEXTS: Record<string, string> = {
  ...Object.fromEntries(
    Object.entries(examples.organisms).map(([organism, file]) => [
      `the examples of ${organism}`,
      saidOf(file).join("\n"),
    ]),
  ),
  ...Object.fromEntries(
    readdirSync(DOCS)
      .filter((name) => name.endsWith(".md"))
      .map((name) => [name, proseOf(readFileSync(join(DOCS, name), "utf8"))]),
  ),
  ...Object.fromEntries(
    PAGES.filter(({ lang }) => !lang).flatMap(({ path, title, tab, description }) => [
      [`the title of ${path}`, tab ? `${title}. ${tab}` : title],
      [path, description],
    ]),
  ),
  ...Object.fromEntries(["answer", "none"].map((state) => [state, metaOf(state)?.description ?? ""])),
};

/** The sentences of a page as it is drawn before any code has run, a line a block; code left out,
 *  and what IDTrack's documentation says of a source of the data, which keeps its own words. */
const drawn = (page: ReactElement) =>
  renderToStaticMarkup(createElement(OrganismsProvider, null, page))
    .replaceAll(/<td data-head="What it gives">[\s\S]*?<\/td>/g, " ")
    .replaceAll(/<(?:pre|code)\b[\s\S]*?<\/(?:pre|code)>|<span class="mono[^>]*>[^<]*<\/span>/g, " ")
    .replaceAll(/<\/(?:p|li|h\d|td|th|dt|dd|figcaption|caption|div)>/g, "\n")
    .replaceAll(/<[^>]*>/g, "");

function faults(name: string, text: string): string[] {
  const never = GRAPH_PLACES.includes(name) || name.includes("/docs/api/reference") ? NEVER : [...NEVER, GRAPH];
  return text.split("\n").flatMap((line) =>
    never.flatMap(([word, instead]) => {
      const found = word.exec(line)?.[0];
      return found === undefined ? [] : [`${name}: “${found}” (${instead}): ${line.trim().slice(0, 90)}`];
    }),
  );
}

describe("the site's words", () => {
  it("finds a word that is never written", () => {
    expect(faults("start.md", "A gene id of this graph.")).toHaveLength(2);
    expect(faults("graph.md", "The graph holds every gene ID.")).toEqual([]);
    expect(proseOf("Send `id` to {limit:batch_max} [here](/batch).")).not.toMatch(/\bid\b|batch/);
    expect(proseOf('IDTrack says "bridge", and "a bridge" is no word.').match(/bridge/g)).toHaveLength(1);
  });

  it("are the same in every text of the documentation, every example, every title and every description", () => {
    expect(saidOf(examples.organisms.homo_sapiens).length).toBeGreaterThan(20);
    expect(Object.entries(TEXTS).flatMap(([name, text]) => faults(name, text))).toEqual([]);
  });

  it("are the same in the strings of the pages", () => {
    // The code without its comments, whose words are for who reads it.
    const code = (path: string) =>
      readFileSync(path, "utf8")
        .replaceAll(/\/\*[\s\S]*?\*\//g, "")
        .replaceAll(/(^|\s)\/\/.*$/gm, "$1");
    const source = join(import.meta.dirname, "..", "src");
    const files = ["App.tsx", ...["components", "lib", "pages"].flatMap(filesIn)].filter((f) => /\.tsx?$/.test(f));
    function filesIn(folder: string): string[] {
      return readdirSync(join(source, folder), { recursive: true, encoding: "utf8" }).map((f) => join(folder, f));
    }
    expect(files.length).toBeGreaterThan(200);
    const found = files.flatMap((file) =>
      REPLACED.flatMap(([word, instead]) => {
        const said = word.exec(code(join(source, file)))?.[0];
        return said === undefined ? [] : [`${file}: “${said}” (${instead})`];
      }),
    );
    expect(found).toEqual([]);
  });

  it("are the same on the site's own pages", () => {
    // What a page drawn to text reads of the browser: an address, and storage that holds nothing.
    const storage = { getItem: () => null, setItem: () => undefined, removeItem: () => undefined };
    const listeners = { addEventListener: () => undefined, removeEventListener: () => undefined };
    const location = new URL("http://localhost/");
    vi.stubGlobal("window", { location, localStorage: storage, sessionStorage: storage, ...listeners });
    // A window of no width known, as the build has none: a drawing gives its words and keeps its room.
    const documentElement = { clientWidth: 0 };
    vi.stubGlobal("document", {
      getElementById: () => null,
      visibilityState: "visible",
      documentElement,
      ...listeners,
    });
    const pages = { AboutPage, LegalPage, PrivacyPage, LicencesPage, AccessibilityPage };
    const found = Object.entries(pages).flatMap(([name, page]) => faults(name, drawn(createElement(page))));
    vi.unstubAllGlobals();
    expect(found).toEqual([]);
  });
});
