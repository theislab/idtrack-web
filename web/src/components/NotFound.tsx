// The page of an address that is not a page of IDTrack (served with 404), and the figure every "no such" state shares
// (an address, a graph the server does not hold). Once the graph in view's lineages are read (`GET .../lineages`, a
// size the server holds ready), the page shows a real thread that ends: an id whose history ends before the graph's
// last release with no successor (lib/site/endedThread.ts), drawn by the visit's draw among all such ids of the
// answer and named only once IDTrack's answer from its last release agrees (`unresolved`), with the threads round
// it on the plates' one rule: the plate's claim names it, and its id and the way to its history stand in the gutter.
// While the lineages are read the rule stands in its place; without script, or where they cannot be read, the site's one
// figure of an ended line (lib/site/motif.ts) stands instead: no id is named that the server did not send. The sentence
// is the same in every case. Where the address's last part reads as an identifier, one line offers to
// convert it; then the way back: the site's five sections as the masthead names them, each link carrying the organism in view as every link of the shell does. Before any script has run the
// server sends this page as its frame (src/prerender.tsx), the address written in by the server: the title, the
// sentence, the figure of an ended line and the way back (its style is the entry's: main.tsx).
import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { api } from "../api/client";
import type { GraphDescription } from "../api/types";
import { layoutLineages, type LineageLayout } from "../lib/site/lineageLayout";
import { nextVisit } from "../lib/site/visit";
import { reducedMotion } from "../lib/motion";
import { useOrganisms } from "../lib/organisms";
import { SECTIONS } from "../lib/pages";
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
import { usePhone } from "../lib/useRange";
import { useRequest } from "../lib/useRequest";
import { EndedLine } from "./EndedLine";
import type { LegendEntry } from "./figure/legendEntries";
import { Plate } from "./figure/Plate";
import { PlateWaiting } from "./figure/PlateWaiting";
import { ReleaseRule, type RuleFrame } from "./figure/ReleaseRule";
import { readInks, watchTheme } from "./figure/canvas";
import { ASSEMBLY_KEY } from "./life/legendOf";
import { createStrip, rowY, threadEnds, type Strip } from "./threadStrip";
import { Link, Mono } from "./ui";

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
const STRIP_H = 304;
const PHONE_H = 184;
const PAD = 8;
/** The reveal of the strip from the left, once (ms). */
const REVEAL_MS = 900;

interface Ended {
  graph: GraphDescription;
  thread: EndedThread;
  /** The thread and those round it, laid out, and the thread's place among them. */
  others: number;
  layout: LineageLayout;
  index: number;
}

/** The visit's draw of this page load, taken once: a page drawn again (its frame replaced by the code, the organism
 *  read) keeps the thread it named. */
let drawnVisit: number | null = null;
const pageVisit = () => (drawnVisit ??= nextVisit());

/** The thread that ends, of the graph in view: the ids of its lineages whose history ends (shared with every page
 *  that asks the same answer), taken in the visit's draw's order, the first that IDTrack also answers with no
 *  conversion from its last release. `ended` is null while they are read and asked (`waits` is then the graph whose rule
 *  stands already), where they cannot be, and where none of the ids asked ends in IDTrack's answer too. */
function useEndedThread(): { ended: Ended | null; waits: GraphDescription | null } {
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
        if (answer.data.status === "unresolved") return { ...answer, data: thread };
      }
      throw new Error("No id asked ends in IDTrack’s answer too.");
    },
  );
  const thread = checked.state === "done" ? checked.answer.data : null;
  const waits = lineages.state === "loading" || checked.state === "loading" ? current : null;
  const ended = useMemo(() => {
    if (!current || !body || !thread) return null;
    const round = roundThread(body, thread, phone ? ROUND_PHONE : undefined);
    return {
      graph: current,
      thread,
      layout: layoutLineages(round.body),
      index: round.index,
      others: round.body.ids.length - 1,
    };
  }, [current, body, thread, phone]);
  return { ended, waits };
}

/** The Key's marks, as the strip draws them: the thread that ends (3 px of ink, its cap at its last release) and a
 *  thread round it (a hairline of the context's ink); and the rule's change of assembly. */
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
    text: "The gene ID that ends, from its first release to its last, with no successor on record",
  },
  {
    key: "context",
    swatch: (
      <svg className="fig-swatch" width={30} height={16} viewBox="0 0 30 16" aria-hidden="true" focusable="false">
        <line className="notfound__key-context" x1={2} x2={28} y1={8} y2={8} />
      </svg>
    ),
    text: "Another gene ID, beside it",
  },
  ...ASSEMBLY_KEY,
];

/** The thread that ends among those round it, under the release rule, in a plate. */
function EndedFigure({ ended }: { ended: Ended }) {
  const { graph, thread, others } = ended;
  return (
    <Plate
      className="notfound__plate"
      claim={
        <>
          This gene ID ended too: <Mono>{thread.id}</Mono>, last listed in Ensembl {thread.last}
        </>
      }
      legend={KEY}
      summary={`${thread.id}, active from release ${String(thread.first)} to ${String(thread.last)}, with no successor on record, drawn among ${String(others)} other ${organismName(graph.organism)} gene IDs; the data runs to release ${String(graph.snapshot_release)}.`}
    >
      <ReleaseRule graph={graph}>
        {(frame) => (frame.width > 0 ? <EndedStrip ended={ended} rule={frame} /> : null)}
      </ReleaseRule>
    </Plate>
  );
}

/** The strip (components/threadStrip.ts, a 2D canvas the size of its box at every pixel density) on the
 *  rule's scale: the thread in `--thread-3` and the others in the context's ink, a cap at its last release; in the
 *  gutter at the thread's height its id and the way to its history (above the strip on a phone). The canvas is made once
 *  for the thread and resized in place, and the strip is shown from the left once, 900 ms, when it is first painted. */
function EndedStrip({ ended, rule: { width, gutter, scale } }: { ended: Ended; rule: RuleFrame }) {
  const host = useRef<HTMLDivElement>(null);
  const cap = useRef<SVGLineElement>(null);
  const strip = useRef<Strip | null>(null);
  const phone = gutter === 0;
  const { x0, x1, step } = scale;
  const h = phone ? PHONE_H : STRIP_H;
  const { layout, index, thread, graph } = ended;
  const frame = useMemo(
    () => ({ left: x0 + step / 2, right: x1 - step / 2, top: PAD, bottom: h - PAD }),
    [x0, x1, step, h],
  );
  // The cap stands where the thread ends: at the right edge of its last release (the boundary after it, where Ensembl's
  // history of it stops), as the strip draws the thread there (`threadEnds`), a bar of 11 by 2 px on whole
  // pixels.
  const y = rowY(layout, frame, index);
  const end = { x: Math.round(threadEnds(layout, frame, thread.last).right), y: Math.round(y) };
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
    const made = createStrip(canvas, layout, { strong: index, painted: reveal });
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
  const history = (
    <Link
      to={href("/convert", { organism: graph.organism, id: thread.id, from: String(thread.last) })}
      className="notfound__history"
      label={`Its history: ${thread.id}`}
    >
      Its history
    </Link>
  );
  // The gutter's label stands at the thread's height, inside the strip.
  const labelTop = Math.min(Math.max(0, y - 8), h - 40);
  return (
    <div className="notfound__drawing">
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
  );
}

/** The figure of a page that is not here (an address, a graph this server does not hold): a real thread that ends, on
 *  its plate, whose rule stands while the thread comes; the motif where none can. */
export function NotFoundFigure() {
  const { ended, waits } = useEndedThread();
  return (
    <div className="notfound__figure-room">
      {ended ? <EndedFigure ended={ended} /> : waits ? <PlateWaiting graph={waits} /> : <EndedLine />}
    </div>
  );
}

export function NotFound({ path }: { path: string }) {
  const address = useQuoted(path);
  const identifier = identifierIn(path);
  const { current } = useOrganisms();
  const keep = current ? { organism: current.organism } : {};
  return (
    <div className="page notfound">
      <header className="page-head notfound__head">
        <h1>No such page</h1>
        <p className="lede">
          IDTrack has no page at <Mono>{address}</Mono>.
        </p>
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
          {SECTIONS.filter(({ path }) => !identifier || path !== "/convert").map(({ path, label }) => (
            <li key={path}>
              <Link to={href(path, keep)} className="notfound__link">
                {label}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
    </div>
  );
}
