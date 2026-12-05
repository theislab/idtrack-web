// The first figure of Explore's stories: real conversions of one graph, answered by this server once when it started (its
// showcase), each journey one row of the one path drawing of the site (`PathDrawing` at row scale, components/path/),
// every row on the plate's one rule (`plateRule`), drawn once under them (`PathRule`). Journeys of one shape are one
// row with their count, and one lineage read from its two ends is one row, "read both ways" (lib/home/journeys.ts).
//
// A row is a link to its answer: its identifier, underlined, stands in the gutter (above the row on a phone) with what
// the row stands for; pointing lights the row (the others recede) and writes its ids, and a pointer held on it 400 ms,
// a focus or a tap runs the pen along its walk once in the page session; a press, a tap or Enter opens the answer,
// the row carried into the answer's drawing (the view transition's `path`). The rows drawn are the most convoluted of
// their sets, the sets in the order of their most convoluted journey (`rankedSets`, `chooseJourneys`): as many as the
// room holds, two on a phone, and the caption says how many.
import { useEffect, useMemo, useRef, useState } from "react";
import type { ConversionResult, GraphDescription } from "../../api/types";
import {
  alikeSets,
  journeyClauses,
  journeysCountWords,
  journeysIn,
  journeyList,
  journeysRowsWords,
  mirroredSets,
  rowCountWords,
  setReading,
  type Journey,
  type JourneysCount,
  type JourneySet,
} from "../../lib/home/journeys";
import { answerText } from "../../lib/home/journeyModel";
import { journeyHref } from "../../lib/home/links";
import { stepsInWords } from "../../lib/home/stepWords";
import { chooseJourneys, setLabels, setWords } from "../../lib/home/useJourneys";
import { organismName } from "../../lib/organismNames";
import { lineageOf } from "../../lib/path/lineage";
import { plateRule } from "../../lib/path/layout";
import { journeySteps } from "../../lib/path/steps";
import { nameView, navigate } from "../../lib/router";
import type { Vocabulary } from "../../lib/vocabulary";
import { useVocabulary } from "../../lib/vocabularyContext";
import { PATH_NAMES_HEIGHT, PathDrawing, PathNames, PathRule } from "../path/PathDrawing";
import { ruleSpan } from "../figure/gutter";
import { assemblyBands } from "../figure/releases";
import type { PenControl } from "../figure/usePen";
import { useWidth } from "../figure/useWidth";
import { rangeText } from "../../lib/values";

/** Below this width the figure draws three journeys at most (a phone). */
const PHONE = 640;
/** The rows a phone draws (its first screen holds the tabs, these rows and the signature line). */
const PHONE_ROWS = 2;
/** The room a row takes on the plate, about (its drawing's own height varies with its lanes), and a set's name. */
const ROW_ROOM = 44;
const SET_ROOM = 24;
/** How long the pointer stays on a row before the pen runs along it (ms). */
const DWELL = 400;

/** The journeys the pen has run along in this page session (each once). */
const penned = new Set<string>();

/** What the figure drew, for its caption and its Key. */
export interface JourneysDrawn {
  /** The journeys drawn, of all the showcase holds (after the filter). */
  drawn: number;
  of: number;
  /** The rows they take (journeys of one shape, and one lineage read both ways, share a row). */
  rows: number;
  /** Whether the figure draws as on a phone (three rows at most). */
  narrow: boolean;
  /** The answers drawn, one a row (the Key is theirs). */
  results: ConversionResult[];
}

/** A journey's key: its set and its identifier. */
const keyOf = (j: Journey) => `${String(j.set)}|${j.identifier}`;

/** What a row writes (its identifier, what else it stands for, or why it draws nothing): the start of its name, as
 *  written (WCAG 2.5.3). */
function rowShown(j: Journey): string {
  const others = rowCountWords(j);
  const none = j.model ? null : noneWords(j);
  return [j.model ? j.model.result.query_id : j.identifier, others, none].filter(Boolean).join(" ");
}

/** Why a row draws no journey. */
const noneWords = (j: Journey) => (j.error ? `Not answered: ${j.error.message}` : "No best answer to draw");

/** A journey in words, for its row's name: what the row writes, then where it is read, its answer, its steps, what
 *  else the row stands for and its set's whole wording. */
function rowName(j: Journey, wording: string, vocabulary: Vocabulary): string {
  const m = j.model;
  if (!m) return `${rowShown(j)}; of the set ${wording}`;
  const r = m.result;
  return `${rowShown(j)}, read at release ${r.read_at ? rangeText(r.read_at) : "—"}, to ${answerText(m)} at release ${String(r.to_release)}: ${stepsInWords(journeySteps(r), vocabulary)}${journeyClauses(j, vocabulary)}${
    j.alike?.length ? `; and ${String(j.alike.length)} other journeys of this shape, listed in the figure's More` : ""
  }${j.mirror ? `; read both ways: ${j.mirror.identifier} walks the same ids the other way` : ""}${
    j.mirror?.alike?.length
      ? `, with ${String(j.mirror.alike.length)} other journeys of its shape, listed in the figure's More`
      : ""
  }; of the set ${wording}`;
}

export function JourneysFigure({
  graph,
  sets: given,
  fit,
  all: drawAll = false,
  held = null,
  onDrawn,
}: {
  graph: GraphDescription;
  /** Every set of the showcase's journeys, ranked (`rankedSets`); null: not yet arrived (nothing is drawn, and after a
   *  moment the figure says what it waits for). */
  sets: JourneySet[] | null;
  /** The height the room holds: as many rows as fit it are drawn. */
  fit: number;
  /** Draw every journey given, whatever the room (the figure then grows). */
  all?: boolean;
  /** Every journey the showcase holds, and whether `sets` are those a filter kept: the count the caption says too. */
  held?: { all: number; filtered: boolean } | null;
  /** Told what the figure drew (its caption and its Key say it). */
  onDrawn?: (drawn: JourneysDrawn) => void;
}) {
  const vocabulary = useVocabulary();
  const { ref, width } = useWidth<HTMLDivElement>(800);
  const waiting = given === null;
  // Journeys of one shape are one row with their count, and one lineage read from its two ends is one row.
  const allSets = useMemo(() => mirroredSets(alikeSets(given ?? [])), [given]);
  const every = journeyList(allSets);
  const narrow = width < PHONE;
  const most = drawAll
    ? Number.MAX_SAFE_INTEGER
    : narrow
      ? PHONE_ROWS
      : Math.max(3, Math.floor((fit - SET_ROOM * Math.min(3, allSets.length)) / ROW_ROOM));
  const sets = useMemo(
    () => chooseJourneys(allSets, Number.MAX_SAFE_INTEGER, { head: 0, set: () => 0, row: 1 }, most),
    [allSets, most],
  );
  const list = journeyList(sets);
  const results = useMemo(
    () => list.flatMap((j) => (j.result && lineageOf(j.result) ? [j.result] : [])),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the rows drawn change with the sets chosen
    [sets],
  );
  const bands = useMemo(() => assemblyBands(graph), [graph]);
  const span = ruleSpan(width);
  const rule = useMemo(
    () =>
      plateRule(
        results.flatMap((r) => {
          const l = lineageOf(r);
          return l ? [l] : [];
        }),
        "row",
        span.x0,
        span.x1,
        bands,
      ),
    [results, span.x0, span.x1, bands],
  );
  // Each set is labelled by what sets it apart (at most four words); its whole wording ends each of its rows' names.
  const walksBack = (set: JourneySet): boolean | null => {
    const read = set.journeys.flatMap((j) => (j.model ? [j.model.backward] : []));
    return read.length ? read.every(Boolean) : null;
  };
  const labels = setLabels(
    allSets.map((set) => ({ set, reading: setReading(set), back: walksBack(set) })),
    graph.snapshot_release,
  );
  const wording = allSets.map((set) => setWords(set, graph.snapshot_release, setReading(set), walksBack(set) ?? false));
  const hrefOf = (j: Journey) => journeyHref(graph.organism, allSets[j.set], j.identifier);

  useEffect(() => {
    if (!waiting) onDrawn?.({ drawn: journeysIn(list), of: journeysIn(every), rows: list.length, narrow, results });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- told once per drawing
  }, [onDrawn, waiting, results, every.length, narrow]);

  // The one count of the caption and of the figure's accessible name (`journeysCountWords`).
  const count: JourneysCount = {
    all: held?.all ?? journeysIn(every),
    kept: journeysIn(every),
    drawn: journeysIn(list) < journeysIn(every) ? journeysIn(list) : null,
    rows: list.length,
    filtered: held?.filtered ?? false,
  };

  // The row lit (pointed at or in focus); a row held 400 ms, focused or tapped has the pen run along it once.
  const [lit, setLit] = useState<string | null>(null);
  const pens = useRef(new Map<string, PenControl>());
  const svgs = useRef(new Map<string, SVGSVGElement>());
  const draw = (key: string) => {
    const pen = pens.current.get(key);
    const at = `${graph.organism}|${key}`;
    if (!pen || penned.has(at)) return;
    penned.add(at);
    pen.play();
  };
  useEffect(() => {
    if (lit === null) return;
    const timer = window.setTimeout(() => {
      draw(lit);
    }, DWELL);
    return () => {
      window.clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the pen runs for the row held
  }, [lit]);

  return (
    <div
      className="journeys__plot"
      ref={ref}
      role="group"
      aria-label={
        waiting
          ? `The journeys of the ${organismName(graph.organism)} graph are on their way.`
          : `${journeysCountWords(count)} journeys of the ${organismName(graph.organism)} graph${journeysRowsWords(count)}, through the releases ${String(graph.releases[0] ?? "")} to ${String(graph.snapshot_release)}. Each opens its answer.`
      }
    >
      {waiting ? <Waiting /> : null}
      {!waiting && rule ? (
        <PathNames rule={rule} bands={bands} width={width} />
      ) : bands.length > 1 ? (
        // The names' row is held while the journeys come, so nothing under it moves when they do.
        <div aria-hidden="true" style={{ height: PATH_NAMES_HEIGHT }} />
      ) : null}
      {waiting
        ? null
        : sets.map((set, s) => (
            <div key={s} className="jr-set">
              <p className="jr-set__name" aria-hidden="true">
                {labels[s]}
              </p>
              <ol className="jr-rows">
                {set.journeys.map((j) => {
                  const key = keyOf(j);
                  const result = j.result;
                  const others = rowCountWords(j);
                  return (
                    <li key={key} className={`jr-row${lit === key ? " is-lit" : ""}`}>
                      <a
                        href={hrefOf(j)}
                        className="jr-row__link"
                        aria-label={rowName(j, wording[j.set] ?? "", vocabulary)}
                        onPointerEnter={(event) => {
                          if (event.pointerType === "mouse") setLit(key);
                        }}
                        onPointerLeave={(event) => {
                          if (event.pointerType === "mouse") setLit((l) => (l === key ? null : l));
                        }}
                        onFocus={() => {
                          setLit(key);
                          draw(key);
                        }}
                        onBlur={() => {
                          setLit((l) => (l === key ? null : l));
                        }}
                        onClick={(event) => {
                          if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey) return;
                          event.preventDefault();
                          // The row's drawing carries itself into the answer's (the view transition's `path`).
                          nameView(svgs.current.get(key) ?? null, "path");
                          navigate(hrefOf(j));
                          window.scrollTo({ top: 0 });
                        }}
                      >
                        <span className="jr-row__name">
                          <span className="jr-row__id mono">{j.model ? j.model.result.query_id : j.identifier}</span>
                          {others ? (
                            <>
                              {" "}
                              <span className="jr-row__others">{others}</span>
                            </>
                          ) : null}
                        </span>
                        {j.model ? null : (
                          <>
                            {" "}
                            <span className="jr-row__none">{noneWords(j)}</span>
                          </>
                        )}
                      </a>
                      {j.model && result && rule ? (
                        <PathDrawing
                          result={result}
                          scale="row"
                          width={width}
                          gutter={!narrow}
                          shared={rule}
                          bands={bands}
                          labels={lit === key}
                          dimmed={lit !== null && lit !== key}
                          pen="call"
                          penKey={`journey|${graph.organism}|${key}`}
                          onPen={(pen) => {
                            if (pen) pens.current.set(key, pen);
                            else pens.current.delete(key);
                          }}
                          svgRef={(svg) => {
                            if (svg) svgs.current.set(key, svg);
                            else svgs.current.delete(key);
                          }}
                        />
                      ) : null}
                    </li>
                  );
                })}
              </ol>
            </div>
          ))}
      {!waiting && rule ? <PathRule rule={rule} width={width} /> : null}
    </div>
  );
}

/** While the journeys are on their way: after a moment, what the figure waits for and for how long. */
function Waiting() {
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    const started = Date.now();
    const timer = window.setInterval(() => {
      setSeconds(Math.floor((Date.now() - started) / 1000));
    }, 500);
    return () => {
      window.clearInterval(timer);
    };
  }, []);
  if (seconds < 1) return null;
  return (
    <p className="journeys__waiting" role="status">
      Asking the server for the journeys… <span className="mono">{seconds}</span> s
    </p>
  );
}
