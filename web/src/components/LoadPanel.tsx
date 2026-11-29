// The panel "Server load" (its code fetched once the page is idle): at first view the state in a sentence, then CPU and
// memory, each one reading (its exact value and its other figures in the reading's tip) and a chart of the span its
// samples cover under a one-line caption that names that span; every definition in "How it is measured"; every
// process, the requests and their latency, and the answer as sent, each an expandable row. A drawer (DIRECTION.md, "Load panel"): from the right on a wide
// screen, from the bottom on a phone; focus moves to its title, Escape (after a shown value's tip), its close button or
// a press beside it closes it, and focus returns to the monitor.
import { useEffect, useId, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import type { StatusResponse } from "../api/types";
import {
  capacityShare,
  clock,
  logTicks,
  coresSource,
  cores,
  duration,
  gib,
  isStale,
  memoryShare,
  memorySource,
  milliseconds,
  occupancy,
  niceTop,
  placeOnLine,
  OPEN_INTERVAL_MS,
  CLOSED_INTERVAL_MS,
  percent,
  runs,
  sampleAges,
  seconds,
  seriesPath,
  spanWords,
  chartSpan,
  STATE_ORDER,
  STATE_RULES,
  STATE_SENTENCES,
  STATE_WORDS,
  type LoadState,
  type Reading,
  type Sample,
  waitingParts,
  workWaiting,
} from "../lib/load";
import type { LoadSnapshot } from "../lib/loadStore";
import { groupedInteger } from "../lib/numbers";
import { Exact } from "./Exact";
import { useWidth } from "./figure/useWidth";
import { Absent, Mono, TableFrame } from "./ui";
import { Drawer } from "./v2/Drawer";
import { Expandable } from "./v2/Expandable";
import "../styles/load-panel.css";

const CHART_H = 104;
const PAD = { right: 8, top: 10, bottom: 20 };
/** The advance of a figure of the axes' labels (the monospaced face at 11 px), so that the labels stand in a gutter
 *  of their own width, inside the drawer's edge. */
const TICK_ADVANCE = 6.7;
/** The room between a label and the chart's area. */
const TICK_GAP = 8;

interface ChartProps {
  label: string;
  samples: Sample[];
  value: (s: Sample) => number | null;
  /** The value axis's top (a round number). */
  top: number;
  /** A value as text for an axis tick. */
  tick: (v: number) => string;
  /** A sample's value in words, for the cursor's readout. */
  read: (s: Sample) => string;
  /** A level drawn as a dashed line where it lies on the axis (the cores available, the memory limit). */
  reference: { value: number; label: string } | null;
  /** The state's ink, where the state in force is about this chart's measure and is not ok (memory near its bound). */
  tone?: "warn" | null;
}

/** A trace of the samples (a hairline, no fill; the bound a dashed hairline where it lies on the axis; the
 *  latest reading a dot), with a cursor that the pointer or the arrow keys move along them. A new reading redraws the
 *  trace at once: nothing of it moves between two readings. */
function LoadChart({ label, samples, value, top, tick, read, reference, tone = null }: ChartProps) {
  const { ref: frame, width } = useWidth<HTMLDivElement>(0);
  const [cursor, setCursor] = useState<number | null>(null);
  const [focused, setFocused] = useState(false);
  const known = samples.filter((s) => !s.failed && value(s) !== null);
  const ticks = [0, top / 2, top];
  // The value axis's labels, right-aligned in a gutter as wide as the widest of them.
  const left = Math.ceil(Math.max(...ticks.map((t) => tick(t).length)) * TICK_ADVANCE + TICK_GAP);
  const w = Math.max(0, width - left - PAD.right);
  const h = CHART_H - PAD.top - PAD.bottom;
  const first = samples[0]?.at ?? 0;
  const last = samples[samples.length - 1]?.at ?? 0;
  // A session shorter than a minute is drawn over a minute, so its first samples do not fill the width.
  const from = Math.min(first, last - 60_000);
  const series = runs(samples, value);
  const box = { from, to: last, top, width: w, height: h };
  const line = seriesPath(series, box);
  const xOf = (at: number) => ((at - from) / Math.max(1, last - from)) * w;
  const yOf = (v: number) => h - Math.min(1, Math.max(0, v / top)) * h;
  const point = cursor !== null ? known[cursor] : undefined;
  const latest = known[known.length - 1];
  // The readout tells the sample pointed at, or, while the chart has the focus, the one its keys stand on (the latest
  // until they move): at rest it is empty, the latest value standing above the chart already.
  const told = point ?? (focused ? latest : undefined);
  const move = (index: number) => {
    setCursor(Math.max(0, Math.min(known.length - 1, index)));
  };
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (!known.length) return;
    const at = cursor ?? known.length - 1;
    // The ARIA slider's keys: a step with the arrows (left/down earlier, right/up later), ten with Page Up/Down.
    const keys: Record<string, number> = {
      ArrowLeft: at - 1,
      ArrowDown: at - 1,
      ArrowRight: at + 1,
      ArrowUp: at + 1,
      PageDown: at - 10,
      PageUp: at + 10,
      Home: 0,
      End: known.length - 1,
    };
    const next = keys[event.key];
    if (next === undefined) return;
    event.preventDefault();
    move(next);
  };
  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (!known.length || !w) return;
    const box = event.currentTarget.getBoundingClientRect();
    const at = from + ((event.clientX - box.left - left) / w) * (last - from);
    let best = 0;
    for (let i = 1; i < known.length; i++) {
      if (Math.abs((known[i]?.at ?? 0) - at) < Math.abs((known[best]?.at ?? 0) - at)) best = i;
    }
    setCursor(best);
  };
  const refY = reference && reference.value <= top ? yOf(reference.value) : null;
  return (
    <div className={`load-chart${tone ? ` load-chart--${tone}` : ""}`}>
      <div
        className="load-chart__frame"
        ref={frame}
        role="slider"
        aria-label={`${label}: its samples (arrow keys)`}
        aria-valuemin={0}
        aria-valuemax={Math.max(0, known.length - 1)}
        aria-valuenow={cursor ?? Math.max(0, known.length - 1)}
        aria-valuetext={(() => {
          const s = point ?? latest;
          return s ? `${clock(s.at)}: ${read(s)}` : "no sample yet";
        })()}
        tabIndex={0}
        onKeyDown={onKeyDown}
        onPointerMove={onPointerMove}
        onPointerLeave={() => {
          setCursor(null);
        }}
        onFocus={() => {
          setFocused(true);
        }}
        onBlur={() => {
          setFocused(false);
          setCursor(null);
        }}
      >
        {width > 0 ? (
          <svg width={width} height={CHART_H} aria-hidden="true" focusable="false" className="load-chart__svg">
            <g transform={`translate(${String(left)},${String(PAD.top)})`}>
              {ticks.map((t) => (
                <g key={t} transform={`translate(0,${yOf(t).toFixed(2)})`}>
                  <line className="load-chart__grid" x1="0" x2={w} />
                  <text className="load-chart__tick" x="-8" dy="0.32em" textAnchor="end">
                    {tick(t)}
                  </text>
                </g>
              ))}
              {refY !== null && reference ? (
                <g>
                  <line className="load-chart__reference" x1="0" x2={w} y1={refY} y2={refY} />
                  <text className="load-chart__tick" x={w} y={refY - 4} textAnchor="end">
                    {reference.label}
                  </text>
                </g>
              ) : null}
              {line ? <path className="load-chart__line" d={line} /> : null}
              {latest && cursor === null ? (
                <circle className="load-chart__latest" cx={xOf(latest.at)} cy={yOf(value(latest) ?? 0)} r="1.5" />
              ) : null}
              {point ? (
                <g>
                  <line className="load-chart__cursor" x1={xOf(point.at)} x2={xOf(point.at)} y1="0" y2={h} />
                  <circle className="load-chart__dot" cx={xOf(point.at)} cy={yOf(value(point) ?? 0)} r="3" />
                </g>
              ) : null}
              <text className="load-chart__tick" x="0" y={h + 15}>
                {samples.length ? clock(from) : ""}
              </text>
              <text className="load-chart__tick" x={w} y={h + 15} textAnchor="end">
                {samples.length ? clock(last) : ""}
              </text>
            </g>
          </svg>
        ) : (
          <div style={{ height: CHART_H }} />
        )}
      </div>
      {/* Not a live region: the slider's value text tells the cursor's sample when it moves; a poll says nothing. Its
          line is held, so that pointing moves nothing below. */}
      <p className="load-chart__readout">
        {told ? (
          <>
            <Mono>{clock(told.at)}</Mono> {read(told)}
          </>
        ) : latest ? null : (
          "No sample yet."
        )}
      </p>
    </div>
  );
}

function Value({ reading, strong, note }: { reading: Reading; strong?: boolean; note?: string }) {
  return <Exact reading={reading} className={strong ? "exact--strong" : ""} {...(note ? { note } : {})} />;
}

/** The CPU reading's other figures, for its tip: the cores used and their share of the machine's cores. */
function cpuNote(status: StatusResponse): string {
  const used = status.cpu.cores_used === null ? "" : `${cores(status.cpu.cores_used).text} cores used`;
  const machine =
    status.cpu.share_of_available === null
      ? ""
      : `${percent(status.cpu.share_of_available).text} of the ${groupedInteger(status.cpu.cores_available)} cores available`;
  return [used, machine].filter(Boolean).join(", ");
}

function Missing({ field }: { field: string }) {
  return (
    <span className="load-missing" title={`Not measured on this server (${field} is listed in unavailable).`}>
      not measured
    </span>
  );
}

function Stat({ label, children, note }: { label: string; children: React.ReactNode; note?: React.ReactNode }) {
  return (
    <div className="load-stat">
      <dt className="load-stat__label">{label}</dt>
      <dd className="load-stat__value">{children}</dd>
      {note ? <dd className="load-stat__note">{note}</dd> : null}
    </div>
  );
}

function Count({ value }: { value: number }) {
  return <Mono>{groupedInteger(value)}</Mono>;
}

function bytesOrMissing(value: number | null, field: string) {
  return value === null ? <Missing field={field} /> : <Value reading={gib(value)} />;
}

/** The work waiting, in the three places the api counts apart (they never overlap). */
function WaitingStats({ status }: { status: StatusResponse }) {
  const waiting = waitingParts(status);
  return (
    <dl className="load-stats load-stats--three">
      <Stat label="Searches queued" note="handed on by a busy worker, for the first worker free of searches">
        {waiting.queued === null ? <span className="load-missing">not read</span> : <Count value={waiting.queued} />}
      </Stat>
      <Stat label="Searches held" note="taken by a worker, waiting for its own search thread">
        <Count value={waiting.thread} />
      </Stat>
      <Stat label="Connections not yet taken" note="in the kernel's listen queue, by the kernel's count">
        {waiting.listen === null ? <span className="load-missing">not read</span> : <Count value={waiting.listen} />}
      </Stat>
    </dl>
  );
}

/** Move the focus among the exact values of `group` by the arrow keys, Home and End; return the value focused. */
function roved(event: globalThis.KeyboardEvent, group: HTMLElement): HTMLElement | null {
  const target = event.target;
  if (!(target instanceof HTMLElement) || !target.matches(".exact")) return null;
  const all = [...group.querySelectorAll<HTMLElement>(".exact")];
  const at = all.indexOf(target);
  const to: Record<string, number> = {
    ArrowRight: at + 1,
    ArrowDown: at + 1,
    ArrowLeft: at - 1,
    ArrowUp: at - 1,
    Home: 0,
    End: all.length - 1,
  };
  const index = to[event.key];
  const next = index === undefined ? undefined : all[Math.max(0, Math.min(all.length - 1, index))];
  if (!next) return null;
  event.preventDefault();
  for (const e of all) e.tabIndex = e === next ? 0 : -1;
  next.focus();
  return next;
}

/** Hide a shown tip until the pointer leaves its value and focus leaves it. */
function dismissTip(element: HTMLElement): void {
  element.classList.add("exact--dismissed");
  let pointed = element.matches(":hover");
  let focused = element.matches(":focus");
  const end = () => {
    if (pointed || focused) return;
    element.classList.remove("exact--dismissed");
    element.removeEventListener("pointerleave", left);
    element.removeEventListener("blur", blurred);
  };
  const left = () => {
    pointed = false;
    end();
  };
  const blurred = () => {
    focused = false;
    end();
  };
  element.addEventListener("pointerleave", left);
  element.addEventListener("blur", blurred);
}

/** Why the master's request cells hold no number. */
const MASTER_SERVES_NONE = "The master answers no request: it loaded the graphs and forked the workers.";

function Processes({ status }: { status: StatusResponse }) {
  const total = status.workers.reduce((sum, w) => sum + w.requests, 0);
  const rows = [
    ...(status.master ? [{ role: "master", process: status.master, worker: null }] : []),
    ...status.workers.map((w) => ({ role: `worker ${w.worker}`, process: w, worker: w })),
  ];
  return (
    <TableFrame label="Processes" className="load-processes">
      <table className="table table--compact table--cards load-table">
        <thead>
          <tr>
            <th scope="col">Process</th>
            <th scope="col" className="num">
              CPU
            </th>
            <th scope="col" className="num">
              PSS
            </th>
            <th scope="col" className="num">
              RSS
            </th>
            <th scope="col">Requests</th>
            <th scope="col" className="num">
              In flight
            </th>
            <th scope="col" className="num">
              Searching
            </th>
            <th scope="col" className="num">
              Waiting
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map(({ role, process, worker }) => {
            const share = worker && total > 0 ? worker.requests / total : null;
            return (
              <tr key={role}>
                <th scope="row" className="load-table__process">
                  {role}
                </th>
                <td data-label="CPU" className="num">
                  {process.cpu_share === null ? (
                    <span className="load-missing">not yet</span>
                  ) : (
                    <Value reading={cores(process.cpu_share)} />
                  )}
                </td>
                <td data-label="PSS" className="num">
                  {bytesOrMissing(process.pss_bytes, "pss_bytes")}
                </td>
                <td data-label="RSS" className="num">
                  {bytesOrMissing(process.rss_bytes, "rss_bytes")}
                </td>
                <td data-label="Requests" className="load-table__requests">
                  {worker ? (
                    <span className="load-balance">
                      <Mono>{groupedInteger(worker.requests)}</Mono>
                      <span className="load-balance__bar" aria-hidden="true">
                        <span style={{ width: `${((share ?? 0) * 100).toFixed(1)}%` }} />
                      </span>
                      <span className="load-balance__share">
                        {share === null ? "" : `${(share * 100).toFixed(0)} %`}
                      </span>
                    </span>
                  ) : (
                    <Absent meaning={MASTER_SERVES_NONE} />
                  )}
                </td>
                <td data-label="In flight" className="num">
                  {worker ? <Count value={worker.in_flight} /> : <Absent meaning={MASTER_SERVES_NONE} />}
                </td>
                <td data-label="Searching" className="num">
                  {worker ? <Count value={worker.searches_running} /> : <Absent meaning={MASTER_SERVES_NONE} />}
                </td>
                <td data-label="Waiting" className="num">
                  {worker ? <Count value={worker.searches_waiting} /> : <Absent meaning={MASTER_SERVES_NONE} />}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </TableFrame>
  );
}

/** The latency's percentiles on one logarithmic strip (milliseconds); equal values share one mark. Every tick of 1, 2
 *  and 5 times a power of ten is drawn; a tick is labelled where its label touches no other (the powers of ten
 *  first), and the marks' names stand on up to three rows so that none touches another. */
function LatencyStrip({ status }: { status: StatusResponse }) {
  const { ref, width } = useWidth<HTMLDivElement>(0);
  const l = status.requests.latency;
  const all: [string, number | null][] = [
    ["p50", l.p50_ms],
    ["p95", l.p95_ms],
    ["p99", l.p99_ms],
    ["max", l.max_ms],
  ];
  const values = all.filter((m): m is [string, number] => typeof m[1] === "number");
  const marks: { names: string[]; v: number }[] = [];
  for (const [name, v] of values) {
    const same = marks.find((m) => m.v === v);
    if (same) same.names.push(name);
    else marks.push({ names: [name], v });
  }
  if (!marks.length) return null;
  const lo = Math.max(0.1, Math.min(...marks.map((m) => m.v)) / 1.6);
  const hi = Math.max(...marks.map((m) => m.v)) * 1.6;
  const x = (v: number) => ((Math.log10(v) - Math.log10(lo)) / (Math.log10(hi) - Math.log10(lo))) * width;
  const ticks = logTicks(lo, hi);
  const tickText = (d: number) => (d >= 1000 ? `${d / 1000}\u00a0s` : `${d}\u00a0ms`);
  // The powers of ten are labelled first, then 2 and 5 times them where there is room.
  const decade = (d: number) => Math.abs(Math.log10(d) - Math.round(Math.log10(d))) < 1e-9;
  const order = [...ticks].sort((a, b) => Number(decade(b)) - Number(decade(a)));
  const placedTicks = new Map(
    placeOnLine(
      order.map((d) => ({ x: x(d), text: tickText(d) })),
      width,
    ).map((p, i) => [order[i], p] as const),
  );
  const names = placeOnLine(
    marks.map((m) => ({ x: x(m.v), text: m.names.join(" = ") })),
    width,
    3,
  );
  return (
    <div className="latency-strip" aria-hidden="true" ref={ref}>
      {width > 0 ? (
        <div className="latency-strip__axis">
          {ticks.map((d) => {
            const label = placedTicks.get(d);
            return (
              <span
                key={d}
                className={`latency-strip__tick${decade(d) ? " latency-strip__tick--decade" : ""}`}
                style={{ left: `${x(d).toFixed(1)}px` }}
              >
                {label ? (
                  <span className="latency-strip__decade" style={{ left: `${(label.x - x(d)).toFixed(1)}px` }}>
                    {label.text}
                  </span>
                ) : null}
              </span>
            );
          })}
          {marks.map((m, i) => {
            const name = names[i];
            return (
              <span key={m.names.join()} className="latency-strip__mark" style={{ left: `${x(m.v).toFixed(1)}px` }}>
                {name ? (
                  <span
                    className={`latency-strip__name latency-strip__name--row${name.row}`}
                    style={{ left: `${(name.x - x(m.v)).toFixed(1)}px` }}
                  >
                    {name.text}
                  </span>
                ) : null}
              </span>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}

interface SectionProps {
  status: StatusResponse;
  samples: Sample[];
  /** The chart's value axis's top. */
  top: number;
  titleId: string;
}

/** CPU: the cores used against the workers' capacity, the share of the machine's, and their chart. */
function CpuSection({ status, samples, top, titleId }: SectionProps) {
  const share = capacityShare(status);
  return (
    <section className="load-section" aria-labelledby={`${titleId}-cpu`}>
      <h3 id={`${titleId}-cpu`} className="load-section__title">
        CPU
      </h3>
      <p className="load-figure">
        {status.cpu.cores_used === null ? (
          <Missing field="cpu.cores_used" />
        ) : share === null ? (
          <>
            <Value reading={cores(status.cpu.cores_used)} strong /> cores
          </>
        ) : (
          // One reading: the share of the workers' capacity; the cores and the machine's share in its tip.
          <>
            <Value reading={percent(share)} strong note={cpuNote(status)} /> of the workers&apos; capacity
          </>
        )}
      </p>
      <LoadChart
        label={`Cores used, ${spanWords(chartSpan(samples))}`}
        samples={samples}
        value={(s) => s.coresUsed}
        top={top}
        tick={(v) => `${Number(v.toFixed(3))}`}
        read={(s) =>
          s.coresUsed === null
            ? "not measured"
            : `${cores(s.coresUsed).text} cores${s.capacityShare === null ? "" : `, ${percent(s.capacityShare).text} of the workers' capacity`}`
        }
        reference={{
          value: status.workers_alive,
          label: `${groupedInteger(status.workers_alive)} workers' capacity`,
        }}
      />
      <p className="load-caption">Cores the server&apos;s processes use, {spanWords(chartSpan(samples))}.</p>
    </section>
  );
}

/** Memory: the server's footprint against its limit, and its chart, in the state's ink while the footprint is near its
 *  bound (the one state that is about this chart's measure). */
function MemorySection({ status, samples, top, titleId, state }: SectionProps & { state: LoadState }) {
  const share = memoryShare(status);
  return (
    <section className="load-section" aria-labelledby={`${titleId}-memory`}>
      <h3 id={`${titleId}-memory`} className="load-section__title">
        Memory
      </h3>
      <p className="load-figure">
        {status.memory.pss_bytes === null ? (
          <Missing field="memory.pss_bytes" />
        ) : (
          // One reading: the footprint; its share of the limit and the limit in its tip.
          <Value
            reading={gib(status.memory.pss_bytes)}
            strong
            {...(status.memory.limit_bytes === null
              ? {}
              : {
                  note: `${share === null ? "" : `${percent(share).text} of `}the limit, ${gib(status.memory.limit_bytes).text}: ${memorySource(status)}`,
                })}
          />
        )}
      </p>
      <LoadChart
        label={`Footprint, ${spanWords(chartSpan(samples))}`}
        samples={samples}
        value={(s) => s.pssBytes}
        top={top}
        tick={(v) => `${Number((v / 2 ** 30).toFixed(2))} GiB`}
        read={(s) => (s.pssBytes === null ? "not measured" : `${gib(s.pssBytes).text} PSS`)}
        reference={
          status.memory.limit_bytes === null
            ? null
            : { value: status.memory.limit_bytes, label: `limit ${gib(status.memory.limit_bytes).text}` }
        }
        tone={state === "memory" ? "warn" : null}
      />
      <p className="load-caption">The server&apos;s footprint, {spanWords(chartSpan(samples))}.</p>
    </section>
  );
}

/** Under the state's line, which says what, one quiet line: when /status was asked, the server's words where they add
 *  to the state's (a refusal's, an answer this page cannot read), when the last answer came, and when the page asks
 *  again. No box: the state's line is the statement. */
function StaleNotice({ snapshot }: { snapshot: LoadSnapshot }) {
  const { latest, failure, late } = snapshot;
  const parts = failure
    ? [
        `Asked at ${clock(failure.at)}`,
        failure.kind === "unreachable" ? null : failure.message,
        latest ? `the last answer at ${clock(latest.receivedAt)}` : null,
        failure.retryAt === null
          ? `asks again at ${clock(failure.at + OPEN_INTERVAL_MS)}`
          : `asks again at ${clock(failure.retryAt)}, after the wait the server named (Retry-After)`,
      ]
    : late && latest
      ? [`Asked at ${clock(late.since)}`, `the last answer at ${clock(latest.receivedAt)}`]
      : [];
  return parts.length ? (
    <p className="load-panel__notice" role="status">
      {parts.filter(Boolean).join(" · ")}
    </p>
  ) : null;
}

/** How each number is measured: the definitions, the sampling and the charts' axes. */
function Measured({ status, cpuTop, memTop }: { status: StatusResponse; cpuTop: number; memTop: number }) {
  return (
    <Expandable summary="How it is measured" className="load-panel__expand">
      <ul className="load-method">
        <li>
          The workers&apos; capacity: one core for each of the {groupedInteger(status.workers_alive)} workers alive,
          since a worker runs one search at a time and a search holds Python&apos;s interpreter lock. The master and
          each worker&apos;s other threads use the cores too, so the share can pass 100 % for a moment. The cores
          available: {coresSource(status)}.
        </li>
        <li>
          The server&apos;s memory is its own footprint: its processes&apos; PSS summed, each resident page divided by
          the number of processes sharing it, so the graphs, loaded once by the master before it forks the workers,
          count once in all. The limit: {memorySource(status)}.
        </li>
        <li>
          Each worker writes its own facts into a table of shared memory made before the fork; a thread of each samples
          its process&apos;s CPU every {status.sample_interval_seconds}&nbsp;s and its memory every{" "}
          {status.memory_sample_interval_seconds}&nbsp;s, and the master is sampled by whichever worker comes first. Any
          worker reads the whole table to answer and keeps its answer for {status.cache_seconds}
          &nbsp;s.
        </li>
        <li>
          The charts begin with the server&apos;s own samples of the last minutes (one every{" "}
          {status.history.interval_seconds}&nbsp;s, sent with the answer), then each answer this page takes: every{" "}
          {OPEN_INTERVAL_MS / 1000}&nbsp;s while this panel is open, every {CLOSED_INTERVAL_MS / 1000}
          &nbsp;s while it is closed, none while the tab is hidden (a gap the server&apos;s samples fill when it is
          shown again). The CPU axis ends at {Number(cpuTop.toFixed(3))} cores
          {cpuTop < status.workers_alive
            ? `, below the workers' capacity of ${groupedInteger(status.workers_alive)}`
            : ""}
          ; the memory axis ends at {Number((memTop / 2 ** 30).toFixed(2))} GiB
          {status.memory.limit_bytes !== null && status.memory.limit_bytes > memTop
            ? `, below the limit of ${gib(status.memory.limit_bytes).text}`
            : ""}
          .
        </li>
        <li>
          CPU: the CPU time a process used (user and system, all its threads) over the wall time between two samples,
          counted in the kernel&apos;s 10 ms ticks; 1 is one core kept busy. Cores available: the CPU affinity set, or
          fewer when a cgroup v2 cpu.max quota allows fewer.
        </li>
        <li>
          Memory, from the kernel&apos;s smaps_rollup: RSS, the resident pages; PSS, each resident page divided by the
          number of processes sharing it; USS, the pages of the process alone. The state is judged on the server&apos;s
          own footprint (PSS summed) against the limit; other processes in the limit&apos;s cgroup and reclaimable page
          cache are shown beside it, not counted. 1 GiB is 1,073,741,824 bytes.
        </li>
        <li>
          Latency: nearest-rank percentiles of the most recent requests that ended in the window, from arrival to the
          last byte sent. Requests to /status are counted apart.
        </li>
        <li>
          Nothing that identifies the machine is in the answer (no host name, path, user or process id; workers are
          numbered by their row).
        </li>
      </ul>
    </Expandable>
  );
}

export default function LoadPanel({
  id,
  open,
  onClose,
  snapshot,
  state,
}: {
  id: string;
  open: boolean;
  onClose: () => void;
  snapshot: LoadSnapshot;
  state: LoadState;
}) {
  const drawer = useRef<HTMLDivElement>(null);
  const titleId = useId();

  const values = useRef<HTMLDivElement>(null);
  const active = useRef<Element | null>(null);
  // After every render (a poll redraws the values): one exact value holds the tab stop, the last focused or the first.
  useEffect(() => {
    const all = [...(values.current?.querySelectorAll<HTMLElement>(".exact") ?? [])];
    const holder = all.find((e) => e === active.current) ?? all[0];
    for (const e of all) e.tabIndex = e === holder ? 0 : -1;
  });
  useEffect(() => {
    const group = values.current;
    if (!group) return;
    const onFocus = (event: FocusEvent) => {
      if (event.target instanceof HTMLElement && event.target.matches(".exact")) active.current = event.target;
    };
    const onKey = (event: globalThis.KeyboardEvent) => {
      const next = roved(event, group);
      if (next) active.current = next;
    };
    group.addEventListener("keydown", onKey);
    group.addEventListener("focusin", onFocus);
    return () => {
      group.removeEventListener("keydown", onKey);
      group.removeEventListener("focusin", onFocus);
    };
  });
  const { latest, samples } = snapshot;
  const status = latest?.status ?? null;
  const unavailable = new Set(status?.unavailable ?? []);
  const ages = status ? sampleAges(status) : null;
  const searching = status ? occupancy(status) : null;
  const cpuTop = niceTop(Math.max(0.05, ...samples.map((s) => s.coresUsed ?? 0)) * 1.2);
  const pssMax = Math.max(0, ...samples.map((s) => s.pssBytes ?? 0));
  const memTop = niceTop(Math.max(1, (pssMax / 2 ** 30) * 1.25)) * 2 ** 30;

  return (
    <Drawer
      id={id}
      open={open}
      onClose={onClose}
      className="load-panel"
      title="Server load"
      closeLabel="Close the server load"
      subtitle={
        <a href="/api/v1/status" className="load-panel__source">
          GET /api/v1/status
        </a>
      }
      onEscape={() => {
        // Escape hides an exact value's tip shown by pointing, focus or a press first (WCAG 1.4.13); the next closes.
        const shown = drawer.current?.querySelector<HTMLElement>(
          ".exact:is(:hover, :focus-visible):not(.exact--dismissed)",
        );
        if (!shown) return false;
        dismissTip(shown);
        return true;
      }}
    >
      <div className="load-panel__body" ref={drawer}>
        <div className={`load-panel__state load-panel__state--${state}`}>
          <span className={`load-dot load-dot--${state}`} aria-hidden="true" />
          <div>
            <p>
              <strong>{STATE_WORDS[state]}.</strong> {STATE_SENTENCES[state]}
            </p>
            {/* The rule of every state, on demand, each by its shape: the numbers come first. */}
            <Expandable summary="How the state is judged" className="load-panel__expand">
              <ul className="load-key">
                {STATE_ORDER.map((s) => (
                  <li key={s} className="load-key__state">
                    <span className={`load-dot load-dot--${s}`} aria-hidden="true" />
                    <span>
                      <strong>{STATE_WORDS[s]}</strong> {STATE_RULES[s]}
                    </span>
                  </li>
                ))}
              </ul>
            </Expandable>
          </div>
        </div>

        <StaleNotice snapshot={snapshot} />

        {status ? (
          // The exact values are one tab stop: the arrow keys move between them (useRovingValues).
          <div
            ref={values}
            role="group"
            aria-label="The values (one tab stop: the arrow keys move between the exact values)"
            className={`load-panel__data${isStale(state) ? " load-panel__data--stale" : ""}`}
          >
            <CpuSection status={status} samples={samples} top={cpuTop} titleId={titleId} />
            <MemorySection status={status} samples={samples} top={memTop} titleId={titleId} state={state} />

            <Expandable
              summary="Processes"
              meta={
                status.workers_alive === status.workers_configured
                  ? `${groupedInteger(status.workers_alive)} workers alive`
                  : `${groupedInteger(status.workers_alive)} of ${groupedInteger(status.workers_configured)} workers alive`
              }
              className="load-panel__expand"
            >
              {status.workers_exited > 0 && status.last_worker_exit_at !== null ? (
                <p className="load-section__note">
                  {groupedInteger(status.workers_exited)} ended and replaced since the start, the last at{" "}
                  <Mono>{clock(Date.parse(status.last_worker_exit_at))}</Mono>.
                </p>
              ) : null}
              <Processes status={status} />
              <p className="load-caption">
                CPU in cores over the last {status.sample_interval_seconds}&nbsp;s; requests answered since each worker
                began, with its share of all; searching: its search thread busy; waiting: queued for that thread.
              </p>
            </Expandable>

            <Expandable
              summary="Requests"
              meta={`${groupedInteger(status.requests.last_60_seconds)} in the last minute · ${workWaiting(status) === 0 ? "none" : groupedInteger(workWaiting(status))} waiting`}
              className="load-panel__expand"
            >
              <dl className="load-stats load-stats--four">
                <Stat label="Last 60 s">
                  <Count value={status.requests.last_60_seconds} />
                </Stat>
                <Stat label="Since start">
                  <Count value={status.requests.total} />
                </Stat>
                <Stat label="Answered 4xx">
                  <Count value={status.requests.errors_4xx} />
                </Stat>
                <Stat label="Answered 5xx">
                  <Count value={status.requests.errors_5xx} />
                </Stat>
              </dl>
              <dl className="load-stats load-stats--three">
                <Stat label="In flight now">
                  <Count value={status.requests.in_flight} />
                </Stat>
                <Stat label="Searches running">
                  <Count value={status.requests.searches_running} />
                  {searching === null ? null : (
                    <>
                      {" "}
                      (<Value reading={percent(searching)} /> of the workers)
                    </>
                  )}
                </Stat>
                <Stat label="Waiting, in all" note="the three places below, each request counted once">
                  <Count value={workWaiting(status)} />
                </Stat>
              </dl>
              <WaitingStats status={status} />
              <p className="load-caption">
                Requests to /status are counted apart ({groupedInteger(status.requests.status_requests)} since the
                start), so watching the load does not change it.
              </p>
            </Expandable>

            <Expandable
              summary="Latency"
              meta={
                status.requests.latency.p95_ms === null
                  ? "no request"
                  : `p95 ${milliseconds(status.requests.latency.p95_ms).text}`
              }
              className="load-panel__expand"
            >
              <dl className="load-stats load-stats--four">
                {(
                  [
                    ["p50", status.requests.latency.p50_ms],
                    ["p95", status.requests.latency.p95_ms],
                    ["p99", status.requests.latency.p99_ms],
                    ["max", status.requests.latency.max_ms],
                  ] as const
                ).map(([name, v]) => (
                  <Stat key={name} label={name}>
                    {v === null ? (
                      <span className="load-missing">no request</span>
                    ) : (
                      <Value reading={milliseconds(v)} />
                    )}
                  </Stat>
                ))}
              </dl>
              <LatencyStrip status={status} />
              <p className="load-caption">
                From arrival to the last byte sent, nearest rank, over the{" "}
                {groupedInteger(status.requests.latency.count)} most recent requests (at most{" "}
                {groupedInteger(status.requests.latency.most_recent)}) that ended in the last{" "}
                {status.requests.latency.window_seconds}&nbsp;s; the strip is logarithmic.
              </p>
            </Expandable>

            <Expandable
              summary="The server"
              meta={`up ${duration(status.uptime_seconds).text}`}
              className="load-panel__expand"
            >
              <dl className="load-facts">
                <Stat label="Up">
                  <Value reading={duration(status.uptime_seconds)} />
                </Stat>
                <Stat label="Lost with a worker" note="held by a worker that was killed: no answer was sent">
                  <Count value={status.requests.lost} />
                </Stat>
                <Stat label="Graphs held">
                  <Mono>{status.graphs.length}</Mono>, files <Value reading={gib(status.graphs_file_bytes)} />
                </Stat>
                <Stat label="RSS, summed" note="counts a shared page once in every process that maps it">
                  {bytesOrMissing(status.memory.rss_bytes, "memory.rss_bytes")}
                </Stat>
                <Stat
                  label={status.memory.source === "cgroup" ? "The limit's cgroup holds" : "The machine uses"}
                  note={
                    status.memory.source === "cgroup"
                      ? "its memory.current, page cache included; not used to judge the state"
                      : "its total less its available memory; not used to judge the state"
                  }
                >
                  {bytesOrMissing(status.memory.limit_used_bytes, "memory.limit_used_bytes")}
                </Stat>
                <Stat label="Answer received">
                  <Mono>{latest ? clock(latest.receivedAt) : ""}</Mono>
                </Stat>
                <Stat label="Samples' age at the answer">
                  CPU {ages?.cpu === null || !ages ? "—" : <Value reading={seconds(ages.cpu)} />}, memory{" "}
                  {ages?.memory === null || !ages ? "—" : <Value reading={seconds(ages.memory)} />}
                </Stat>
              </dl>
              {unavailable.size ? (
                <p className="load-section__note">
                  Not measured on this server: {[...unavailable].map((f) => f).join(", ")}.
                </p>
              ) : null}
            </Expandable>

            <Measured status={status} cpuTop={cpuTop} memTop={memTop} />
            <Expandable summary="The answer as sent" className="load-panel__expand">
              <pre className="raw load-raw">{latest?.raw}</pre>
            </Expandable>
          </div>
        ) : null}
      </div>
    </Drawer>
  );
}
