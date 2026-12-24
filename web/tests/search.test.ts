// @vitest-environment jsdom
// The site's one search (lib/search.ts, components/v2/commands.ts, over the places scripts/docs.ts finds): a reader's
// questions and the words a reader types for them lead to the place that answers, every page of the sitemap is offered,
// and what is typed as a gene is converted.
import { describe, expect, it, vi } from "vitest";
import { alsoOfSite, withAlso } from "../scripts/docs/search";
import { sectionsOf } from "../scripts/docs/site";
import { answer, commandsOf, openCommands, type Setting } from "../src/components/v2/commands";
import { DOCS_ORDER } from "../src/docs/order";
import places from "../src/generated/docs/search.json";
import type { Find } from "../src/lib/docs/types";
import { PAGE_PATHS } from "../src/lib/routes";
import { idShaped, known, namedIn, search, sentenceOf } from "../src/lib/search";
import { calledAlone, NAV_PAGES } from "../src/lib/pages";
import { description } from "./fixtures";

const finds = places as Find[];
const HUMAN = description("homo_sapiens");
const SETTING: Setting = {
  organisms: [HUMAN, { organism: "mus_musculus", aliases: ["mouse"] }],
  current: HUMAN,
  choose: vi.fn(),
  examples: [],
  recent: [],
  dates: new Map([
    [84, { release: 84, year: 2016, month: 3, sources: [] }],
    [85, { release: 85, year: 2016, month: 7, sources: [] }],
  ]),
};
const index = commandsOf(SETTING, finds);
const ask = (typed: string) => answer(typed, SETTING, index, true);
/** Where the first entries lead (their names, for what is done in place). */
const first = (typed: string, n = 3) =>
  ask(typed)
    .commands.slice(0, n)
    .map((c) => c.to?.replace(/\?.*$/, "") ?? c.id);

/** A reader's questions, the words a reader types first for each, and the places that answer it. */
const QUESTIONS: [question: string, words: [string, string], answers: string[]][] = [
  ["My ID is retired: what replaced it?", ["retired", "replaced id"], ["/docs/answers#reading", "/docs/graph#events"]],
  ["What does “No gene” mean?", ["no gene", "unresolved"], ["/docs/answers#status"]],
  [
    "Why several genes, and which one?",
    ["multiple genes", "ambiguous"],
    ["/docs/answers#status", "/docs/glossary#tie", "/docs/answers#evidence"],
  ],
  ["Which release is my list from?", ["which release", "date"], ["/docs/lists#dating"]],
  ["Do I strip the version?", ["strip version", "without version"], ["/docs/answers#identifier"]],
  ["How do I get HGNC symbols?", ["hgnc symbol", "gene symbol"], ["/docs/answers#to-release", "/docs/api#databases"]],
  ["Excel changed my genes", ["excel", "excel date"], ["/docs/lists#forms", "/docs/lists#paste"]],
  ["How many can I paste?", ["how many", "maximum"], ["/docs/limits#server", "/docs/api#limits", "/docs/lists#paste"]],
  ["Which files can I open?", ["upload", "csv"], ["/docs/lists#paste"]],
  ["Can I use it from Python or R?", ["python", "r"], ["/docs/api", "/docs#python"]],
  [
    "Rate limits, 429?",
    ["429", "rate limit"],
    ["/docs/api#errors", "/docs/api#limits", "/docs/api/reference#allowances"],
  ],
  ["Is my list stored?", ["privacy", "stored"], ["/privacy", "/privacy#api", "/privacy#browser"]],
  ["Is there mouse?", ["mouse", "organisms"], ["/docs#organisms", "/organisms/mus_musculus", "/organisms"]],
  ["What is the newest release here?", ["latest release", "newest"], ["/docs#organisms", "/about#holds"]],
  ["Does it know hg19?", ["hg19", "GRCh37"], ["/docs/graph#assemblies"]],
  ["How do I cite it?", ["cite", "paper"], ["/about#cite"]],
  ["How do I join two lists?", ["join", "two lists"], ["/join"]],
  ["What is a synonym?", ["alias", "synonym"], ["/docs/glossary#synonym"]],
  ["Do I see one answer or all candidates?", ["best", "all candidates"], ["/docs/answers#candidates"]],
  ["Does it take transcripts and proteins?", ["transcripts", "ENST"], ["/docs/answers#identifier"]],
  ["Can it convert mouse to human?", ["ortholog", "species"], ["/docs#organisms"]],
  ["Is there a permalink to an answer?", ["permalink", "reproducible"], ["/docs/answers#links", "/docs/api#reproduce"]],
  ["How do I save a drawing as SVG or PNG?", ["svg", "png"], ["/docs/answers#path"]],
  ["What is the column certainty of my file?", ["column", "certainty"], ["/docs/lists#table"]],
];

describe("a reader's question", () => {
  it.each(QUESTIONS)("%s", (question, words, answers) => {
    const offered = (typed: string) => first(typed).some((to) => answers.includes(to));
    expect(words.some(offered), `${words.join(" or ")}: ${words.map((w) => first(w).join(", ")).join("; ")}`).toBe(
      true,
    );
    expect(offered(question), `${question}: ${first(question).join(", ")}`).toBe(true);
  });

  it("is found by the first word alone in most cases", () => {
    const by = QUESTIONS.filter(([, [word], answers]) => first(word).some((to) => answers.includes(to)));
    expect(by.length).toBeGreaterThanOrEqual(QUESTIONS.length - 2);
  });

  it.each([
    ["overlap", "/join"],
    ["intersect", "/join"],
    ["merge", "/join"],
    ["pip install", "/docs#python"],
    ["command line", "/docs#python"],
    ["offline", "/docs#python"],
    ["h5ad", "/docs#python"],
    ["scanpy", "/docs#python"],
    ["geneformer", "/docs#python"],
    ["lift over", "/docs/graph#assemblies"],
    ["svg", "/docs/answers#path"],
    ["save", "/docs/answers#path"],
    ["keyboard", "/accessibility"],
    ["change log", "/docs/limits#data"],
    ["a list of all genes", "/docs/lists#crosswalks"],
    ["report a problem", "/about#use"],
    ["licence", "/licences"],
    ["cookies", "/privacy#statistics"],
    ["impressum", "/legal/de"],
  ])("by another word: %s", (typed, to) => {
    expect(first(typed)).toContain(to);
  });
});

describe("a page of the navigation", () => {
  it.each(NAV_PAGES.map(({ name, path }) => [name, path]))("is first by its name: %s", (name, path) => {
    expect(first(name, 1)).toEqual([path]);
  });
});

describe("an organism's page", () => {
  it.each(["organism", "an organism", "human", "Homo sapiens", "homo_sapiens"])("is first by: %s", (typed) => {
    expect(first(typed, 1)).toEqual(["/organisms/homo_sapiens"]);
  });

  it.each(["mouse", "Mus musculus"])("of another is among the first by its name: %s", (typed) => {
    expect(first(typed, 2)).toContain("/organisms/mus_musculus");
  });
});

describe("the places", () => {
  it("offers every address of the sitemap, by its name and once", () => {
    const offered = index.flatMap(({ entry }) => (entry.to && entry.id.startsWith("/") ? [entry.id] : []));
    expect(PAGE_PATHS.filter((path) => !offered.includes(path))).toEqual([]);
    expect(new Set(offered).size).toBe(offered.length);
    for (const { entry } of index)
      if (PAGE_PATHS.includes(entry.id)) expect(first(entry.name, 4), entry.name).toContain(entry.id);
  });

  it("holds the sections of the pages about the site, with the words they say", () => {
    const of = (page: string) => finds.filter((f) => f.kind === "section" && f.to.startsWith(`${page}#`));
    for (const page of ["/about", "/legal", "/privacy", "/licences", "/accessibility"])
      expect(of(page).length, page).toBeGreaterThan(4);
    const server = finds.find((f) => f.to === "/privacy#server");
    expect(server?.text).toMatch(/seven days/);
    for (const { text } of finds) expect(text).not.toMatch(/^§|<!--|↗/);
  });

  it("reads a drawn page's sections without its marks, its buttons, its code and what waits for the server", () => {
    const html = `<h1>A page</h1><section class="docs-section" aria-labelledby="one"><div><h2 id="one">One &amp; two</h2><a
      class="docs-mark" href="#one">§</a></div><p aria-busy="true">Soon.</p><p>It<!-- --> says <a href="/x">this</a><span
      role="img">↗</span>.</p><section class="inner"><p>And that.</p></section><pre>code</pre><button>Copy</button><br/></section>`;
    expect(sectionsOf(html)).toEqual([{ id: "one", title: "One & two", text: "It says this.\nAnd that." }]);
  });

  it("gives no place the words of what the site does not state", () => {
    for (const { to, also = "" } of finds) expect(also, to).not.toMatch(/accura|benchmark|performance|validation/i);
  });

  it("refuses other words for a place that is not there, or written as no such line", () => {
    expect(alsoOfSite("search.md", "A text.\n\n- /about#cite: cite, DOI\n")).toEqual({ "/about#cite": "cite, DOI" });
    expect(() => alsoOfSite("search.md", "- /about: a, a\n")).toThrow(/search\.md:1/);
    expect(() => withAlso(finds, { "/nowhere": "x" })).toThrow("/nowhere");
  });
});

describe("the order", () => {
  it("puts sections and the glossary before a code, unless the code is what is typed", () => {
    expect(first("tie", 1)).toEqual(["/docs/glossary#tie"]);
    expect(first("id_kept_content_moved", 1)).toEqual(["/docs/codes#note-id-kept-content-moved"]);
    expect(first("read_as", 1)).toEqual(["/docs/codes#batch-column-read-as"]);
    // And the page that does a thing before the section that tells of it.
    expect(first("join two lists", 1)).toEqual(["/join"]);
  });

  it("finds the starts of words and their plurals, never a piece inside one", () => {
    const entries = known([
      { name: "API", kind: "page" },
      { name: "Homo sapiens", kind: "organism" },
      { name: "Assemblies", kind: "section", text: "One assembly of two releases." },
    ]);
    const names = (typed: string) => search(entries, typed).map((f) => f.entry.name);
    expect(names("api")).toEqual(["API"]);
    expect(names("sapi")).toEqual(["Homo sapiens"]);
    expect(names("assembly")).toEqual(["Assemblies"]);
    expect(names("release")).toEqual(["Assemblies"]);
  });

  it("answers with what holds most of the words where nothing holds all, and with nothing where little is held", () => {
    expect(first("how do I install scanpy with the quarkle")).toContain("/docs#python");
    const { commands, count } = ask("wombat quarkles");
    expect(count).toBe(0);
    // The pages of the documentation, in their order, under the words that nothing was found.
    expect(commands.map((c) => c.id)).toEqual(DOCS_ORDER.map((page) => page.path));
    expect(new Set(commands.map((c) => c.group))).toEqual(new Set(["Nothing found for “wombat quarkles”."]));
    // Before the places have come, nothing is said of them.
    expect(answer("wombat quarkles", SETTING, commandsOf(SETTING, null), false).commands).toEqual([]);
  });

  it("shows the sentence that answers, cut around what is typed at words", () => {
    const at = ask("froze GRCh37").commands.find((c) => c.to === "/docs/lists#undated");
    expect(at?.sentence).toMatch(/^Ensembl froze the genes of GRCh37 at release 75/);
    const text = `${"one two three four five six seven ".repeat(12)}needle ${"eight nine ten ".repeat(20)}end.`;
    const sentence = sentenceOf(text, "needle");
    expect(sentence).toMatch(/^…(?:one|two|three|four|five|six|seven) .*\bneedle\b.*…$/);
    expect(sentence.length).toBeLessThanOrEqual(145);
  });

  it("offers a page in an organism that is named beside other words", () => {
    expect(ask("names mouse").commands[0]).toMatchObject({ id: "/names@mus_musculus", detail: "in Mus musculus" });
    const organisms = [
      { organism: "homo_sapiens", aliases: ["human"] },
      { organism: "macaca_mulatta" },
      { organism: "macaca_fascicularis" },
    ];
    const named = (typed: string) => namedIn(typed, organisms).map((o) => o.organism);
    expect(named("Names Homo sapiens")).toEqual(["homo_sapiens"]);
    // A word two organisms share names both; a word's start names none, nor does a name alone or among small words.
    expect(named("lists macaque")).toEqual(["macaca_mulatta", "macaca_fascicularis"]);
    for (const typed of ["names hum", "human", "cynomolgus macaque", "is there human"])
      expect(named(typed)).toEqual([]);
  });
});

describe("before anything is typed", () => {
  it("stands the pages of the navigation, and the last conversions, no more than the list shows at once", () => {
    // The three ways of Convert, then the three of Explore, the organism's own page among them.
    const names = openCommands(SETTING, vi.fn()).map((c) => c.name);
    expect(names.slice(3, 6)).toEqual(["Look up a gene or a name", "An organism, Homo sapiens", "How gene IDs change"]);
    expect(names.filter((name) => name !== "An organism, Homo sapiens")).toEqual(NAV_PAGES.map(calledAlone));
    const recent = ["A", "B", "C", "D", "E"].map((identifier) => ({
      organism: "homo_sapiens",
      identifier,
      from: null,
      to: "116",
      db: null,
    }));
    const open = openCommands({ ...SETTING, recent }, vi.fn());
    expect(open.slice(0, 4).map((c) => c.name)).toEqual(["A", "B", "C", "Clear recent"]);
    expect(open.length).toBeLessThanOrEqual(13);
  });

  it("holds no example of code, and of the API's a line an endpoint and one a language", () => {
    const examples = index.filter(({ entry }) => entry.name.startsWith("The API’s examples in"));
    expect(examples).toHaveLength(4);
    expect(index.filter(({ entry }) => entry.kind === "endpoint")).toHaveLength(
      PAGE_PATHS.filter((path) => path.startsWith("/docs/api/reference/")).length,
    );
  });
});

describe("what is typed as a gene", () => {
  const genes = (typed: string) => ask(typed).commands.filter((c) => c.group === "As a gene");

  it("is one word, or a name an example or a conversion opened before has; never a question", () => {
    expect(genes("insulin").map((c) => c.name)).toEqual(["Convert insulin", "The genes named insulin"]);
    expect(genes("how accurate is it")).toEqual([]);
    const recent = [{ organism: "homo_sapiens", identifier: "HLA class I", from: null, to: "116", db: null }];
    const asked = answer("hla class i", { ...SETTING, recent }, index, true);
    expect(asked.commands[0]?.name).toBe("Convert hla class i");
  });

  it("comes first where it is shaped like an identifier or nothing else answers, after a place named exactly so", () => {
    expect(ask("TP53").commands[0]?.name).toBe("Convert TP53");
    expect(ask("insulin").commands[0]?.name).toBe("Convert insulin");
    expect(ask("synonym").commands[0]?.to).toBe("/docs/glossary#synonym");
    expect(first("hg19")).toContain("/docs/graph#assemblies");
    expect(idShaped("ENSG00000141510")).toBe(true);
    expect(idShaped("INS")).toBe(true);
    expect(idShaped("pig")).toBe(false);
    expect(idShaped("Homo sapiens")).toBe(false);
  });

  it("leads an ID of another organism there, and a gene ID to its page", () => {
    expect(genes("ENSG00000141510").map((c) => c.to?.replace(/\?.*$/, ""))).toEqual([
      "/convert",
      "/organisms/homo_sapiens/genes/ENSG00000141510",
      "/names",
    ]);
    expect(genes("ENSMUSG00000059552")[0]?.detail).toBe("in Mus musculus, whose Ensembl IDs it is shaped like");
  });

  it("gives a year or a release its months, each a way to Convert", () => {
    expect(
      ask("2016")
        .commands.slice(0, 2)
        .map((c) => c.name),
    ).toEqual(["Release 84, March 2016", "Release 85, July 2016"]);
    expect(ask("when was release 84").commands[0]).toMatchObject({ name: "Release 84, March 2016" });
  });
});
