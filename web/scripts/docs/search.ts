// The places the site's search finds (src/lib/search.ts orders them): every page, section, term, code and column
// of the documentation, and the site's other pages (scripts/docs/site.ts), each with its words and the other
// words a reader uses for it.
import type { DocBlock, DocPage, Find } from "../../src/lib/docs/types.ts";
import { wordsOf } from "../../src/lib/docs/words.ts";
import { calledAlone, pageAt, sectionOf } from "../../src/lib/pages.ts";
import { headOf, runsOf } from "./build.ts";
import { readAlso } from "./parse.ts";
import { CELL } from "./site.ts";

/** The entries of a table of codes: a code or a column, with the words of its row. */
function rowsFound(page: DocPage, of: string, block: Extract<DocBlock, { kind: "table" }>): Find[] {
  const kind = block.head[0] === "Column" ? "column" : "code";
  return block.rows.flatMap((row): Find[] => {
    const [[code, ...called] = [], ...rest] = row.cells;
    if (row.id === undefined || code === undefined) return [];
    const words = [called, ...rest].map((run) => wordsOf(run).trim()).filter(Boolean);
    return [{ to: `${page.path}#${row.id}`, title: wordsOf([code]), of, kind, text: words.join(": ") }];
  });
}

/** The entries of one section: itself and its parts with their words, and every term, code and column. */
function sectionFound(page: DocPage, section: DocPage["sections"][number]): Find[] {
  const found: Find[] = [];
  const at = (id: string) => `${page.path}#${id}`;
  let part = { id: section.id, title: section.title, words: [] as string[] };
  const parts = [part];
  for (const block of section.blocks) {
    if (block.kind === "heading") {
      part = { id: block.id, title: block.title, words: [] };
      parts.push(part);
    } else if (block.kind === "terms") {
      const of = page.title;
      for (const i of block.items)
        found.push({ to: at(i.id), title: i.term, of, kind: "term", text: wordsOf(i.content) });
    } else if (block.kind === "table" && block.codes !== undefined) found.push(...rowsFound(page, part.title, block));
    else if (block.kind === "table")
      part.words.push(...block.rows.map((row) => row.cells.map((c) => wordsOf(c)).join(CELL)));
    else part.words.push(...runsOf(block).map((run) => wordsOf(run)));
  }
  return [
    ...parts.map((p) => ({
      to: at(p.id),
      title: p.title,
      of: page.title,
      kind: "section" as const,
      // A paragraph, an item, a row is a line: the search shows one line of a text, or one sentence of it.
      text: p.words.join("\n"),
    })),
    ...found,
  ];
}

/** The places of the documentation, in the order of its pages, each page by its name in the navigation or its title. */
export const docsFinds = (pages: readonly DocPage[]): Find[] =>
  pages.flatMap((p) => {
    const page = pageAt(p.path);
    if (!page) throw new Error(`${p.path} is no page of the site (lib/pages.ts)`);
    const text = headOf(p)
      .map((run) => wordsOf(run))
      .join(" ");
    return [
      { to: p.path, title: calledAlone(page), of: sectionOf(page)?.label ?? "", kind: "page" as const, text },
      ...p.sections.flatMap((s) => sectionFound(p, s)),
    ];
  });

/** The other words of the places that are no text of src/docs/: a line `- /page#place: ` and phrases between commas for
 *  each (src/docs/search.md), after a paragraph that says so. */
export function alsoOfSite(file: string, text: string): Record<string, string> {
  const also: Record<string, string> = {};
  text.split("\n").forEach((line, i) => {
    if (!line.startsWith("- ")) return;
    const [, to, written = ""] = /^- (\/[a-z/]*(?:#[a-z0-9-]+)?): (.+)$/.exec(line) ?? [];
    const words = readAlso(written);
    if (to === undefined || words === null || also[to] !== undefined)
      throw new Error(
        `${file}:${String(i + 1)}: a line is \`- /page#place: \` and phrases between commas, a place once`,
      );
    also[to] = words;
  });
  return also;
}

/** The places with their other words, after those a page has of its own. Throws where words are given for a place that is not there. */
export function withAlso(finds: readonly Find[], also: Readonly<Record<string, string>>): Find[] {
  const places = new Set(finds.map((f) => f.to));
  for (const to of Object.keys(also))
    if (!places.has(to)) throw new Error(`other words are given for ${to}, which is no place`);
  return finds.map((f) => {
    const more = also[f.to];
    return more === undefined ? f : { ...f, also: f.also === undefined ? more : `${f.also}, ${more}` };
  });
}
