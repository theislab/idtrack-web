// The footer (DESIGN.md, "The masthead and the footer"): two quiet lines, open, the same on every page. At the left,
// under the masthead's mark, what the site runs (IDTrack's version and the Ensembl release its graphs reach, as the
// server states them) and who makes it; from the column's fifth axis the ways on: About, Docs, API, GitHub, PyPI and
// the server's load, and under them the site's own pages and, where the server counts visits, the way back to the
// question about it.
import { docsPage, IDTRACK_PACKAGE, IDTRACK_SOURCE } from "../../lib/links";
import { useOrganisms } from "../../lib/organisms";
import { href } from "../../lib/router";
import { ServerLoadButton } from "../ServerLoad";
import { SitePageLinks } from "../SitePages";
import { Link, OutLink } from "../ui";
import { ConsentSettings } from "./Consent";

/** The version of IDTrack that answers and the Ensembl release each graph reaches; their room is held until the server
 *  has said them, and stays empty where it does not. */
function Running() {
  const { version } = useOrganisms();
  if (!version) return <>IDTrack</>;
  const releases = [...new Set(version.graphs.map((g) => g.snapshot_release))].sort((a, b) => a - b);
  return (
    <>
      IDTrack {version.idtrack_version}
      {releases.length > 0 ? ` · Ensembl ${releases.join(", ")}` : ""}
    </>
  );
}

export function SiteFooter() {
  const { current } = useOrganisms();
  const keep = current ? { organism: current.organism } : {};
  return (
    <footer lang="en" className="foot">
      <div className="foot__inner">
        <p>
          <Running />
        </p>
        <nav className="foot__links" aria-label="IDTrack">
          <Link to={href("/about", keep)}>About</Link>
          <Link to={href("/docs", keep)}>Docs</Link>
          <Link to={href("/docs/api", keep)}>API</Link>
          <OutLink href={IDTRACK_SOURCE}>GitHub</OutLink>
          <OutLink href={IDTRACK_PACKAGE}>PyPI</OutLink>
          <ServerLoadButton className="foot__press">Server load</ServerLoadButton>
        </nav>
        {/* Who stands behind the tool, as IDTrack's documentation states it (its credits, "Institutional Support"). */}
        <p>
          <OutLink href={docsPage("authors.html#institutional-support")}>Theis Lab, Helmholtz Munich</OutLink>
        </p>
        <nav className="foot__links" aria-label="About this site">
          <SitePageLinks />
          <ConsentSettings />
        </nav>
      </div>
    </footer>
  );
}
