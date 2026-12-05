// The first figure of Explore's stories: the journeys of the graph in view, real identifiers each drawn as its journey
// (the one path drawing of the site, a row each on one rule), as this server answered them when it started
// (`GET /organisms/{organism}/showcase`: the page converts nothing itself), the most convoluted first, as many as the
// room under the page's head holds. One menu above the drawing chooses the journeys drawn (a kind, every journey) and
// "Draw all"; under it the signature line: the Key (the marks the rows draw), the claim, More (how to read it, and
// every journey in words, each a link to its answer) and the request.
import { Suspense, useCallback, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { GraphDescription } from "../../api/types";
import { databaseLabel, isEnsembl } from "../../lib/databases";
import {
  journeyClauses,
  journeyList,
  journeySets,
  journeysCountWords,
  setReading,
  type Journey,
  type JourneysCount,
} from "../../lib/home/journeys";
import { journeyHref } from "../../lib/home/links";
import { filterChoices, filteredSets, rankedSets, setDatabases, type JourneyFilter } from "../../lib/home/useJourneys";
import { CONVOLUTION_WORDS, journeyStepsText } from "../../lib/path/steps";
import { lazyPart } from "../../lib/lazyPart";
import { organismName } from "../../lib/organismNames";
import { useShowcase } from "../../lib/showcase";
import type { Vocabulary } from "../../lib/vocabulary";
import { useVocabulary } from "../../lib/vocabularyContext";
import { ErrorBoundary } from "../ErrorBoundary";
import { ErrorPanel } from "../ErrorPanel";
import { Plate } from "../figure/Plate";
import { assemblyBands } from "../figure/releases";
import { pathKeyOf } from "../path/key";
import { Menu } from "../v2/Menu";
import type { JourneysDrawn } from "./JourneysFigure";
import { rangeText } from "../../lib/values";

// The drawing is its own chunk, asked for at once (beside the showcase).
const JourneysFigure = lazyPart(() => import("./JourneysFigure").then((m) => ({ default: m.JourneysFigure })));
void JourneysFigure.preload();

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

/** The height of the plate's signature line at rest, in the room `ref` holds: the line alone, without what its Key
 *  and its "More" open under it, so that a figure's size never depends on its own Key or note. */
function useSignHeight() {
  const ref = useRef<HTMLDivElement>(null);
  const [height, setHeight] = useState<number | null>(null);
  useLayoutEffect(() => {
    const room = ref.current;
    if (!room) return;
    const measure = () => {
      const sign = room.querySelector<HTMLElement>(".plate__sign");
      if (!sign) return;
      // The line's own parts (its claim, Key, More and request), never what they open under it.
      const top = sign.getBoundingClientRect().top;
      const parts = [...sign.children].filter((e) => !e.matches(".plate__keyflow, .plate__more"));
      const next = Math.ceil(Math.max(0, ...parts.map((e) => e.getBoundingClientRect().bottom - top)));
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

/** A journey in words after its identifier (which links to its answer in the list): where it is read, its answer,
 *  its steps and its bridges. */
function journeyWords(j: Journey, vocabulary: Vocabulary): string {
  const m = j.model;
  if (!m)
    return `: ${j.error ? `not answered when the server started (${j.error.message})` : "no best answer to draw"}`;
  const r = m.result;
  const read = r.from_databases.filter((d) => !isEnsembl(d));
  const targets = [...new Set(m.best.map((c) => c.target))].join(", ");
  return `, read at release ${r.read_at ? rangeText(r.read_at) : "—"}${read.length ? ` in ${read.map(databaseLabel).join(", ")}` : ""}: ${targets} at release ${String(r.to_release)}${m.backward ? ", walked back in time" : ""}, ${journeyStepsText(r)}${journeyClauses(j, vocabulary)}`;
}

/** The plate's claim: how many journeys are drawn, of how many kept (a filter) or held, or why none is; the count is
 *  the one the figure's accessible name says (`journeysCountWords`). */
function JourneysClaim({
  state,
  name,
  count,
}: {
  state: "drawn" | "failed" | "none" | "waiting";
  name: string;
  count: JourneysCount;
}) {
  const graph = (
    <>
      the <em>{name}</em> graph
    </>
  );
  if (state === "failed") return <>The journeys of {graph}: not drawn, since the server did not give them</>;
  if (state === "none") return <>This server holds no chosen journeys for {graph}</>;
  if (state === "waiting") return <>The journeys of {graph}, drawn when they arrive</>;
  return (
    <>
      {journeysCountWords(count)} journeys of {graph}
      {count.drawn !== null ? ", the most convoluted first" : ""}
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
  const answer = useShowcase(graph.organism);
  const [sizerRef, roomHeight] = useHeight<HTMLDivElement>();
  const [roomRef, signHeight] = useSignHeight();
  const [drawn, setDrawn] = useState<JourneysDrawn | null>(null);
  const [chosen, setFilter] = useState<JourneyFilter>("all");
  const [drawAll, setDrawAll] = useState(false);
  const onDrawn = useCallback((d: JourneysDrawn) => {
    setDrawn((p) =>
      p?.drawn === d.drawn && p.of === d.of && p.rows === d.rows && p.narrow === d.narrow && p.results === d.results
        ? p
        : d,
    );
  }, []);
  const showcase = answer.state === "done" ? answer.answer.data : null;
  // The sets ranked (the most convoluted journey of each first, the most branched set first), then filtered: only by a
  // kind that keeps some of this graph's journeys and not all.
  const vocabulary = useVocabulary();
  const ranked = useMemo(() => (showcase ? rankedSets(journeySets(showcase)) : null), [showcase]);
  const choices = ranked ? filterChoices(ranked) : ["all" as const];
  const filter = choices.includes(chosen) ? chosen : "all";
  const sets = useMemo(() => (ranked ? filteredSets(ranked, filter) : null), [ranked, filter]);
  const all = ranked ? journeyList(ranked) : [];
  const kept = sets ? journeyList(sets) : [];
  const name = organismName(graph.organism);
  const endpoint = `GET /api/v1/organisms/${graph.organism}/showcase`;
  const first = graph.releases[0];
  const last = graph.snapshot_release;
  const bands = useMemo(() => assemblyBands(graph), [graph]);
  // The rows the room holds: the room less the signature line at rest and the menu over the drawing.
  const fit = roomHeight !== null && signHeight !== null ? Math.max(160, roomHeight - signHeight - 48) : null;
  // What the figure reported drawing, while it is of the journeys kept now.
  const shown = drawn !== null && drawn.of === kept.length ? drawn : null;
  const some = shown !== null && shown.drawn < shown.of;
  const filtered = filter !== "all";
  const legend = useMemo(() => (shown ? pathKeyOf(shown.results, "row", bands) : []), [shown, bands]);
  const count: JourneysCount = {
    all: all.length,
    kept: kept.length,
    drawn: some ? shown.drawn : null,
    rows: shown?.rows ?? kept.length,
    filtered,
  };
  const claim = (
    <JourneysClaim
      state={showcase && all.length ? "drawn" : answer.state === "failed" ? "failed" : showcase ? "none" : "waiting"}
      name={name}
      count={count}
    />
  );
  const more =
    showcase && all.length && ranked ? (
      <>
        Each is drawn along its best answer&apos;s path through releases {first}–{last}, as this server answered it when
        it started, on one rule for all of them. The journeys of a set share their request&apos;s parameters;{" "}
        {CONVOLUTION_WORDS}, and the sets by their most convoluted journey. A journey&apos;s steps are those of its best
        answer&apos;s path, as the answer&apos;s &quot;In words&quot; lists them. Every one, with its answer:
        <ol className="journeys-story__list" aria-label="The journeys in words">
          {all.map((j) => (
            <li key={`${String(j.set)}-${j.identifier}`}>
              <a href={journeyHref(graph.organism, ranked[j.set], j.identifier)}>{j.identifier}</a>
              {journeyWords(j, vocabulary)}
            </li>
          ))}
        </ol>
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
  // One menu over the drawing: the journeys drawn (each kind that changes the figure) and "Draw all". A phone draws its
  // first journeys without it (its first screen holds the tabs, the rows and the signature line): every journey stands
  // in More, each a link to its answer.
  const tools =
    shown !== null && all.length && !shown.narrow ? (
      <Menu
        className="journeys-story__menu"
        triggerClassName="journeys-story__trigger"
        label={`${FILTERS.find((f) => f.value === filter)?.label ?? "All"} journeys: the journeys drawn${drawAll ? ", every one" : ""}`}
        trigger={<>{FILTERS.find((f) => f.value === filter)?.label ?? "All"} journeys</>}
      >
        {(close) => (
          <div className="journeys-story__choices">
            {FILTERS.filter((f) => choices.includes(f.value)).map((f) => (
              <button
                key={f.value}
                type="button"
                className="journeys-story__choice"
                aria-pressed={f.value === filter}
                onClick={() => {
                  setFilter(f.value);
                  close();
                }}
              >
                {f.label}
              </button>
            ))}
            <button
              type="button"
              className="journeys-story__choice journeys-story__choice--all"
              aria-pressed={drawAll}
              onClick={() => {
                setDrawAll((d) => !d);
                close();
              }}
            >
              {drawAll ? "Fit to the screen" : `Draw all ${String(kept.length)}`}
            </button>
          </div>
        )}
      </Menu>
    ) : undefined;
  // A showcase none of whose journeys has a best answer draws nothing: one sentence, with no count, Key or filter.
  if (answer.state !== "failed" && all.length && all.every((j) => !j.model))
    return (
      <p className="journeys-story__none">
        No journey of the <em>{organismName(graph.organism)}</em> graph&apos;s showcase has a best answer to draw.
      </p>
    );
  return (
    <div
      className={`journeys-story__room${shown === null && answer.state !== "failed" ? " journeys-story__room--waiting" : ""}`}
      ref={roomRef}
    >
      <div className="journeys-story__sizer" ref={sizerRef} aria-hidden="true" />
      <Plate
        claim={claim}
        request={endpoint}
        {...(legend.length ? { legend } : {})}
        {...(setsKey ? { keyExtra: setsKey } : {})}
        {...(more ? { more } : {})}
        {...(tools ? { controls: tools } : {})}
      >
        <div className="journeys-story__plot">
          {answer.state === "failed" ? (
            <div className="journeys-story__failed">
              <ErrorPanel
                error={answer.error}
                onRetry={answer.retry}
                context="The request for the journeys"
                level={2}
              />
            </div>
          ) : fit !== null && (sets === null || kept.length) ? (
            // The figure's code, if it is still on its way, is waited for in the figure's own room.
            <Suspense fallback={null}>
              <JourneysFigure
                graph={graph}
                sets={sets}
                fit={fit}
                all={drawAll}
                held={{ all: all.length, filtered }}
                onDrawn={onDrawn}
              />
            </Suspense>
          ) : null}
        </div>
      </Plate>
    </div>
  );
}
