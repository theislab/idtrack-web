// The shell: the header with the organism and the navigation, the page of the address, the footer. Every part that
// can fail is inside an error boundary (the page, keyed by its address; the load monitor), so that a failure is said
// in its place and never leaves a white page; a route change moves the focus to the new page's heading.
import { Suspense, useEffect, useRef, useState, type ReactNode } from "react";
import { Announcer } from "./components/Announcer";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { ErrorPanel } from "./components/ErrorPanel";
import { Consent } from "./components/shell/Consent";
import { ConvertSections, Masthead } from "./components/shell/Masthead";
import { SiteFooter } from "./components/shell/SiteFooter";
import { Button, Mono, Skeleton } from "./components/ui";
import { takeReloadNotice } from "./lib/chunks";
import { focusWhenThere, fragmentTarget } from "./lib/focus";
import { organismName } from "./lib/organismNames";
import { useWait } from "./lib/pending";
import { OrganismsProvider, useOrganisms } from "./lib/organisms";
import { ReleaseDatesProvider } from "./lib/releaseDatesContext";
import { routeOf } from "./lib/routes";
import { navigate, useLocation } from "./lib/router";
import { organismLike, pageNameOf, setPageTitle } from "./lib/title";
import { HomePage } from "./pages/HomePage";
import {
  AccessibilityPage,
  ApiPage,
  BatchPage,
  ConvertPage,
  GenePage,
  LegalPage,
  LicencesPage,
  MethodPage,
  NamesPage,
  NotFound,
  OrganismPage,
  OrganismsIndex,
  PrivacyPage,
} from "./lib/pageParts";

/** While a page's code loads: the page's frame, as tall as a screen, so the footer does not jump. */
function PageLoading() {
  // The page's code is a request in hand for as long as this frame stands (React draws it while the code loads).
  useWait();
  return (
    <div className="page page--loading" aria-busy="true">
      <p className="visually-hidden">Loading the page…</p>
      <Skeleton width="20%" height={12} />
      <Skeleton width="55%" height={40} className="skeleton--gap" />
      <Skeleton width="100%" height={320} className="skeleton--gap" />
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

/** One of the site's own pages (in English or German), or null for any other page. */
function sitePage(page: string): ReactNode {
  const lang = page.endsWith("-de") ? "de" : "en";
  if (page === "legal" || page === "legal-de") return <LegalPage lang={lang} />;
  if (page === "privacy" || page === "privacy-de") return <PrivacyPage lang={lang} />;
  if (page === "licences") return <LicencesPage />;
  if (page === "accessibility" || page === "accessibility-de") return <AccessibilityPage lang={lang} />;
  return null;
}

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
  // Text from an address never speaks in the site's voice: it is quoted only when it reads as an organism's name.
  const unknown = unknownRequested ? (
    <div className="notice notice--danger page" role="alert">
      <p className="notice__title">An organism this server does not hold</p>
      <p>
        {organismLike(unknownRequested) ? (
          <>
            The organism named in the address, “<Mono>{unknownRequested}</Mono>”, is not loaded here
          </>
        ) : (
          "The organism named in the address is not one this server holds"
        )}
        ; the page shows {current ? organismName(current.organism) : "another"} instead. Choose one in the header.
      </p>
    </div>
  ) : null;
  // After a change of organism: what of the question the new graph could not take (a release it does not hold, a
  // database it lacks, a gene of the other graph), in one quiet line.
  const lost = notCarried ? (
    <p className="page carried-note" role="status">
      Not carried to <em>{organismName(notCarried.organism)}</em>: {notCarried.dropped.join(", ")}.
    </p>
  ) : null;
  if (route.page === "none")
    return (
      <Part path={path}>
        <NotFound path={path} />
      </Part>
    );
  if (route.page === "redirect") return <PageLoading />;
  if (route.page === "method")
    return (
      <>
        {unknown}
        {lost}
        <Part path={path}>
          <MethodPage />
        </Part>
      </>
    );
  if (route.page === "developers")
    return (
      <>
        {unknown}
        {lost}
        <Part path={path}>
          <ApiPage />
        </Part>
      </>
    );
  if (route.page === "home") {
    // The home paints its words at once; its picture comes when the organisms (and then its data) arrive. Where the
    // organisms cannot be read, the words stand and the failure is said under them.
    return (
      <ErrorBoundary part="This page" resetKey={path} framed>
        <HomePage />
        {status === "failed" && error ? (
          <div className="page">
            <ErrorPanel error={error} onRetry={retry} context="The list of organisms" />
          </div>
        ) : null}
      </ErrorBoundary>
    );
  }
  // The site's own pages need no organism.
  const site = sitePage(route.page);
  if (site) return <Part path={path}>{site}</Part>;
  if (status === "failed" && error) {
    return (
      <div className="page">
        <ErrorPanel error={error} onRetry={retry} context="The list of organisms" level={1} />
      </div>
    );
  }
  if (status === "loading" && (route.page === "convert" || route.page === "organisms")) {
    // The Convert and Explore pages' heads name no organism: each is drawn at once (Explore's over the head its frame
    // already shows), its form and figures when the organisms arrive (in the place it keeps when they have: the
    // second of two, so nothing of it is drawn anew).
    return (
      <>
        {null}
        <Part path={path}>{route.page === "convert" ? <ConvertPage /> : <OrganismsIndex />}</Part>
      </>
    );
  }
  if (status === "loading") {
    return (
      <div className="page page--loading" aria-busy="true">
        <p className="visually-hidden">Loading the organisms…</p>
        <Skeleton width="30%" height={14} />
        <Skeleton width="60%" height={40} className="skeleton--gap" />
        <Skeleton width="100%" height={180} className="skeleton--gap" />
      </div>
    );
  }
  if (!organisms.length) {
    return (
      <div className="page">
        <div className="notice" role="status">
          <h1 className="notice__title">This server holds no organism</h1>
          <p>Its graphs are not loaded yet, or none is configured. Ask again in a moment.</p>
          <div className="notice__actions">
            <Button onClick={retry}>Ask again</Button>
          </div>
        </div>
      </div>
    );
  }
  let page;
  if (route.page === "convert")
    page = (
      <Part path={path}>
        <ConvertPage />
      </Part>
    );
  else if (route.page === "batch")
    page = (
      <Part path={path}>
        <BatchPage />
      </Part>
    );
  else if (route.page === "names")
    page = (
      <Part path={path}>
        <NamesPage />
      </Part>
    );
  else if (route.page === "organisms")
    page = (
      <Part path={path}>
        <OrganismsIndex />
      </Part>
    );
  else if (route.page === "gene")
    page = (
      <Part path={path}>
        <GenePage />
      </Part>
    );
  else
    page = (
      <Part path={path}>
        <OrganismPage />
      </Part>
    );
  return (
    <>
      {unknown}
      {lost}
      {page}
    </>
  );
}

/** A route change (another path, not another query of the same page) moves the focus to the new page's heading, as
 *  a page load would put a reader at the top; the first page of a visit is left as the browser opens it. */
function useRouteFocus(path: string): void {
  const previous = useRef<string | null>(null);
  useEffect(() => {
    const first = previous.current === null;
    if (previous.current === path) return;
    previous.current = path;
    const main = () => document.getElementById("main");
    // An address with a fragment (`/method#method-evidence`) is a place on the page: it is brought into view and
    // focused once it is drawn (it may come after the page's head), at the first page of a visit too, where the
    // browser's own scroll to it would find it not drawn yet.
    const target = fragmentTarget();
    if (target) return focusWhenThere(main, target);
    return first ? undefined : focusWhenThere(main, "h1");
  }, [path]);
}

/** After the page was reloaded to fetch the site's current code (lib/chunks.ts): said once. */
function ReloadNotice() {
  const [shown, setShown] = useState(takeReloadNotice);
  if (!shown) return null;
  return (
    <div className="notice page reload-notice" role="status">
      <p>
        A part of this page&apos;s code could not be fetched (the site may have been updated since the page was opened),
        so the page was reloaded once to fetch the site&apos;s current code. What you had typed is kept.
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
      <ConvertSections />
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
        <Main />
        <SiteFooter />
        <Announcer />
      </ReleaseDatesProvider>
    </OrganismsProvider>
  );
}
