// The pages loaded when first visited (all but the home, so that the first page loads small), the code of the page of
// the address the app starts at, asked for at once, and a page's code asked for when a link to it is pointed at or
// focused.
import { createElement, type ReactNode } from "react";
import { preloaded } from "../api/client";
import type { OrganismsResponse } from "../api/types";
import { DOCS_ORDER, type DocsPageName } from "../docs/order";
import type { RecordedAnswers } from "./api/reference";
import type { DocPage } from "./docs/types";
import { lazyPart } from "./lazyPart";
import { AnswerView } from "./answerPart";
import { graphNamed, organismAsked } from "./organismChoice";
import { pageNamed } from "./pages";
import { setPageCode } from "./router";
import { routeOf, type Route } from "./routes";

export const ConvertPage = lazyPart(() => import("../pages/ConvertPage").then((m) => ({ default: m.ConvertPage })));
export const BatchPage = lazyPart(() => import("../pages/BatchPage").then((m) => ({ default: m.BatchPage })));
export const JoinPage = lazyPart(() => import("../pages/JoinPage").then((m) => ({ default: m.JoinPage })));
export const NamesPage = lazyPart(() => import("../pages/NamesPage").then((m) => ({ default: m.NamesPage })));
export const ExplorePage = lazyPart(() => import("../pages/ExplorePage").then((m) => ({ default: m.ExplorePage })));
export const OrganismPage = lazyPart(() => import("../pages/OrganismPage").then((m) => ({ default: m.OrganismPage })));
export const GenePage = lazyPart(() => import("../pages/GenePage").then((m) => ({ default: m.GenePage })));

// The API's document, loaded on its first visit (its data is not needed for a conversion): every endpoint on one page
// (`/docs/api/fields`), and each on its own with its recorded answers.
const FieldsPage = lazyPart(() => import("../pages/ReferencePage").then((m) => ({ default: m.FieldsPage })));
export const ENDPOINT_PAGES = Object.fromEntries(
  Object.entries(import.meta.glob<{ default: RecordedAnswers }>("../generated/recorded/*.json")).map(([file, load]) => {
    const slug = /([a-z-]+)\.json$/.exec(file)?.[1] ?? "";
    const part = lazyPart(async () => {
      const [{ EndpointPage }, recorded] = await Promise.all([import("../pages/ReferencePage"), load()]);
      return { default: () => createElement(EndpointPage, { slug, recorded: recorded.default }) };
    });
    return [slug, part];
  }),
);

/** The text of each page of the documentation, made by scripts/docs.ts from src/docs/: a chunk of its own each. */
const DOCS_TEXTS = import.meta.glob<{ default: DocPage }>([
  "../generated/docs/*.json",
  "!../generated/docs/{info,search,facts,fields}.json",
]);

type DocsPart = ReturnType<typeof lazyPart<() => ReactNode>>;

// The documentation's pages (docs/order.ts), each loaded on its first visit: the pages' one component and the page's own
// text, but for the page of every field, which is drawn from the API's document.
export const DOCS_PAGES = Object.fromEntries(
  DOCS_ORDER.flatMap(({ page, file }): [DocsPageName, DocsPart][] => {
    if (page === "api-fields") return [[page, FieldsPage]];
    const load = DOCS_TEXTS[`../generated/docs/${file.replace(/\.md$/, ".json")}`];
    if (!load) return [];
    const part = lazyPart(async () => {
      const [{ DocsPage }, text] = await Promise.all([import("../pages/DocsPage"), load()]);
      return { default: () => createElement(DocsPage, { text: text.default }) };
    });
    return [[page, part]];
  }),
) as Record<DocsPageName, DocsPart>;

// About, loaded on its first visit.
export const AboutPage = lazyPart(() => import("../pages/AboutPage").then((m) => ({ default: m.AboutPage })));

// The page of an address that leads nowhere, loaded when it is reached (its drawing is the art's: never in the first
// code of a page that has a place).
export const NotFound = lazyPart(() => import("../components/NotFound").then((m) => ({ default: m.NotFound })));

// What an address holds that its page does not read: a line over the page, loaded where there is something to say.
export const UnknownWords = lazyPart(() =>
  import("../components/shell/UnknownWords").then((m) => ({ default: m.UnknownWords })),
);

// The page of an address that names an organism the server does not hold, whichever page it asks for.
export const OrganismNotHeld = lazyPart(() =>
  import("../components/OrganismNotHeld").then((m) => ({ default: m.OrganismNotHeld })),
);

// The site's own pages (legal notice, privacy, licences, accessibility), each loaded on its first visit.
export const LegalPage = lazyPart(() => import("../pages/site/LegalPage").then((m) => ({ default: m.LegalPage })));
export const PrivacyPage = lazyPart(() =>
  import("../pages/site/PrivacyPage").then((m) => ({ default: m.PrivacyPage })),
);
export const LicencesPage = lazyPart(() =>
  import("../pages/site/LicencesPage").then((m) => ({ default: m.LicencesPage })),
);
export const AccessibilityPage = lazyPart(() =>
  import("../pages/site/AccessibilityPage").then((m) => ({ default: m.AccessibilityPage })),
);

/** The code of the page of an address, fetched at once (beside the entry's own requests of the organisms), so that a
 *  page's code never waits for the organisms to arrive before it is asked for; an address that holds an identifier
 *  also fetches the answer's view beside its conversion. The promise settles when the page's code has arrived (or
 *  failed): the app is first drawn then (main.tsx), over the page's frame, so the page is drawn whole at once. */
export function preloadRoute(path: string, search = ""): Promise<void> {
  return codeOf(path, search)?.preload() ?? Promise.resolve();
}

interface Part {
  preload: () => Promise<void>;
  ready: () => boolean;
}

/** The part that holds the code of each page (none for the home, which is in the entry); an endpoint's is its own. A page
 *  of the table that is missing here does not compile. */
const PARTS: Record<Exclude<Route["page"], "endpoint" | "redirect">, Part | undefined> = {
  home: undefined,
  convert: ConvertPage,
  batch: BatchPage,
  join: JoinPage,
  names: NamesPage,
  organisms: ExplorePage,
  organism: OrganismPage,
  gene: GenePage,
  ...DOCS_PAGES,
  about: AboutPage,
  legal: LegalPage,
  "legal-de": LegalPage,
  privacy: PrivacyPage,
  "privacy-de": PrivacyPage,
  licences: LicencesPage,
  accessibility: AccessibilityPage,
  "accessibility-de": AccessibilityPage,
  none: NotFound,
};

/** The part of the page of an address, and with it, for an address that holds an identifier, the answer's view fetched
 *  beside it. */
function codeOf(path: string, search: string): Part | undefined {
  const route = routeOf(path);
  if (route.page === "endpoint") return ENDPOINT_PAGES[route.slug];
  if (route.page === "redirect") return undefined;
  if (route.page === "convert" && new URLSearchParams(search).has("id")) void AnswerView.preload();
  return PARTS[route.page];
}

/** A page's code asked for when a link to it is pointed at or focused, so that its press draws it at once and its
 *  page turn pictures the page itself: one listener of the document for every link inside the app, installed once
 *  (main.tsx). */
export function installLinkPreload(): void {
  const preload = (event: Event) => {
    const link = event.target instanceof Element ? event.target.closest("a[href]") : null;
    const to = link?.getAttribute("href");
    if (!to?.startsWith("/") || to.startsWith("//")) return;
    const target = new URL(to, window.location.href);
    void preloadRoute(target.pathname, target.search);
  };
  document.addEventListener("pointerover", preload);
  document.addEventListener("focusin", preload);
}

// A page turn waits for its destination's code, briefly, so that it pictures the page and not its stand-in
// (lib/router.ts): the code an address needs and does not hold yet.
setPageCode((path, search) => {
  const part = codeOf(path, search);
  return part && !part.ready() ? part.preload() : null;
});

/** The page of the address the app starts at, its code on its way from the moment this module runs. */
export const firstPageReady: Promise<void> =
  typeof window === "undefined" ? Promise.resolve() : preloadRoute(window.location.pathname, window.location.search);

/** The code of what the first page is drawn with besides its own: the page that stands in its place where the address
 *  names an organism the server does not hold. Asked once the answers sent with the page are in hand. */
export function firstPageStands(): Promise<void> {
  const { pathname, search } = window.location;
  const held = preloaded<OrganismsResponse>("/organisms")?.data;
  const asked = organismAsked(pathname, new URLSearchParams(search));
  // Without the list the app draws once it has come, and the pages of text ask no organism.
  if (!held?.organisms.length || asked === null || !pageNamed(routeOf(pathname).page)?.graph) return Promise.resolve();
  return graphNamed(asked, held.organisms, held.names) ? Promise.resolve() : OrganismNotHeld.preload();
}
