// What a printed page says of itself (DESIGN.md, "Print"), so that a sheet found on a desk can be traced and asked
// again: the version of IDTrack that answered, the organism and the Ensembl release of its graph where the page works in
// one, the day, and the page's address. On the screen it is not drawn.
import { usePrinting } from "../../lib/printing";
import { dayWords } from "../../lib/site/dates";
import { organismName } from "../../lib/organismNames";
import { useOrganisms } from "../../lib/organisms";
import { useLocation } from "../../lib/router";
import { routeOf } from "../../lib/routes";
import { pageNamed } from "../../lib/pages";

export function PrintHead() {
  const printing = usePrinting();
  const { version, current } = useOrganisms();
  const { path } = useLocation();
  if (!printing) return null;
  const graph = current && pageNamed(routeOf(path).page)?.graph ? current : null;
  return (
    <div lang="en" className="print-head">
      <strong>IDTrack{version ? ` ${version.idtrack_version}` : ""}</strong>
      {graph ? (
        <span>
          <em>{organismName(graph.organism)}</em>, Ensembl {graph.snapshot_release}
        </span>
      ) : null}
      <span className="print-head__day">{dayWords(new Date())}</span>
      <span className="print-head__address">{window.location.href}</span>
    </div>
  );
}
