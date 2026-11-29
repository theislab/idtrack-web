// How IDTrack answers, as a play in five acts on one real answer of this server: one plate (StagePlate.tsx) on which
// the answer the stated rule chooses from the showcase of the graph in view (lib/method/play.ts) is drawn act by act,
// Read, Walk, Bridge, Rank, Answer; under it the acts as five knots on one thread with the site's one replay control
// (Play, then Pause, Previous and Next); under that the act's title, its one claim and one exact line of what happened
// in this answer; then, one press away, the act up close (its figure of fix round's grammar: the read ladder, the
// walk's steps and scores, the bridges considered, the criteria, the fan into the database asked), how it works and
// its terms, every word of meaning IDTrack's: the api's vocabulary (`GET /api/v1/vocabulary`, IDTrack's own tables)
// or IDTrack's documentation at the pinned commit (src/generated/idtrack_docs.json), linked. Play runs only on a
// press: act after act at the pen's pace, 600 ms between acts; a press pauses; `?stage=` names the act in view, and a
// link opens it finished. Under reduced motion the one button reads "Next act" and each press shows the next act
// finished. A graph whose showcase holds no answer that passes every stage draws each act on that act's own case and
// says so in one line.
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type RefObject } from "react";
import type { ConversionResult, GraphDescription } from "../../api/types";
import type { CaseQuery } from "../../lib/home/cases";
import { apiAddress, caseHref, caseQueryOf } from "../../lib/home/links";
import { CASE_RULES, type Stage } from "../../lib/method/cases";
import {
  ACT_GAP_MS,
  ACT_NAMES,
  ACTS,
  actLine,
  lineText,
  PLAY_RULE,
  playable,
  type Played,
} from "../../lib/method/play";
import { plateGeometry } from "../../lib/method/stagePlate";
import { useActCase } from "../../lib/method/useActCase";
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

/** The plate's drawing's height: the column's width by 380 px (a phone's, 300). */
const HEIGHT = 380;
const HEIGHT_PHONE = 300;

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
    claim: "Where the history reaches no gene, an id two genes carried leads on, where a rule allows.",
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

/** What the plate draws at an act: the played answer, or the act's own case where the showcase holds none. */
interface Drawn {
  result: ConversionResult | null;
  query: CaseQuery | null;
  /** The graph the drawn answer is of (another graph's for a documented case). */
  graph: GraphDescription | null;
  /** The graph in view (the masthead's chip): the one whose showcase the play is chosen from. */
  inView: GraphDescription | null;
  /** The showcase of the graph in view holds an answer that passes every act (the answers that do, the one shown). */
  played: { all: Played[]; at: number } | null;
  /** The act's own case is a documented case (another graph's, by its digest). */
  documented: boolean;
  waiting: boolean;
  failed: { message: string; retry: () => void } | null;
  none: boolean;
}

function useDrawn(act: Stage, pick: number): Drawn {
  const { organisms, current } = useOrganisms();
  const organism = current?.organism ?? null;
  const showcase = useShowcase(organism);
  const data = showcase.state === "done" ? showcase.answer.data : null;
  const all = useMemo(() => (data ? playable(data) : []), [data]);
  const digests = useMemo(() => new Map(organisms.map((o) => [o.organism, o.content_digest])), [organisms]);
  const own = useActCase(act, organism, data, digests, data !== null && all.length === 0);
  const graphOf = (o: string | undefined) => organisms.find((g) => g.organism === o) ?? null;
  const base = { documented: false, failed: null, none: false, inView: graphOf(organism ?? undefined) };
  if (showcase.state === "failed")
    return {
      ...base,
      result: null,
      query: null,
      graph: null,
      played: null,
      waiting: false,
      failed: { message: showcase.error.message, retry: showcase.retry },
    };
  if (!data || !organism) return { ...base, result: null, query: null, graph: null, played: null, waiting: true };
  const chosen = all[pick % Math.max(1, all.length)];
  if (chosen)
    return {
      ...base,
      result: chosen.result,
      query: caseQueryOf(organism, chosen.query),
      graph: graphOf(organism),
      played: { all, at: pick % all.length },
      waiting: false,
    };
  return {
    result: own.result,
    query: own.query,
    graph: graphOf(own.query?.organism ?? organism),
    inView: base.inView,
    played: null,
    documented: own.from === "documented",
    waiting: !own.none && !own.failed && !own.result,
    failed: own.failed,
    none: own.none,
  };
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
    step: (delta: number) => {
      stop();
      const next = ACTS[Math.max(0, Math.min(ACTS.length - 1, ACTS.indexOf(act) + delta))] ?? act;
      choose(next);
      setState({ drawing: null, playing: true, paused: true, ended: false });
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
  const height = width < 640 ? HEIGHT_PHONE : HEIGHT;
  const { result, graph, query } = drawn;
  const geometry = useMemo(
    () => (result && graph ? plateGeometry(result, graph, width, height) : null),
    [result, graph, width, height],
  );
  const organism = graph?.organism ?? "";
  const request = drawn.documented && query ? `GET ${apiAddress(query)}` : `GET /api/v1/organisms/${organism}/showcase`;
  // Each claim holds one line at a phone's width, so the signature line keeps its height as the answer comes.
  const claim =
    drawn.played && result ? (
      `${result.query_id}, played in five acts`
    ) : drawn.waiting ? (
      "A real answer, played in five acts"
    ) : drawn.none ? (
      "Nothing to play at this act"
    ) : drawn.documented ? (
      <>
        This act on a case of the <em>{organismName(organism)}</em> graph
      </>
    ) : (
      "Each act on its own case"
    );
  const more = drawn.played ? (
    <>
      The answer played is, {PLAY_RULE};{" "}
      {drawn.played.all.length === 1 ? "it is the only one" : `it is one of ${String(drawn.played.all.length)}`} of this
      graph&apos;s showcase.
    </>
  ) : (
    <>
      Each act&apos;s case is, {CASE_RULES[act]}
      {drawn.documented ? (
        <>
          ; the showcase of the <em>{organismName(drawn.inView?.organism ?? "")}</em> graph holds none, so
          IDTrack&apos;s documented case from the <em>{organismName(organism)}</em> graph
        </>
      ) : null}
      .
    </>
  );
  return (
    <Plate
      claim={claim}
      request={request}
      legend={legendOf(result?.final_database ?? null)}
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
              <>No checked case of this act here: nothing is drawn.</>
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

/** The transport: the site's one replay control, and "Play another answer" at the end of a play. */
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
          Play another answer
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

/** How IDTrack answers, as a play in five acts on one real answer of this server (see the head of this file). */
export function MethodStages() {
  const [act, choose] = useAct();
  const [pick, setPick] = useState(0);
  const drawn = useDrawn(act, pick);
  const svgRef = useRef<SVGSVGElement>(null);
  // What a play plays: the answer played of the graph in view, or (where each act has its own case) the graph in
  // view's acts together, so that the play goes on from act to act while each act's case changes.
  const key = drawn.inView
    ? `play|${drawn.inView.organism}|${drawn.played ? (drawn.result?.query_id ?? "") : "each act"}`
    : null;
  const play = usePlay(act, choose, svgRef, key, !drawn.waiting);
  const panelId = `${useId().replace(/:/g, "")}-act`;
  // "Play another answer" plays the next answer that fits the rule at once (it is a press).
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
          {drawn.played === null && drawn.graph && drawn.inView && !drawn.none ? (
            <p className="play__own">
              The showcase of the <em>{organismName(drawn.inView.organism)}</em> graph holds no answer that passes every
              act: each act is drawn on its own case.
            </p>
          ) : null}
        </div>
        <ActPanel act={act} drawn={drawn} panelId={panelId} />
      </div>
      <ActRows act={act} result={drawn.result} />
    </div>
  );
}
