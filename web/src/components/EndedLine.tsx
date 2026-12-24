// The site's one figure of an ended line (lib/site/motif.ts), as wide as its column: lineages through the releases, the
// faint ones running on, the one in ink ending at its last release's cap, and dots where it never was. `returns`: the
// line comes back after its gap (the server does not answer now), as on the page of maintenance.
import { MOTIF_ENDED as E, MOTIF_LINES, MOTIF_VIEW } from "../lib/site/motif";

export function EndedLine({ returns = false }: { returns?: boolean }) {
  const cap = (x: number) => <line className="notfound__cap" x1={x} x2={x} y1={E.y - E.cap} y2={E.y + E.cap} />;
  return (
    <svg
      className="notfound__figure"
      viewBox={`${String(MOTIF_VIEW.x)} 0 ${String(MOTIF_VIEW.width)} ${String(MOTIF_VIEW.height)}`}
      aria-hidden="true"
      focusable="false"
    >
      {MOTIF_LINES.map((l) => (
        <line key={l.y} className="notfound__faint" x1={l.x0} x2={l.x1} y1={l.y} y2={l.y} />
      ))}
      <line className="notfound__ended" x1={E.x0} x2={E.end} y1={E.y} y2={E.y} />
      {cap(E.end)}
      <line className="notfound__after" x1={E.end + 8} x2={returns ? E.back - 8 : E.x1} y1={E.y} y2={E.y} />
      {returns ? (
        <g className="notfound__back">
          {cap(E.back)}
          <line x1={E.back} x2={E.x1} y1={E.y} y2={E.y} />
        </g>
      ) : null}
    </svg>
  );
}
