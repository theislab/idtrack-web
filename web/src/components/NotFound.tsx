// The page of an address that is not a page of IDTrack (served with 404), and the figure every "no such" state shares
// (an address, a graph the server does not hold). Once the graph in view's lineages are read (`GET .../lineages`, a
// size the server holds ready), the page shows a real thread that ends: an id whose history ends before the graph's
// last release with no successor (lib/site/endedThread.ts), drawn by the visit's draw among all such ids of the
// answer and named only once IDTrack's answer from its last release agrees (`no_conversion`), with the threads round
// it on the plates' one rule: its id and the way to its history stand in the plate's gutter, and the sentence likens
// the address to it ("Like ENSG…, last seen in Ensembl 59, …"). Without script, while the lineages are read or where
// they cannot be, the site's one figure of an ended line (lib/site/motif.ts) and its sentence stand instead: no id is
// named that the server did not send. Where the address's last part reads as an identifier, one line offers to
// convert it; then the way back: the site's four sections as the masthead names them (A list and Names are Convert's
// own tabs), each link carrying the organism in view as every link of the shell does. Before any script has run the
// server sends this page as its frame (src/prerender.tsx), the address written in by the server: the title, the
// sentence, the figure of an ended line and the way back (its style is the entry's: main.tsx).
import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { api } from "../api/client";
import { layoutLineages, type LineageLayout } from "../lib/explore/lineageLayout";
import { nextVisit } from "../lib/hero/visit";
import { reducedMotion } from "../lib/motion";
import { useOrganisms } from "../lib/organisms";
import { organismName } from "../lib/organismNames";
import { href, useLocation } from "../lib/router";
import {
  drawOrder,
  endedThreads,
  ENDED_LIMIT,
  ROUND_PHONE,
  roundThread,
  type EndedThread,
} from "../lib/site/endedThread";
import { usePhone } from "../lib/usePhone";
import { MOTIF_ENDED as E, MOTIF_LINES, MOTIF_VIEW } from "../lib/site/motif";
import { useRequest } from "../lib/useRequest";
import { useYearRow, YEAR_ROW } from "../lib/useYearRow";
import { ReleaseTicks } from "./figure/axis";
import { ruleSpan } from "./figure/gutter";
import type { LegendEntry } from "./figure/legendEntries";
import { Plate } from "./figure/Plate";
import { releaseScale } from "./figure/releases";
import { useWidth } from "./figure/useWidth";
import { readInks, watchTheme } from "./figure/canvas";
import { createStrip, flatFrame, placer, threadEnds, type Strip } from "./explore/field";
import { Link, Mono } from "./ui";

const SECTIONS: [string, string][] = [
  ["/convert", "Convert"],
  ["/organisms", "Explore"],
  ["/method", "Method"],
  ["/developers", "API"],
];

/** Lineages through the releases: the faint ones run on, the one in ink ends (its last release's cap), and a dotted
 *  run marks the releases it never reached. */
function NoSuchFigure() {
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

/** The address as the visitor reads it: its escapes read back (`/gr%C3%B6%C3%9Fe` is `/größe`), where they read. */
function asTyped(address: string): string {
  try {
    return decodeURIComponent(address);
  } catch {
    return address;
  }
}

/** The address quoted: its path and its query as the visitor reads them, never its fragment (the server writes the
 *  same into the frame it sends, frontend.py). */
function useQuoted(path: string): string {
  // Read the location here too, so that the quote follows a change of the address's query.
  useLocation();
  const query = typeof window === "undefined" || path !== window.location.pathname ? "" : window.location.search;
  return asTyped(path + query);
}

/** The strip's height and its room round the threads, px (a phone's: `PHONE_H`). */
const STRIP_H = 128;
const PHONE_H = 88;
const PAD = 8;
/** The release rule's room under the strip, px, without its row of years. */
const RULE_H = 26;
/** The reveal of the strip from the left, once (ms). */
const REVEAL_MS = 900;

interface Ended {
  organism: string;
  thread: EndedThread;
  /** The thread and those round it, laid out as every lineage field is, and the thread's place there. */
  layout: LineageLayout;
  index: number;
}

/** The visit's draw of this page load, taken once: a page drawn again (its frame replaced by the code, the organism
 *  read) keeps the thread it named. */
let drawnVisit: number | null = null;
const pageVisit = () => (drawnVisit ??= nextVisit());

/** The thread that ends, of the graph in view: the ids of its lineages whose history ends (shared with every page
 *  that asks the same answer), taken in the visit's draw's order, the first that IDTrack also answers with no
 *  conversion from its last release; null while they are read and asked, where they cannot be, or where none of the
 *  ids asked ends in IDTrack's answer too. */
function useEndedThread(): Ended | null {
  const { current } = useOrganisms();
  const organism = current?.organism ?? null;
  const [visit] = useState(pageVisit);
  const phone = usePhone();
  const lineages = useRequest(
    organism === null ? null : `lineages|${organism}|${String(ENDED_LIMIT)}`,
    (signal, fresh) => api.lineages(organism ?? "", ENDED_LIMIT, { signal, fresh }),
  );
  const body = lineages.state === "done" && lineages.answer.data.organism === organism ? lineages.answer.data : null;
  const order = useMemo(() => (body ? drawOrder(endedThreads(body), visit) : []), [body, visit]);
  const checked = useRequest(
    body && order.length ? `ended|${body.organism}|${body.content_digest}|${String(visit)}` : null,
    async (signal, fresh) => {
      for (const thread of order) {
        const answer = await api.convert(
          body?.organism ?? "",
          { identifier: thread.id, from_release: thread.last },
          { signal, fresh },
        );
        if (answer.data.status === "no_conversion") return { ...answer, data: thread };
      }
      throw new Error("No id asked ends in IDTrack's answer too.");
    },
  );
  const thread = checked.state === "done" ? checked.answer.data : null;
  return useMemo(() => {
    if (!body || !thread) return null;
    const round = roundThread(body, thread, phone ? ROUND_PHONE : undefined);
    return { organism: body.organism, thread, layout: layoutLineages(round.body), index: round.index };
  }, [body, thread, phone]);
}

/** The Key's two marks, as the strip draws them: the thread that ends (3 px of ink, its cap at its last release) and a
 *  thread round it (a hairline of the context's ink). */
const KEY: LegendEntry[] = [
  {
    key: "ended",
    swatch: (
      <svg className="fig-swatch" width={30} height={16} viewBox="0 0 30 16" aria-hidden="true" focusable="false">
        <line className="notfound__key-ended" x1={2} x2={22} y1={8} y2={8} />
        <line className="notfound__end" x1={22} x2={22} y1={2.5} y2={13.5} />
      </svg>
    ),
    lights: "ended",
    text: "The id that ends, through its active releases to its last, with no successor",
  },
  {
    key: "context",
    swatch: (
      <svg className="fig-swatch" width={30} height={16} viewBox="0 0 30 16" aria-hidden="true" focusable="false">
        <line className="notfound__key-context" x1={2} x2={28} y1={8} y2={8} />
      </svg>
    ),
    text: "Another gene id of the graph, beside it in the lineages",
  },
];

/** The thread that ends among those round it, on the plates' one rule (`ruleSpan`): the strip of the field
 *  (components/explore/field.ts, a 2D canvas the size of its box at every pixel density), the thread in `--thread-3` and
 *  the others in the context's ink, a cap at its last release; in the gutter at the thread's height its id and the way
 *  to its history (above the strip on a phone); the release rule with its row of years under them; set in a plate
 *  that signs its request. The canvas is made once for the thread and resized in place, and the strip is shown from
 *  the left once, 900 ms, when it is first painted. */
function EndedFigure({ ended }: { ended: Ended }) {
  const { ref: measure, width: measured } = useWidth<HTMLDivElement>(960);
  const width = Math.max(240, measured);
  const host = useRef<HTMLDivElement>(null);
  const cap = useRef<SVGLineElement>(null);
  const strip = useRef<Strip | null>(null);
  const { gutter, x0: plotX } = ruleSpan(width);
  const phone = gutter === 0;
  const plotW = width - plotX;
  const h = phone ? PHONE_H : STRIP_H;
  const { layout, index, thread, organism } = ended;
  const n = layout.releases.length;
  const step = plotW / Math.max(1, n);
  const frame = useMemo(
    () => flatFrame(plotX + step / 2, plotX + plotW - step / 2, PAD, h - PAD),
    [plotX, plotW, step, h],
  );
  const place = placer(frame);
  const at = (release: number) => {
    const k = Math.max(0, layout.releases.indexOf(release));
    return place(n > 1 ? k / (n - 1) : 0, layout.y[index * n + k] ?? 0);
  };
  // The cap stands where the thread ends: at the right edge of its last release (the boundary after it, where Ensembl's
  // history of it stops), as the strip draws the thread there (field.ts, `threadEnds`), a bar of 11 by 2 px on whole
  // pixels.
  const last = at(thread.last);
  const end = { x: Math.round(threadEnds(layout, frame, thread.last).right), y: Math.round(last.y) };
  const start = at(thread.first);
  const scale = releaseScale(layout.releases, 0, plotW);
  const years = useYearRow(layout.releases, plotW);
  // What the strip's effect reads when it runs (the size it is first painted at, where its reveal reaches the cap).
  const reached = Math.min(1, Math.max(0, end.x / width));
  const size = useRef({ width, h, frame, reached });
  useLayoutEffect(() => {
    size.current = { width, h, frame, reached };
  });
  // The canvas and its strip, once for the thread: painted at once, then shown from the left once (and the cap with
  // the reveal when it reaches it).
  useLayoutEffect(() => {
    const element = host.current;
    if (!element) return;
    const canvas = document.createElement("canvas");
    canvas.className = "notfound__canvas";
    canvas.setAttribute("aria-hidden", "true");
    element.prepend(canvas);
    const reduced = reducedMotion();
    const animations: Animation[] = [];
    const reveal = () => {
      if (reduced || typeof canvas.animate !== "function") return;
      const { reached } = size.current;
      animations.push(
        canvas.animate([{ clipPath: "inset(0 100% 0 0)" }, { clipPath: "inset(0 0 0 0)" }], {
          duration: REVEAL_MS,
          easing: "linear",
          fill: "backwards",
        }),
      );
      const line = cap.current;
      if (line && typeof line.animate === "function")
        animations.push(
          line.animate([{ opacity: 0 }, { opacity: 1 }], {
            delay: REVEAL_MS * reached,
            duration: 160,
            fill: "backwards",
          }),
        );
    };
    let first = true;
    const made = createStrip(canvas, layout, {
      // Its Key names the ended thread and the hairline: no tick of the history hue is drawn.
      ticks: false,
      reduced: true,
      strong: [index],
      painted: () => {
        if (!first) return;
        first = false;
        reveal();
      },
    });
    strip.current = made;
    made.setColours(readInks(element));
    made.resize(size.current.width, size.current.h, size.current.frame);
    const stopTheme = watchTheme(() => {
      made.setColours(readInks(element));
    });
    return () => {
      stopTheme();
      for (const a of animations) a.cancel();
      made.destroy();
      strip.current = null;
      canvas.remove();
    };
  }, [layout, index]);
  // A change of width or height resizes the strip in place: painted again at once, never shown again.
  useLayoutEffect(() => {
    strip.current?.resize(width, h, frame);
  }, [width, h, frame]);
  const others = layout.ids.length - 1;
  const history = (
    <Link
      to={href("/convert", { organism, id: thread.id, from: String(thread.last) })}
      className="notfound__history"
      label={`Its history: ${thread.id}`}
    >
      Its history
    </Link>
  );
  // The gutter's label stands at the thread's height at its first release, inside the strip.
  const labelTop = Math.min(Math.max(0, start.y - 8), h - 40);
  return (
    <Plate
      className="notfound__plate"
      claim={
        <>
          An ended id among {String(others)} <em>{organismName(organism)}</em> gene ids
        </>
      }
      request={`GET /api/v1/organisms/${organism}/lineages?limit=${String(ENDED_LIMIT)}`}
      legend={KEY}
      summary={`${thread.id}, active from release ${String(thread.first)} to ${String(thread.last)}, with no successor, drawn among the ${String(others)} gene ids beside it in the graph's lineages; the graph runs to release ${String(layout.releases[n - 1] ?? thread.last)}.`}
      rule={
        <svg
          className="notfound__rule"
          width={width}
          height={RULE_H + YEAR_ROW}
          viewBox={`0 0 ${String(width)} ${String(RULE_H + YEAR_ROW)}`}
          aria-hidden="true"
          focusable="false"
        >
          <g transform={`translate(${String(plotX)},0)`}>
            <ReleaseTicks scale={scale} y={2} releases={layout.releases} bounds={[0, plotW]} years={years} />
          </g>
        </svg>
      }
    >
      <div ref={measure} className="notfound__drawing">
        {phone ? (
          <p className="notfound__lane">
            <span className="mono notfound__lane-id" aria-hidden="true">
              {thread.id}
            </span>
            {history}
          </p>
        ) : null}
        <div ref={host} className={`notfound__strip${phone ? " notfound__strip--small" : ""}`}>
          <svg className="notfound__marks" width={width} height={h} aria-hidden="true" focusable="false">
            <line
              ref={cap}
              className="notfound__end"
              data-glyph="ended"
              x1={end.x}
              x2={end.x}
              y1={end.y - 5.5}
              y2={end.y + 5.5}
            />
          </svg>
          {phone ? null : (
            <p className="notfound__lane notfound__lane--gutter" style={{ top: labelTop, width: gutter - 24 }}>
              <span className="mono notfound__lane-id" aria-hidden="true">
                {thread.id}
              </span>
              {history}
            </p>
          )}
        </div>
      </div>
    </Plate>
  );
}

/** The lines the sentence held as the page arrived (the frame's form, the address likened to an ended line), kept as
 *  its least height once a thread is named, so the figure and the way back under it do not move when the shorter form
 *  takes its place; forgotten when the window's width changes. */
function useArrivalLines(ended: boolean) {
  const ref = useRef<HTMLParagraphElement>(null);
  const [lines, setLines] = useState<number | null>(null);
  useLayoutEffect(() => {
    const p = ref.current;
    if (ended || !p) return;
    const line = parseFloat(getComputedStyle(p).lineHeight);
    if (line > 0) setLines(Math.round(p.getBoundingClientRect().height / line));
  }, [ended]);
  useLayoutEffect(() => {
    let width = window.innerWidth;
    const forget = () => {
      if (window.innerWidth === width) return;
      width = window.innerWidth;
      setLines(null);
    };
    window.addEventListener("resize", forget);
    return () => {
      window.removeEventListener("resize", forget);
    };
  }, []);
  return { ref, style: ended && lines ? { minHeight: `${String(lines)}lh` } : undefined };
}

/** The sentence of the page: with a thread that ends, it is named; else the address is likened to one. */
function Sentence({ address, ended }: { address: string; ended: Ended | null }) {
  const { ref, style } = useArrivalLines(ended !== null);
  if (!ended)
    return (
      <p ref={ref} className="lede">
        The address <Mono>{address}</Mono> leads to no page of IDTrack. Like an identifier at its last release, it ends
        here.
      </p>
    );
  const { thread } = ended;
  return (
    <p ref={ref} className="lede notfound__sentence" style={style}>
      Like <Mono>{thread.id}</Mono>, last seen in Ensembl <Mono>{thread.last}</Mono>, the address <Mono>{address}</Mono>{" "}
      ends here.
    </p>
  );
}

/** The figure of a page that is not here (an address, a graph this server does not hold): a real thread that ends, on
 *  its plate, or the motif while it comes. */
export function NotFoundFigure() {
  const ended = useEndedThread();
  return <div className="notfound__figure-room">{ended ? <EndedFigure ended={ended} /> : <NoSuchFigure />}</div>;
}

export function NotFound({ path }: { path: string }) {
  const address = useQuoted(path);
  const identifier = identifierIn(path);
  const ended = useEndedThread();
  const { current } = useOrganisms();
  const keep = current ? { organism: current.organism } : {};
  return (
    <div className="page notfound">
      <header className="page-head notfound__head">
        <h1>No such page</h1>
        <Sentence address={address} ended={ended} />
        {identifier ? (
          <p className="notfound__offer">
            <Link to={href("/convert", { ...keep, id: identifier })}>
              Convert <Mono>{identifier}</Mono>
            </Link>
          </p>
        ) : null}
      </header>
      <NotFoundFigure />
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
