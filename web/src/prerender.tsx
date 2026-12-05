// The frame of each page as HTML, made at build time (scripts/prerender.ts) and sent by the server inside the page's
// root, so that the masthead and the page's head (its eyebrow, title and lede: the largest text of its first screen)
// are drawn before any of the page's code has arrived. It is the pages' own markup in the state before the server's
// organisms are known (no organism is named): the same components the app draws, so it cannot drift from them. The app
// renders into the root as usual and replaces the frame in its first commit (nothing is hydrated): what the frame shows
// is what the app's first frame shows, and a frame that differed would be replaced, never shifted.
import type { ReactNode } from "react";
import { renderToString } from "react-dom/server";
import { NotFound } from "./components/NotFound";
import { ConvertSections, Masthead } from "./components/shell/Masthead";
import { metaHead, PAGE_META, PATH_SLOT } from "./lib/pageMeta";
import { OrganismsProvider } from "./lib/organisms";
import { routeOf } from "./lib/routes";
import { ApiHead } from "./pages/ApiPage";
import { BatchHead } from "./pages/BatchPage";
import { ConvertPage } from "./pages/ConvertPage";
import { HomePage } from "./pages/HomePage";
import { MethodHead } from "./pages/MethodPage";
import { NamesHead } from "./pages/NamesPage";
import { ExploreHead } from "./pages/OrganismPage";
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
  body: () => ReactNode;
  /** The page's own entry of lib/pageMeta.ts (its path, or a frame's name for an organism, a gene, an answer and no
   *  page). */
  meta: string;
}

/** The frames by name; the server picks one by the address it answers (api/idtrack_web_api/frontend.py). */
export const FRAMES: Record<string, Frame> = {
  home: { address: "/", modules: [], body: () => <HomePage />, meta: "/" },
  convert: {
    address: "/convert",
    modules: ["src/pages/ConvertPage.tsx"],
    body: () => <ConvertPage />,
    meta: "/convert",
  },
  answer: {
    address: "/convert?id=_",
    modules: ["src/pages/ConvertPage.tsx", "src/components/ResultView.tsx"],
    body: () => <ConvertPage />,
    meta: "answer",
  },
  batch: {
    address: "/batch",
    modules: ["src/pages/BatchPage.tsx"],
    meta: "/batch",
    body: () => (
      <div className="page page--batch">
        <BatchHead />
      </div>
    ),
  },
  names: {
    address: "/names",
    modules: ["src/pages/NamesPage.tsx"],
    meta: "/names",
    body: () => (
      <div className="page page--names">
        <NamesHead />
      </div>
    ),
  },
  // An address that names a name or a gene: the head of an answer (its title alone), as the page draws it.
  "names-answer": {
    address: "/names?name=_",
    modules: ["src/pages/NamesPage.tsx"],
    meta: "/names",
    body: () => (
      <div className="page page--names page--answered">
        <NamesHead folded />
      </div>
    ),
  },
  organisms: {
    address: "/organisms",
    modules: ["src/pages/OrganismPage.tsx"],
    meta: "/organisms",
    body: () => (
      <div className="page page--explore">
        <ExploreHead />
      </div>
    ),
  },
  organism: {
    address: "/organisms/_",
    modules: ["src/pages/OrganismPage.tsx"],
    meta: "organism",
    body: () => <div className="page page--organism" />,
  },
  // A gene id's page: the page before its answer is in (the id is the address's, which the build does not know).
  gene: {
    address: "/organisms/_/genes/_",
    modules: ["src/pages/GenePage.tsx"],
    meta: "gene",
    body: () => <div className="page page--gene" />,
  },
  developers: {
    address: "/developers",
    modules: ["src/pages/ApiPage.tsx"],
    meta: "/developers",
    body: () => (
      <div className="page api-page">
        <ApiHead />
      </div>
    ),
  },
  method: {
    address: "/method",
    modules: ["src/pages/MethodPage.tsx"],
    meta: "/method",
    body: () => (
      <div className="page page--about page--method">
        <MethodHead />
      </div>
    ),
  },
  // The site's own pages are drawn whole: they are text, readable before any code has run.
  legal: { address: "/legal", modules: ["src/pages/site/LegalPage.tsx"], body: () => <LegalPage />, meta: "/legal" },
  "legal-de": {
    address: "/legal/de",
    modules: ["src/pages/site/LegalPage.tsx"],
    body: () => <LegalPage lang="de" />,
    meta: "/legal/de",
  },
  privacy: {
    address: "/privacy",
    modules: ["src/pages/site/PrivacyPage.tsx"],
    body: () => <PrivacyPage />,
    meta: "/privacy",
  },
  "privacy-de": {
    address: "/privacy/de",
    modules: ["src/pages/site/PrivacyPage.tsx"],
    body: () => <PrivacyPage lang="de" />,
    meta: "/privacy/de",
  },
  licences: {
    address: "/licences",
    modules: ["src/pages/site/LicencesPage.tsx"],
    body: () => <LicencesPage />,
    meta: "/licences",
  },
  accessibility: {
    address: "/accessibility",
    modules: ["src/pages/site/AccessibilityPage.tsx"],
    body: () => <AccessibilityPage />,
    meta: "/accessibility",
  },
  "accessibility-de": {
    address: "/accessibility/de",
    modules: ["src/pages/site/AccessibilityPage.tsx"],
    body: () => <AccessibilityPage lang="de" />,
    meta: "/accessibility/de",
  },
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
  const meta = PAGE_META[frame.meta];
  if (!meta) throw new Error(`No description of the page ${frame.meta} (lib/pageMeta.ts).`);
  const route = routeOf(new URL(frame.address, "http://localhost").pathname);
  const title = route.page === "organism" ? "Explore" : route.page === "gene" ? "A gene" : route.title;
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
        <ConvertSections />
        {frame.body()}
      </main>
      {/* Without script the site's own pages are reachable from every page (the app draws its whole footer). */}
      <noscript>
        <footer lang="en" className="foot">
          <nav className="foot__legal" aria-label="About this site">
            <SitePageLinks />
          </nav>
        </footer>
      </noscript>
    </OrganismsProvider>,
  );
}
