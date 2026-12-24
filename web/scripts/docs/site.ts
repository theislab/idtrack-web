// What the search knows of the pages that are no text of src/docs/: each page of the table (src/lib/pages.ts) with its
// sentence and its other words, and the pages about the site (About, the legal notice, privacy, the licences, the
// accessibility statement) with their sections as they are drawn, so that a section is found by what it says and none can
// be missed.
import type { Find } from "../../src/lib/docs/types.ts";
import { calledAlone, hasOwnAddress, PAGES, sectionOf, type Page } from "../../src/lib/pages.ts";
import type { Frames } from "../frames.ts";

/** What parts the cells of a table's row in the line the search shows of it. */
export const CELL = " · ";

/** What the end of an element puts between its words and those after it: the search shows one line of a text or one
 *  sentence of it, so a paragraph, an item or a row ends a line. */
const ENDS: Readonly<Record<string, string>> = {
  ...Object.fromEntries(["p", "li", "h3", "h4", "tr", "caption", "dd"].map((tag) => [tag, "\n"])),
  ...Object.fromEntries(["td", "th", "dt"].map((tag) => [tag, CELL])),
  ...Object.fromEntries(["div", "span", "br"].map((tag) => [tag, " "])),
};
/** What a section holds besides its words: things to press, code, drawings. */
const ASIDE = new Set(["button", "pre", "svg", "sup"]);
/** What stands on the page and is none of its words: a mark for the eye or for a picture, the mark that copies the
 *  place's address, a line that waits for the server. */
const UNSAID = /aria-hidden="true"|aria-busy="true"|role="img"|class="docs-mark"/;
/** Elements that are written without an end. */
const VOID = new Set(["br", "hr", "img", "input", "wbr"]);

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', "#x27": "'" };

/** A drawn page as the runs of its words, each with the elements it stands in, outermost first. */
function* runsOf(html: string): Generator<{ text: string; within: readonly { tag: string; attributes: string }[] }> {
  const within: { tag: string; attributes: string }[] = [];
  // React parts two runs of one text by an empty comment.
  for (const [, end, tag, attributes = "", text] of html
    .replaceAll("<!-- -->", "")
    .matchAll(/<(\/?)([a-z][a-z0-9]*)([^>]*)>|([^<]+)/gi)) {
    if (text !== undefined) {
      yield { text: text.replace(/&(amp|lt|gt|quot|#x27);/g, (_, name: string) => ENTITIES[name] ?? ""), within };
    } else if (tag !== undefined) {
      if (ENDS[tag] !== undefined && (end || tag === "br")) yield { text: ENDS[tag], within };
      if (end) within.splice(within.findLastIndex((e) => e.tag === tag));
      else if (!VOID.has(tag) && !attributes.endsWith("/")) within.push({ tag, attributes });
    }
  }
}

/** The sections of a drawn page: each one's place, its heading and its words. */
export function sectionsOf(html: string): { id: string; title: string; text: string }[] {
  const sections: { id: string; title: string; text: string }[] = [];
  for (const { text, within } of runsOf(html)) {
    const section = within.find((e) => e.tag === "section" && e.attributes.includes('class="docs-section"'));
    const id = /aria-labelledby="([^"]+)"/.exec(section?.attributes ?? "")?.[1];
    if (id === undefined || within.some((e) => ASIDE.has(e.tag) || UNSAID.test(e.attributes))) continue;
    let held = sections.find((s) => s.id === id);
    if (!held) sections.push((held = { id, title: "", text: "" }));
    if (within.some((e) => e.tag === "h2")) held.title += text;
    else held.text += text;
  }
  const line = (text: string) =>
    text
      .replace(/[^\S\n]+/g, " ")
      .replace(/(?: ·)* ?\n[\n ]*/g, "\n")
      .replace(/ (?=[.,;:)])/g, "")
      .trim();
  return sections.map(({ id, title, text }) => ({ id, title: line(title), text: line(text) }));
}

/** Where a page stands, in the words beside its name. */
const standsIn = (page: Page) =>
  sectionOf(page)?.label ?? (page.section === "site" ? "About this site" : "The first page");

/** The pages with their sections. The pages of the documentation are its own texts' (scripts/docs/search.ts), the
 *  endpoints' its reference's. */
export function siteFinds({ FRAMES, frameHtml, at }: Frames): Find[] {
  return PAGES.filter((page) => hasOwnAddress(page) && !page.path.startsWith("/docs")).flatMap((page): Find[] => {
    const { path: to, description: text, words, name, lang } = page;
    const title = calledAlone(page);
    // Its name in the sentence of its section finds it too.
    const also = [name === title ? undefined : name, words].filter((other) => other !== undefined).join(", ");
    const found: Find = {
      ...{ to, title, of: standsIn(page), kind: "page", text },
      ...(also ? { also } : {}),
      ...(lang === undefined ? {} : { lang }),
    };
    if (lang !== undefined || (page.section !== "about" && page.section !== "site")) return [found];
    const frame = Object.values(FRAMES).find((f) => f.address === to);
    if (!frame) throw new Error(`src/prerender.tsx draws no page ${to}`);
    at(to);
    const sections = sectionsOf(frameHtml(frame));
    if (!sections.length) throw new Error(`the page ${to} has no sections`);
    return [
      found,
      ...sections.map((s) => ({
        to: `${to}#${s.id}`,
        title: s.title,
        of: page.title,
        kind: "section" as const,
        text: s.text,
      })),
    ];
  });
}
