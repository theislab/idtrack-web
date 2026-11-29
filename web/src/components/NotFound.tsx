// The page of an address that is not a page of IDTrack (served with 404), and the figure every "no such" state shares
// (an address, a graph the server does not hold). Once the graph in view's lineages are read (`GET .../lineages`, a
// size the server holds ready), the page shows a real thread that ends: the first id of the answer whose history stops
// before the graph's last release (lib/site/endedThread.ts), drawn with the threads round it, and the sentence names
// it ("Like ENSG…, last seen in Ensembl 59, …") with a way to its history. Without script, while the lineages are read
// or where they cannot be, the site's one figure of an ended line (lib/site/motif.ts) and its sentence stand instead:
// no id is named that the server did not send. Where the address's last part reads as an identifier, one line offers
// to convert it; then the way back: every section of the site, as six links.
import "../styles/notfound.css";
import { useMemo } from "react";
import { assemblyBands } from "./figure/releases";
import { loadLineageLayout } from "../lib/hero/lineageLoad";
import { useOrganisms } from "../lib/organisms";
import { href } from "../lib/router";
import { endedThread, ENDED_LIMIT, type EndedThread } from "../lib/site/endedThread";
import { MOTIF_ENDED as E, MOTIF_LINES, MOTIF_VIEW } from "../lib/site/motif";
import { useRequest } from "../lib/useRequest";
import { Link, Mono } from "./ui";

const SECTIONS: [string, string][] = [
  ["/convert", "Convert"],
  ["/batch", "A list"],
  ["/names", "Names"],
  ["/organisms", "Explore"],
  ["/developers", "API"],
  ["/method", "Method"],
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

/** The thread that ends, of the graph in view: its lineages laid out as the home lays them (shared with the home's
 *  picture where it asked the same), and the rule's id. Null while they are read, or where they cannot be. */
function useEndedThread() {
  const { current } = useOrganisms();
  const organism = current?.organism ?? null;
  const eras = useMemo(() => (current ? assemblyBands(current).slice(1).map((b) => b.first) : []), [current]);
  const lineages = useRequest(
    organism === null ? null : `hero-lineages|${organism}|${String(ENDED_LIMIT)}|${eras.join(",")}`,
    (signal, fresh) => loadLineageLayout(organism ?? "", ENDED_LIMIT, eras, signal, fresh),
  );
  if (lineages.state !== "done" || organism === null) return null;
  const layout = lineages.answer.data;
  const thread = endedThread({
    ids: layout.ids,
    releases: layout.releases,
    active: Array.from({ length: layout.ids.length }, (_, i) => runsOfId(layout.runs, layout.runStart, i)),
  });
  return thread ? { organism, layout, thread } : null;
}

/** An id's runs of active releases from the layout's flat arrays. */
function runsOfId(runs: Int32Array, start: Int32Array, i: number): number[][] {
  const out: number[][] = [];
  for (let k = start[i] ?? 0; k < (start[i + 1] ?? 0); k += 2) out.push([runs[k] ?? 0, runs[k + 1] ?? 0]);
  return out;
}

/** The sentence of the page: with a thread that ends, it is named; else the address is likened to one. */
function Sentence({ path, ended }: { path: string; ended: { organism: string; thread: EndedThread } | null }) {
  if (!ended)
    return (
      <p className="lede">
        The address <Mono>{asTyped(path)}</Mono> leads to no page of IDTrack. Like an identifier at its last release,
        it ends here.
      </p>
    );
  const { thread, organism } = ended;
  return (
    <p className="lede notfound__sentence">
      Like <Mono>{thread.id}</Mono>, last seen in Ensembl <Mono>{thread.last}</Mono>, the address{" "}
      <Mono>{asTyped(path)}</Mono> ends here.{" "}
      <Link to={href("/convert", { organism, id: thread.id, from: String(thread.last) })} className="notfound__history">
        Its history
      </Link>
    </p>
  );
}

export function NotFound({ path }: { path: string }) {
  const identifier = identifierIn(path);
  const ended = useEndedThread();
  return (
    <div className="page notfound">
      <header className="page-head notfound__head">
        <h1>No such page</h1>
        <Sentence path={path} ended={ended} />
        {identifier ? (
          <p className="notfound__offer">
            <Link to={href("/convert", { id: identifier })}>
              Convert <Mono>{identifier}</Mono>
            </Link>
          </p>
        ) : null}
      </header>
      <div className="notfound__plate">
        <NoSuchFigure />
      </div>
      <nav aria-label="The pages of IDTrack">
        <ul className="notfound__sections">
          {/* Offered, the conversion of the address stands for the Convert section (it opens that page). */}
          {SECTIONS.filter(([to]) => !identifier || to !== "/convert").map(([to, name]) => (
            <li key={to}>
              <Link to={to} className="notfound__link">
                {name}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
    </div>
  );
}
