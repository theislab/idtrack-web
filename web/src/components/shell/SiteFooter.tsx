// The footer (DESIGN.md, "Focus, the masthead and the page's edges"): one quiet row at the site's smallest step. At
// rest only the mark, "IDTrack" and its version, and the ways out as single words: Docs, PyPI, GitHub, API, then the
// site's own pages (Legal, Privacy, Licences, Accessibility) and, where the server counts visits, Cookies. The version
// is a fold (a press opens it in place, under the row, and closes it) that holds the rest, flat: the commit, the
// graphs' Ensembl releases and the API's version as the server states them (`GET /api/v1/version`), the licence, who
// develops IDTrack with its credits, `llms.txt`, and this site's and the benchmarks' repositories for reference.
import { useId, useState } from "react";
import { BENCHMARKS_SOURCE, docsPage, IDTRACK_PACKAGE, IDTRACK_SOURCE, SITE_SOURCE } from "../../lib/links";
import { useOrganisms } from "../../lib/organisms";
import { LogoMark } from "../Logo";
import { href } from "../../lib/router";
import { Link, Mono } from "../ui";
import { SitePageLinks } from "../SitePages";
import { FoldChevron } from "../v2/fold";
import { ConsentSettings } from "./Consent";

/** A link that leaves the site: it ends in ↗, and says so to a screen reader. */
function Out({ href: to, children }: { href: string; children: string }) {
  return (
    <a href={to}>
      {children}
      <span aria-hidden="true">&nbsp;↗</span>
      <span className="visually-hidden"> (another site)</span>
    </a>
  );
}

/** What left the footer's surface: the build, the data, the licence, who stands behind the tool, and the sources. */
function About() {
  const { version, facts } = useOrganisms();
  const pending = facts.version === "failed" ? "not read" : "…";
  const releases = version ? [...new Set(version.graphs.map((g) => g.snapshot_release))].join(", ") : null;
  return (
    <dl className="foot__about">
      <div>
        <dt>IDTrack</dt>
        <dd>
          <Mono>{version ? version.idtrack_version : pending}</Mono>
          {version?.idtrack_commit ? (
            <>
              , commit <Mono>{version.idtrack_commit.slice(0, 7)}</Mono>
            </>
          ) : null}
        </dd>
      </div>
      <div>
        <dt>Graphs</dt>
        <dd>
          Ensembl <Mono>{releases ?? pending}</Mono>
        </dd>
      </div>
      <div>
        <dt>API</dt>
        <dd>
          <Mono>{version ? version.api_version : pending}</Mono>
        </dd>
      </div>
      <div>
        <dt>Licence</dt>
        <dd>BSD 3-Clause</dd>
      </div>
      {/* Who stands behind the tool, as IDTrack's documentation states it (its credits, "Institutional Support"). */}
      <div>
        <dt>Developed at</dt>
        <dd>
          the Theis Lab, Institute of Computational Biology, Helmholtz Munich (
          <Out href={docsPage("authors.html#institutional-support")}>credits</Out>)
        </dd>
      </div>
      <div>
        <dt>Sources</dt>
        <dd>
          <Out href={SITE_SOURCE}>this site</Out>, <Out href={BENCHMARKS_SOURCE}>the benchmarks</Out>
        </dd>
      </div>
      <div>
        <dt>For language models</dt>
        <dd>
          <a href="/llms.txt">llms.txt</a>
        </dd>
      </div>
    </dl>
  );
}

export function SiteFooter() {
  const { version, facts, current } = useOrganisms();
  const [open, setOpen] = useState(false);
  const aboutId = useId();
  const pending = facts.version === "failed" ? "not read" : "…";
  const shown = version ? version.idtrack_version : pending;
  return (
    <footer lang="en" className="foot">
      <div className="foot__inner">
        <p className="foot__brand">
          <LogoMark className="foot__mark" />
          <button
            type="button"
            className="foot__fold"
            aria-label={`IDTrack ${shown}`}
            aria-expanded={open}
            aria-controls={aboutId}
            onClick={() => {
              setOpen((o) => !o);
            }}
          >
            <FoldChevron />
            <span className="foot__word">IDTrack</span> <Mono>{shown}</Mono>
          </button>
        </p>
        <nav className="foot__links" aria-label="IDTrack elsewhere">
          <Out href={docsPage()}>Docs</Out>
          <Out href={IDTRACK_PACKAGE}>PyPI</Out>
          <Out href={IDTRACK_SOURCE}>GitHub</Out>
          <Link to={href("/developers", current ? { organism: current.organism } : {})}>API</Link>
        </nav>
        {/* The site's own pages (legal notice, privacy, licences, accessibility), with the cookie settings where the
            site counts visits. */}
        <nav className="foot__legal" aria-label="About this site">
          <SitePageLinks />
          <ConsentSettings />
        </nav>
        <div id={aboutId} className="foot__open" hidden={!open}>
          {open ? <About /> : null}
        </div>
      </div>
    </footer>
  );
}
