// How IDTrack answers, as a play in five acts on one real answer of this server: one plate on which the answer the
// stated rule chooses from the showcase of the graph in view (lib/method/play.ts) is drawn by the site's one path
// drawing (StagePlate.tsx) and played act by act, Read, Walk, Bridge, Rank, Answer, each act a place of the pen along
// the walk and a step lit (lib/method/stageActs.ts); under it the acts as five knots on one thread with the site's one replay control
// (Play, then Pause, Previous and Next); under that the act's title, its one claim and one exact line of what happened
// in this answer; then, one press away, the act up close (its figure: the read ladder, the walk's steps and scores,
// the bridges considered, the criteria, the fan into the database asked), how it works and
// its terms, every word of meaning IDTrack's: the api's vocabulary (`GET /api/v1/vocabulary`, IDTrack's own tables)
// or IDTrack's documentation at the pinned commit (src/generated/idtrack_docs.json), linked. Play runs only on a
// press: act after act at the pen's pace, 600 ms between acts; a press pauses; `?stage=` names the act in view, and a
// link opens it finished. Under reduced motion the one button reads "Next act" and each press shows the next act
// finished; a play pauses when the tab is hidden. At the end "Play another journey" plays the next answer of one
// stated order (lib/method/play.ts, `playOrder`), with a line of what it lacks. A graph whose showcase holds no answer
// that passes every stage draws each act on that act's own case of the same graph and says so in one line.
import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { usePhone } from "../../lib/usePhone";
import type { ConversionResult, GraphDescription } from "../../api/types";
import type { CaseQuery } from "../../lib/home/cases";
import { caseHref, caseQueryOf } from "../../lib/home/links";
import { CASE_RULES, LACKING_RULE, showcaseCase, type Stage } from "../../lib/method/cases";
import {
  ACT_GAP_MS,
  ACT_NAMES,
  ACTS,
  actLine,
  ANOTHER_RULE,
  lackingLine,
  lineText,
  PLAY_RULE,
  playOrder,
  type Played,
} from "../../lib/method/play";
import { actPlaces, knotShare, type ActPlace } from "../../lib/method/stageActs";
import { createHighlight } from "../../lib/highlight";
import { reducedMotion } from "../../lib/motion";
import { organismName } from "../../lib/organismNames";
import { useOrganisms } from "../../lib/organisms";
import { navigate, useLocation } from "../../lib/router";
import { useShowcase } from "../../lib/showcase";
import { useVocabulary } from "../../lib/vocabularyContext";
import { Plate } from "../figure/Plate";
import { ReplayControls } from "../figure/Replay";
import { assemblyBands } from "../figure/releases";
import type { PenControl } from "../figure/usePen";
import { useWidth } from "../figure/useWidth";
import { pathKeyOf } from "../path/key";
import { Link, Mono, Prose } from "../ui";
import { ActThread } from "./ActThread";
import { ActRows } from "./ActRows";
import { StageDrawing } from "./StagePlate";
import "../../styles/evidence.css";

interface ActInfo {
  /** The act's title (the serif, 28 px). */
  heading: string;
  /** Its one claim (at most 16 words). */
  claim: string;
}

/** Each act's words. */
const ACT_INFO: Record<Stage, ActInfo> = {
  read: {
    heading: "Read the identifier",
    claim: "The typed string is matched to an identifier of the graph, at a release.",
  },
  walk: {
    heading: "Walk Ensembl's history",
    claim: "Ensembl's version events lead from the entry gene, forward or backward, toward the target release.",
  },
  bridge: {
    heading: "Bridge through a shared id",
    claim: "Where history reaches no gene, an id two genes carried leads on, if a rule allows.",
  },
  rank: {
    heading: "Rank the candidates",
    claim: "Every candidate reached is ranked by IDTrack's criteria in order; the first that differs decides.",
  },
  answer: {
    heading: "Answer in the database asked",
    claim: "The best answer's gene, or its ids in the database asked; a tie where evidence is equal.",
  },
};

/** The act in view: the address's (`?stage=`), else the first. */
function useAct(): [Stage, (act: Stage) => void] {
  const location = useLocation();
  const asked = location.search.get("stage");
  const act = ACTS.find((a) => a === asked) ?? "read";
  const choose = (next: Stage) => {
    const search = new URLSearchParams(window.location.search);
    if (next === "read") search.delete("stage");
    else search.set("stage", next);
    const text = search.toString();
    navigate(`${window.location.pathname}${text ? `?${text}` : ""}`, { replace: true });
  };
  return [act, choose];
}

/** What the plate draws at an act: the played answer, or the act's own case where the showcase holds no answer that
 *  passes every act; always an answer of the graph in view (the masthead's chip). */
interface Drawn {
  result: ConversionResult | null;
  query: CaseQuery | null;
  /** The graph in view: the graph of the answer drawn. */
  graph: GraphDescription | null;
  /** The showcase of the graph in view holds an answer that passes every act: the order a play offers its journeys in
   *  (`playOrder`) and the one shown. */
  played: { all: Played[]; at: number } | null;
  /** The act's own case lacks the act (the showcase holds no answer of it). */
  lacks: boolean;
  waiting: boolean;
  failed: { message: string; retry: () => void } | null;
  /** The showcase holds no answer that travels: nothing is drawn. */
  none: boolean;
}

function useDrawn(act: Stage, pick: number): Drawn {
  const { organisms, current } = useOrganisms();
  const organism = current?.organism ?? null;
  const showcase = useShowcase(organism);
  const vocabulary = useVocabulary();
  const data = showcase.state === "done" ? showcase.answer.data : null;
  const all = useMemo(() => (data ? playOrder(data) : []), [data]);
  const graph = organisms.find((g) => g.organism === organism) ?? null;
  const base = { graph, failed: null, none: false, lacks: false, played: null, waiting: false };
  if (showcase.state === "failed")
    return { ...base, result: null, query: null, failed: { message: showcase.error.message, retry: showcase.retry } };
  if (!data || !organism) return { ...base, result: null, query: null, waiting: true };
  if (all[0] && !all[0].lacks.length) {
    const at = pick % all.length;
    const chosen = all[at] ?? all[0];
    return {
      ...base,
      result: chosen.result,
      query: caseQueryOf(organism, chosen.query),
      played: { all, at },
    };
  }
  // Each act's own case is chosen in IDTrack's orders of match steps and criteria: the vocabulary is read first.
  if (vocabulary.state === "loading") return { ...base, result: null, query: null, waiting: true };
  const own = showcaseCase(act, data, vocabulary);
  if (!own) return { ...base, result: null, query: null, none: true };
  return { ...base, result: own.result, query: caseQueryOf(organism, own.query), lacks: !own.holds };
}

/** The play's state: whether a play is under way and the visitor paused it, the act whose draw waits to begin, the
 *  act whose draw has ended (the next follows after `ACT_GAP_MS`), and whether the last play reached its end. */
interface PlayState {
  playing: boolean;
  paused: boolean;
  pending: Stage | null;
  done: Stage | null;
  ended: boolean;
}

const REST: PlayState = { playing: false, paused: false, pending: null, done: null, ended: false };

/** The drawing a play plays on: its pen (told by the drawing), its svg, each act's place, and whether each act has a
 *  case of its own (each act then draws its own case whole). */
interface PlayDrawing {
  pen: PenControl | null;
  svg: SVGSVGElement | null;
  places: Record<Stage, ActPlace> | null;
  perAct: boolean;
}

/** The play, act after act: the pen draws the walk to the act's place and holds, then after `ACT_GAP_MS` the next act;
 *  a press pauses; a step stands at the act chosen, paused; a hidden tab pauses. */
function usePlay(act: Stage, choose: (act: Stage) => void, stage: PlayDrawing, key: string | null) {
  const [state, setState] = useState<PlayState>(REST);
  const own = useRef(stage);
  useLayoutEffect(() => {
    own.current = stage;
  });
  const paused = useRef(false);
  // The act whose draw has begun (so that a waiting act begins once).
  const begun = useRef<Stage | null>(null);
  const listening = useRef<(() => void) | null>(null);
  const forget = () => {
    listening.current?.();
    listening.current = null;
  };
  /** Where the pen holds at the end of an act: its place along the walk (the whole walk where each act has its own
   *  case, or where the act ends at the answer). */
  const target = useCallback((a: Stage): number => {
    const { svg, places, perAct } = own.current;
    const until = places?.[a].until ?? null;
    if (perAct || !svg || until === null) return 1;
    return knotShare(svg, until) ?? 1;
  }, []);
  /** Draw an act: the pen to the act's place; when it holds or ends there (or draws nothing: reduced motion), done. */
  const run = useCallback(
    (a: Stage) => {
      const pen = own.current.pen;
      forget();
      begun.current = a;
      // Nothing drawn (reduced motion, no pen): the act is done, told after this render.
      const doneNow = () => {
        window.setTimeout(() => {
          setState((st) => ({ ...st, done: a }));
        }, 0);
      };
      if (!pen) {
        doneNow();
        return;
      }
      pen.play(target(a));
      if (pen.state !== "drawing") {
        doneNow();
        return;
      }
      listening.current = pen.subscribe(() => {
        if (pen.state === "drawing" || paused.current) return;
        forget();
        setState((st) => ({ ...st, done: a }));
      });
    },
    [target],
  );
  // The act whose draw waits begins once its drawing stands (where each act has its own case, after it is drawn).
  useLayoutEffect(() => {
    if (!state.playing || state.paused || state.pending !== act || begun.current === act || !stage.svg) return;
    run(act);
  }, [state, act, stage.svg, run]);
  // An act's draw has ended: the next after the pause, or the end.
  useEffect(() => {
    if (!state.playing || state.paused || state.done !== act) return;
    const timer = window.setTimeout(() => {
      const next = ACTS[ACTS.indexOf(act) + 1];
      if (!next) {
        setState({ ...REST, ended: true });
        return;
      }
      if (own.current.perAct) own.current.pen?.finish();
      choose(next);
      setState((st) => ({ ...st, pending: next, done: null }));
    }, ACT_GAP_MS);
    return () => {
      window.clearTimeout(timer);
    };
  }, [state, act, choose]);
  // Another answer stands finished: the play is reset as it is drawn (React's reset of state on a changed key).
  const [drawnKey, setDrawnKey] = useState(key);
  if (drawnKey !== key) {
    setDrawnKey(key);
    setState(REST);
  }
  useEffect(() => {
    forget();
    paused.current = false;
    own.current.pen?.finish();
  }, [key]);
  const pause = useCallback(() => {
    paused.current = true;
    own.current.pen?.pause();
    setState((st) => ({ ...st, paused: true }));
  }, []);
  // A play is not told to nobody: it pauses when the tab is hidden, and the visitor presses Continue.
  const playingOn = state.playing && !state.paused;
  useEffect(() => {
    if (!playingOn) return;
    const hide = () => {
      if (document.visibilityState === "hidden") pause();
    };
    document.addEventListener("visibilitychange", hide);
    return () => {
      document.removeEventListener("visibilitychange", hide);
    };
  }, [playingOn, pause]);
  useEffect(() => forget, []);
  return {
    state,
    play: () => {
      if (state.playing && !state.paused) {
        pause();
        return;
      }
      if (state.playing && state.paused) {
        paused.current = false;
        setState((st) => ({ ...st, paused: false }));
        // An act drawn to its end goes on after the pause; one waiting begins; one held part-way goes on.
        if (state.done !== act && (state.pending !== act || begun.current === act)) run(act);
        return;
      }
      forget();
      paused.current = false;
      begun.current = null;
      own.current.pen?.finish();
      choose("read");
      setState({ ...REST, playing: true, pending: "read" });
    },
    // A step shows the act chosen, paused at its place: Continue draws it and plays on from it.
    step: (delta: number) => {
      forget();
      paused.current = true;
      begun.current = null;
      const next = ACTS[Math.max(0, Math.min(ACTS.length - 1, ACTS.indexOf(act) + delta))] ?? act;
      const { pen, perAct } = own.current;
      if (perAct) pen?.finish();
      else pen?.seek(target(next));
      choose(next);
      setState({ ...REST, playing: true, paused: true });
    },
    rest: () => {
      forget();
      paused.current = false;
      begun.current = null;
      own.current.pen?.finish();
      setState(REST);
    },
  };
}

function drawingSummary(result: ConversionResult, act: Stage): string {
  return `The answer to ${result.query_id} from release ${String(result.from_release ?? "")} to ${String(
    result.to_release,
  )}, at the act ${ACT_NAMES[act]}.`;
}

/** The plate: the drawing of the answer at the act in hand (its step lit, Rank's runner-up strong) and its signature
 *  line, its Key the drawing's own marks. */
function StagePlateView({
  drawn,
  act,
  places,
  onPen,
  svgRef,
  controls,
}: {
  drawn: Drawn;
  act: Stage;
  places: Record<Stage, ActPlace> | null;
  onPen: (pen: PenControl | null) => void;
  svgRef: (element: SVGSVGElement | null) => void;
  /** The acts and the transport above the drawing (a phone, where the drawing runs down the page). */
  controls?: ReactNode;
}) {
  const { ref, width } = useWidth<HTMLDivElement>(1232);
  const { result, graph } = drawn;
  const highlight = useMemo(() => createHighlight(), []);
  const place = places?.[act] ?? null;
  useEffect(() => {
    highlight.setStep(place?.step ?? null);
  }, [highlight, place]);
  const bands = useMemo(() => (graph ? assemblyBands(graph) : undefined), [graph]);
  const legend = useMemo(() => (result ? pathKeyOf([result], "full", bands) : []), [result, bands]);
  const organism = graph?.organism ?? "";
  const request = `GET /api/v1/organisms/${organism}/showcase`;
  // Each claim holds one line at a phone's width, so the signature line keeps its height as the answer comes.
  const claim =
    drawn.played && result
      ? `${result.query_id}, played in five acts`
      : drawn.waiting
        ? "A real answer, played in five acts"
        : drawn.none
          ? "Nothing to play on this graph"
          : "Each act on its own case";
  const fitting = drawn.played?.all.filter((p) => !p.lacks.length).length ?? 0;
  const more = drawn.played ? (
    <>
      The answer played first is, {PLAY_RULE};{" "}
      {fitting === 1 ? "it is the only one" : `it is one of ${String(fitting)}`} of this graph&apos;s showcase.
      &ldquo;Play another journey&rdquo; plays {ANOTHER_RULE}.
    </>
  ) : (
    <>Each act&apos;s case is, {drawn.lacks ? LACKING_RULE : CASE_RULES[act]}.</>
  );
  // Nothing to draw (no answer of the showcase travels, or the server did not answer): one sentence, no figure.
  if (drawn.none || drawn.failed)
    return (
      <p className="play__waiting play__room--waiting">
        {drawn.failed ? (
          <>The server did not answer: {drawn.failed.message}</>
        ) : (
          <>No answer of this graph&apos;s showcase travels between two releases: nothing is drawn.</>
        )}
      </p>
    );
  return (
    <Plate
      claim={claim}
      request={request}
      legend={legend}
      more={more}
      {...(result ? { summary: drawingSummary(result, act) } : {})}
      {...(controls ? { controls } : {})}
      className="play"
    >
      <div ref={ref} className={`play__room${result ? "" : " play__room--waiting"}`}>
        {result && graph ? (
          <StageDrawing
            result={result}
            graph={graph}
            width={width}
            highlight={highlight}
            strongCandidate={place?.candidate ?? null}
            onPen={onPen}
            svgRef={svgRef}
          />
        ) : null}
      </div>
    </Plate>
  );
}

/** The act's line, its values in the monospaced face. */
function ActLine({ result, act }: { result: ConversionResult; act: Stage }) {
  const vocabulary = useVocabulary();
  return (
    <p className="act__line">
      {actLine(act, result, vocabulary).map((p, i) => (p.value ? <Mono key={i}>{p.text}</Mono> : p.text))}
    </p>
  );
}

/** The cautions of the answer drawn: each on the surface, by its one sentence that says why (the api's `line`), with the
 *  way to the answer that states it. */
function ActCautions({ result, query }: { result: ConversionResult; query: CaseQuery | null }) {
  const cautions = result.cautions.filter((c) => c.tone === "caution");
  return (
    <p className="act__cautions">
      {cautions.map((c) => (
        <span key={c.code} className="act__caution">
          <span className="act__caution-mark" aria-hidden="true">
            ▲
          </span>{" "}
          <Prose text={c.line} />
          {" · "}
        </span>
      ))}
      {query ? (
        <Link to={caseHref(query)} className="act__open">
          Open this answer
        </Link>
      ) : null}
    </p>
  );
}

/** The act in hand: its title, claim and line, the answer's cautions, then its rows. */
function ActPanel({ act, drawn, panelId }: { act: Stage; drawn: Drawn; panelId: string }) {
  const info = ACT_INFO[act];
  const { result } = drawn;
  return (
    <section className="act" id={panelId} aria-label={`Act ${String(ACTS.indexOf(act) + 1)}: ${info.heading}`}>
      <h3 className="act__title">{info.heading}</h3>
      <p className="act__claim">{info.claim}</p>
      {result ? <ActLine result={result} act={act} /> : <p className="act__line act__line--waiting" />}
      {result ? <ActCautions result={result} query={drawn.query} /> : null}
    </section>
  );
}

/** The transport: the site's one replay control, and "Play another journey" at the end of a play. */
function Transport({
  play,
  act,
  drawn,
  onAnother,
  onStep,
}: {
  play: ReturnType<typeof usePlay>;
  act: Stage;
  drawn: Drawn;
  onAnother: () => void;
  /** Show an act finished (reduced motion's "Next act"). */
  onStep: (act: Stage) => void;
}) {
  const { state } = play;
  const vocabulary = useVocabulary();
  const less = reducedMotion();
  const at = ACTS.indexOf(act);
  const readout = drawn.result ? (
    <span className="visually-hidden">
      Act {at + 1} of {ACTS.length}, {ACT_NAMES[act]}: {lineText(actLine(act, drawn.result, vocabulary))}
    </span>
  ) : null;
  return (
    <div className="play__transport">
      {less ? (
        <ReplayControls
          label="Play the answer"
          start={at === ACTS.length - 1 ? "First act" : "Next act"}
          cursor={null}
          total={ACTS.length - 1}
          running={false}
          onPlay={() => {
            play.rest();
            onStep(ACTS[at === ACTS.length - 1 ? 0 : at + 1] ?? act);
          }}
          onBack={() => undefined}
          onForward={() => undefined}
          readout={readout}
        />
      ) : (
        <ReplayControls
          label="Play the answer"
          start="Play"
          cursor={state.playing ? at : null}
          total={ACTS.length - 1}
          running={state.playing && !state.paused}
          onPlay={play.play}
          onBack={() => {
            play.step(-1);
          }}
          onForward={() => {
            play.step(1);
          }}
          readout={readout}
          unit="act"
        />
      )}
      {state.ended && (drawn.played?.all.length ?? 0) > 1 ? (
        <button type="button" className="button button--secondary play__another" onClick={onAnother}>
          Play another journey
        </button>
      ) : null}
    </div>
  );
}

/** The notice that the api's vocabulary could not be read: said only when the request failed, never while it is read
 *  (the page then shows the codes without their meanings). */
function VocabularyFailure() {
  const v = useVocabulary();
  if (v.state !== "failed") return null;
  return (
    <p className="notice" role="status">
      The API&apos;s vocabulary could not be read: the codes below are shown without their meanings.
    </p>
  );
}

/** What the journey played lacks, in one line (none for an answer that passes every act). */
const lacksLine = (played: { all: Played[]; at: number }): string | null =>
  lackingLine(played.all[played.at]?.lacks ?? []);

/** How IDTrack answers, as a play in five acts on one real answer of this server (see the head of this file). */
export function MethodStages() {
  const [act, choose] = useAct();
  const [pick, setPick] = useState(0);
  const drawn = useDrawn(act, pick);
  const [pen, setPen] = useState<PenControl | null>(null);
  const [svg, setSvg] = useState<SVGSVGElement | null>(null);
  const places = useMemo(() => (drawn.result ? actPlaces(drawn.result) : null), [drawn.result]);
  // What a play plays: the answer played of the graph in view, or (where each act has its own case) the graph in
  // view's acts together, so that the play goes on from act to act while each act's case changes.
  const key = drawn.graph
    ? `play|${drawn.graph.organism}|${drawn.played ? (drawn.result?.query_id ?? "") : "each act"}`
    : null;
  const play = usePlay(act, choose, { pen, svg, places, perAct: drawn.played === null }, key);
  const panelId = `${useId().replace(/:/g, "")}-act`;
  // "Play another journey" plays the next answer of the order at once (it is a press).
  const asked = useRef(pick);
  useEffect(() => {
    if (asked.current === pick) return;
    asked.current = pick;
    play.play();
  }, [pick, play]);
  // On a phone the drawing runs down the page: the acts and the transport stand above it, so that Play is on the first
  // screen; elsewhere they stand under the plate, beside the act's words.
  const phone = usePhone() && !drawn.none && !drawn.failed;
  const transport = (
    <>
      <ActThread
        act={act}
        panelId={panelId}
        onChoose={(a) => {
          play.rest();
          choose(a);
        }}
      />
      <Transport
        play={play}
        act={act}
        drawn={drawn}
        onAnother={() => {
          setPick((p) => p + 1);
        }}
        onStep={choose}
      />
    </>
  );
  return (
    <div className="method-play">
      <VocabularyFailure />
      <StagePlateView
        drawn={drawn}
        act={act}
        places={places}
        onPen={setPen}
        svgRef={setSvg}
        {...(phone ? { controls: <div className="play__controls">{transport}</div> } : {})}
      />
      <div className="play__under">
        <div className="play__controls">
          {phone ? null : transport}
          {drawn.played === null && drawn.graph && !drawn.waiting && !drawn.none ? (
            <p className="play__own">
              The showcase of the <em>{organismName(drawn.graph.organism)}</em> graph holds no answer that passes every
              act: each act is drawn on its own case.
            </p>
          ) : null}
          {drawn.played && lacksLine(drawn.played) ? <p className="play__own">{lacksLine(drawn.played)}</p> : null}
        </div>
        <ActPanel act={act} drawn={drawn} panelId={panelId} />
      </div>
      <ActRows act={act} result={drawn.result} href={drawn.query ? caseHref(drawn.query) : null} />
    </div>
  );
}
