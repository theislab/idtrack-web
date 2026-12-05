// When a list was written, by IDTrack's dating of its distinct identifiers (`POST …/dating`, `date_list`), as IDTrack
// says it (lib/batchDating.ts). In the form, *Date the list* gives IDTrack's sentence, then its values: the range of
// releases the list fits alike with its assembly and years, whether the range dates the list, what the dating rests on
// (the identifiers found at the range of the list's distinct ones), the margin and the best release outside the range.
// A plate draws each kind of identifier's counts on the release axis, a column per release as tall as the identifiers
// of that kind found there, the range in ink; each kind's band stands in the plate's More, one flat fold away. Where
// the range dates the list, it fills *From release* once (the list is then read at its range: `from_release`
// `74-75`), and a press offers it again; a list the dating cannot date is read by the default reading, and nothing is
// offered. Beside the press, *Written in* takes the year or month the list was written, where the person knows it
// (`written`): IDTrack cuts the range to the releases in use then, and its sentence says so.
import { useEffect, useMemo, useRef, useState } from "react";
import { api } from "../api/client";
import type { GraphDescription } from "../api/types";
import {
  bandWords,
  countsOf,
  listDatingOf,
  rangeOfArgument,
  sentenceLine,
  type ListDate,
  type ListDating,
} from "../lib/batchDating";
import { sameRange } from "../lib/batchTable";
import { rangeText } from "../lib/values";
import { groupedInteger, releaseRanges } from "../lib/numbers";
import { useAction } from "../lib/useRequest";
import { axisOf, bandsOf } from "./figure/releases";
import { ErrorPanel } from "./ErrorPanel";
import { BandBackdrop, ReleaseScale } from "./ReleaseScale";
import { Button, Field, Mono, TextInput } from "./ui";
import { Plate } from "./figure/Plate";

export function BatchDating({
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
  onUse: (dated: ListDating) => void;
}) {
  const organism = description.organism;
  const asking = useAction((signal, ids: string[], written: string | null) =>
    api.dating(organism, { identifiers: ids, written }, signal),
  );
  const [written, setWritten] = useState("");
  const distinct = useMemo(() => [...new Set(identifiers.map((id) => id.trim()).filter(Boolean))], [identifiers]);
  const sent = distinct.slice(0, bound);
  const axis = useMemo(() => axisOf(description.releases), [description]);
  const bands = useMemo(() => bandsOf(axis, description), [axis, description]);
  const answer = asking.state === "done" ? asking.answer : null;
  const dating = answer ? answer.data.dating : null;
  const dated = answer && dating?.datable ? listDatingOf(dating, answer.requestId) : null;
  // A range that dates the list fills From release, once per answer (the person may change it after).
  const filled = useRef<unknown>(null);
  const use = useRef(onUse);
  useEffect(() => {
    use.current = onUse;
  });
  useEffect(() => {
    if (!answer || !dated || filled.current === answer) return;
    filled.current = answer;
    use.current(dated);
  }, [answer, dated]);
  const assemblies = description.assemblies
    .filter((a) => a.serves.length)
    .map((a) => `${a.name ?? String(a.assembly)} ${releaseRanges(a.serves)}`);
  const ask = () => {
    if (sent.length && asking.state !== "loading") void asking.start(sent, written.trim() || null);
  };
  return (
    <div className="infer">
      <div className="infer__ask">
        <div className="infer__ask-row">
          <Button onClick={ask} disabled={!sent.length || asking.state === "loading"}>
            {asking.state === "loading" ? "Dating the list…" : "Date the list"}
          </Button>
          <Field
            label="Written in"
            className="infer__written"
            hint="The year or the month the list was written, where you know it (2014, 2014-06): IDTrack cuts the range to the releases in use then."
          >
            {({ id, describedBy }) => (
              <TextInput
                id={id}
                aria-describedby={describedBy}
                value={written}
                placeholder="a year or a month"
                inputMode="numeric"
                size={10}
                onChange={(event) => {
                  setWritten(event.target.value);
                }}
                onKeyDown={(event) => {
                  // Enter dates the list here; it never sends the list's form around it.
                  if (event.key !== "Enter") return;
                  event.preventDefault();
                  ask();
                }}
              />
            )}
          </Field>
        </div>
        <span className="infer__assemblies">The graph&rsquo;s assemblies serve releases: {assemblies.join("; ")}.</span>
      </div>
      {asking.state === "failed" ? <ErrorPanel error={asking.error} context="The dating" level={3} /> : null}
      {answer && dating ? (
        <DatingFigure
          organism={organism}
          dating={dating}
          written={answer.data.arguments.written}
          dated={dated}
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

/** The dating as IDTrack gives it: its sentence, its values, the counts of each kind on the release axis, each kind's
 *  band one fold away, and the press that reads the list at its range. */
function DatingFigure({
  organism,
  dating,
  written,
  dated,
  axis,
  bands,
  requestId,
  fromFirst,
  current,
  onUse,
}: {
  organism: string;
  dating: ListDate;
  /** The time of writing the dating was asked with (`written`), as sent; null for none. */
  written: number | string | null;
  /** The range to read the list at, where it dates the list. */
  dated: ListDating | null;
  axis: ReturnType<typeof axisOf>;
  bands: ReturnType<typeof bandsOf>;
  requestId: string | null;
  /** Dated from this many first distinct identifiers (the server's bound), where the list holds more. */
  fromFirst: number | null;
  current: string;
  onUse: (dated: ListDating) => void;
}) {
  const range = dating.range;
  const kinds = Object.entries(dating.by_kind);
  const inRange = (release: number) => range !== null && release >= range.first && release <= range.last;
  const most = Math.max(1, ...kinds.flatMap(([, kind]) => [...countsOf(kind).values()]));
  const holds = dated !== null && sameRange(rangeOfArgument(current), dated.range);
  return (
    <div className="infer__figure">
      <p className="infer__words infer__sentence">{sentenceLine(dating.sentence)}</p>
      {/* The values of the dating, one a row; the time of writing it was asked with beside the range. */}
      <dl className="infer__facts">
        <div className="infer__fact">
          <dt>Range</dt>
          <dd>
            {range ? (
              <>
                <Mono>{rangeText(range)}</Mono>
                {dating.assembly ? <> · {dating.assembly}</> : null}
                {dating.years ? (
                  <>
                    {" "}
                    ·{" "}
                    <Mono>
                      {dating.years[0] === dating.years[1]
                        ? dating.years[0]
                        : `${String(dating.years[0])}–${String(dating.years[1])}`}
                    </Mono>
                  </>
                ) : null}
              </>
            ) : (
              "none"
            )}
          </dd>
        </div>
        {written !== null ? (
          <div className="infer__fact">
            <dt>Written in</dt>
            <dd>
              <Mono>{written}</Mono>
            </dd>
          </div>
        ) : null}
        <div className="infer__fact">
          <dt>Dates the list</dt>
          <dd>{dating.datable ? "yes" : "no"}</dd>
        </div>
        <div className="infer__fact">
          <dt>Rests on</dt>
          <dd>
            {dating.rests_on}: <Mono>{groupedInteger(dating.found)}</Mono> of{" "}
            <Mono>{groupedInteger(dating.distinct)}</Mono> found at the range
          </dd>
        </div>
        <div className="infer__fact">
          <dt>Margin</dt>
          <dd>
            {dating.margin === null ? (
              "none: every release is in the range"
            ) : (
              <>
                <Mono>{groupedInteger(dating.margin)}</Mono> over the next best release, <Mono>{dating.next_best}</Mono>
              </>
            )}
          </dd>
        </div>
      </dl>
      {kinds.length ? (
        <Plate
          className="infer__plate"
          claim={
            <>
              Distinct identifiers found at each release, by kind, the tallest <Mono>{groupedInteger(most)}</Mono>
            </>
          }
          request={`POST /api/v1/organisms/${organism}/dating`}
          summary={kinds
            .map(
              ([name, kind]) =>
                `${name}, distinct identifiers found at each release: ${[...countsOf(kind).entries()]
                  .sort((a, b) => a[0] - b[0])
                  .map(([release, count]) => `${String(release)}: ${groupedInteger(count)}`)
                  .join(", ")}.`,
            )
            .join(" ")}
          legend={[
            {
              key: "column",
              swatch: <ColumnSwatch kind="" />,
              text: "A release: as tall as the distinct identifiers of the kind found there",
            },
            ...(range
              ? [
                  {
                    key: "range",
                    swatch: <ColumnSwatch kind="is-best" />,
                    text: "The range: the releases the list fits alike",
                  },
                ]
              : []),
          ]}
          more={
            <DatingMore
              kinds={kinds}
              requestId={requestId}
              fromFirst={fromFirst}
              changes={dating.changes_if_read_today}
              differ={dating.differ_within_range}
            />
          }
          rule={
            <ReleaseScale
              position="below"
              axis={axis}
              bands={bands}
              marks={range ? [{ release: range.first, label: rangeText(range), kind: "target" }] : []}
            />
          }
        >
          <div className="infer__lanes">
            {kinds.map(([name, kind]) => (
              <div key={name} className="infer__lane">
                {kinds.length > 1 ? <span className="infer__kind">{name}</span> : null}
                <DatingColumns axis={axis} bands={bands} counts={countsOf(kind)} most={most} inRange={inRange} />
              </div>
            ))}
          </div>
        </Plate>
      ) : null}
      {dated ? (
        <div className="infer__use" role="status">
          {holds ? (
            <p className="infer__words">
              <em>From release</em> holds <Mono>{rangeText(dated.range)}</Mono>, the list&rsquo;s range.
            </p>
          ) : (
            <Button
              onClick={() => {
                onUse(dated);
              }}
            >
              Read the list at {rangeText(dated.range)}
            </Button>
          )}
        </div>
      ) : null}
    </div>
  );
}

/** The plate's More, flat: the band of each kind of identifier, what reading at the range changes where it is counted, how
 *  much of the list was dated, and the request. */
function DatingMore({
  kinds,
  requestId,
  fromFirst,
  changes,
  differ,
}: {
  kinds: [string, ListDate["by_kind"][string]][];
  requestId: string | null;
  fromFirst: number | null;
  changes: number | null;
  differ: number | null;
}) {
  return (
    <div className="infer__more">
      <dl className="infer__facts infer__kinds" aria-label="Each kind of identifier">
        {kinds.map(([name, kind]) => (
          <div key={name} className="infer__fact">
            <dt>{name}</dt>
            <dd>
              band <Mono>{bandWords(kind.band) || "none"}</Mono>; margin{" "}
              <Mono>{kind.margin === null ? "none" : groupedInteger(kind.margin)}</Mono>;{" "}
              <Mono>{groupedInteger(kind.identifiers)}</Mono> found at one release at least,{" "}
              <Mono>{groupedInteger(kind.not_found)}</Mono> at none
            </dd>
          </div>
        ))}
      </dl>
      <p className="infer__words">
        {changes !== null ? (
          <>
            Read at the range, <Mono>{groupedInteger(changes)}</Mono> answers differ from the answers without a
            release.{" "}
          </>
        ) : null}
        {differ !== null ? (
          <>
            <Mono>{groupedInteger(differ)}</Mono> answers differ between the range&rsquo;s releases.{" "}
          </>
        ) : null}
        {fromFirst !== null ? (
          <>
            Dated from the first <Mono>{groupedInteger(fromFirst)}</Mono> distinct identifiers (the server&rsquo;s
            bound).{" "}
          </>
        ) : null}
        {requestId ? (
          <>
            Request <Mono>{requestId}</Mono>.
          </>
        ) : null}
      </p>
    </div>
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

/** A column per release, as tall as the identifiers of one kind found there, over the assembly bands; the range in
 *  ink. */
function DatingColumns({
  axis,
  bands,
  counts,
  most,
  inRange,
}: {
  axis: ReturnType<typeof axisOf>;
  bands: ReturnType<typeof bandsOf>;
  counts: ReadonlyMap<number, number>;
  /** The tallest count of every kind (the lanes share one scale). */
  most: number;
  inRange: (release: number) => boolean;
}) {
  const n = axis.releases.length;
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
            className={`infer__column ${inRange(release) ? "is-best" : ""} ${i === pointed ? "is-pointed" : ""}`}
            style={{
              left: `${((i / n) * 100).toFixed(4)}%`,
              width: `${(100 / n).toFixed(4)}%`,
              height: `${((count / most) * 100).toFixed(2)}%`,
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
            {inRange(at) ? ", in the range" : ""}
          </span>
          <span>
            <Mono>{groupedInteger(counts.get(at) ?? 0)}</Mono> distinct identifiers found
          </span>
        </span>
      ) : null}
    </div>
  );
}
