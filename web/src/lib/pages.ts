// Every page of the site, a row each: its address, its name, its title, its section, what it is in one sentence, and the
// other words a reader has for it. The routes (lib/routes.ts), the tab's title, the masthead, the keys of the six ways of
// working (components/shell/Ways.tsx), the search, the frames the build draws (src/prerender.tsx) and what
// each says to a search engine (lib/pageMeta.ts) all read this table, and a page of it that no part draws does not
// compile (App.tsx, lib/pageParts.ts, src/prerender.tsx). The documentation's rows are docs/order.ts and an endpoint's its
// own document; the server names each page once more (api/idtrack_web_api/frontend.py).
import { DOCS_ORDER } from "../docs/order.ts";
import ENDPOINTS from "../generated/endpoints.json" with { type: "json" };
import { REFERENCE } from "./api/places.ts";
import type { Way } from "./ways/drawn.ts";

/** The sections, in the order of the masthead, by the word each has there; the pages about the site stand in the foot. */
const SECTION_NAMES = { convert: "Convert", explore: "Explore", docs: "Docs", api: "API", about: "About" } as const;
type SectionKey = keyof typeof SECTION_NAMES;

interface Row {
  /** The name of its route. */
  page: string;
  /** Its address; `:organism` and `:gene` stand for the one in view. */
  path: string;
  /** What the navigation calls it. */
  name?: string;
  /** One of the six ways of working (Convert's and Explore's): its drawing, and what it does in one line. */
  way?: { drawing: Way; line: string };
  /** Its heading, and the tab's title. */
  title: string;
  /** The tab's title where the heading would say too little there, or the site's name twice. */
  tab?: string;
  section: SectionKey | "site" | null;
  /** What it is, in one sentence: for a search engine, a link's preview and the site's search. */
  description: string;
  /** The other words a reader has for it, between commas. */
  words?: string;
  /** It works in the organism in view, which the masthead then shows. */
  graph?: true;
  /** The words of its address that it reads (`?id=TP53`); any other is said to be unknown (lib/addressWords.ts). A page
   *  without the list reads none of its own and says nothing of them. */
  reads?: readonly string[];
  /** Kept out of search engines' indexes: made from the graph for each request. */
  noindex?: true;
  lang?: "de";
  /** The same page in the other language. */
  other?: string;
}

const TOOLS = [
  {
    page: "home",
    path: "/",
    name: "Home",
    title: "Gene IDs through Ensembl’s history",
    section: null,
    description:
      "IDTrack follows a gene identifier through Ensembl’s releases, one recorded step at a time, and answers with the path that led there.",
    words: "start, first page, rings, IDTrack",
    graph: true,
    reads: ["organism"],
  },
  {
    page: "convert",
    path: "/convert",
    name: "One identifier",
    way: { drawing: "one", line: "Any gene ID, symbol or accession, from any release." },
    title: "Convert an identifier",
    section: "convert",
    description:
      "Convert a gene identifier through Ensembl’s releases, genome assemblies and external databases, with the path that led to its answer.",
    words:
      "convert, translate, map, look up, one gene, single gene, gene symbol to Ensembl ID, Ensembl ID to gene symbol, transcript, protein",
    graph: true,
    reads: ["organism", "id", "from", "to", "db", "from_db", "inference", "graph", "open"],
  },
  {
    page: "batch",
    path: "/batch",
    name: "A list",
    way: { drawing: "list", line: "Finds when it was written, then converts every name." },
    title: "Convert a list",
    section: "convert",
    description:
      "Paste a gene list: IDTrack finds the releases its names fit, shows which names meant another gene then, and gives the genes of today with a file and a sentence for your methods.",
    words: "convert, batch, many genes, gene list, paste, upload, CSV, Excel, table, column, bulk",
    graph: true,
    reads: ["organism", "list", "from", "to", "db", "from_db", "inference", "open"],
  },
  {
    page: "join",
    path: "/join",
    name: "Several lists",
    way: { drawing: "two", line: "Joins lists of different years by gene, not by name." },
    title: "Join several lists",
    section: "convert",
    description:
      "Join two to eight gene lists of different Ensembl releases by the history of their genes, and see what a join by name would lose.",
    words: "join, compare, intersect, merge, overlap, combine, match, common genes",
    graph: true,
    // The join whose answer is shown, the lines opened in it, and what is opened of their lives.
    reads: ["organism", "join", "row", "open"],
  },
  {
    page: "names",
    path: "/names",
    name: "A gene or name",
    way: { drawing: "name", line: "Genes a name has stood for, names a gene has had." },
    title: "Look up a gene or a name",
    section: "explore",
    description: "Every gene a name has meant, release by release and database by database.",
    words: "gene name, symbol, synonym, alias, previous symbol, who had the name, look up a gene ID, page of a gene",
    graph: true,
    reads: ["organism", "name", "open"],
  },
  {
    page: "organism",
    path: "/organisms/:organism",
    name: "An organism",
    way: { drawing: "organism", line: "Every gene ID it has had, release by release." },
    title: "An organism",
    section: "explore",
    description:
      "Every gene ID of one organism by the Ensembl release that listed it first, what each release changed, and the databases IDTrack converts to.",
    words: "organisms, species, all gene IDs, browse, releases, assemblies, databases, files, tables, download",
    graph: true,
    reads: [],
  },
  {
    page: "organisms",
    path: "/organisms",
    name: "How IDs change",
    way: { drawing: "change", line: "Split, merged or retired, on real genes and on yours." },
    title: "How gene IDs change",
    section: "explore",
    description:
      "What happens to a gene ID from one Ensembl release to the next, each kind of it on a real gene: replaced, merged, split or retired.",
    words: "explore, examples, history, events, replaced, retired, merged, split, stable ID",
    graph: true,
    reads: ["organism", "open"],
  },
  {
    page: "gene",
    path: "/organisms/:organism/genes/:gene",
    title: "A gene",
    section: "explore",
    description:
      "One gene ID of one organism: the releases it is listed at, its versions and places, its names, and Ensembl’s events into and from it.",
    graph: true,
    reads: ["open"],
    noindex: true,
  },
] as const satisfies readonly Row[];

const SITE = [
  {
    page: "about",
    path: "/about",
    name: "About",
    title: "About IDTrack",
    tab: "About",
    section: "about",
    description: "What IDTrack is, who develops it and where, how to cite it, and where its code and package are.",
    words: "about, contact, who made this, version",
  },
  {
    page: "legal",
    path: "/legal",
    title: "Legal notice",
    section: "site",
    description:
      "The legal notice of IDTrack’s web app: its provider, Helmholtz Munich, and who is responsible for it.",
    words: "imprint, terms, contact, provider",
    other: "/legal/de",
  },
  {
    page: "legal-de",
    path: "/legal/de",
    title: "Impressum",
    section: "site",
    description:
      "Das Impressum der Web-App von IDTrack: ihr Anbieter, Helmholtz Munich, und wer für sie verantwortlich ist.",
    lang: "de",
    other: "/legal",
  },
  {
    page: "privacy",
    path: "/privacy",
    title: "Privacy",
    section: "site",
    description: "What IDTrack’s web app processes when you use it, why, for how long, and your rights.",
    words: "privacy policy, privacy notice, data protection, GDPR, tracking, personal data",
    other: "/privacy/de",
  },
  {
    page: "privacy-de",
    path: "/privacy/de",
    title: "Datenschutz",
    section: "site",
    description: "Was die Web-App von IDTrack bei ihrer Nutzung verarbeitet, warum, wie lange, und Ihre Rechte.",
    lang: "de",
    other: "/privacy",
  },
  {
    page: "licences",
    path: "/licences",
    title: "Licences",
    section: "site",
    description:
      "The licences of IDTrack’s web app, its fonts and software, and the terms of the data behind its answers.",
    words: "license, licence, terms of use, open source",
  },
  {
    page: "accessibility",
    path: "/accessibility",
    title: "Accessibility",
    section: "site",
    description:
      "The accessibility statement of IDTrack’s web app: the standard, how it is tested, and how to report a barrier.",
    words: "screen reader, keyboard, contrast, WCAG",
    other: "/accessibility/de",
  },
  {
    page: "accessibility-de",
    path: "/accessibility/de",
    title: "Barrierefreiheit",
    section: "site",
    description:
      "Die Erklärung zur Barrierefreiheit der Web-App von IDTrack: der Standard, wie er geprüft wird, und wie Sie eine Barriere melden.",
    lang: "de",
    other: "/accessibility",
  },
] as const satisfies readonly Row[];

export type PageName =
  (typeof TOOLS)[number]["page"] | (typeof SITE)[number]["page"] | (typeof DOCS_ORDER)[number]["page"] | "endpoint";

export type Page = Row & { page: PageName };

export const PAGES: readonly Page[] = [
  ...TOOLS,
  ...DOCS_ORDER,
  ...ENDPOINTS.map((e): Page => ({
    page: "endpoint",
    path: `${REFERENCE}/${e.slug}`,
    title: e.title,
    tab: `${e.title} (API)`,
    section: "api",
    // Its page says it to a search engine in the first sentence of its own document (lib/pageMeta.ts).
    description: `${e.title}, an endpoint of IDTrack’s HTTP API.`,
  })),
  ...SITE,
];

/** Whether a page has one address, which the search and the sitemap can name. */
export const hasOwnAddress = ({ path }: Page) => !path.includes(":");

/** The name of the browser's tab, before the site's. */
export const tabTitle = ({ tab, title }: Page): string => tab ?? title;

/** The page of an address of the table. */
export const pageAt = (path: string): Page | undefined => PAGES.find((page) => page.path === path);

/** A page by the name of its route (of the endpoints, which share theirs, the first). */
export const pageNamed = (name: string): Page | undefined => PAGES.find(({ page }) => page === name);

export interface Section {
  label: string;
  /** Where its word leads: its first page. */
  path: string;
  /** Its pages that the navigation names. */
  pages: readonly NamedPage[];
}
export type NamedPage = Page & { name: string };
/** A page that is a way of working. */
export type WayPage = NamedPage & { way: NonNullable<Row["way"]> };

const named = (page: Page): page is NamedPage => page.name !== undefined;

/** The masthead's sections, each with its pages. */
export const SECTIONS: readonly Section[] = (Object.keys(SECTION_NAMES) as SectionKey[]).map((key) => {
  const pages = PAGES.filter(named).filter(({ section }) => section === key);
  return { label: SECTION_NAMES[key], path: pages[0]?.path ?? "/", pages };
});

/** The ways of working a section holds, in the order of their keys: none but on Convert and Explore. */
export const waysOf = ({ pages }: Section): readonly WayPage[] =>
  pages.filter((page): page is WayPage => page.way !== undefined);

/** The section a page stands in; none for the home and the pages of the foot. */
export const sectionOf = ({ section }: Page): Section | undefined =>
  section === null || section === "site" ? undefined : SECTIONS.find(({ label }) => label === SECTION_NAMES[section]);

/** The pages of the navigation that have an address of their own, in its order. */
export const NAV_PAGES: readonly NamedPage[] = SECTIONS.flatMap(({ pages }) => pages).filter(hasOwnAddress);

/** The page named away from its section, as in the search: a way by its title, which says what is done there, another by
 *  its name. */
export const calledAlone = ({ name, title, way }: Page): string => (way ? title : (name ?? title));

/** The pages about the site (About, the legal notice, privacy, the licences, the accessibility statement), in English,
 *  each with the same page in German where there is one: the footer's row and the list beside their text. */
export const SITE_PAGES: readonly (Page & { german: Page | undefined })[] = SITE.map((page: Page) => page)
  .filter(({ lang }) => lang === undefined)
  .map((page) => ({ ...page, german: page.other === undefined ? undefined : pageAt(page.other) }));
