// Panel c (the path in words: the steps of one candidate at a time as an aligned table, every history step written
// in Ensembl's direction with a mark where the walk went back in time; the whole reading of every candidate copied as
// text; the drawing's accessible description) and panel e (how the identifier was read: the reading, its other
// readings).
import { memo, useMemo, useState, useSyncExternalStore } from "react";
import type { ConversionResult, GenePlace } from "../api/types";
import { databaseLabel } from "../lib/databases";
import type { Highlight } from "../lib/highlight";
import { groupedInteger, pythonFloat, releaseRanges } from "../lib/numbers";
import { ensemblPair, type ModelCandidate, type ModelStep, type PathModel } from "../lib/pathModel";
import { api } from "../api/client";
import { useRequest } from "../lib/useRequest";
import { readingOrder, readingText, stableId, stepParts, type AssemblyNames, assemblyText } from "../lib/pathReading";
import { scoreFloor } from "./figure/score";
import { isEvent } from "./figure/glyph";
import { Mark } from "./path/marks";
import type { KnotKind } from "../lib/path/lineage";
import { ABSENT, rangeText } from "../lib/values";
import { useVocabulary } from "../lib/vocabularyContext";
import { capitalized, meaningOf, titleOf } from "../lib/vocabulary";
import { GeneId, PlainId, type IdContext } from "./Identifier";
import { FigurePanel, Match, Term } from "./ResultParts";
import { visibleCharacters } from "../lib/answerWords";
import { CopyButton, Link, Mono, Readout, Select, TableFrame } from "./ui";
import { convertHref, plainConversion } from "../lib/convertParameters";
import { useWidth } from "./figure/useWidth";
import { placeLayout, type PlaceRow } from "../lib/places";
import { textWidth } from "./figure/labels";
import { FoldChevron } from "./v2/fold";

/** An id beside another of the same stable id: the shared part muted, the version strong (`ENSG00000141510` `.6`). */
function IdPair({ id, other, strong }: { id: string; other: string | null; strong?: boolean }) {
  const stable = stableId(id);
  if (other !== null && stable !== null && stable !== id && stableId(other) === stable) {
    return (
      <span className={`mono reading__id ${strong ? "mono--strong" : ""}`}>
        <span className="reading__id-stem">{stable}</span>
        {id.slice(stable.length)}
      </span>
    );
  }
  return <span className={`mono reading__id ${strong ? "mono--strong" : ""}`}>{id}</span>;
}

/** How many of a candidate's first steps are those of another candidate (a tie and its alternatives share most). */
function sharedPrefix(a: ModelCandidate, b: ModelCandidate): number {
  let n = 0;
  while (n < a.steps.length && n < b.steps.length && a.steps[n] === b.steps[n]) n += 1;
  return n;
}

/** Ensembl's score of a step on the figures' one encoding (DESIGN.md, "One score encoding"), turned along the line:
 *  1.0 at the left, the path's floor at the right (0.9, or the tenth under its lowest score), a stem from 1.0 to the
 *  score with a dot at the score, in the hue of the step's kind. The digits beside it are the value. */
function ScoreMark({ weight, floor }: { weight: number; floor: number }) {
  const w = Math.max(floor, Math.min(1, weight));
  const x = 2 + ((1 - w) / (1 - floor || 1)) * 38;
  return (
    <svg className="steps__mark" width="44" height="10" viewBox="0 0 44 10" aria-hidden="true">
      <line className="steps__mark-track" x1="2" x2="40" y1="5" y2="5" />
      <line className="steps__mark-one" x1="2" x2="2" y1="2" y2="8" />
      <line className="steps__mark-stem" x1="2" x2={x} y1="5" y2="5" />
      <circle className="steps__mark-dot" cx={x} cy="5" r="2.4" />
    </svg>
  );
}

/** The kinds of step a reader meets rarely (an event of Ensembl's history, a crossing between assemblies, a link
 *  between two genes through a shared identifier, the content or the place): their words stand out; the routine ones
 *  (a new version, a re-mapping, a reading) are plain. */
function whatClass(step: ModelStep): string {
  const rare =
    isEvent(step.api) || step.handoff !== null || ["shared_out", "shared_in", "content", "place"].includes(step.kind);
  return `steps__what ${rare ? "steps__what--rare" : ""}`;
}

/** The mark a step's knot carries in the path drawing (lib/path/lineage.ts), so that the words and the drawing name a
 *  kind one way. */
function stepKind(step: ModelStep, model: PathModel): KnotKind {
  const a = step.api;
  switch (a.kind) {
    case "self_loop":
      return "loop";
    case "history":
      return isEvent(a) ? "event" : a.reason === "new_version" ? "version" : "replacement";
    case "shared_identifier":
      return "bridge";
    case "kept_transcript":
    case "transcript_history":
    case "kept_translation":
    case "translation_history":
      return "content";
    case "same_coordinates":
      return "place";
    case "final":
    case "final_other_release":
      return a.databases.some((d) => !d.startsWith("ensembl")) ? "answer-external" : "answer";
    case "identity":
      return "answer";
    default: {
      const source = a.source === null ? undefined : model.nodeById.get(a.source);
      return source?.api.kind === "external" || source?.api.kind === "synonym" ? "read-external" : "read";
    }
  }
}

/** The step's mark, the drawing's own at the row's size on a stretch of thread (framed across a change of assembly). */
function StepMark({ step, model }: { step: ModelStep; model: PathModel }) {
  const kind = stepKind(step, model);
  const y = kind === "loop" ? 12 : 8;
  return (
    <svg
      className="steps__glyph pd pd--row"
      width="24"
      height="16"
      viewBox="0 0 24 16"
      aria-hidden="true"
      focusable="false"
    >
      {kind === "bridge" || kind === "content" || kind === "place" ? (
        <path className="pd-bridge" d={`M2,${String(y)}H22`} />
      ) : (
        <path className="pd-thread" d={`M2,${String(y)}H22`} />
      )}
      <Mark kind={kind} x={12} y={y} scale="row" framed={step.handoff !== null} loopHalf={4} />
    </svg>
  );
}

function StepRow({
  step,
  number,
  model,
  names,
  strong,
  highlight,
  context,
  floor,
  standing,
  nameEvents,
  firstKind,
  firstPlace,
}: {
  step: ModelStep;
  number: number;
  model: PathModel;
  names: AssemblyNames;
  strong: boolean;
  highlight: Highlight;
  context: IdContext;
  /** The floor of the candidate's scores, as its figure draws them. */
  floor: number;
  /** The release the walk stood at before this step (null: the first step). */
  standing: number | null;
  /** A split's or merge's other ids are named at once (a path of few such events), else on a press. */
  nameEvents: boolean;
  /** The first row of its kind of step (its words open idtrack's meaning; later rows of the kind say them plainly). */
  firstKind: boolean;
  /** The first row of its relation of places (likewise). */
  firstPlace: boolean;
}) {
  const vocabulary = useVocabulary();
  const parts = stepParts(step, model, names, vocabulary);
  const lit = useSyncExternalStore(highlight.subscribe, () => highlight.step() === step.index);
  const score = parts.facts.find((f) => f.kind === "score");
  // The id the walk arrives at is set strong (in a step walked backward, the earlier one).
  const targetName = model.nodeById.get(step.api.target)?.label ?? step.api.target;
  const others = parts.facts.filter((f) => f.kind !== "score");
  const history = step.api.kind === "history" || step.api.kind === "self_loop";
  // A step that is not a history step but starts at an earlier release than the walk stood at (a link that leaves a
  // gene at a release before the one it was read at): the walk went back in time here, and the row says so.
  const back = !history && standing !== null && step.sourceRelease < standing ? step.sourceRelease : null;
  return (
    <tr
      className={`steps__row steps__row--${step.hue} ${lit ? "is-highlighted" : ""}`}
      onPointerEnter={() => highlight.setStep(step.index)}
      onPointerLeave={() => highlight.setStep(null)}
    >
      <td className="steps__n mono" data-label="Step">
        {number}
      </td>
      <td className="steps__when mono" data-label="Releases">
        {parts.when}
      </td>
      <td className="steps__ids" data-label={history ? "Ensembl's record" : "From, to"}>
        {parts.from !== null ? (
          <>
            <IdPair id={parts.from} other={null} strong={strong && parts.from === targetName} />
            <span className="steps__arrow" aria-hidden="true">
              {" "}
              →{" "}
            </span>
            <span className="visually-hidden"> to </span>
          </>
        ) : null}
        <IdPair id={parts.to} other={parts.from} strong={strong && parts.to === targetName} />
      </td>
      <td className="steps__kind" data-label="Step">
        <StepMark step={step} model={model} />
        {firstKind ? (
          <Term
            code={step.api.reason}
            meaning={meaningOf(vocabulary, "stepReasons", step.api.reason)}
            words={<span className={whatClass(step)}>{parts.what}</span>}
          />
        ) : (
          <span className={whatClass(step)}>{parts.what}</span>
        )}
        {parts.backward ? (
          <span className="steps__walk">
            <span aria-hidden="true">← </span>walked backward, from its later id to its earlier
          </span>
        ) : null}
        {back !== null && standing !== null ? (
          <span className="steps__walk">
            <span aria-hidden="true">← </span>back from release {standing} to {back}
          </span>
        ) : null}
      </td>
      <td className="steps__score mono" data-label="Score">
        {score ? (
          <>
            {typeof score.weight === "number" ? <ScoreMark weight={score.weight} floor={floor} /> : null}
            {score.weight === null ? <span className="muted">{score.text}</span> : score.text.replace(/^score /, "")}
          </>
        ) : (
          <span className="muted">{ABSENT}</span>
        )}
      </td>
      <td className="steps__facts" data-label="Place, assembly, databases">
        {others.length ? (
          others.map((fact, i) => (
            <span key={fact.kind} className={`steps__fact steps__fact--${fact.kind}`}>
              {i ? <span className="visually-hidden">, </span> : null}
              {fact.kind === "places" && step.api.places ? (
                firstPlace || step.api.places === "places_apart" ? (
                  <Term
                    code={step.api.places}
                    meaning={meaningOf(vocabulary, "placeRelations", step.api.places)}
                    words={fact.text}
                    className={step.api.places === "places_apart" ? "steps__place--apart" : ""}
                  />
                ) : (
                  <span className="steps__place--again">{fact.text}</span>
                )
              ) : fact.kind === "counts" ? (
                <EventPeers step={step} model={model} context={context} text={fact.text} named={nameEvents} />
              ) : (
                fact.text
              )}
            </span>
          ))
        ) : (
          <span className="muted">{ABSENT}</span>
        )}
      </td>
    </tr>
  );
}

/** The splits and merges of a path whose other ids are named without a press (one request each), at most. */
const EVENTS_NAMED = 3;

/** The other ids of a split or a merge, named on a press. The api counts them (`splits`, `merges`) without naming them;
 *  they are the answer of the same history transition asked of the api: the earlier id converted from the event's old
 *  release to its new one names every id it passed to (a split), the later id converted back names every id that
 *  passed to it (a merge), without inference. */
function EventPeers({
  step,
  model,
  context,
  text,
  named,
}: {
  step: ModelStep;
  model: PathModel;
  context: IdContext;
  text: string;
  /** Named at once, without a press. */
  named: boolean;
}) {
  const [open, setOpen] = useState(named);
  const { earlier, later } = ensemblPair(step.api, step.direction);
  const a = step.api;
  const asks: Ask[] = [];
  if (open && a.old_release !== null && a.new_release !== null && earlier !== null && later !== null) {
    if (a.splits)
      asks.push({ side: "split", id: earlier, from: a.old_release, to: a.new_release, self: later, count: a.splits });
    if (a.merges)
      asks.push({ side: "merge", id: later, from: a.new_release, to: a.old_release, self: earlier, count: a.merges });
  }
  return (
    <>
      {text} {/* A fold (the chevron first): it names the other ids in place, each a link to its conversion. */}
      <button
        type="button"
        className="fold__toggle steps__peers-toggle"
        aria-expanded={open}
        onClick={() => {
          setOpen((v) => !v);
        }}
      >
        <FoldChevron />
        Name them
      </button>
      {asks.map((ask) => (
        <PeerList key={ask.side} ask={ask} model={model} context={context} />
      ))}
    </>
  );
}

/** One side of an event asked of the api: the id converted, from and to which release, the event's other id on the path
 *  (not listed again), and how many other ids the api counts on that side. */
interface Ask {
  side: "split" | "merge";
  id: string;
  from: number;
  to: number;
  self: string;
  count: number;
}

function PeerList({ ask, model, context }: { ask: Ask; model: PathModel; context: IdContext }) {
  const label = (id: string) => model.nodeById.get(id)?.label ?? id;
  const answer = useRequest(`peers:${context.organism}:${ask.id}:${ask.from}:${ask.to}`, (signal, fresh) =>
    api.convert(
      context.organism,
      { identifier: label(ask.id), from_release: ask.from, to_release: ask.to, explain: false, inference: false },
      { signal, fresh },
    ),
  );
  if (answer.state === "loading" || answer.state === "idle") return <span className="steps__peers muted">asking…</span>;
  if (answer.state === "failed")
    return <span className="steps__peers muted">The API did not answer ({answer.error.message}).</span>;
  const others = answer.answer.data.candidates.filter((c) => c.gene !== label(ask.self));
  return (
    <span className="steps__peers">
      {ask.side === "split"
        ? `The earlier id also passed to, at release ${String(ask.to)}: `
        : `Also passed to the later id, from release ${String(ask.to)}: `}
      {others.length
        ? others.map((c, i) => (
            <span key={c.gene}>
              {i ? ", " : ""}
              <Link
                to={convertHref(context.organism, {
                  ...plainConversion(c.gene),
                  fromRelease: ask.to,
                  toRelease: context.toRelease,
                  finalDatabase: context.finalDatabase,
                })}
              >
                <PlainId id={c.gene} />
                <span className="visually-hidden"> converted to release {context.toRelease}</span>
              </Link>
            </span>
          ))
        : "none named"}
      <span className="steps__peers-source muted">
        {" "}
        (the API&apos;s conversion of {label(ask.id)} from release {ask.from} to {ask.to}, without inference
        {others.length === ask.count ? "" : `; the step counts ${String(ask.count)}`})
      </span>
    </span>
  );
}

export const ReadingPanel = memo(function ReadingPanel({
  model,
  names,
  id,
  letter,
  highlight,
  context,
}: {
  model: PathModel;
  names: AssemblyNames;
  id: string;
  letter?: string;
  highlight: Highlight;
  context: IdContext;
}) {
  const firstBest = model.candidates.find((c) => c.best) ?? model.candidates[0];
  const [chosen, setChosen] = useState(firstBest?.index ?? 0);
  const candidate = model.candidates[chosen] ?? firstBest;
  // The whole reading, every step of every candidate, is written only when it is copied.
  const vocabulary = useVocabulary();
  const text = useMemo(() => () => readingText(model, names, vocabulary), [model, names, vocabulary]);
  if (!candidate) return null;
  const shared = firstBest && candidate !== firstBest ? sharedPrefix(candidate, firstBest) : 0;
  const many = model.candidates.length > 1;
  const order = readingOrder(candidate, model);
  // The splits and merges of this path whose other ids the api counts: named at once where they are few.
  const scored = order.some((i) => typeof model.steps[i]?.api.weight === "number");
  const events = order.filter((i) => {
    const a = model.steps[i]?.api;
    return a ? a.splits > 0 || a.merges > 0 : false;
  }).length;
  const floor = scoreFloor(
    order
      .map((i) => model.steps[i])
      .filter((s) => s?.api.kind === "history" || s?.api.kind === "self_loop")
      .map((s) => s?.api.weight ?? null),
  );
  return (
    <FigurePanel
      {...(letter ? { letter } : {})}
      title="The path in words"
      id={id}
      className="reading"
      aside={
        <>
          <span className="muted">
            {candidate.steps.length} step{candidate.steps.length === 1 ? "" : "s"} of candidate {candidate.index + 1}
            {many ? ` (of ${groupedInteger(model.candidates.length)})` : ""}
          </span>
          <CopyButton
            text={text}
            label="Copy"
            what={`the path in words${many ? `, every step of all ${model.candidates.length} candidates` : ""}`}
          />
        </>
      }
    >
      {many ? (
        <div className="reading__choose">
          <label className="field__label" htmlFor={`${id}-candidate`}>
            Candidate
          </label>
          <Select
            id={`${id}-candidate`}
            value={String(candidate.index)}
            onChange={(e) => {
              setChosen(Number(e.target.value));
            }}
          >
            {model.candidates.map((c) => (
              <option key={c.index} value={c.index}>
                {`${String(c.index + 1)}. ${c.best ? "best" : "alternative"}: ${c.api.target}${c.api.target !== c.api.gene ? ` (gene ${c.api.gene})` : ""}`}
              </option>
            ))}
          </Select>
          <p className="reading__note muted">
            {shared > 0 && firstBest
              ? `Its first ${shared} step${shared === 1 ? " is" : "s are"} those of candidate ${firstBest.index + 1}. `
              : ""}
            Copy writes every step of every candidate.
          </p>
        </div>
      ) : null}
      <p className="reading__title">
        <span className="eyebrow">Candidate {candidate.index + 1}</span>{" "}
        <span className={candidate.best ? "tag tag--best" : "tag"}>{candidate.best ? "best" : "alternative"}</span>{" "}
        <Mono strong={candidate.best}>{candidate.api.target}</Mono>
        {candidate.api.target !== candidate.api.gene ? (
          <span className="muted">
            {" "}
            gene <Mono>{candidate.api.gene}</Mono>
          </span>
        ) : null}
      </p>
      {candidate.steps.length ? (
        <TableFrame label={`The steps of candidate ${candidate.index + 1}, in words`} className="steps-frame">
          <table className="table steps">
            <caption className="visually-hidden">
              Every step of candidate {candidate.index + 1}, in the walk&apos;s order: the releases, the two ids (a step
              of Ensembl&apos;s history in Ensembl&apos;s direction, the earlier id first, marked where the walk went
              back in time), the kind of step, Ensembl&apos;s score, and the place, assembly or databases.
            </caption>
            <thead>
              <tr>
                <th scope="col" className="steps__n">
                  #
                </th>
                <th scope="col">Releases</th>
                <th scope="col">From → to</th>
                <th scope="col">Step</th>
                <th scope="col">Score</th>
                <th scope="col">Place, assembly, databases</th>
              </tr>
            </thead>
            <tbody>
              {order.map((index, i) => {
                const step = model.steps[index];
                if (!step) return null;
                const before = i > 0 ? model.steps[order[i - 1] ?? -1] : undefined;
                const earlier = order.slice(0, i).map((j) => model.steps[j]?.api);
                return (
                  <StepRow
                    key={index}
                    step={step}
                    number={i + 1}
                    model={model}
                    names={names}
                    strong={candidate.best}
                    highlight={highlight}
                    context={context}
                    floor={floor}
                    standing={before ? before.targetRelease : null}
                    nameEvents={events <= EVENTS_NAMED}
                    firstKind={!earlier.some((a) => a?.reason === step.api.reason)}
                    firstPlace={!earlier.some((a) => a?.places === step.api.places)}
                  />
                );
              })}
            </tbody>
          </table>
        </TableFrame>
      ) : (
        <p className="muted">No path: asked without the path.</p>
      )}
      <p className="reading__key muted">
        A step of Ensembl&apos;s history is written as Ensembl recorded it: the earlier id at its last release, then the
        later id at its first, whichever way the walk went; <span aria-hidden="true">←</span> walked backward marks a
        step the walk took from the later id to the earlier one (a conversion to an earlier release). Ensembl&apos;s
        score is a value of its step: it orders the genes of a tie and chooses none.
        {scored ? (
          <>
            {" "}
            In this table Ensembl&apos;s score is a dot on a short line: 1.0 at its left, the floor at{" "}
            <span className="mono">{pythonFloat(floor)}</span> at the right, the dot at the score.
          </>
        ) : null}{" "}
        A kind of step or a relation of places opens IDTrack&apos;s meaning where the table first names it.
      </p>
    </FigurePanel>
  );
});

/** The other nodes the identifier was read as, with what they would answer (each gene a link to its page; a dash for a
 *  reading whose search was not followed, which answers nothing known) and why each is reported. */
export function OtherReadings({ result, organism }: { result: ConversionResult; organism: string }) {
  const vocabulary = useVocabulary();
  if (!result.other_readings.length) return null;
  return (
    <div className="reading-part">
      <h3 className="figure-panel__subtitle">
        Other readings of the identifier <span className="muted">{result.other_readings.length}</span>
      </h3>
      <TableFrame label="Other readings of the identifier" className="table-frame--cards">
        <table className="table table--readings table--cards">
          <caption className="visually-hidden">
            The other nodes of the graph the identifier was read as: how it matched each, why it is reported, the genes
            a conversion of it gives, and the releases at which the string has that meaning.
          </caption>
          <thead>
            <tr>
              <th scope="col">Read as</th>
              <th scope="col">Match</th>
              <th scope="col">Why reported</th>
              <th scope="col">Its answer</th>
              <th scope="col">At releases</th>
            </tr>
          </thead>
          <tbody>
            {result.other_readings.map((reading) => (
              <tr key={`${reading.graph_id}|${reading.reason}`}>
                <td data-label="Read as">
                  <Mono>{reading.graph_id}</Mono>
                </td>
                <td data-label="Match">
                  <Match match={reading.match} />
                </td>
                <td data-label="Why reported" className="cell-wrap">
                  <Term
                    code={reading.reason}
                    meaning={meaningOf(vocabulary, "readingReasons", reading.reason)}
                    words={titleOf(vocabulary, "readingReasons", reading.reason)}
                  />
                </td>
                <td data-label="Its answer">
                  {reading.genes.length
                    ? reading.genes.map((gene, i) => (
                        <span key={gene}>
                          {i ? ", " : ""}
                          <GeneId organism={organism} id={gene} />
                        </span>
                      ))
                    : reading.reason === "not_followed"
                      ? ABSENT
                      : "no gene"}
                </td>
                <td data-label="At releases">
                  {reading.releases.length ? <Mono>{releaseRanges(reading.releases)}</Mono> : ABSENT}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </TableFrame>
    </div>
  );
}

/** The copies the identifier also leads to, by their kind where the identifier scheme says it (`LRG_`). */
function copyKind(id: string): string {
  return /^LRG_\d+/.test(id) ? "LRG record" : "copy";
}

export function Details({ result }: { result: ConversionResult }) {
  const vocabulary = useVocabulary();
  const answers = new Set(result.candidates.filter((c) => c.best).map((c) => c.gene));
  const typed = visibleCharacters(result.query_id);
  return (
    <dl className="readouts">
      {result.match?.split(":").includes("unicode") && typed !== result.query_id ? (
        <Readout label="As typed" wide>
          <Mono>{typed}</Mono> <span className="muted">(the characters marked were removed before matching)</span>
        </Readout>
      ) : null}
      <Readout label="Read as">
        {result.graph_id === null ? "not in the graph" : <Mono>{result.graph_id}</Mono>}
      </Readout>
      <Readout label="Match">{result.match ? <Match match={result.match} /> : ABSENT}</Readout>
      <Readout label="Read at">
        {result.read_at === null ? (
          "not read at any release"
        ) : (
          <>
            <Mono>{rangeText(result.read_at)}</Mono>{" "}
            <span className="muted">
              {result.read_at_given === null
                ? "no release given"
                : result.read_at_fallback
                  ? null
                  : result.read_at_given.first !== result.read_at.first ||
                      result.read_at_given.last !== result.read_at.last
                    ? `of ${rangeText(result.read_at_given)} given`
                    : "as given"}
            </span>
          </>
        )}
        {result.read_at_fallback && result.read_at_given ? (
          <span className="muted">
            <Term
              code="read_at_another_release"
              meaning={meaningOf(vocabulary, "notes", "read_at_another_release")}
              words={capitalized(titleOf(vocabulary, "notes", "read_at_another_release"))}
            />
            : <Mono>{rangeText(result.read_at_given)}</Mono> was given
          </span>
        ) : null}
      </Readout>
      <Readout label="To release">
        <Mono>{result.to_release}</Mono>
      </Readout>
      <Readout label="Read through" wide>
        {result.from_databases.length ? result.from_databases.map(databaseLabel).join(", ") : ABSENT}
      </Readout>
      {result.known_versions.length ? (
        <Readout label="Versions the graph holds" wide>
          <Mono>{result.known_versions.join(", ")}</Mono>
        </Readout>
      ) : null}
      {result.alternative_locus_genes.length ? (
        <Readout
          label={`Copies set apart (patches, haplotypes, alternative loci, LRG records)${result.alternative_locus_genes.some((g) => answers.has(g)) ? "" : "; not candidates"}`}
          wide
        >
          <ul className="plain-list copies-list">
            {result.alternative_locus_genes.map((id) => (
              <li key={id}>
                <Mono>{id}</Mono>{" "}
                {answers.has(id) ? (
                  <span className="copies-list__answer">the answer itself, also listed here by IDTrack</span>
                ) : (
                  <span className="muted">{copyKind(id)}</span>
                )}
              </li>
            ))}
          </ul>
        </Readout>
      ) : null}
      {result.no_target_genes.length ? (
        <Readout label="Reached without an id in the database (not candidates)" wide>
          <Mono>{result.no_target_genes.join(", ")}</Mono>
        </Readout>
      ) : null}
    </dl>
  );
}

/** Where the genes of the best answer's path lie: each gene's places (assembly, region, first and last base, strand,
 *  releases) as the api sent them, so that "same place" and "places apart" can be read on the genome. */
function placeRows(genes: string[], model: PathModel): PlaceRow[] {
  const rows: PlaceRow[] = [];
  for (const id of genes) {
    for (const place of model.nodeById.get(id)?.api.places ?? []) {
      let row = rows.find((r) => r.assembly === place.assembly && r.region === place.region);
      if (!row) {
        row = { assembly: place.assembly, region: place.region, reference: place.reference, spans: [] };
        rows.push(row);
      }
      const label = model.nodeById.get(id)?.label ?? id;
      const same = row.spans.find(
        (sp) => sp.start === place.start && sp.end === place.end && sp.strand === place.strand,
      );
      if (same) {
        if (!same.genes.includes(label)) same.genes.push(label);
      } else row.spans.push({ start: place.start, end: place.end, strand: place.strand, genes: [label] });
    }
  }
  return rows;
}

/** The genes named by their versions where they share one stable id ("ENSG00000141510 .5–.11"), else in full. */
function versionsText(genes: string[]): string {
  const stems = new Set(genes.map((g) => stableId(g)));
  if (stems.size !== 1 || genes.length === 1) return genes.join(", ");
  const versions = genes.map((g) => Number(/\.(\d+)$/.exec(g)?.[1] ?? NaN));
  if (versions.some((v) => Number.isNaN(v))) return genes.join(", ");
  const sorted = [...versions].sort((a, b) => a - b);
  const contiguous = sorted.every((v, i) => i === 0 || v === (sorted[i - 1] ?? v) + 1);
  const list = contiguous ? `.${sorted[0]}–.${sorted[sorted.length - 1]}` : sorted.map((v) => `.${v}`).join(", ");
  return `${[...stems][0] ?? ""} ${list}`;
}

/** Where the genes of the chosen path lie, drawn: one row per assembly and region (on its own axis of bases, its first
 *  and last base written under it), each distinct span a bar with an arrow of its strand and its versions over it, so
 *  that "same place", a gene that moved and the change of assembly are seen at once. The table holds every value. */
function PlacesFigure({ rows, names }: { rows: PlaceRow[]; names: AssemblyNames }) {
  const { ref, width } = useWidth<HTMLDivElement>(0);
  const rowName = (row: PlaceRow) =>
    `${assemblyText(row.assembly, names)} · ${row.region}${row.reference ? "" : " (outside the reference)"}`;
  // The rows' names stand in a gutter as wide as the longest (measured), where it takes at most a third of the
  // figure; else each name stands above its row.
  const shown = rows.slice(0, 8);
  const longest = Math.max(0, ...shown.map((r) => textWidth(rowName(r))));
  const gutter = width >= 640 && longest + 24 <= width / 3 ? Math.ceil(longest) + 12 : 0;
  const layout = placeLayout(shown, gutter === 0);
  // Bases per pixel, shared by the rows: the widest row's range (with a margin) fills the plot.
  const widest = Math.max(
    1,
    ...shown.map((r) => Math.max(...r.spans.map((sp) => sp.end)) - Math.min(...r.spans.map((sp) => sp.start))),
  );
  const x0 = gutter + 12;
  const x1 = width - 12;
  const perPixel = (widest * 1.08) / Math.max(40, x1 - x0);
  return (
    <div className="places-fig fig" ref={ref}>
      {width > 0 ? (
        <svg
          width={width}
          height={layout.height}
          role="img"
          aria-label={`Where the genes of the chosen path lie: ${shown
            .map(
              (r) =>
                `${assemblyText(r.assembly, names)} ${r.region}: ${r.spans
                  .map((sp) => `${versionsText(sp.genes)} ${groupedInteger(sp.start)}–${groupedInteger(sp.end)}`)
                  .join("; ")}`,
            )
            .join(". ")}`}
        >
          {layout.rows.map(({ row, top, bars, axis, bases }) => {
            const lo = Math.min(...row.spans.map((sp) => sp.start));
            const hi = Math.max(...row.spans.map((sp) => sp.end));
            // One scale of bases for every row (a short gene is short beside a long one), each row centred on its own
            // range.
            const centre = (lo + hi) / 2;
            const x = (base: number) => (x0 + x1) / 2 + (base - centre) / perPixel;
            const range = `${groupedInteger(lo)}–${groupedInteger(hi)}`;
            const apart = x(hi) - x(lo) > textWidth(groupedInteger(lo)) + textWidth(groupedInteger(hi)) + 24;
            return (
              <g key={`${row.assembly}|${row.region}`}>
                {gutter ? (
                  <text className="fig-text places-fig__row" x={gutter} y={(bars[0] ?? top) + 4} textAnchor="end">
                    {rowName(row)}
                  </text>
                ) : (
                  // Above its row on a narrow figure, the assembly and region on one line and whether it is outside
                  // the reference on the next.
                  <text className="fig-text places-fig__row" x={x0} y={top + 11}>
                    {`${assemblyText(row.assembly, names)} · ${row.region}`}
                    {row.reference ? null : (
                      <tspan x={x0} dy={12}>
                        outside the reference
                      </tspan>
                    )}
                  </text>
                )}
                {row.spans.map((sp, i) => {
                  const by = bars[i] ?? top;
                  const a = x(sp.start);
                  const b = Math.max(a + 2, x(sp.end));
                  const label = versionsText(sp.genes);
                  // The span's versions over its bar, from its start where they fit before the plot's end.
                  const lx = Math.min(a, x1 - textWidth(label, 10));
                  return (
                    <g key={`${sp.start}|${sp.end}|${sp.strand}`} className="places-fig__span">
                      <text className="fig-text places-fig__versions" x={Math.max(x0, lx)} y={by - 6}>
                        {label}
                      </text>
                      <rect className="places-fig__bar" x={a} y={by - 3} width={b - a} height={6} rx={1.5} />
                      {sp.strand !== 0 ? (
                        <path
                          className="places-fig__strand"
                          d={
                            sp.strand > 0
                              ? `M${b + 1},${by - 4}L${b + 5},${by}L${b + 1},${by + 4}`
                              : `M${a - 1},${by - 4}L${a - 5},${by}L${a - 1},${by + 4}`
                          }
                        />
                      ) : null}
                    </g>
                  );
                })}
                <line className="places-fig__axis" x1={x(lo)} x2={x(hi)} y1={axis} y2={axis} />
                <line className="places-fig__axis" x1={x(lo)} x2={x(lo)} y1={axis - 3} y2={axis + 3} />
                <line className="places-fig__axis" x1={x(hi)} x2={x(hi)} y1={axis - 3} y2={axis + 3} />
                {apart ? (
                  <>
                    <text className="fig-text places-fig__tick" x={x(lo)} y={bases} textAnchor="start">
                      {groupedInteger(lo)}
                    </text>
                    <text className="fig-text places-fig__tick" x={x(hi)} y={bases} textAnchor="end">
                      {groupedInteger(hi)}
                    </text>
                  </>
                ) : (
                  <text className="fig-text places-fig__tick" x={(x(lo) + x(hi)) / 2} y={bases} textAnchor="middle">
                    {range}
                  </text>
                )}
              </g>
            );
          })}
        </svg>
      ) : null}
    </div>
  );
}

export function GenePlaces({ model, names }: { model: PathModel; names: AssemblyNames }) {
  const best = model.candidates.find((c) => c.best);
  if (!best) return null;
  const genes: string[] = [];
  for (const index of best.steps) {
    const step = model.steps[index];
    if (!step) continue;
    for (const id of [step.api.source, step.api.target]) {
      const node = id === null ? undefined : model.nodeById.get(id);
      if (node?.api.kind === "ensembl_gene" && node.api.places.length && !genes.includes(node.id)) genes.push(node.id);
    }
  }
  if (!genes.length) return null;
  const rows = genes.flatMap((id) =>
    (model.nodeById.get(id)?.api.places ?? []).map((place: GenePlace) => ({ id, place })),
  );
  const drawn = placeRows(genes, model);
  return (
    <div className="reading-part">
      <h3 className="figure-panel__subtitle">
        Where the genes of the chosen path lie{" "}
        <span className="muted">
          {genes.length} gene{genes.length === 1 ? "" : "s"}, {rows.length} place{rows.length === 1 ? "" : "s"}
        </span>
      </h3>
      <PlacesFigure rows={drawn} names={names} />
      <p className="fig-caption places-fig__caption">
        <strong className="fig-caption__lead">Each row is a sequence region of one assembly.</strong> Every row is on
        one scale of bases (a short gene is short beside a long one) and centred on its own first and last base, written
        under its axis; each bar is a span where genes of the path lie, drawn once for the versions written over it, its
        arrow the strand{drawn.length > 8 ? `; the first 8 of ${drawn.length} rows are drawn` : ""}.
      </p>
      <h4 className="reading-part__title">Every place, as a table</h4>
      <TableFrame label="Where the genes of the chosen path lie" className="table-frame--cards">
        <table className="table table--places table--cards">
          <caption className="visually-hidden">
            Each gene of the best answer's path, in the order of the path, with every place the graph holds for it: the
            assembly, the sequence region, the first and the last base, the strand and the releases.
          </caption>
          <thead>
            <tr>
              <th scope="col">Gene</th>
              <th scope="col">Assembly</th>
              <th scope="col">Region</th>
              <th scope="col" className="num">
                First base
              </th>
              <th scope="col" className="num">
                Last base
              </th>
              <th scope="col">Strand</th>
              <th scope="col">Releases</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(({ id, place }, i) => (
              <tr key={`${id}|${i}`}>
                <td data-label="Gene">
                  <Mono>{model.nodeById.get(id)?.label ?? id}</Mono>
                </td>
                <td data-label="Assembly">{names.get(place.assembly) ?? String(place.assembly)}</td>
                <td data-label="Region">
                  <Mono>{place.region}</Mono>
                  {place.reference ? null : <span className="muted"> outside the reference</span>}
                </td>
                <td className="num" data-label="First base">
                  <Mono>{groupedInteger(place.start)}</Mono>
                </td>
                <td className="num" data-label="Last base">
                  <Mono>{groupedInteger(place.end)}</Mono>
                </td>
                <td data-label="Strand">
                  <Mono>{place.strand > 0 ? "+" : place.strand < 0 ? "−" : String(place.strand)}</Mono>
                </td>
                <td data-label="Releases">
                  <Mono>{place.releases.map(([a, b]) => (a === b ? `${a}` : `${a}–${b}`)).join(", ")}</Mono>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </TableFrame>
    </div>
  );
}

/** The databases' ids listed at first in a database's line (the rest counted, every one in its own conversion). */
const EACH_SHOWN = 4;

/** The answer in every database at its target release (`GET …/convert/each-database`, asked when this row is
 *  opened): a database a line with its ids, each line a link to that conversion. */
export function EveryDatabase({
  result,
  organism,
  inference,
}: {
  result: ConversionResult;
  organism: string;
  /** The conversion's argument `inference` (links through a shared identifier and places allowed). */
  inference: boolean;
}) {
  // The release the conversion was given (a release, or a range as the api writes it: `100-106`), so each database
  // reads the identifier as it did.
  const range = result.read_at_given;
  const given = range
    ? range.first === range.last
      ? range.first
      : `${String(range.first)}-${String(range.last)}`
    : null;
  const answer = useRequest(
    `each-database:${organism}:${result.query_id}:${given ?? ""}:${String(result.to_release)}:${String(inference)}`,
    (signal, fresh) =>
      api.eachDatabase(
        organism,
        { identifier: result.query_id, from_release: given, to_release: result.to_release, inference },
        { signal, fresh },
      ),
  );
  if (answer.state === "loading" || answer.state === "idle") return <p className="muted">Asking each database…</p>;
  if (answer.state === "failed") return <p className="muted">The API did not answer ({answer.error.message}).</p>;
  const lines = answer.answer.data.conversions
    .map((c) => ({
      database: c.database,
      ids: [...new Set(c.result.candidates.filter((x) => x.best && !c.result.no_target).map((x) => x.target))],
    }))
    .filter((line) => line.ids.length > 0);
  if (!lines.length) return <p className="muted">No database holds an id of the answer at this release.</p>;
  return (
    <ul className="every-db">
      {lines.map((line) => (
        <li key={line.database} className="every-db__line">
          <Link
            to={convertHref(organism, {
              ...plainConversion(result.query_id),
              fromRelease: given,
              toRelease: result.to_release,
              finalDatabase: line.database === "ensembl_gene" ? null : line.database,
              inference,
            })}
          >
            {databaseLabel(line.database)}
          </Link>{" "}
          <span className="every-db__ids mono">
            {line.ids.slice(0, EACH_SHOWN).join(", ")}
            {line.ids.length > EACH_SHOWN ? (
              <span className="muted"> and {groupedInteger(line.ids.length - EACH_SHOWN)} more</span>
            ) : null}
          </span>
        </li>
      ))}
    </ul>
  );
}
