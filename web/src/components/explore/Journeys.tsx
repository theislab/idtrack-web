// The first figure of Explore's stories: the journeys of the graph in view, real identifiers each drawn as its journey
// through the releases over the assembly bands, as this server answered them when it started
// (`GET /organisms/{organism}/showcase`: the page converts nothing itself), the most convoluted first. The figure fills
// a room of its own (the window less the page's head, within bounds), its caption's claim under it with its key one
// press away (a hover card), then a quiet filter and "Draw all"; how to read it, and every journey in words, one press
// away.
import { Suspense, useCallback, useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { StepGlyph } from "../figure/glyphs";
import { Segmented } from "../v2/Segmented";
import type { GraphDescription } from "../../api/types";
import { databaseLabel, isEnsembl } from "../../lib/databases";
import {
  journeyClauses,
  journeyList,
  journeySets,
  legendMarks,
  setReading,
  type Journey,
  type LegendMark,
} from "../../lib/home/journeys";
import { filterChoices, filteredSets, rankedSets, setDatabases, type JourneyFilter } from "../../lib/home/useJourneys";
import { CONVOLUTION_WORDS, journeyStepsText } from "../../lib/path/steps";
import { lazyPart } from "../../lib/lazyPart";
import { organismName } from "../../lib/organismNames";
import { useShowcase } from "../../lib/showcase";
import { ErrorBoundary } from "../ErrorBoundary";
import { ErrorPanel } from "../ErrorPanel";
import type { LegendEntry } from "../figure/legendEntries";
import { Plate } from "../figure/Plate";
import type { JourneysDrawn } from "./JourneysFigure";

// The drawing is its own chunk, asked for at once (beside the showcase), so that its frame stands before the journeys
// arrive.
const JourneysFigure = lazyPart(() => import("./JourneysFigure").then((m) => ({ default: m.JourneysFigure })));
void JourneysFigure.preload();

/** The key of the journeys: the line of a journey, then each kind of mark the journeys drawn hold (only those). */
function legendEntries(marks: readonly LegendMark[]): LegendEntry[] {
  const swatch = (content: ReactNode) => (
    <svg className="fig-swatch" width={30} height={16} viewBox="0 0 30 16" aria-hidden="true">
      {content}
    </svg>
  );
  const of: Record<LegendMark, LegendEntry> = {
    idchange: {
      key: "idchange",
      swatch: swatch(
        <>
          <line x1={2} x2={15} y1={5} y2={5} className="jr-line" />
          <line x1={15} x2={15} y1={5} y2={11} className="jr-stair jr-stair--key" />
          <line x1={15} x2={28} y1={11} y2={11} className="jr-line jr-line--b" />
        </>,
      ),
      text: "another stable id: its own lane on the row in focus",
    },
    version: { key: "version", glyph: "version", text: "new version or replacement" },
    event: { key: "event", glyph: "event", text: "split or merge" },
    fork: {
      key: "fork",
      swatch: swatch(
        <>
          <line x1={4} x2={26} y1={8} y2={8} className="jr-line" />
          <line x1={17} y1={6.5} x2={22} y2={4} className="jr-fork" />
          <line x1={17} y1={6.5} x2={22} y2={1.8} className="jr-fork" />
          <line x1={8} y1={12} x2={13} y2={9.5} className="jr-fork" />
        </>,
      ),
      text: "a stub for each other id a split passed to (above) or a merge received (below), four at most",
    },
    loop: { key: "loop", glyph: "loop", text: "re-mapped to itself" },
    handoff: { key: "handoff", glyph: "handoff", text: "step at an assembly change" },
    handoffEvent: {
      key: "handoffEvent",
      swatch: swatch(<StepGlyph glyph="handoff" x={15} y={8} size="thin" event />),
      text: "a step at an assembly change that is also a split or merge",
    },
    cross: { key: "cross", glyph: "cross", text: "another database" },
    bridge: { key: "bridge", glyph: "bridge", text: "bridge (IDTrack's inference)" },
    back: {
      key: "back",
      swatch: swatch(
        <>
          <line x1={9} x2={28} y1={8} y2={8} className="jr-line" />
          <path d="M13,4.5L9,8L13,11.5" className="jr-arrowhead" />
          <rect x={3} y={5} width={6} height={6} className="jr-end" />
        </>,
      ),
      text: "back in time, to the answer",
    },
    same: { key: "same", swatch: swatch(<path d="M13,2h4V14h-4" className="jr-same" />), text: "same answer" },
  };
  return [{ key: "gene", glyph: "gene-thin", text: "read (○) to answer (■)" }, ...marks.map((m) => of[m])];
}

/** The filter's choices: every journey, or those of one kind (read from each answer's own fields). */
const FILTERS: { value: JourneyFilter; label: string }[] = [
  { value: "all", label: "All" },
  { value: "events", label: "Splits and merges" },
  { value: "bridges", label: "Bridges" },
  { value: "back", label: "Back in time" },
  { value: "databases", label: "Other databases" },
];

/** The height of an element's box, measured before paint and kept current. */
function useHeight<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [height, setHeight] = useState<number | null>(null);
  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return;
    const set = (h: number) => {
      const next = Math.floor(h);
      setHeight((s) => (s !== null && Math.abs(s - next) < 2 ? s : next));
    };
    set(element.getBoundingClientRect().height);
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver((entries) => {
      const entry = entries[entries.length - 1];
      if (entry) set(entry.borderBoxSize[0]?.blockSize ?? entry.contentRect.height);
    });
    observer.observe(element);
    return () => {
      observer.disconnect();
    };
  }, []);
  return [ref, height] as const;
}

/** The height of the plate's signature line at rest, in the room `ref` holds: measured while "More" is folded and
 *  kept while it is open, so that what "More" unfolds goes under the line and never changes what the figure draws. */
function useSignHeight() {
  const ref = useRef<HTMLDivElement>(null);
  const [height, setHeight] = useState<number | null>(null);
  useLayoutEffect(() => {
    const room = ref.current;
    if (!room) return;
    const measure = () => {
      const sign = room.querySelector<HTMLElement>(".plate__sign");
      if (!sign || sign.querySelector(".plate__more")) return;
      const next = Math.ceil(sign.getBoundingClientRect().height);
      setHeight((h) => (h !== null && Math.abs(h - next) < 2 ? h : next));
    };
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    const sign = room.querySelector(".plate__sign");
    if (sign) observer.observe(sign);
    return () => {
      observer.disconnect();
    };
  }, []);
  return [ref, height] as const;
}

/** A journey in words: its identifier, where it is read, its answer, its steps and its bridges (the figure's text
 *  alternative, and the list a reader can open). */
function journeyWords(j: Journey): string {
  const m = j.model;
  if (!m)
    return `${j.identifier}: ${j.error ? `not answered when the server started (${j.error.message})` : "no best answer to draw"}`;
  const r = m.result;
  const read = r.from_databases.filter((d) => !isEnsembl(d));
  return `${r.query_id}, read at release ${r.from_release}${read.length ? ` in ${read.map(databaseLabel).join(", ")}` : ""}: ${[
    ...new Set(m.best.map((c) => c.target)),
  ].join(
    ", ",
  )} at release ${r.to_release}${m.backward ? ", walked back in time" : ""}, ${journeyStepsText(r)}${journeyClauses(j)}`;
}

/** The plate's claim: how many journeys are drawn, of how many kept (a filter) or held, or why none is. */
function JourneysClaim({
  state,
  name,
  count,
}: {
  state: "drawn" | "failed" | "none" | "waiting";
  name: string;
  count: { all: number; kept: number; drawn: number | null; filtered: boolean };
}) {
  const graph = (
    <>
      the <em>{name}</em> graph
    </>
  );
  if (state === "failed") return <>The journeys of {graph}: not drawn, since the server did not give them</>;
  if (state === "none") return <>This server holds no chosen journeys for {graph}</>;
  if (state === "waiting") return <>The journeys of {graph}, drawn when they arrive</>;
  const { all, kept, drawn, filtered } = count;
  const of = filtered ? `${String(kept)} kept` : String(all);
  return (
    <>
      {drawn !== null
        ? `${String(drawn)} of the ${of}`
        : `The ${filtered ? `${String(kept)} kept of the ${String(all)}` : String(all)}`}{" "}
      journeys of {graph}
      {drawn !== null ? ", the most convoluted first" : ""}
    </>
  );
}

/** The journeys of a graph, filling the room the stories give them. */
export function JourneysStory({ graph }: { graph: GraphDescription }) {
  return (
    <section className="journeys-story" aria-label="Journeys of this graph">
      <ErrorBoundary part="The figure of journeys" resetKey={graph.organism}>
        <JourneysOf graph={graph} />
      </ErrorBoundary>
    </section>
  );
}

function JourneysOf({ graph }: { graph: GraphDescription }) {
  const id = useId();
  const answer = useShowcase(graph.organism);
  const [sizerRef, roomHeight] = useHeight<HTMLDivElement>();
  const [roomRef, signHeight] = useSignHeight();
  const [drawn, setDrawn] = useState<JourneysDrawn | null>(null);
  const [listed, setListed] = useState(false);
  const [chosen, setFilter] = useState<JourneyFilter>("all");
  const [drawAll, setDrawAll] = useState(false);
  // How a reader reaches a journey: by touch where the primary pointer cannot hover (the caption says so).
  const [touch] = useState(() => typeof window.matchMedia === "function" && window.matchMedia("(hover: none)").matches);
  const onDrawn = useCallback((d: JourneysDrawn) => {
    setDrawn((p) =>
      p?.drawn === d.drawn && p.of === d.of && p.narrow === d.narrow && p.marks.join() === d.marks.join() ? p : d,
    );
  }, []);
  const showcase = answer.state === "done" ? answer.answer.data : null;
  // The sets ranked (the most convoluted journey of each first, the most branched set first), then filtered: only by a
  // kind this graph's journeys hold (a choice that would keep none is not offered).
  const ranked = showcase ? rankedSets(journeySets(showcase)) : null;
  const choices = ranked ? filterChoices(ranked) : ["all" as const];
  const filter = choices.includes(chosen) ? chosen : "all";
  const sets = ranked ? filteredSets(ranked, filter) : null;
  const all = ranked ? journeyList(ranked) : [];
  const kept = sets ? journeyList(sets) : [];
  const name = organismName(graph.organism);
  const endpoint = `GET /api/v1/organisms/${graph.organism}/showcase`;
  const first = graph.releases[0];
  const last = graph.snapshot_release;
  // The figure fills the room less its signature line at rest (what "More" unfolds goes under it, never into it).
  const fit = roomHeight !== null && signHeight !== null ? Math.max(160, roomHeight - signHeight - 12 - 2) : null;
  const listId = `${id}-list`;
  // What the figure reported drawing, while it is of the journeys kept now.
  const shown = drawn !== null && drawn.of === kept.length ? drawn : null;
  const some = shown !== null && shown.drawn < shown.of;
  const filtered = filter !== "all";
  const keyEntries = legendEntries(shown?.marks ?? legendMarks(kept));
  const claim = (
    <JourneysClaim
      state={showcase && all.length ? "drawn" : answer.state === "failed" ? "failed" : showcase ? "none" : "waiting"}
      name={name}
      count={{ all: all.length, kept: kept.length, drawn: some ? shown.drawn : null, filtered }}
    />
  );
  const more =
    showcase && all.length ? (
      <>
        Each is drawn along its best answer&apos;s path through releases {first}–{last}, as this server answered it when
        it started. The journeys of a set share their request&apos;s parameters; {CONVOLUTION_WORDS}, and the sets by
        their most convoluted journey. A journey&apos;s steps are those of its best answer&apos;s path, as the
        answer&apos;s &quot;In words&quot; lists them. At rest the rows are drawn without their ids:{" "}
        {touch
          ? "tap a journey for its ids and steps, again to open it. "
          : "point at a journey for its ids and steps; Enter or a click opens it. "}
        <button
          type="button"
          className="journeys-story__list-toggle"
          aria-expanded={listed}
          aria-controls={listId}
          onClick={() => {
            setListed((o) => !o);
          }}
        >
          {listed ? "Hide the list" : `Every one of the ${String(all.length)} in words`}
        </button>
      </>
    ) : undefined;
  const setsKey =
    ranked?.length && showcase && all.length ? (
      <>
        <p className="cases-key__lead">The sets, with the databases each reads and answers in:</p>
        <ul className="journeys-story__sets">
          {ranked.map((set, s) => (
            <li key={s}>{setDatabases(set, graph.snapshot_release, setReading(set), databaseLabel)}</li>
          ))}
        </ul>
      </>
    ) : undefined;
  return (
    <>
      <div className={`journeys-story__room${drawAll ? " journeys-story__room--all" : ""}`} ref={roomRef}>
        <div className="journeys-story__sizer" ref={sizerRef} aria-hidden="true" />
        <Plate
          claim={claim}
          request={endpoint}
          {...(showcase && all.length ? { legend: keyEntries } : {})}
          {...(setsKey ? { keyExtra: setsKey } : {})}
          {...(more ? { more } : {})}
        >
          <div className="journeys-story__plot">
            {answer.state === "failed" ? (
              <div className="journeys-story__failed" style={fit !== null ? { minHeight: fit } : undefined}>
                <ErrorPanel
                  error={answer.error}
                  onRetry={answer.retry}
                  context="The request for the journeys"
                  level={2}
                />
              </div>
            ) : fit !== null && (sets === null || kept.length) ? (
              // The figure's code, if it is still on its way, is waited for in the figure's own room: nothing else of
              // the page is held back or hidden for it.
              <Suspense fallback={<div style={{ height: fit }} aria-hidden="true" />}>
                <JourneysFigure graph={graph} sets={sets} fit={fit} all={drawAll} onDrawn={onDrawn} />
              </Suspense>
            ) : null}
          </div>
        </Plate>
      </div>
      <div className="journeys-story__tools" hidden={answer.state === "failed" || (showcase !== null && !all.length)}>
        {choices.length > 1 ? (
          <Segmented
            className="journeys-story__filter"
            label="Journeys drawn"
            value={filter}
            onChange={setFilter}
            options={FILTERS.filter((f) => choices.includes(f.value)).map((f) => ({ value: f.value, label: f.label }))}
          />
        ) : null}
        <button
          type="button"
          className="journeys-story__all"
          aria-pressed={drawAll}
          onClick={() => {
            setDrawAll((d) => !d);
          }}
        >
          {drawAll ? "Fit to the screen" : `Draw all ${String(kept.length)}`}
        </button>
      </div>
      {showcase ? (
        <ol
          id={listId}
          className={`journeys-story__list${listed ? "" : " visually-hidden"}`}
          aria-label="The journeys in words"
        >
          {all.map((j) => (
            <li key={`${j.set}-${j.identifier}`}>{journeyWords(j)}</li>
          ))}
        </ol>
      ) : null}
    </>
  );
}
