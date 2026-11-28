// The page of an address that is not a page of IDTrack (served with 404), and the figure every "no such" state shares
// (an address, a graph the server does not hold): the site's one figure of an ended line (lib/site/motif.ts), lineages
// running on through the releases while one ends in the cap of its last release. Where the address's last part reads
// as an identifier, one line offers to convert it (in place of the Convert section's link); then the way back: every
// section of the site (on a phone, their names alone).
import "../styles/notfound.css";
import { href } from "../lib/router";
import { MOTIF_ENDED as E, MOTIF_LINES, MOTIF_VIEW } from "../lib/site/motif";
import { Link, Mono } from "./ui";

const SECTIONS: [string, string, string][] = [
  ["/convert", "Convert", "One identifier, to another release or database, with the path that led to its answer."],
  ["/batch", "A list", "A list of identifiers at once, with every answer and a table to export."],
  ["/names", "Names", "Every gene a name or a symbol has been attached to, release by release."],
  ["/organisms", "Explore", "The graphs this server holds: their releases, assemblies and databases."],
  ["/developers", "API", "The HTTP API: every endpoint, its parameters and answers, and a console."],
  ["/method", "Method", "How IDTrack reads, walks, ranks and answers, in IDTrack's own words."],
];

/** Lineages through the releases: the faint ones run on, the one in ink ends (its last release's cap), and a dotted
 *  run marks the releases it never reached. */
export function NoSuchFigure() {
  return (
    <svg
      className="notfound__figure fig"
      viewBox={`0 0 ${MOTIF_VIEW.width} ${MOTIF_VIEW.height}`}
      aria-hidden="true"
      focusable="false"
    >
      {MOTIF_LINES.map((l) => (
        <line key={l.y} className="notfound__faint" x1={l.x0} x2={l.x1} y1={l.y} y2={l.y} />
      ))}
      <line className="notfound__ended" x1={E.x0} x2={E.end} y1={E.y} y2={E.y} />
      <line className="notfound__cap" x1={E.end} x2={E.end} y1={E.y - E.cap} y2={E.y + E.cap} />
      <line className="notfound__after" x1={E.end + 8} x2={E.x1} y1={E.y} y2={E.y} />
    </svg>
  );
}

/** The address's last part where it reads as an identifier (one part of at least three characters, a letter and a
 *  digit among them), else null. */
function identifierIn(path: string): string | null {
  const last = asTyped(path).replace(/\/+$/, "").split("/").pop() ?? "";
  return last.length >= 3 && /\p{L}/u.test(last) && /\p{N}/u.test(last) && !/\s/.test(last) ? last : null;
}

/** The address as the visitor typed it: its escapes read back (`/gr%C3%B6%C3%9Fe` is `/größe`), where they read. */
function asTyped(path: string): string {
  try {
    return decodeURIComponent(path);
  } catch {
    return path;
  }
}

export function NotFound({ path }: { path: string }) {
  const identifier = identifierIn(path);
  return (
    <div className="page notfound">
      <header className="page-head notfound__head">
        <p className="eyebrow">Not a page of IDTrack</p>
        <h1>No such page</h1>
        <p className="lede">
          The address <Mono>{asTyped(path)}</Mono> leads to no page of IDTrack. Like an identifier at its last release,
          it ends here; the pages below go on.
        </p>
        {identifier ? (
          <p className="notfound__offer">
            <Link to={href("/convert", { id: identifier })}>
              Convert <Mono>{identifier}</Mono>
            </Link>
          </p>
        ) : null}
      </header>
      <NoSuchFigure />
      <nav aria-label="The pages of IDTrack">
        <ul className="notfound__sections">
          {/* Offered, the conversion of the address stands for the Convert section (it opens that page). */}
          {SECTIONS.filter(([to]) => !identifier || to !== "/convert").map(([to, name, what]) => (
            <li key={to}>
              <Link to={to} className="notfound__link">
                {name}
              </Link>
              <p>{what}</p>
            </li>
          ))}
        </ul>
      </nav>
    </div>
  );
}
