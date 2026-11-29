// How IDTrack answers, as a play in five acts on one real answer of this server: one plate (StagePlate.tsx) on which
// the answer the stated rule chooses from the showcase of the graph in view (lib/method/play.ts) is drawn act by act,
// Read, Walk, Bridge, Rank, Answer; under it the acts as five knots on one thread with the site's one replay control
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
import {
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type RefObject,
} from "react";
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
import { plateGeometry } from "../../lib/method/stagePlate";
import { reducedMotion } from "../../lib/motion";
import { organismName } from "../../lib/organismNames";
import { useOrganisms } from "../../lib/organisms";
import { navigate, useLocation } from "../../lib/router";
import { useShowcase } from "../../lib/showcase";
import { useVocabulary } from "../../lib/vocabularyContext";
import { Plate } from "../figure/Plate";
import { ReplayControls } from "../figure/Replay";
import { answerHue } from "../figure/glyph";
import type { LegendEntry } from "../figure/legendEntries";
import { usePen } from "../figure/usePen";
import { useWidth } from "../figure/useWidth";
import { Link, Mono, Prose } from "../ui";
import { ActThread } from "./ActThread";
import { ActRows } from "./ActRows";
import { StageDrawing, StageRule } from "./StagePlate";
import "../../styles/evidence.css";

/** The plate's drawing's height: the column's width by 380 px; 300 on a phone and in a window under 820 px tall, so
 *  that the plate, the transport and the act's title stand on a laptop's first screen. */
const HEIGHT = 380;
const HEIGHT_SHORT = 300;
const SHORT_WINDOW = "(max-height: 819px)";

/** Whether the window is under 820 px tall (false where it cannot be read: the build's frames of the pages). */
function useShortWindow(): boolean {
  const matchMedia = (window as { matchMedia?: Window["matchMedia"] }).matchMedia;
  const media = typeof matchMedia === "function" ? matchMedia.call(window, SHORT_WINDOW) : null;
  return useSyncExternalStore(
    (listener) => {
      media?.addEventListener("change", listener);
      return () => media?.removeEventListener("change", listener);
    },
    () => media?.matches ?? false,
    () => false,
  );
}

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

/** The play's state: the act the pen is drawing (null at rest), whether a play is under way and paused, and whether
 *  the last play reached its end. */
interface PlayState {
  drawing: Stage | null;
  playing: boolean;
  paused: boolean;
  ended: boolean;
}

const REST: PlayState = { drawing: null, playing: false, paused: false, ended: false };

/** The play, act after act: each act a draw of the pen, then `ACT_GAP_MS`, then the next; a press pauses. */
function usePlay(
  act: Stage,
  choose: (act: Stage) => void,
  svgRef: RefObject<SVGSVGElement | null>,
  key: string | null,
  ready: boolean,
) {
  const pen = usePen(svgRef, { key, start: "call" });
  const [state, setState] = useState<PlayState>(REST);
  const started = useRef(false);
  // A play's act, drawn once its case stands drawn and its elements carry their roles (after React has drawn them):
  // where each act has its own case, the next act's may still be on its way.
  useLayoutEffect(() => {
    if (!ready || !state.playing || state.paused || state.drawing !== act || started.current) return;
    started.current = true;
    pen.play();
  }, [state, act, pen, ready]);
  // The draw has ended (or there was nothing to draw): the next act after the pause, or the end.
  useEffect(() => {
    if (!state.playing || state.paused || !started.current || pen.state !== "idle") return;
    const timer = window.setTimeout(() => {
      started.current = false;
      const next = ACTS[ACTS.indexOf(act) + 1];
      if (!next) {
        setState({ ...REST, ended: true });
        return;
      }
      choose(next);
      setState((s) => ({ ...s, drawing: next }));
    }, ACT_GAP_MS);
    return () => {
      window.clearTimeout(timer);
    };
  }, [state, act, pen, pen.state, choose]);
  // Another answer stands finished: its state is reset as it is drawn (React's reset of state on a changed key), and
  // the pen's draw of the one before ends.
  const [drawnKey, setDrawnKey] = useState(key);
  if (drawnKey !== key) {
    setDrawnKey(key);
    setState(REST);
  }
  useEffect(() => {
    pen.finish();
    started.current = false;
  }, [key, pen]);
  // A play is not told to nobody: it pauses when the tab is hidden, and the visitor presses Continue.
  const playingOn = state.playing && !state.paused;
  useEffect(() => {
    if (!playingOn) return;
    const hide = () => {
      if (document.visibilityState !== "hidden") return;
      pen.pause();
      setState((s) => ({ ...s, paused: true }));
    };
    document.addEventListener("visibilitychange", hide);
    return () => {
      document.removeEventListener("visibilitychange", hide);
    };
  }, [playingOn, pen]);
  const stop = () => {
    pen.finish();
    started.current = false;
  };
  return {
    state,
    play: () => {
      if (state.playing && !state.paused) {
        pen.pause();
        setState((s) => ({ ...s, paused: true }));
        return;
      }
      if (state.playing && state.paused) {
        setState((s) => ({ ...s, paused: false }));
        if (pen.state === "paused") pen.play();
        return;
      }
      stop();
      choose("read");
      setState({ drawing: "read", playing: true, paused: false, ended: false });
    },
    // A step shows the act chosen, paused: Continue draws it and plays on from it.
    step: (delta: number) => {
      stop();
      const next = ACTS[Math.max(0, Math.min(ACTS.length - 1, ACTS.indexOf(act) + delta))] ?? act;
      choose(next);
      setState({ drawing: next, playing: true, paused: true, ended: false });
    },
    rest: () => {
      stop();
      setState(REST);
    },
  };
}

/** The plate's key: every mark it draws. */
/** The plate's key: every mark it draws, the answer's in the hue of its database (`answerHue`, as drawn). */
function legendOf(finalDatabase: string | null): LegendEntry[] {
  const hue = answerHue(finalDatabase);
  return LEGEND.map((e) => (e.key === "final" ? { ...e, hue } : e));
}

const LEGEND: LegendEntry[] = [
  { key: "gene", glyph: "gene", text: "The best answer's path: a gene over the releases the path holds it" },
  { key: "ahead", glyph: "gene-thin", text: "What the acts ahead draw, or another candidate reached" },
  { key: "form", glyph: "form", text: "The release the identifier is read at, on the gene it is read as" },
  { key: "version", glyph: "version", text: "A new version or a replacement in Ensembl's history" },
  { key: "event", glyph: "event", text: "A split or a merge" },
  { key: "handoff", glyph: "handoff", text: "A step across an assembly change" },
  { key: "bridge", glyph: "bridge", text: "The id a bridge passes through, which both genes carried" },
  { key: "final", glyph: "final", text: "The answer, in the database asked" },
  {
    key: "rank",
    swatch: <span className="play__rank-swatch mono">1</span>,
    text: "A candidate's rank, in IDTrack's order",
  },
];

function drawingSummary(result: ConversionResult, act: Stage): string {
  return `The answer to ${result.query_id} from release ${String(result.from_release ?? "")} to ${String(
    result.to_release,
  )}, drawn up to the act ${ACT_NAMES[act]}.`;
}

/** The plate: its drawing at the act in hand, its release rule, and its signature line. */
function StagePlateView({
  drawn,
  act,
  drawing,
  svgRef,
}: {
  drawn: Drawn;
  act: Stage;
  drawing: Stage | null;
  svgRef: RefObject<SVGSVGElement | null>;
}) {
  const { ref, width } = useWidth<HTMLDivElement>(1232);
  const short = useShortWindow();
  const height = width < 640 || short ? HEIGHT_SHORT : HEIGHT;
  const { result, graph } = drawn;
  const geometry = useMemo(
    () => (result && graph ? plateGeometry(result, graph, width, height) : null),
    [result, graph, width, height],
  );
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
  return (
    <Plate
      claim={claim}
      request={request}
      legend={result ? legendOf(result.final_database) : []}
      more={more}
      rule={geometry ? <StageRule geometry={geometry} /> : <div className="play__rule-room" />}
      {...(result ? { summary: drawingSummary(result, act) } : {})}
      className="play"
    >
      <div ref={ref} className="play__room">
        {geometry && result && graph ? (
          <StageDrawing
            result={result}
            graph={graph}
            geometry={geometry}
            act={act}
            drawing={drawing}
            svgRef={svgRef}
            summary={drawingSummary(result, act)}
          />
        ) : (
          <p className="play__waiting">
            {drawn.failed ? (
              <>The server did not answer: {drawn.failed.message}</>
            ) : drawn.none ? (
              <>No answer of this graph&apos;s showcase travels between two releases: nothing is drawn.</>
            ) : null}
          </p>
        )}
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
  const svgRef = useRef<SVGSVGElement>(null);
  // What a play plays: the answer played of the graph in view, or (where each act has its own case) the graph in
  // view's acts together, so that the play goes on from act to act while each act's case changes.
  const key = drawn.graph
    ? `play|${drawn.graph.organism}|${drawn.played ? (drawn.result?.query_id ?? "") : "each act"}`
    : null;
  const play = usePlay(act, choose, svgRef, key, !drawn.waiting);
  const panelId = `${useId().replace(/:/g, "")}-act`;
  // "Play another journey" plays the next answer of the order at once (it is a press).
  const asked = useRef(pick);
  useEffect(() => {
    if (asked.current === pick) return;
    asked.current = pick;
    play.play();
  }, [pick, play]);
  return (
    <div className="method-play">
      <VocabularyFailure />
      <StagePlateView drawn={drawn} act={act} drawing={play.state.drawing} svgRef={svgRef} />
      <div className="play__under">
        <div className="play__controls">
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
      <ActRows act={act} result={drawn.result} />
    </div>
  );
}
