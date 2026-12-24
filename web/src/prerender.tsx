// The frame of each page as HTML, made at build time (scripts/prerender.ts) and sent by the server inside the page's
// root, so that the masthead and the page's head (its eyebrow, title and lede: the largest text of its first screen)
// are drawn before any of the page's code has arrived. It is the pages' own markup in the state before the server's
// organisms are known (no organism is named): the same components the app draws, so it cannot drift from them. The app
// renders into the root as usual and replaces the frame in its first commit (nothing is hydrated): what the frame shows
// is what the app's first frame shows, and a frame that differed would be replaced, never shifted.
import type { ReactNode } from "react";
import { renderToString } from "react-dom/server";
import { NeedsScript } from "./components/NeedsScript";
import { NotFound } from "./components/NotFound";
import { Masthead } from "./components/shell/Masthead";
import { API_BASE, queryString } from "./api/client";
import { conversionQuery, withTarget } from "./lib/convertParameters";
import { checkedGraphs, examplesOf, followedIn, parametersOf } from "./lib/examples";
import { ASKED_SLOT, metaHead, metaOf, ORGANISM_SLOT, PATH_SLOT } from "./lib/pageMeta";
import { pageAt, PAGES, tabTitle, type PageName } from "./lib/pages";
import { Years } from "./components/home/Years";
import { OrganismsProvider } from "./lib/organisms";
import { DOCS_ORDER, type DocsPageName } from "./docs/order";
import type { RecordedAnswers } from "./lib/api/reference";
import type { DocPage } from "./lib/docs/types";
import ENDPOINTS from "./generated/endpoints.json";
import { routeOf } from "./lib/routes";
import { AboutPage } from "./pages/AboutPage";
import { BatchPage } from "./pages/BatchPage";
import { ConvertPage } from "./pages/ConvertPage";
import { DocsPage } from "./pages/DocsPage";
import { HomePage } from "./pages/HomePage";
import { JoinPage } from "./pages/JoinPage";
import { EndpointPage, FieldsPage } from "./pages/ReferencePage";
import { NamesHead } from "./pages/NamesPage";
import { ExploreHead } from "./pages/ExplorePage";
import { AccessibilityPage } from "./pages/site/AccessibilityPage";
import { LegalPage } from "./pages/site/LegalPage";
import { LicencesPage } from "./pages/site/LicencesPage";
import { SitePageLinks } from "./components/SitePages";
import { PrivacyPage } from "./pages/site/PrivacyPage";

export interface Frame {
  /** The address the frame is drawn at (its path decides the masthead's current link). */
  address: string;
  /** The page's modules whose code (and the code they import) the page sent for this frame preloads, beside the
   *  entry: the page's own (none for the home, whose code is the entry's), and on an answer the answer's view. */
  modules: string[];
  /** The frame holds the page whole, so it is painted with the page's own stylesheets (they are fetched beside the entry
   *  otherwise: a page's head needs none of them). */
  whole?: true;
  body: () => ReactNode;
  /** What it says of itself (lib/pageMeta.ts, `metaOf`): the page's path in the table, or the name of a state. */
  meta: string;
}

/** The texts of the documentation's pages, as the build made them (scripts/docs.ts). */
const DOCS_TEXTS = import.meta.glob<DocPage>("./generated/docs/*.json", { eager: true, import: "default" });

/** How a page is drawn into its frame. */
type Drawn = Omit<Frame, "address" | "meta">;

/** The documentation's pages but the one of every field, each drawn whole; its text is a module of its own. */
function docsDrawn(): Record<string, Drawn> {
  return Object.fromEntries(
    DOCS_ORDER.flatMap(({ page, file }): [string, Drawn][] => {
      if (page === "api-fields") return [];
      const module = `generated/docs/${file.replace(/\.md$/, ".json")}`;
      const text = DOCS_TEXTS[`./${module}`];
      if (!text) throw new Error(`src/${module} is not there: npm run docs`);
      const modules = ["src/pages/DocsPage.tsx", `src/${module}`];
      return [[page, { modules, whole: true, body: () => <DocsPage text={text} /> }]];
    }),
  );
}

const RECORDED = import.meta.glob<RecordedAnswers>("./generated/recorded/*.json", { eager: true, import: "default" });

/** The pages of the API's endpoints, each drawn whole with the request its answer was recorded for. */
function endpointsDrawn(): Record<string, Drawn> {
  return Object.fromEntries(
    ENDPOINTS.map(({ slug }): [string, Drawn] => {
      const module = `generated/recorded/${slug}.json`;
      const recorded = RECORDED[`./${module}`];
      if (!recorded) throw new Error(`src/${module} is not there: npm run docs`);
      const modules = ["src/pages/ReferencePage.tsx", `src/${module}`];
      return [
        `endpoint-${slug}`,
        { modules, whole: true, body: () => <EndpointPage slug={slug} recorded={recorded} /> },
      ];
    }),
  );
}

/** What the pages offer to ask of the api before a visitor wrote anything: the gene the home's picture follows, and every
 *  example of one identifier, exactly as the pages ask them. The server holds their answers from its start (`asked` of
 *  dist/frames.json), those of the graphs it holds. */
export const ASKED: readonly string[] = checkedGraphs().flatMap((graph) => {
  const of = `${API_BASE}/organisms/${graph.organism}`;
  const examples = examplesOf(graph);
  const { first, releaseChanges } = examples.apiFirst ?? { first: null, releaseChanges: [] };
  const single = [
    ...examples.home,
    ...(examples.convert ? [examples.convert.example, ...examples.convert.toTry] : []),
    ...examples.explore,
    ...(first ? [first] : []),
    ...releaseChanges.flatMap(({ then, now }) => [then, now]),
  ];
  const followed = followedIn(graph.organism);
  return [
    ...(followed ? [`${of}/genes/${followed.gene}`] : []),
    ...new Set(
      single.map(
        (example) => `${of}/convert${queryString(conversionQuery(withTarget(parametersOf(example), graph)) ?? {})}`,
      ),
    ),
  ];
});

/** A page that works: its head, and the page's own code draws the rest. */
const headOf = (name: string, module: string, head: ReactNode = null): Drawn => ({
  modules: [`src/pages/${module}.tsx`],
  body: () => <div className={`page page--${name}`}>{head}</div>,
});

/** A page of text, drawn whole: readable, and found by the browser's search, before any code has run. */
const textOf = (module: string, body: () => ReactNode): Drawn => ({
  modules: [`src/pages/${module}.tsx`],
  whole: true,
  body,
});

/** How each page of the table is drawn (lib/pages.ts), but the documentation's texts and the endpoints: a page that is
 *  missing here does not compile. */
const DRAWN: Record<Exclude<PageName, Exclude<DocsPageName, "api-fields"> | "endpoint">, Drawn> = {
  home: { modules: [], body: () => <HomePage years={<Years under />} /> },
  convert: { modules: ["src/pages/ConvertPage.tsx"], body: () => <ConvertPage /> },
  batch: { modules: ["src/pages/BatchPage.tsx"], body: () => <BatchPage /> },
  join: { modules: ["src/pages/JoinPage.tsx"], body: () => <JoinPage /> },
  names: headOf("names", "NamesPage", <NamesHead />),
  organisms: headOf("explore", "ExplorePage", <ExploreHead />),
  // What the page of one organism or one gene ID is of is the address's, which the build does not know.
  organism: headOf("organism", "OrganismPage"),
  gene: headOf("gene", "GenePage"),
  about: textOf("AboutPage", () => <AboutPage />),
  "api-fields": textOf("ReferencePage", () => <FieldsPage />),
  legal: textOf("site/LegalPage", () => <LegalPage />),
  "legal-de": textOf("site/LegalPage", () => <LegalPage lang="de" />),
  privacy: textOf("site/PrivacyPage", () => <PrivacyPage />),
  "privacy-de": textOf("site/PrivacyPage", () => <PrivacyPage lang="de" />),
  licences: textOf("site/LicencesPage", () => <LicencesPage />),
  accessibility: textOf("site/AccessibilityPage", () => <AccessibilityPage />),
  "accessibility-de": textOf("site/AccessibilityPage", () => <AccessibilityPage lang="de" />),
};

/** The pages whose form asks from its frame. Their address there names an organism, which the form sends with the
 *  question; the server writes the one of the address in, or leaves its field out. */
const ASKS: ReadonlySet<string> = new Set<PageName>(["home", "convert"]);
const NAMING = `?organism=${encodeURIComponent(ORGANISM_SLOT)}`;

/** The frame of every page of the table, by the name of its route (an endpoint's by its own). */
function pageFrames(): Record<string, Frame> {
  const drawn: Partial<Record<string, Drawn>> = { ...DRAWN, ...docsDrawn(), ...endpointsDrawn() };
  return Object.fromEntries(
    PAGES.map(({ page, path }): [string, Frame] => {
      const name = page === "endpoint" ? `endpoint-${path.slice(path.lastIndexOf("/") + 1)}` : page;
      const own = drawn[name];
      if (!own) throw new Error(`The page ${path} has no frame.`);
      const address = path.replaceAll(/:\w+/g, "_") + (ASKS.has(name) ? NAMING : "");
      return [name, { ...own, address, meta: path }];
    }),
  );
}

/** The frames by name; the server picks one by the address it answers (api/idtrack_web_api/frontend.py). */
export const FRAMES: Record<string, Frame> = {
  ...pageFrames(),
  answer: {
    address: `/convert?id=${encodeURIComponent(ASKED_SLOT)}`,
    modules: ["src/pages/ConvertPage.tsx", "src/components/answer/AnswerView.tsx"],
    body: () => <ConvertPage />,
    meta: "answer",
  },
  // An address that names a list, which this browser keeps and the build does not know.
  "batch-list": {
    address: "/batch?list=_",
    modules: ["src/pages/BatchPage.tsx"],
    body: () => <BatchPage />,
    meta: "/batch",
  },
  // An address that names a name: its answer's head is the name, which the build does not know.
  "names-answer": { ...headOf("names", "NamesPage"), address: "/names?name=_", meta: "/names" },
  // An address that is no page: the page as it stands before the graph's lineages are read (the figure of an ended
  // line), the address as typed written in by the server, which fills the path's slot (frontend.py, PATH_SLOT); with its
  // own stylesheet, so the figure and the row of links stand as the page draws them before its code has run.
  none: {
    address: "/_",
    modules: ["src/components/NotFound.tsx"],
    body: () => <NotFound path={PATH_SLOT} />,
    meta: "none",
  },
};

/** The stand-in for a measurement id's stream in a frame of a counting server, which the server replaces by its own
 *  (api/idtrack_web_api/frontend.py, `STREAM_SLOT`). */
const STREAM = "G-IDTRACKSTREAM";

// The privacy page as each server draws it before any script has run: once for each way of serving https and with or
// without counting visits, named `<frame>@<route>@<counting>`; the server sends the one of its own settings
// (frontend.py, `FRAME_VARIANT`).
for (const lang of ["en", "de"] as const) {
  const name = lang === "de" ? "privacy-de" : "privacy";
  const base = FRAMES[name];
  if (!base) throw new Error(`No frame ${name}.`);
  for (const route of ["lets_encrypt", "institute_certificate", "behind_proxy", null] as const)
    for (const counting of [true, false])
      FRAMES[`${name}@${route ?? "none"}@${counting ? "counting" : "none"}`] = {
        ...base,
        body: () => <PrivacyPage lang={lang} facts={{ analytics: counting ? STREAM : null, route }} />,
      };
}

/** The tags of a frame's head: the title the app gives its address, the page's description, canonical address and
 *  link cards (lib/pageMeta.ts); a page that does not exist has no canonical address. */
export function frameMeta(frame: Frame): string {
  const meta = metaOf(frame.meta);
  if (!meta) throw new Error(`No description of the page ${frame.meta} (lib/pageMeta.ts).`);
  const page = pageAt(frame.meta);
  const title = page ? tabTitle(page) : routeOf(new URL(frame.address, "http://localhost").pathname).title;
  return metaHead(title, meta, frame.meta !== "none");
}

/** The frame's markup, drawn at the address the global `window` is at (the build sets it to `frame.address`). */
export function frameHtml(frame: Frame): string {
  return renderToString(
    <OrganismsProvider>
      <a className="skip" href="#main">
        Skip to the content
      </a>
      <Masthead />
      <main id="main" tabIndex={-1}>
        {/* On the home it is said in the picture's place. */}
        {frame.whole || frame.meta === "none" || frame.meta === "/" ? null : <NeedsScript className="needs-script" />}
        {frame.body()}
      </main>
      {/* Without script the site's own pages are reachable from every page (the app draws its whole footer). */}
      <noscript>
        <footer lang="en" className="foot">
          <nav className="foot__inner foot__links" aria-label="About this site">
            <SitePageLinks />
          </nav>
        </footer>
      </noscript>
    </OrganismsProvider>,
  );
}
