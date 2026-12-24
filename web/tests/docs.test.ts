// The documentation (scripts/docs.ts, src/docs/): what its texts may hold, what fails, and that every link, code,
// term and (i) of the real texts leads somewhere.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { buildDocs, linksOf, placesOf, runsOf, type Sources } from "../scripts/docs/build";
import { type Context, parseText } from "../scripts/docs/parse";
import { sourcesOfRepository } from "../scripts/docs";
import { DOCS_ORDER } from "../src/docs/order";
import { codeHref, familyHref, isFamily } from "../src/lib/docs/codes";
import { columnsOf } from "../src/lib/docs/table";
import { SHOWN } from "../src/lib/answer/shown";
import { limitWords, wordsOf } from "../src/lib/docs/words";
import { DATED_FROM } from "../src/lib/list/date";
import { LIST_MAX } from "../src/lib/list/file";
import { KEPT_MOST } from "../src/lib/list/keep";
import { OLDEST_BROWSERS } from "../src/lib/browsers";
import { infoText, type InfoKey } from "../src/lib/docs/info";
import { prose, spoken } from "../src/lib/prose";
import type { DocBlock } from "../src/lib/docs/types";
import { groupedInteger } from "../src/lib/numbers";
import { inPieces, typeset } from "../src/lib/typeset";
import infoJson from "../src/generated/docs/info.json";

const context: Context = {
  path: "/docs",
  graph: (organism) => ({ organism, content_digest: "d1" }),
  term: (name) => (name === "tie" ? "tie" : null),
  limit: (name) => (name === "batch_max" ? "1,000" : null),
  answer: (request) => (request.identifier === "GNB2L1" ? { status: "converted" } : undefined),
  named: ({ name }) => (name === "NAA38" ? { matches: [] } : undefined),
  list: (key) => (key === "names" || key === "ids" ? { organism: "homo_sapiens", key, identifiers: ["A", "B"] } : null),
  dating: ({ key }) => (key === "names" ? { read_at: "76-90" } : undefined),
  converted: (list) => (list.from_release === 75 ? { results: [] } : undefined),
  joined: (a, b) => (a.from_release < b.from_release ? { join: {} } : undefined),
  endpoint: (method, path) =>
    method === "GET" && path === "/api/v1/organisms/{organism}/convert"
      ? { operation: "convert", parameters: ["organism", "identifier", "to_database"] }
      : method === "POST" && path === "/api/v1/organisms/{organism}/convert/batch"
        ? { operation: "convert_batch", parameters: ["organism", "to_database"] }
        : null,
  shown: () => ({ kind: "json", text: "{}" }),
  directive: (name, argument) =>
    name === "codes" && argument === "statuses"
      ? [{ kind: "table", codes: "`statuses`", head: ["Code"], rows: [{ id: "status-tie", cells: [["tie"]] }] }]
      : null,
};
const read = (body: string) => parseText("page.md", `A lede.\n\n## One {#one}\n\n${body}\n`, context);
const block = (body: string) => read(body).sections[0]?.blocks ?? [];

describe("the reader of the texts", () => {
  it("reads a page: its lede, its sections with their places, and each kind of block", () => {
    const page = parseText(
      "page.md",
      [
        "What the page is about.",
        "",
        "## First {#first}",
        "",
        "Words with `code`, **weight**, *stress*, [a link](/convert) and {limit:batch_max}.",
        "",
        "- one",
        "- two",
        "",
        "### Part {#part}",
        "",
        "> **For a program.** Read `status`.",
        "",
        "| Status | Means |",
        "| --- | --- |",
        "| Tie {#row} | several |",
        "",
        "{codes:statuses}",
        "",
        "## Second {#second}",
        "",
        "- **Tie** {#tie}: several genes.",
      ].join("\n"),
      context,
    );
    expect(page.lede).toEqual(["What the page is about."]);
    expect(page.sections.map((s) => [s.id, s.title])).toEqual([
      ["first", "First"],
      ["second", "Second"],
    ]);
    expect(page.sections[0]?.blocks.map((b) => b.kind)).toEqual(["text", "list", "heading", "note", "table", "table"]);
    expect(page.sections[0]?.blocks[0]).toEqual({
      kind: "text",
      content: [
        "Words with ",
        { kind: "code", text: "code" },
        ", ",
        { kind: "strong", content: ["weight"] },
        ", ",
        { kind: "em", content: ["stress"] },
        ", ",
        { kind: "link", to: "/convert", content: ["a link"] },
        " and ",
        { kind: "limit", name: "batch_max", recorded: "1,000" },
        ".",
      ],
    });
    expect(page.sections[0]?.blocks[4]).toMatchObject({ rows: [{ id: "row", cells: [["Tie"], ["several"]] }] });
    expect(page.sections[1]?.blocks).toEqual([
      { kind: "terms", items: [{ id: "tie", term: "Tie", content: ["Several genes."] }] },
    ]);
  });

  it("joins fences of one piece of code in several languages, and keeps the next piece apart", () => {
    const [first, second] = block("```bash\ncurl a\n```\n\n```python\na()\n```\n\n```bash\ncurl b\n```");
    expect(first).toMatchObject({ kind: "code", samples: [{ label: "curl" }, { label: "Python", text: "a()" }] });
    expect(second).toMatchObject({ kind: "code", samples: [{ text: "curl b" }] });
  });

  it("reads an example with its recorded answer, and the facts apart from the page", () => {
    const page = read(
      "```example\nGNB2L1 from 84 to 116 as RefSeq_mRNA\nIts *new* name.\n```\n\n```facts\nMEG8 from 74-75: converted ENSG00000258399, contested, id_kept\nlist A B written 2012: 49-69 undated\n1-Mar: not_found\n```",
    );
    expect(page.sections[0]?.blocks).toEqual([
      {
        kind: "answer",
        request: {
          organism: "homo_sapiens",
          identifier: "GNB2L1",
          from_release: "84",
          to_release: "116",
          to_database: "RefSeq_mRNA",
        },
        caption: ["Its ", { kind: "em", content: ["new"] }, " name."],
        graph: { organism: "homo_sapiens", content_digest: "d1" },
        recorded: { status: "converted" },
      },
    ]);
    expect(page.facts).toEqual([
      {
        kind: "conversion",
        request: { organism: "homo_sapiens", identifier: "MEG8", from_release: "74-75" },
        status: "converted",
        genes: ["ENSG00000258399"],
        codes: ["contested", "id_kept"],
      },
      { kind: "date", identifiers: ["A", "B"], written: "2012", first: 49, last: 69, dated: false },
      {
        kind: "conversion",
        request: { organism: "homo_sapiens", identifier: "1-Mar" },
        status: "not_found",
        genes: [],
        codes: [],
      },
    ]);
  });

  it("reads a name with its recorded answer, in a section and under the lede", () => {
    const named = {
      kind: "named",
      name: { organism: "homo_sapiens", name: "NAA38" },
      caption: ["It ", { kind: "em", content: ["passed"] }, "."],
      graph: { organism: "homo_sapiens", content_digest: "d1" },
      recorded: { matches: [] },
    };
    const fence = "```named\nNAA38\nIt *passed*.\n```";
    expect(block(fence)).toEqual([named]);
    const page = parseText("page.md", `A lede.\n\n${fence}\n\n## One {#one}\n\nWords.\n`, context);
    expect(page.figure).toEqual(named);
    expect(page.sections.map((s) => s.blocks.length)).toEqual([1]);
    expect(read("Words.")).not.toHaveProperty("figure");
  });

  it("reads an example list with its recorded date", () => {
    expect(block("```dated\nnames\nIts *date*.\n```")).toEqual([
      {
        kind: "dated",
        list: { organism: "homo_sapiens", key: "names", identifiers: ["A", "B"] },
        caption: ["Its ", { kind: "em", content: ["date"] }, "."],
        graph: { organism: "homo_sapiens", content_digest: "d1" },
        recorded: { read_at: "76-90" },
      },
    ]);
  });

  it("reads names converted and two lists joined, each with its release and its recorded answer", () => {
    const names = (identifiers: string[], from_release: number) => ({
      organism: "homo_sapiens",
      identifiers,
      from_release,
    });
    const graph = { organism: "homo_sapiens", content_digest: "d1" };
    expect(block("```converted\nA B from 75\nTwo rows.\n```")).toEqual([
      { kind: "converted", list: names(["A", "B"], 75), caption: ["Two rows."], graph, recorded: { results: [] } },
    ]);
    expect(block("```joined\nA from 75\nB from 98\nOne gene.\n```")).toEqual([
      {
        kind: "joined",
        a: names(["A"], 75),
        b: names(["B"], 98),
        caption: ["One gene."],
        graph,
        recorded: { join: {} },
      },
    ]);
    expect(() => block("```converted\nA B\nTwo rows.\n```")).toThrow("from <release>");
    expect(() => block("```converted\nA from 76\nOne row.\n```")).toThrow("no answer is recorded");
    expect(() => block("```joined\nA from 98\nB from 75\nOne gene.\n```")).toThrow("no join is recorded");
  });

  it("reads the rings of an organism with what they show, and fails without a line for each", () => {
    expect(block("```rings\nhomo_sapiens\nThe human *data*.\n```")).toEqual([
      { kind: "rings", organism: "homo_sapiens", caption: ["The human ", { kind: "em", content: ["data"] }, "."] },
    ]);
    expect(() => block("```rings\nhomo_sapiens\n```")).toThrow("a caption, a line each");
  });

  it("links a term of the glossary, with other words where the text needs them, in a table too", () => {
    expect(block("A [[tie]].")[0]).toMatchObject({
      content: ["A ", { kind: "link", to: "/docs/glossary#tie", content: ["tie"], term: true }, "."],
    });
    expect(block("| A | B |\n| --- | --- |\n| [[tie|Ties]] | b \\| c |")[0]).toMatchObject({
      rows: [{ cells: [[{ content: ["Ties"] }], ["b | c"]] }],
    });
    expect(block("| A |\n| --- |\n| `b\\|c` |")[0]).toMatchObject({
      rows: [{ cells: [[{ kind: "code", text: "b|c" }]] }],
    });
  });

  it("keeps the other words of the page, of a section, of its parts and of a term apart from what is drawn", () => {
    const text = [
      "A lede.\nalso: help, how to",
      "## One {#one}\nalso: hg19, genome build",
      "### Part {#part}\nalso: more",
      "- **Tie** {#tie}: several.\n  also: ambiguous\n- **Path** {#path}: a way.",
    ].join("\n\n");
    const { also, ...page } = parseText("page.md", text, context);
    expect(also).toEqual({ "": "help, how to", one: "hg19, genome build", part: "more", tie: "ambiguous" });
    expect(JSON.stringify(page)).not.toMatch(/hg19|how to|ambiguous|also/);
    expect(page.sections[0]?.blocks).toHaveLength(2);
  });

  it("writes out a link to a place of its own page", () => {
    expect(block("See [the codes](#codes).")[0]).toMatchObject({ content: ["See ", { to: "/docs#codes" }, "."] });
  });

  it.each([
    ["a hard-wrapped paragraph", "One line\nand its next.", "page.md:6: a paragraph is one line"],
    ["other words away from a heading", "Text.\n\nalso: hg19", "stands right under a heading"],
    ["other words that are no phrases", "### Part {#part}\nalso: hg19,hg38,", "phrases between commas"],
    ["other words given twice", "### Part {#part}\nalso: hg19, hg19", "each once"],
    ["a third level of heading", "#### Deep {#deep}", "not a construct of these texts"],
    ["a heading without its place", "### Part", "a heading is"],
    ["a mark in a heading", "### What `tie` is {#tie}", "a heading is plain words"],
    ["a place named twice", "### Part {#one}", "the place #one is named twice"],
    ["HTML", "<div>", "not a construct"],
    ["a picture", "![alt](/a.png)", "not a construct"],
    ["a mark left open", "A `code.", "a mark that is not closed or not known"],
    ["an unknown directive", "{codes:nothing}", "page.md:5: no directive {codes:nothing}"],
    ["an unknown bound", "At most {limit:nothing}.", "no bound 'nothing'"],
    ["an unknown term", "A [[toe]].", "the glossary has no 'toe'"],
    ["a term linked twice", "A [[tie]] and a [[tie]].", "is a link once a page"],
    ["a link to no address", "[here](convert)", "a link leads to"],
    ["an unknown fence", "```ruby\nputs\n```", "a fence of"],
    ["a fence left open", "```bash\ncurl", "a fence left open"],
    ["a row of another width", "| A | B |\n| --- | --- |\n| a |", "a row of 2 cells"],
    ["a name drawn without its caption", "```named\nNAA38\n```", "the name and its caption"],
    ["a name drawn without its answer", "```named\nTP53\nA caption.\n```", "no answer is recorded of 'TP53'"],
    ["a dated list without its caption", "```dated\nnames\n```", "its key and its caption"],
    ["a dated list the site has not", "```dated\nnone\nA caption.\n```", "no example list 'none'"],
    ["a dated list without its date", "```dated\nids\nA caption.\n```", "no date is recorded"],
    ["an example without its caption", "```example\nGNB2L1\n```", "its request and its caption"],
    [
      "an example without its answer",
      "```example\nTP53\nA caption.\n```",
      "no answer is recorded of 'homo_sapiens TP53'",
    ],
    ["a request in other words", "```facts\nTP53 at 84: converted\n```", "a request is"],
    ["a list of terms with another item", "- **Tie** {#tie}: several.\n- other", "every item of a list of terms"],
  ])("fails on %s", (_, body, message) => {
    expect(() => read(body)).toThrow(message);
  });

  it("fails on anything but a drawing between the lede and the first section", () => {
    const page = (between: string) => () =>
      parseText("page.md", `A lede.\n\n${between}\n\n## One {#one}\n\nText.`, context);
    expect(page("```bash\ncurl a\n```")).toThrow("page.md:3: under the lede stands a drawing");
    expect(page("Another paragraph.")).toThrow("a section begins with");
  });

  it("fails on a page without its lede or without a section", () => {
    expect(() => parseText("page.md", "## One {#one}\n\nText.", context)).toThrow("begins with its lede");
    expect(() => parseText("page.md", "A lede.", context)).toThrow("a page has sections");
    expect(() => parseText("page.md", "A lede.\n\n## One {#one}\n", context)).toThrow("a section says something");
  });
});

describe("the words of a generated table", () => {
  it("writes the absent value as none and keeps every other code span", () => {
    expect(spoken("`None`: no gene; `ensembl_gene` otherwise")).toBe("none: no gene; `ensembl_gene` otherwise");
  });

  it("writes the word id as ID in prose and leaves names and code", () => {
    expect(prose("An id, its ids; the id's version (id).")).toBe("An ID, its IDs; the ID’s version (ID).");
    expect(prose("`id` in gene_id, id_kept, <id>.<version>, did, LOC-id and ?id=1")).toBe(
      "`id` in gene_id, id_kept, <ID>.<version>, did, LOC-id and ?id=1",
    );
  });

  it("calls the database asked for the target database", () => {
    expect(prose("Its id in the database asked; no id in the final database.")).toBe(
      "Its ID in the target database; no ID in the target database.",
    );
    expect(prose("What `the database asked` is.")).toBe("What `the database asked` is.");
  });

  it("reads a request of the API: its values, its list, and what of its answer is shown", () => {
    const [asked] = block(
      "```request\nGET /organisms/{organism}/convert\norganism: human\nidentifier: GNB2L1\nshows: status\n```",
    );
    expect(asked).toEqual({
      kind: "request",
      request: {
        operation: "convert",
        method: "GET",
        path: "/api/v1/organisms/{organism}/convert",
        values: { organism: "human", identifier: "GNB2L1" },
        body: null,
      },
      shown: { kind: "json", text: "{}" },
    });
    const [list] = block(
      "```request\nPOST /organisms/{organism}/convert/batch\norganism: human\nlist: GNB2L1 SEPT2\nshows: query\n```",
    );
    expect(list?.kind === "request" ? list.request.body : null).toEqual({ kind: "list", names: ["GNB2L1", "SEPT2"] });
    expect(() => block("```request\nGET /nowhere\nshows: a\n```")).toThrow(/no endpoint/);
    expect(() => block("```request\nGET /organisms/{organism}/convert\nnothing: 1\nshows: a\n```")).toThrow(
      /names no parameter/,
    );
    expect(() => block("```request\nGET /organisms/{organism}/convert\norganism: human\n```")).toThrow(/shows/);
  });

  it("writes a bound by what it counts", () => {
    expect(limitWords("batch_max", 1000)).toBe("1\u202f000");
    expect(limitWords("request_seconds", 20)).toBe("20 seconds");
    expect(limitWords("body_max_bytes", 1048576)).toBe("1 MiB");
    expect(limitWords("list_body_max_bytes", 548096)).toBe("535.3 KiB");
    expect(limitWords("rate_search_seconds", 0)).toBe("no limit");
  });

  it("sets the quotation marks and apostrophes of print, and leaves code, addresses and directives", () => {
    expect(typeset("right for 97.0 % of them, `5 %`")).toBe("right for 97.0\u202f% of them, `5 %`");
    expect(typeset("1,234,567 of 25,000, at 48, 116 and 12,3456 (`1,000`, ...)")).toBe(
      "1\u202f234\u202f567 of 25\u202f000, at 48, 116 and 12,3456 (`1,000`, …)",
    );
    expect(typeset(`Ensembl's "Use this one", as "3 of 5" ("exact").`)).toBe(
      "Ensembl’s “Use this one”, as “3 of 5” (“exact”).",
    );
    expect(typeset("a mark ('.', '-') in names' ends")).toBe("a mark (‘.’, ‘-’) in names’ ends");
    expect(typeset(`*"One"* \`{"a": 'b'}\`'s [it's](/convert?a='b') {limit:batch_max}"`)).toBe(
      `*“One”* \`{"a": 'b'}\`’s [it’s](/convert?a='b') {limit:batch_max}”`,
    );
    expect(block(`Ensembl's \`'\` and "it".`)[0]).toMatchObject({
      content: ["Ensembl’s ", { kind: "code", text: "'" }, " and “it”."],
    });
  });

  it("keeps a release, a version and a year on the line of the word before them", () => {
    /** The pieces no end of a line parts; together the pieces are the text as it was written. */
    const whole = (text: string) => {
      const pieces = inPieces(text);
      expect(pieces.join("")).toBe(text);
      return pieces.filter((_, i) => i % 2);
    };
    expect(whole("read at release 84, of May 2016, in version 0.2.0; 84 releases")).toEqual([
      "release 84,",
      "May 2016,",
      "version 0.2.0;",
    ]);
    // A range, and two numbers said together.
    expect(whole("in releases 48–56, then 57–75 (Ensembl 48 to 116)")).toEqual([
      "releases 48–56,",
      "57–75",
      "Ensembl 48 to 116)",
    ]);
    expect(whole("between releases 75 and 76. 3 of its 5 transcripts, 12 of 30")).toEqual([
      "releases 75 and 76.",
      "3 of its 5",
      "12 of 30",
    ]);
    // Beside a word that is no number a line may end.
    expect(whole("releases 48 to 116, or 76–90; from 75 to today; 3 of 5")).toEqual([
      "releases 48 to 116,",
      "76–90;",
      "3 of 5",
    ]);
    // What stands alone stays as it is, and no line ends at the hyphen of a name.
    expect(whole("ENST00000346315.2 and 25\u202f000 names of single-cell data")).toEqual([]);
    expect(whole("HLA-DRB1, 1-Mar and MT-CO1.")).toEqual(["HLA-DRB1,", "1-Mar", "MT-CO1."]);
  });

  it("reads the words alone of a run of text", () => {
    const [text] = block("A `b` **c [d](/e)** {limit:batch_max}");
    expect(text?.kind === "text" ? wordsOf(text.content) : null).toBe("A b c d 1,000");
  });
});

describe("a table's columns", () => {
  it("are short where every cell is a word or two, and stay a table on a phone where one line holds them", () => {
    const cells = (...rows: string[][]) => rows.map((row) => ({ cells: row.map((c) => [c]) }));
    expect(columnsOf(["What", "Here"], cells(["Identifiers to convert in one request", "1,000"]))).toEqual({
      short: [false, true],
      long: false,
      kept: true,
    });
    expect(columnsOf(["Organism", "Releases", "Assembly"], cells(["Homo sapiens", "48 to 54", "NCBI36"]))).toEqual({
      short: [true, true, true],
      long: false,
      kept: true,
    });
    const long = "Several genes, or several IDs of one gene, that the evidence cannot rank, returned together.";
    expect(columnsOf(["Status", "In your database", "What it means"], cells(["tie", "yes", long]))).toEqual({
      short: [true, true, false],
      long: false,
      kept: false,
    });
    expect(columnsOf(["a", "b", "c", "d"], cells(["1", "2", "3", "4"])).kept).toBe(false);
    expect(columnsOf(["Endpoint", "Answer"], cells(["GET /organisms/{organism}/history", "events"])).long).toBe(true);
  });
});

const sources = await sourcesOfRepository();
const documentation = buildDocs(sources);
const without = (change: Partial<Sources>) => () => buildDocs({ ...sources, ...change });

describe("the documentation", () => {
  it("has a text for every page of its order, each place named once", () => {
    expect(documentation.pages.map((p) => p.path)).toEqual(DOCS_ORDER.map((p) => p.path));
    for (const page of documentation.pages) {
      const places = placesOf(page);
      expect(new Set(places).size, page.path).toBe(places.length);
    }
  });

  it("gives every (i) at most 90 words of its own and a section that exists", () => {
    const keys = Object.keys(infoJson) as InfoKey[];
    expect(keys.length).toBeGreaterThan(20);
    for (const key of keys) {
      const { title, body, to, more } = infoText(key);
      const words = body
        .flatMap(runsOf)
        .map((r) => wordsOf(r))
        .join(" ")
        .split(/\s+/).length;
      expect(words, `${key} has ${String(words)} words`).toBeLessThanOrEqual(90);
      expect(title).not.toBe("");
      expect(to).toMatch(/^\/docs(?:\/[a-z]+)?#[a-z0-9-]+$/);
      expect(more).toMatch(/^Documentation: \S/);
      expect(linksOf({ ...documentation, pages: [], info: { [key]: infoText(key) } })).toEqual([
        { from: `(i) ${key}`, to },
      ]);
    }
  });

  it("leads from every (i) to a section that says more than the (i)", () => {
    const parts = new Map<string, DocBlock[]>();
    for (const { path, sections } of documentation.pages)
      for (const section of sections) {
        let part: DocBlock[] = [];
        parts.set(`${path}#${section.id}`, part);
        for (const held of section.blocks)
          if (held.kind === "heading") parts.set(`${path}#${held.id}`, (part = []));
          else part.push(held);
      }
    const repeating = (Object.keys(infoJson) as InfoKey[]).filter((key) => {
      const { body, to } = infoText(key);
      const own = new Set(body.map((held) => JSON.stringify(held)));
      return (parts.get(to) ?? []).every((held) => own.has(JSON.stringify(held)));
    });
    expect(repeating).toEqual([]);
  });

  it("has no (i) that no page opens", () => {
    const src = join(import.meta.dirname, "../src");
    const opened = new Set(
      readdirSync(src, { recursive: true, encoding: "utf8" })
        .filter((path) => path.endsWith(".tsx"))
        .map((path) => readFileSync(join(src, path), "utf8"))
        .flatMap((code) => [...code.matchAll(/\b(?:about|info)\s*=(.*)/g)].map((m) => m[1] ?? ""))
        .flatMap((value) => [...value.matchAll(/"([a-z-]+)"/g)].map((m) => m[1])),
    );
    expect(Object.keys(infoJson).filter((key) => !opened.has(key))).toEqual([]);
  });

  it("states every code of the vocabulary in the row its links lead to, and every family in its section", () => {
    const places = new Set(documentation.pages.flatMap((p) => placesOf(p).map((place) => `${p.path}#${place}`)));
    for (const [family, held] of Object.entries(sources.vocabulary)) {
      const reports = Array.isArray(held) ? [[undefined, held] as const] : Object.entries(held);
      for (const [report, codes] of reports) {
        if (!isFamily(family)) throw new Error(`no place is named for the codes of ${family}`);
        expect(places).toContain(familyHref(family, report));
        for (const { code } of codes) expect(places).toContain(codeHref(family, code, report));
      }
    }
  });

  it("gives the code beside each status of the page of an answer, as Every code gives the page's words", () => {
    const table = /^\| Status \| What .+\n(?:\|.+\n)+/m.exec(sources.texts["answers.md"] ?? "")?.[0] ?? "";
    const rows = table
      .trim()
      .split("\n")
      .slice(2)
      .map((row) => /^\| (?:\[\[\w+\|(\w+)\]\]|([^|]+)) `(\w+)` \|/.exec(row)?.slice(1) ?? []);
    const shown = Object.entries(SHOWN["statuses"] ?? {}).flatMap(([code, words]) => words.map((w) => [w, code]));
    // A row that failed is a list's alone.
    expect(rows.map(([linked, plain, code]) => [linked ?? plain, code])).toEqual(
      shown.filter(([, code]) => code !== "error"),
    );
    const codes = JSON.stringify(documentation.pages.find((p) => p.path === "/docs/codes"));
    expect(codes).toContain('[{"kind":"code","text":"no_target"}," Found, no ID"]');
  });

  it("draws an example list with the range its caption states", () => {
    const lists = documentation.pages.flatMap((p) =>
      [...(p.figure ? [p.figure] : []), ...p.sections.flatMap((s) => s.blocks)].flatMap((b) =>
        b.kind === "dated" ? [b] : [],
      ),
    );
    expect(lists.length).toBeGreaterThan(0);
    for (const { caption, recorded } of lists) {
      const { range } = (recorded as { dating: { range: { first: number; last: number } } }).dating;
      expect(wordsOf(caption)).toContain(`${String(range.first)} to ${String(range.last)}`);
    }
  });

  it("states the bounds the page of a list keeps to", () => {
    const text = sources.texts["lists.md"] ?? "";
    expect(text).toContain(`Fewer than ${String(DATED_FROM)} different names are not dated`);
    expect(text).toContain(`up to ${groupedInteger(LIST_MAX)} identifiers`);
    expect(text).toContain(`The last ${String(KEPT_MOST)} lists`);
  });

  it("names a field or a column of the contract wherever Every code says where a code stands", () => {
    const contract = JSON.stringify(sources.openapi);
    const codes = documentation.pages.find((p) => p.path === "/docs/codes");
    const said = (codes?.sections ?? [])
      .flatMap((s) => s.blocks)
      .flatMap((b) => (b.kind === "text" ? b.content : []))
      .flatMap((run) => (typeof run !== "string" && run.kind === "code" ? [run.text] : []))
      .filter((name) => /^[a-z_]+$/.test(name));
    expect(said.length).toBeGreaterThan(20);
    for (const name of said) expect(contract, name).toContain(`"${name}"`);
  });

  it("uses every term of the glossary on another page", () => {
    const glossary = documentation.pages.find((p) => p.path === "/docs/glossary");
    const text = documentation.pages
      .filter((p) => p !== glossary)
      .flatMap((p) => p.sections.flatMap((s) => s.blocks.flatMap(runsOf)))
      .map((r) => wordsOf(r))
      .join(" ")
      .toLowerCase();
    for (const block of glossary?.sections.flatMap((s) => s.blocks) ?? []) {
      if (block.kind !== "terms") continue;
      for (const { term } of block.items) {
        const words = term.toLowerCase().split(", ");
        expect(
          words.some((w) => text.includes(w)),
          `the glossary's '${term}' is used by no page`,
        ).toBe(true);
      }
    }
  });

  it("says the oldest browsers the build is made for", () => {
    const { chrome, edge, firefox, safari, ios } = OLDEST_BROWSERS;
    expect([edge, ios]).toEqual([chrome, safari]);
    expect(sources.texts["limits.md"]).toContain(
      `Chrome and Edge from version ${chrome}, in Firefox from ${firefox} and in Safari from ${safari}`,
    );
  });

  it("fails on a link to a place that is gone, and an (i) without its section", () => {
    const texts = { ...sources.texts };
    const start = texts["start.md"] ?? "";
    expect(
      without({ texts: { ...texts, "start.md": start.replace("(/docs/answers)", "(/docs/answers#gone)") } }),
    ).toThrow("/docs: the link /docs/answers#gone leads to no place");
    const info = texts["info.md"] ?? "";
    expect(
      without({
        texts: { ...texts, "info.md": info.replace("More: /docs/answers#from-release", "More: /docs/answers#gone") },
      }),
    ).toThrow("the (i) 'source-release' leads to /docs/answers#gone, which is no section");
    expect(without({ texts: { ...texts, "info.md": info.replace("More: /docs/answers#from-release", "") } })).toThrow(
      "'Source release' ends with the line",
    );
  });
});
