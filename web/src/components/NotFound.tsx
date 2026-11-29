// The page of an address that is not a page of IDTrack (served with 404), and the figure every "no such" state shares
// (an address, a graph the server does not hold). Once the graph in view's lineages are read (`GET .../lineages`, a
// size the server holds ready), the page shows a real thread that ends: the first id of the answer whose history stops
// before the graph's last release (lib/site/endedThread.ts), drawn with the threads round it, and the sentence names
// it ("Like ENSG…, last seen in Ensembl 59, …") with a way to its history. Without script, while the lineages are read
// or where they cannot be, the site's one figure of an ended line (lib/site/motif.ts) and its sentence stand instead:
// no id is named that the server did not send. Where the address's last part reads as an identifier, one line offers
// to convert it; then the way back: the site's four sections as the masthead names them (A list and Names are Convert's
// own tabs), each link carrying the organism in view as every link of the shell does. Before any script has run the
// server sends this page as its frame (src/prerender.tsx), the address written in by the server: the title, the
// sentence, the figure of an ended line and the way back.
import "../styles/notfound.css";
import { useLayoutEffect, useMemo, useRef } from "react";
import { api } from "../api/client";
import { layoutLineages, type LineageLayout } from "../lib/explore/lineageLayout";
import { reducedMotion } from "../lib/motion";
import { useOrganisms } from "../lib/organisms";
import { organismName } from "../lib/organismNames";
import { href } from "../lib/router";
import { endedThread, ENDED_LIMIT, roundThread, type EndedThread } from "../lib/site/endedThread";
import { MOTIF_ENDED as E, MOTIF_LINES, MOTIF_VIEW } from "../lib/site/motif";
import { useRequest } from "../lib/useRequest";
import { ReleaseTicks } from "./figure/axis";
import { Plate } from "./figure/Plate";
import { assemblyBands, releaseScale } from "./figure/releases";
import { useWidth } from "./figure/useWidth";
import { readInks, watchTheme } from "./figure/canvas";
import { createStrip, flatFrame, placer } from "./explore/field";
import { Link, Mono } from "./ui";

const SECTIONS: [string, string][] = [
  ["/convert", "Convert"],
  ["/organisms", "Explore"],
  ["/method", "Method"],
  ["/developers", "API"],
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

/** The strip's height and its room round the threads, px (a phone's: `PHONE_H`). */
const STRIP_H = 128;
const PHONE_H = 88;
const PAD = 8;
/** The release rule's room under the strip, px. */
const RULE_H = 26;

interface Ended {
  organism: string;
  thread: EndedThread;
  /** The thread and those round it, laid out as the home lays its field, and the thread's place there. */
  layout: LineageLayout;
  index: number;
}

/** The thread that ends, of the graph in view, read from its lineages (shared with every page that asks the same
 *  answer): null while they are read, where they cannot be, or where no id of them ends before the last release. */
function useEndedThread(): Ended | null {
  const { current } = useOrganisms();
  const organism = current?.organism ?? null;
  const lineages = useRequest(
    organism === null ? null : `lineages|${organism}|${String(ENDED_LIMIT)}`,
    (signal, fresh) => api.lineages(organism ?? "", ENDED_LIMIT, { signal, fresh }),
  );
  const eras = useMemo(
    () =>
      current
        ? assemblyBands(current)
            .slice(1)
            .map((b) => b.first)
        : [],
    [current],
  );
  const body = lineages.state === "done" ? lineages.answer.data : null;
  return useMemo(() => {
    if (!body || organism === null || body.organism !== organism) return null;
    const thread = endedThread(body);
    if (!thread) return null;
    const round = roundThread(body, thread);
    return { organism, thread, layout: layoutLineages(round.body, eras), index: round.index };
  }, [body, organism, eras]);
}

/** The thread that ends among those round it: the strip of the field (components/hero/field.ts, a 2D canvas, shown
 *  from the left once), the thread in `--thread-3` and the others in the context's ink, a cap at its last release, the
 *  release rule under them; set in a plate that signs its request. */
function EndedFigure({ ended }: { ended: Ended }) {
  const { ref: measure, width } = useWidth<HTMLDivElement>(960);
  const host = useRef<HTMLDivElement>(null);
  const cap = useRef<SVGLineElement>(null);
  const phone = width < 640;
  const h = phone ? PHONE_H : STRIP_H;
  const { layout, index, thread, organism } = ended;
  const frame = flatFrame(PAD, Math.max(PAD + 1, width - PAD), PAD, h - PAD);
  const n = layout.releases.length;
  const k = layout.releases.indexOf(thread.last);
  const share = n > 1 ? k / (n - 1) : 0;
  const end = placer(frame)(share, layout.y[index * n + k] ?? 0);
  // The rule's releases at the strip's places (the strip spaces its releases evenly, end to end).
  const step = (frame.near.x - frame.far.x) / Math.max(1, n - 1);
  const scale = releaseScale(layout.releases, frame.far.x - step / 2, frame.far.x - step / 2 + n * step);
  useLayoutEffect(() => {
    const element = host.current;
    if (!element || width < 2) return;
    const canvas = document.createElement("canvas");
    canvas.className = "notfound__canvas";
    canvas.setAttribute("aria-hidden", "true");
    element.prepend(canvas);
    const reduced = reducedMotion();
    const strip = createStrip(canvas, layout, { reduced, strong: [index], tone: "context" });
    strip.setColours(readInks(element));
    strip.resize(width, h, flatFrame(PAD, Math.max(PAD + 1, width - PAD), PAD, h - PAD));
    // The cap stands when the strip's reveal from the left reaches it (the reveal's 900 ms), once.
    const capAnimation =
      reduced || typeof cap.current?.animate !== "function"
        ? null
        : cap.current.animate([{ opacity: 0 }, { opacity: 1 }], {
            delay: 900 * share,
            duration: 160,
            fill: "backwards",
          });
    const stopTheme = watchTheme(() => {
      strip.setColours(readInks(element));
    });
    return () => {
      stopTheme();
      capAnimation?.cancel();
      strip.destroy();
      canvas.remove();
    };
  }, [layout, index, width, h, share]);
  const others = layout.ids.length - 1;
  return (
    <Plate
      className="notfound__plate"
      claim={
        <>
          <Mono>{thread.id}</Mono> among {String(others)} gene ids of the <em>{organismName(organism)}</em> graph
        </>
      }
      request={`GET /api/v1/organisms/${organism}/lineages?limit=${String(ENDED_LIMIT)}`}
      summary={`${thread.id}, active from release ${String(thread.first)} to ${String(thread.last)}, drawn among the ${String(others)} gene ids beside it in the graph's lineages; the graph runs to release ${String(layout.releases[n - 1] ?? thread.last)}.`}
      rule={
        // The rule carries no row of years: on this first screen the dates would add numbers (they never do).
        <svg className="notfound__rule" width={width} height={RULE_H} aria-hidden="true" focusable="false">
          <ReleaseTicks scale={scale} y={2} releases={layout.releases} bounds={[0, width]} />
        </svg>
      }
    >
      <div ref={measure} className="notfound__drawing">
        <div ref={host} className={`notfound__strip${phone ? " notfound__strip--small" : ""}`}>
          <svg className="notfound__marks" width={width} height={h} aria-hidden="true" focusable="false">
            <line ref={cap} className="notfound__end" x1={end.x} x2={end.x} y1={end.y - 6} y2={end.y + 6} />
          </svg>
        </div>
      </div>
    </Plate>
  );
}

/** The sentence of the page: with a thread that ends, it is named; else the address is likened to one. */
function Sentence({ path, ended }: { path: string; ended: Ended | null }) {
  if (!ended)
    return (
      <p className="lede">
        The address <Mono>{asTyped(path)}</Mono> leads to no page of IDTrack. Like an identifier at its last release, it
        ends here.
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
  const { current } = useOrganisms();
  const keep = current ? { organism: current.organism } : {};
  return (
    <div className="page notfound">
      <header className="page-head notfound__head">
        <h1>No such page</h1>
        <Sentence path={path} ended={ended} />
        {identifier ? (
          <p className="notfound__offer">
            <Link to={href("/convert", { ...keep, id: identifier })}>
              Convert <Mono>{identifier}</Mono>
            </Link>
          </p>
        ) : null}
      </header>
      <div className="notfound__figure-room">{ended ? <EndedFigure ended={ended} /> : <NoSuchFigure />}</div>
      <nav aria-label="The pages of IDTrack">
        <ul className="notfound__sections">
          {/* Offered, the conversion of the address stands for the Convert section (it opens that page). */}
          {SECTIONS.filter(([to]) => !identifier || to !== "/convert").map(([to, name]) => (
            <li key={to}>
              <Link to={href(to, keep)} className="notfound__link">
                {name}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
    </div>
  );
}
