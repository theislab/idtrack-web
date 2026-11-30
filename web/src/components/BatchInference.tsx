// Where a list comes from, by IDTrack's source inference of its distinct identifiers (`POST …/source-inference`, mode
// `release`), read by IDTrack's own rule: the band and the margin decide (lib/batchInference.ts, `verdictOf`). In the
// form, *Infer it from the list* draws a column per release of the graph (as tall as the distinct identifiers found
// there) on the release axis with the assemblies behind, the band in ink. A release is singled out only where the
// counts single it out: the one release that finds the most is named and fills *From release* where the list dates
// itself; releases that tie at the most are said as a run, and the first of them is offered as a press, never filled
// in by itself; a list every release finds alike is said not to date itself. The assemblies' releases are stated
// beside, from the graph, for a list whose release is known by its genome build.
import { useEffect, useMemo, useRef, useState } from "react";
import { api } from "../api/client";
import type { GraphDescription } from "../api/types";
import {
  assembliesOver,
  bandWords,
  everyReleaseEqual,
  maximaOf,
  notCountedWords,
  readInference,
  inferredOf,
  readingOf,
  type ReleaseInference,
} from "../lib/batchInference";
import type { InferredRelease } from "../lib/batchExport";
import { groupedInteger, releaseRanges } from "../lib/numbers";
import { useAction } from "../lib/useRequest";
import { axisOf, bandsOf } from "./figure/releases";
import { ErrorPanel } from "./ErrorPanel";
import { BandBackdrop, ReleaseScale } from "./ReleaseScale";
import { Button, Mono } from "./ui";
import { Plate } from "./figure/Plate";

export function BatchInference({
  description,
  identifiers,
  bound,
  current,
  onUse,
}: {
  description: GraphDescription;
  /** The list's identifiers as typed now. */
  identifiers: readonly string[];
  /** The server's bound of identifiers per request (`batch_max`). */
  bound: number;
  /** The release read at in the form now. */
  current: string;
  onUse: (inferred: InferredRelease) => void;
}) {
  const organism = description.organism;
  const asking = useAction((signal, ids: string[]) =>
    api.sourceInference(organism, { identifiers: ids, mode: "release" }, signal),
  );
  const distinct = useMemo(() => [...new Set(identifiers.map((id) => id.trim()).filter(Boolean))], [identifiers]);
  const sent = distinct.slice(0, bound);
  const axis = useMemo(() => axisOf(description.releases), [description]);
  const bands = useMemo(() => bandsOf(axis, description), [axis, description]);
  const answer = asking.state === "done" ? asking.answer : null;
  const inference = answer ? readInference(answer.data) : null;
  const reading = inference ? readingOf(inference) : null;
  // One release finds the most and the list dates itself: it fills From release, once per answer (the person may
  // change it after). A tie is offered, never filled.
  const filled = useRef<unknown>(null);
  const use = useRef(onUse);
  useEffect(() => {
    use.current = onUse;
  });
  useEffect(() => {
    if (!answer || !inference || !reading || reading.tied || filled.current === answer) return;
    filled.current = answer;
    use.current(inferredOf(inference, reading.release, answer.requestId));
  }, [answer, inference, reading]);
  const assemblies = description.assemblies
    .filter((a) => a.serves.length)
    .map((a) => `${a.name ?? String(a.assembly)} ${releaseRanges(a.serves)}`);
  return (
    <div className="infer">
      <div className="infer__ask">
        <Button
          onClick={() => {
            void asking.start(sent);
          }}
          disabled={!sent.length || asking.state === "loading"}
        >
          {asking.state === "loading" ? "Reading the list…" : "Infer it from the list"}
        </Button>
        <span className="infer__assemblies">The graph&rsquo;s assemblies serve releases: {assemblies.join("; ")}.</span>
      </div>
      {asking.state === "failed" ? <ErrorPanel error={asking.error} context="The inference" level={3} /> : null}
      {answer && !inference ? (
        <p className="infer__words">The server answered with origins that are not releases.</p>
      ) : null}
      {answer && inference?.band.length ? (
        <InferenceFigure
          description={description}
          inference={inference}
          axis={axis}
          bands={bands}
          requestId={answer.requestId}
          fromFirst={distinct.length > sent.length ? sent.length : null}
          current={current}
          onUse={onUse}
        />
      ) : null}
    </div>
  );
}

/** What the inference found, in words over its figure: the release or releases that find the most, the band the list
 *  cannot tell apart from them, and what to read the list at. */
function InferenceFigure({
  description,
  inference,
  axis,
  bands,
  requestId,
  fromFirst,
  current,
  onUse,
}: {
  description: GraphDescription;
  inference: ReleaseInference;
  axis: ReturnType<typeof axisOf>;
  bands: ReturnType<typeof bandsOf>;
  requestId: string | null;
  /** Read from this many first distinct identifiers (the server's bound), where the list holds more. */
  fromFirst: number | null;
  current: string;
  onUse: (inferred: InferredRelease) => void;
}) {
  const maxima = maximaOf(inference);
  const flat = everyReleaseEqual(inference, axis.releases);
  const reading = readingOf(inference);
  const most = inference.counts.get(maxima[0] ?? -1) ?? 0;
  const found = inference.identifiers;
  // Where some strings count at no release, "identifiers" are the ones it counts (the sentence after says the rest).
  const unit = inference.notFound ? "identifiers it counts" : "distinct identifiers";
  const share =
    most === found
      ? `all ${groupedInteger(found)} ${unit}`
      : `${groupedInteger(most)} of the ${groupedInteger(found)} ${inference.notFound ? unit : `${unit} found`}`;
  const band = (
    <>
      the band <Mono>{bandWords(inference.band)}</Mono>
      {inference.band.length > 1 ? <>: {assembliesOver(inference.band, description.assemblies)}</> : null}
    </>
  );
  return (
    <div className="infer__figure">
      <p className="infer__words">
        {flat ? (
          <>
            Every release finds {most === found ? share : `the same ${share}`}: the list does not date itself, so{" "}
            <em>From release</em> stays empty and each identifier is read at its own release.{" "}
          </>
        ) : maxima.length > 1 ? (
          <>
            Releases <Mono>{bandWords(maxima)}</Mono> each find {share} ({band}).{" "}
            {reading ? null : (
              <>
                No release outside the band finds any of it: the list does not date itself, so each identifier is read
                at its own release.{" "}
              </>
            )}
          </>
        ) : (
          <>
            Release <Mono>{maxima[0]}</Mono> finds the most: {share}
            {inference.band.length > 1 ? (
              <>
                ; the list cannot tell it apart from {band}
                {inference.margin !== null ? (
                  <>
                    , and the best release outside it finds <Mono>{groupedInteger(inference.margin)}</Mono> fewer
                  </>
                ) : null}
              </>
            ) : inference.margin !== null ? (
              <>
                ; the next finds <Mono>{groupedInteger(inference.margin)}</Mono> fewer
              </>
            ) : null}
            .{" "}
            {reading ? null : (
              <>
                No release outside the band finds any of it: the list does not date itself, so each identifier is read
                at its own release.{" "}
              </>
            )}
          </>
        )}
        {inference.notFound ? <>{notCountedWords(inference)} </> : null}
        {!flat && inference.band.length > 1 ? "Where you know the release of its annotation, give that one. " : null}
      </p>
      <Plate
        className="infer__plate"
        claim={
          <>
            Distinct identifiers found at each release, the tallest <Mono>{groupedInteger(most)}</Mono>
          </>
        }
        request={`POST /api/v1/organisms/${description.organism}/source-inference`}
        summary={`Distinct identifiers found at each release: ${[...inference.counts.entries()]
          .sort((a, b) => a[0] - b[0])
          .map(([release, count]) => `${String(release)}: ${groupedInteger(count)}`)
          .join(", ")}.`}
        legend={[
          {
            key: "column",
            swatch: <ColumnSwatch kind="" />,
            text: "A release: as tall as the distinct identifiers found there",
          },
          {
            key: "band",
            swatch: <ColumnSwatch kind="is-band" />,
            text: "The band: the releases the list cannot tell apart",
          },
          ...(!flat && maxima.length
            ? [
                {
                  key: "best",
                  swatch: <ColumnSwatch kind="is-best" />,
                  text: "The release, or releases, that find the most",
                },
              ]
            : []),
        ]}
        more={
          requestId || fromFirst !== null ? <InferenceMore requestId={requestId} fromFirst={fromFirst} /> : undefined
        }
        rule={
          <ReleaseScale
            position="below"
            axis={axis}
            bands={bands}
            marks={
              !flat && maxima.length === 1 && maxima[0] !== undefined
                ? [{ release: maxima[0], label: `best ${String(maxima[0])}`, kind: "target" }]
                : []
            }
          />
        }
      >
        <InferenceColumns
          axis={axis}
          bands={bands}
          counts={inference.counts}
          band={new Set(inference.band)}
          best={flat ? new Set() : new Set(maxima)}
        />
      </Plate>
      {reading ? (
        <div className="infer__use" role="status">
          {current.trim() === String(reading.release) ? (
            <p className="infer__words">
              <em>From release</em> holds <Mono>{reading.release}</Mono>,{" "}
              {reading.tied ? "the first of the releases that find the most" : "the release that finds the most"}.
            </p>
          ) : (
            <Button
              onClick={() => {
                onUse(inferredOf(inference, reading.release, requestId));
              }}
            >
              {reading.tied
                ? `Read the list at ${String(reading.release)}, the first of them`
                : `Read the list at ${String(reading.release)}`}
            </Button>
          )}
        </div>
      ) : null}
    </div>
  );
}

/** The plate's More: how much of the list was read, and the request. */
function InferenceMore({ requestId, fromFirst }: { requestId: string | null; fromFirst: number | null }) {
  return (
    <p className="infer__words">
      {fromFirst !== null ? (
        <>
          Read from the first <Mono>{groupedInteger(fromFirst)}</Mono> distinct identifiers (the server&rsquo;s
          bound).{" "}
        </>
      ) : null}
      {requestId ? (
        <>
          Request <Mono>{requestId}</Mono>.
        </>
      ) : null}
    </p>
  );
}

/** A column of the Key, as the figure draws it. */
function ColumnSwatch({ kind }: { kind: string }) {
  return (
    <span className="infer__swatch" aria-hidden="true">
      <span className={`infer__column ${kind}`} />
    </span>
  );
}

/** A column per release, as tall as the identifiers found there, over the assembly bands. */
function InferenceColumns({
  axis,
  bands,
  counts,
  band,
  best,
}: {
  axis: ReturnType<typeof axisOf>;
  bands: ReturnType<typeof bandsOf>;
  counts: ReadonlyMap<number, number>;
  band: ReadonlySet<number>;
  /** The releases that find the most, where the counts single them out. */
  best: ReadonlySet<number>;
}) {
  const n = axis.releases.length;
  const max = Math.max(1, ...counts.values());
  // Pointing names a column (a hint of the figure's marks: the release and what it finds); the plate's summary says
  // every column in words.
  const [pointed, setPointed] = useState<number | null>(null);
  const at = pointed === null ? undefined : axis.releases[pointed];
  return (
    <div
      className="infer__plot"
      onPointerMove={(e) => {
        const box = e.currentTarget.getBoundingClientRect();
        const i = Math.floor(((e.clientX - box.left) / Math.max(1, box.width)) * n);
        setPointed(i >= 0 && i < n ? i : null);
      }}
      onPointerLeave={() => {
        setPointed(null);
      }}
    >
      <span className="infer__bands" aria-hidden="true">
        <BandBackdrop bands={bands} />
      </span>
      {axis.releases.map((release, i) => {
        const count = counts.get(release) ?? 0;
        if (!count) return null;
        return (
          <span
            key={release}
            aria-hidden="true"
            className={`infer__column ${band.has(release) ? "is-band" : ""} ${best.has(release) ? "is-best" : ""} ${
              i === pointed ? "is-pointed" : ""
            }`}
            style={{
              left: `${((i / n) * 100).toFixed(4)}%`,
              width: `${(100 / n).toFixed(4)}%`,
              height: `${((count / max) * 100).toFixed(2)}%`,
            }}
          />
        );
      })}
      {at !== undefined && pointed !== null ? (
        <span
          className="fig-note infer__note"
          aria-hidden="true"
          style={{ left: `${Math.min(80, Math.max(0, ((pointed + 0.5) / n) * 100 - 10)).toFixed(2)}%` }}
        >
          <span className="fig-note__title">
            Release <Mono>{at}</Mono>
            {best.has(at) ? ", the most" : band.has(at) ? ", in the band" : ""}
          </span>
          <span>
            <Mono>{groupedInteger(counts.get(at) ?? 0)}</Mono> distinct identifiers found
          </span>
        </span>
      ) : null}
    </div>
  );
}
