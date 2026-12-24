// The shell: the header with the organism and the navigation, the page of the address, the footer. Every part that
// can fail is inside an error boundary (the page, keyed by its address; the panel of the load), so that a failure is said
// in its place and never leaves a white page; a route change moves the focus to the new page's heading.
import { createElement, Suspense, useEffect, useRef, useState, type ReactElement, type ReactNode } from "react";
import { Announcer } from "./components/Announcer";
import { EndedLine } from "./components/EndedLine";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { ErrorPanel } from "./components/ErrorPanel";
import { Consent } from "./components/shell/Consent";
import { Masthead } from "./components/shell/Masthead";
import { PrintHead } from "./components/shell/PrintHead";
import { SiteFooter } from "./components/shell/SiteFooter";
import { TurnWait } from "./components/shell/TurnWait";
import { Button } from "./components/ui";
import { unknownWords } from "./lib/addressWords";
import { reloadSaid, reloadToSay } from "./lib/chunks";
import { focusWhenThere, fragmentTarget } from "./lib/focus";
import { notHeldTitle } from "./lib/notHeld";
import { organismName } from "./lib/organismNames";
import type { DocsPageName } from "./docs/order";
import { useWait } from "./lib/pending";
import { pageNamed } from "./lib/pages";
import { linkLeftBy, linksTo } from "./lib/place";
import { OrganismsProvider, useOrganisms } from "./lib/organisms";
import { spoken } from "./lib/otherOrganism";
import { ReleaseDatesProvider } from "./lib/releaseDatesContext";
import { routeOf, type Route } from "./lib/routes";
import { navigate, useLocation } from "./lib/router";
import { pageNameOf, setPageTitle } from "./lib/title";
import { HomePage } from "./pages/HomePage";
import {
  AboutPage,
  AccessibilityPage,
  BatchPage,
  ConvertPage,
  DOCS_PAGES,
  ENDPOINT_PAGES,
  GenePage,
  JoinPage,
  LegalPage,
  LicencesPage,
  NamesPage,
  NotFound,
  ExplorePage,
  OrganismNotHeld,
  OrganismPage,
  PrivacyPage,
  UnknownWords,
} from "./lib/pageParts";

/** While a page's code loads: its bare paper, as tall as a window (app.css, `main`), so the footer does not jump. */
function PageLoading() {
  // The page's code is a request in hand for as long as this frame stands (React draws it while the code loads).
  useWait();
  return (
    <div className="page" aria-busy="true">
      <p className="visually-hidden">Loading the page…</p>
    </div>
  );
}

/** A lazily loaded page, inside its boundary (started again at another address) and its loading frame. */
function Part({ path, children }: { path: string; children: ReactNode }) {
  return (
    <ErrorBoundary part="This page" resetKey={path} framed>
      <Suspense fallback={<PageLoading />}>{children}</Suspense>
    </ErrorBoundary>
  );
}

/** A page of the documentation: a table of its own holds what draws each (lib/pageParts.ts, `DOCS_PAGES`). */
const isDocs = (page: Route["page"]): page is DocsPageName => Object.hasOwn(DOCS_PAGES, page);

/** The page of a route. Every page is named, and there is no default: one of the table (lib/pages.ts) that is not drawn
 *  here does not compile. */
function pageOf(route: Route, path: string): ReactElement {
  const { page } = route;
  if (isDocs(page)) return createElement(DOCS_PAGES[page]);
  if (route.page === "endpoint") {
    const Endpoint = ENDPOINT_PAGES[route.slug];
    return Endpoint ? <Endpoint /> : <NotFound path={path} />;
  }
  switch (page) {
    case "home":
      return <HomePage />;
    case "convert":
      return <ConvertPage />;
    case "batch":
      return <BatchPage />;
    case "join":
      return <JoinPage />;
    case "names":
      return <NamesPage />;
    case "organisms":
      return <ExplorePage />;
    case "organism":
      return <OrganismPage />;
    case "gene":
      return <GenePage />;
    case "endpoint":
    case "about":
      return <AboutPage />;
    case "legal":
      return <LegalPage />;
    case "legal-de":
      return <LegalPage lang="de" />;
    case "privacy":
      return <PrivacyPage />;
    case "privacy-de":
      return <PrivacyPage lang="de" />;
    case "licences":
      return <LicencesPage />;
    case "accessibility":
      return <AccessibilityPage />;
    case "accessibility-de":
      return <AccessibilityPage lang="de" />;
    case "redirect":
      return <PageLoading />;
    case "none":
      return <NotFound path={path} />;
  }
}

/** The pages whose heads and forms name no organism: each is drawn at once, as its frame has it, and whole when the
 *  organisms arrive. */
const DRAWN_AT_ONCE: ReadonlySet<Route["page"]> = new Set(["convert", "batch", "join", "organisms"]);

function Page() {
  const location = useLocation();
  const { status, error, retry, unknownRequested, organisms, current, notCarried } = useOrganisms();
  const path = location.path;
  const route = routeOf(path);
  const pageName = pageNameOf(path);
  const redirectTo = route.page === "redirect" ? route.to : null;
  useEffect(() => {
    setPageTitle(pageName);
  }, [pageName]);
  useEffect(() => {
    if (redirectTo !== null) navigate(redirectTo + window.location.search, { replace: true });
  }, [redirectTo]);
  // After a change of organism: what of the question the new graph could not take (a release it does not hold, a
  // database it lacks, a gene of the other graph), in one quiet line.
  const lost = notCarried ? (
    <p className="page address-note" role="status">
      Not carried to <em>{organismName(notCarried.organism)}</em>: {notCarried.dropped.join(", ")}.
    </p>
  ) : null;
  // What the address holds that the page does not read, in another; an endpoint, whose words are its parameters, says it
  // itself (pages/ReferencePage.tsx). The line's code comes with such an address alone.
  const reads = pageNamed(route.page)?.reads;
  const unknown =
    reads && unknownWords(location.search, reads).length ? (
      <ErrorBoundary part="What is said of the address" resetKey={path}>
        <Suspense fallback={null}>
          <UnknownWords reads={reads} />
        </Suspense>
      </ErrorBoundary>
    ) : null;
  if (route.page === "home") {
    // The home paints its words at once; its picture comes when the organisms (and then its data) arrive. Where the
    // organisms cannot be read, the words stand and the failure is said under them.
    return (
      <ErrorBoundary part="This page" resetKey={path} framed>
        {unknown}
        {pageOf(route, path)}
        {status === "failed" && error ? (
          <div className="page">
            <ErrorPanel error={error} onRetry={retry} context="The list of organisms" />
          </div>
        ) : null}
      </ErrorBoundary>
    );
  }
  const page = <Part path={path}>{pageOf(route, path)}</Part>;
  // An endpoint's form asks of an organism; the other pages of text need none.
  if (route.page === "endpoint")
    return (
      <>
        {unknownRequested !== null && current ? (
          <div className="notice page" role="status">
            <p>
              {notHeldTitle(unknownRequested)} The examples here are of {spoken(current.organism)} data.
            </p>
          </div>
        ) : null}
        {lost}
        {page}
      </>
    );
  if (!pageNamed(route.page)?.graph) return page;
  if (status === "failed" && error) {
    return (
      <div className="page">
        <ErrorPanel error={error} onRetry={retry} context="The list of organisms" level={1} />
        <EndedLine returns />
      </div>
    );
  }
  if (status === "loading" && DRAWN_AT_ONCE.has(route.page)) {
    // In the place it keeps when the organisms have arrived (the last of two), so nothing of it is drawn anew.
    return (
      <>
        {null}
        {unknown}
        {page}
      </>
    );
  }
  if (status === "loading") {
    return (
      <div className="page" aria-busy="true">
        <p className="visually-hidden">Loading the organisms…</p>
      </div>
    );
  }
  if (!organisms.length) {
    return (
      <div className="page">
        <div className="notice" role="status">
          <h1 className="notice__title">This server has no organism</h1>
          <p>Its graphs are not loaded yet, or none is configured. Ask again in a moment.</p>
          <div className="notice__actions">
            <Button onClick={retry}>Ask again</Button>
          </div>
        </div>
      </div>
    );
  }
  // An organism the server does not hold is not answered from another's data, on any page.
  if (unknownRequested !== null)
    return (
      <Part path={path}>
        <OrganismNotHeld asked={unknownRequested} />
      </Part>
    );
  return (
    <>
      {lost}
      {unknown}
      {page}
    </>
  );
}

/** How long the focus waits for the link that led away from a page the reader is back on, before it goes to the page's
 *  heading (ms): a link in what is drawn with the page, a list's rows among it, is there within a few frames. */
const LINK_WAIT_MS = 1000;

/** A route change (another path, not another query of the same page) moves the focus to the new page's heading, as
 *  a page load would put a reader at the top; the first page of a visit is left as the browser opens it. Back and
 *  Forward put it on the link that led away, so that the keyboard goes on from the reader's place. */
function useRouteFocus(path: string): void {
  const previous = useRef<string | null>(null);
  useEffect(() => {
    const first = previous.current === null;
    if (previous.current === path) return;
    previous.current = path;
    const main = () => document.getElementById("main");
    const link = linkLeftBy();
    if (link !== null && !first)
      return focusWhenThere(main, linksTo(link.to), { nth: link.nth, timeout: LINK_WAIT_MS, otherwise: "h1" });
    // An address with a fragment (`/privacy#browser`) is a place on the page: it is brought into view and
    // focused once it is drawn (it may come after the page's head), at the first page of a visit too, where the
    // browser's own scroll to it would find it not drawn yet.
    const target = fragmentTarget();
    if (target) return focusWhenThere(main, target);
    return first ? undefined : focusWhenThere(main, "h1");
  }, [path]);
}

/** After the page was reloaded to fetch the site's current code (lib/chunks.ts): said once. */
function ReloadNotice() {
  const [shown, setShown] = useState(reloadToSay);
  useEffect(reloadSaid, []);
  if (!shown) return null;
  return (
    <div className="notice page reload-notice" role="status">
      <p>
        A part of this page’s code could not be fetched (the site may have been updated since the page was opened), so
        the page was reloaded once to fetch the site’s current code. What you had typed is kept.
      </p>
      <div className="notice__actions">
        <Button
          onClick={() => {
            setShown(false);
          }}
        >
          Dismiss
        </Button>
      </div>
    </div>
  );
}

function Main() {
  const location = useLocation();
  useRouteFocus(location.path);
  return (
    <main id="main" tabIndex={-1}>
      <ReloadNotice />
      <Page />
    </main>
  );
}

export function App() {
  return (
    <OrganismsProvider>
      <ReleaseDatesProvider>
        <a lang="en" className="skip" href="#main">
          Skip to the content
        </a>
        <Consent />
        <Masthead />
        <TurnWait />
        <PrintHead />
        <Main />
        <SiteFooter />
        <Announcer />
      </ReleaseDatesProvider>
    </OrganismsProvider>
  );
}
