// Cases of Ensembl's history in the graph in view, from the server's showcase: a specimen sheet, three across on the
// bare paper, a hairline under each row. A card is its answer's thread in miniature (the one sketch of an answer,
// components/figure/PathSketch.tsx), all on the graph's one axis of releases with a hairline of that axis under each,
// then the kind's name, one line (the identifier and its releases), the shortest true sentence of what its answer
// shows, and the answer's cautions, which never fold. A gene that answers nothing has no path to draw: its card draws
// its life (the releases at which the gene it names exists, to its last) and the empty answer at the release asked.
// The kind's concept in plain words (after IDTrack's documentation, linked) is one gesture away, in the card's hover
// card (its (i)), with "Open the answer". Pointing at a card (or focusing it) runs the pen along its sketch, once a
// page session; a press opens the full answer, its sketch growing into the answer's drawing (the view transition's
// `path`). The sheet is one plate: its signature line says what is drawn, its Key (exactly the marks its sketches
// draw) and the request.
import { docsPage } from "../../lib/links";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import type { ConversionResult, GraphDescription, ShowcaseResponse } from "../../api/types";
import { isCaseKind, type CaseKind } from "../../lib/home/caseKinds";
import { caseLine, KIND_TEXT } from "../../lib/home/cases";
import { caseHref, caseQueryOf } from "../../lib/home/links";
import { plural } from "../../lib/numbers";
import { organismName } from "../../lib/organismNames";
import { sketchOf } from "../../lib/path/sketch";
import { nameView } from "../../lib/router";
import { useVocabulary } from "../../lib/vocabularyContext";
import { Evidence } from "../Evidence";
import { evidenceOf } from "../../lib/evidence";
import { HoverCard } from "../v2/HoverCard";
import { api } from "../../api/client";
import { useRequest } from "../../lib/useRequest";
import { Link, Mono } from "../ui";
import { GeneBar, StepGlyph } from "../figure/glyphs";
import type { Glyph } from "../figure/glyph";
import type { LegendEntry } from "../figure/Legend";
import { PathSketch } from "../figure/PathSketch";
import { Plate } from "../figure/Plate";
import type { PenControl } from "../figure/usePen";
import { useWidth } from "../figure/useWidth";
import { activeRuns, lastRelease } from "../../lib/explore/sketch";

type ShowcaseCase = ShowcaseResponse["cases"][number];

/** The life of a gene the answer reaches nothing from: its id and the releases at which it exists (its `active`
 *  ranges, read by converting the identifier at the release it is read at). */
export interface SketchLife {
  gene: string;
  active: [number, number | null][];
}

/** How long the gallery waits for the lives of genes that answer nothing, which its cards draw, before it draws the
 *  cards without what has not come (ms): within it nothing moves. */
const SETTLE_MS = 2500;

/** A sketch's drawing box, px: its height (about 60 % of its card's), the most room between two lanes, the room kept
 *  at its sides, and the axis' hairline under it. */
export const CASE_SKETCH = { HEIGHT: 120, PITCH: 14, PAD: 6, RULE: 8 } as const;

/** The cases drawn in this page session (the pen runs along each sketch once, the first time it is pointed at). */
const penned = new Set<string>();

/** The lives of the genes the gallery's answers that reach nothing name where they are read: each such identifier
 *  converted at the release it is read at, with its path (the gene's `active` releases), as the answer page asks it
 *  (the same request, held for the page session). */
function useLives(organism: string, cases: readonly { kind: string; result: ConversionResult }[]) {
  const ended = cases.filter(
    (c) => c.kind === "retired" && c.result.graph_id !== null && c.result.from_release !== null,
  );
  const key = ended.length
    ? `lives|${organism}|${ended.map((c) => `${c.result.graph_id ?? ""}@${c.result.from_release ?? ""}`).join(",")}`
    : null;
  return useRequest(key, async (signal, fresh) => {
    const answers = await Promise.all(
      ended.map(({ result }) =>
        api.convert(
          organism,
          {
            identifier: result.graph_id ?? "",
            from_release: result.from_release,
            to_release: result.from_release,
            explain: true,
            allow_bridges: false,
          },
          { signal, fresh },
        ),
      ),
    );
    const lives = new Map<ConversionResult, SketchLife | null>();
    ended.forEach(({ result }, i) => {
      const at = answers[i]?.data;
      const nodes = new Map((at?.path?.nodes ?? []).map((n) => [n.id, n]));
      const gene = at?.candidates.map((c) => nodes.get(c.gene)).find((n) => n?.active.length);
      lives.set(result, gene ? { gene: gene.id, active: gene.active.map(([a, b]) => [a, b]) } : null);
    });
    const first = answers[0];
    if (!first) throw new Error("no answer");
    return { ...first, data: lives };
  });
}

function targetsOf(result: ConversionResult): string[] {
  return [...new Set(result.candidates.filter((c) => c.best).map((c) => c.target))];
}

/** What a sketch shows, for its accessible name. */
function sketchLabel(kind: CaseKind, result: ConversionResult, life: SketchLife | null = null): string {
  const targets = targetsOf(result);
  const last = life ? lastRelease(life.active) : null;
  const lived = life && last !== null ? `; ${life.gene} exists until release ${last}` : "";
  return `The answer drawn on the releases: ${result.query_id} from release ${result.from_release ?? "—"} to ${
    targets.length ? targets.join(", ") : "no gene"
  } at release ${result.to_release}${lived} (${KIND_TEXT[kind].title.toLowerCase()}).`;
}

/** The words of each glyph a sketch draws at a knot, in the key. */
const KNOT_WORDS: Record<Glyph, string> = {
  form: "the release read",
  read: "read in another database",
  version: "a new version or a replacement",
  event: "a split or a merge",
  loop: "a re-mapping of a gene to itself",
  handoff: "a step across an assembly change",
  bridge: "a bridge through an id two genes carry",
  final: "the answer in another database",
  identity: "a gene that is its own answer",
};

function Swatch({ children }: { children: ReactNode }) {
  return (
    <svg className="fig-swatch sketch" width={30} height={16} viewBox="0 0 30 16" aria-hidden="true" focusable="false">
      {children}
    </svg>
  );
}

/** The key of the sheet: exactly the marks its sketches draw, each drawn by the same components and classes. */
export function galleryKey(results: readonly ConversionResult[], lives: boolean): LegendEntry[] {
  const models = results.flatMap((r) => {
    const m = sketchOf(r);
    return m ? [m] : [];
  });
  const glyphs = new Set<Glyph>(models.flatMap((m) => m.knots.map((k) => k.glyph)));
  const entries: LegendEntry[] = [];
  if (models.length)
    entries.push({
      key: "lane",
      swatch: (
        <Swatch>
          <line x1={2} x2={28} y1={8} y2={8} className="sketch__lane" />
        </Swatch>
      ),
      text: "a stable gene id, over the releases the path holds it",
    });
  if (models.some((m) => m.links.some((l) => l.bridge)))
    entries.push({
      key: "bridged",
      swatch: (
        <Swatch>
          <line x1={2} x2={28} y1={12} y2={4} className="sketch__link sketch__link--bridge" />
        </Swatch>
      ),
      text: "a bridge's crossing from one gene to another, IDTrack's inference",
    });
  entries.push({ key: "form", glyph: "form", text: KNOT_WORDS.form });
  if (models.length)
    entries.push({
      key: "answer",
      swatch: (
        <Swatch>
          <g className="sketch__end">
            <StepGlyph glyph="final" x={15} y={8} size="thin" />
          </g>
        </Swatch>
      ),
      text: "the answer",
    });
  for (const glyph of ["read", "version", "event", "loop", "handoff", "bridge", "final", "identity"] as const)
    if (glyphs.has(glyph)) entries.push({ key: glyph, glyph, text: KNOT_WORDS[glyph] });
  if (lives)
    entries.push({
      key: "ended",
      swatch: (
        <Swatch>
          <line x1={2} x2={12} y1={8} y2={8} className="case-life__thread" />
          <line x1={12} x2={12} y1={4} y2={12} className="case-life__cap" />
          <line x1={15} x2={22} y1={8} y2={8} className="jr-wait" />
          <rect x={23} y={5} width={6} height={6} className="case-life__empty" />
        </Swatch>
      ),
      text: "a gene's last release, and no answer at the release asked",
    });
  return entries;
}

/** A gene that answers nothing, drawn on the sheet's axis: its life from its first release on the axis to its last
 *  (a cap there), a dotted wait to the release asked and an empty square there; the release read on it. */
function LifeSketch({
  life,
  result,
  width,
  height,
  end,
  x,
}: {
  life: SketchLife | null;
  result: ConversionResult;
  width: number;
  height: number;
  /** The axis' last release (an open end of the gene's releases). */
  end: number;
  x: (release: number) => number;
}) {
  const y = height / 2;
  const asked = result.to_release;
  const read = result.from_release;
  const runs = life ? activeRuns(life.active, end) : [];
  const last = life ? lastRelease(life.active) : null;
  return (
    <svg className="sketch case-life" width={width} height={height} aria-hidden="true" focusable="false">
      {runs.map(([a, b]) => (
        <GeneBar key={a} x0={x(a)} x1={x(b)} y={y} weight={2} className="case-life__thread" />
      ))}
      {last !== null ? (
        <>
          <line x1={x(last)} x2={x(last)} y1={y - 5} y2={y + 5} className="case-life__cap" />
          <line x1={x(last) + 3} x2={x(asked) - 5} y1={y} y2={y} className="jr-wait" />
        </>
      ) : null}
      {read !== null ? <StepGlyph glyph="form" x={x(read)} y={y} size="thin" /> : null}
      <rect x={x(asked) - 3} y={y - 3} width={6} height={6} className="case-life__empty" />
    </svg>
  );
}

/** A card's drawing: its answer's sketch on the sheet's axis (or a life where the answer reaches nothing), and the
 *  axis' hairline under it. */
function CaseDrawing({
  result,
  life,
  first,
  last,
  label,
  onPen,
  onSvg,
}: {
  result: ConversionResult;
  life: SketchLife | null;
  first: number;
  last: number;
  label: string;
  onPen: (pen: PenControl | null) => void;
  onSvg: (svg: SVGSVGElement | null) => void;
}) {
  const { ref, width } = useWidth<HTMLDivElement>(320);
  const w = Math.max(96, width);
  const { HEIGHT, PITCH, PAD, RULE } = CASE_SKETCH;
  const span = Math.max(1, last - first);
  const x = (r: number) => PAD + ((Math.min(last, Math.max(first, r)) - first) / span) * (w - 2 * PAD);
  const drawn = sketchOf(result) !== null;
  return (
    <div className="case__drawing" ref={ref} role="img" aria-label={label}>
      {drawn ? (
        <PathSketch
          result={result}
          width={w}
          height={HEIGHT}
          lanePitch={PITCH}
          x={x}
          pen="call"
          penKey={`case|${result.query_id}|${String(result.from_release)}|${String(result.to_release)}`}
          onPen={onPen}
          svgRef={onSvg}
        />
      ) : (
        <LifeSketch life={life} result={result} width={w} height={HEIGHT} end={last} x={x} />
      )}
      <svg className="case__rule" width={w} height={RULE} aria-hidden="true" focusable="false">
        <line x1={x(first)} x2={x(last)} y1={RULE / 2} y2={RULE / 2} />
      </svg>
    </div>
  );
}

export function CaseGallery({
  graph,
  cases,
  total = null,
  letter = null,
  level = 2,
}: {
  graph: GraphDescription;
  cases: readonly ShowcaseCase[];
  /** The showcase's cases, the count of the tour above an answer, where the gallery shows fewer (the lineage drawn up
   *  close below it); null: as many as the cards. */
  total?: number | null;
  /** The panel's letter in the page it stands on (none: no letter). */
  letter?: string | null;
  /** The level of the gallery's heading (its cards one below). */
  level?: 2 | 3;
}) {
  const vocabulary = useVocabulary();
  const H = level === 2 ? "h2" : "h3";
  const Card = level === 2 ? "h3" : "h4";
  const assemblyName = (key: number) => graph.assemblies.find((a) => a.assembly === key)?.name ?? String(key);
  const id = useId();
  const shown = cases.filter(
    (c): c is ShowcaseCase & { kind: CaseKind; result: ConversionResult } => Boolean(c.result) && isCaseKind(c.kind),
  );
  const lives = useLives(graph.organism, shown);
  // The cards are drawn once the lives they draw have come (or after SETTLE_MS), in the room held for them, so that
  // no card changes under the reader's eyes.
  const [waited, setWaited] = useState(false);
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setWaited(true);
    }, SETTLE_MS);
    return () => {
      window.clearTimeout(timer);
    };
  }, []);
  // Each card's pen and sketch, by its identifier: pointing at a card or focusing it runs its pen once; a press lends
  // its sketch to the answer's drawing.
  const pens = useRef(new Map<string, PenControl>());
  const svgs = useRef(new Map<string, SVGSVGElement>());
  const sheet = useRef<HTMLOListElement>(null);
  useEffect(() => {
    const element = sheet.current;
    if (!element) return;
    const draw = (event: Event) => {
      const card = (event.target as Element).closest("[data-case]");
      const key = card?.getAttribute("data-case") ?? "";
      const pen = pens.current.get(key);
      if (!pen || penned.has(`${graph.organism}|${key}`) || pen.state === "drawing") return;
      penned.add(`${graph.organism}|${key}`);
      pen.play();
    };
    element.addEventListener("pointerover", draw);
    element.addEventListener("focusin", draw);
    return () => {
      element.removeEventListener("pointerover", draw);
      element.removeEventListener("focusin", draw);
    };
  });
  const ready = waited || lives.state !== "loading";
  const lifeOf = (result: ConversionResult) =>
    lives.state === "done" ? (lives.answer.data.get(result) ?? null) : null;
  if (!shown.length) return null;
  if (!ready) return <div className="stories-reserve stories-reserve--cases" aria-busy="true" />;
  const first = graph.releases[0] ?? 0;
  const last = graph.releases[graph.releases.length - 1] ?? first;
  const count = total ?? shown.length;
  const ended = shown.some((c) => sketchOf(c.result) === null && lifeOf(c.result) !== null);
  return (
    <section className="home-cases" aria-labelledby={`${id}-title`}>
      <div className="home-section-head">
        {letter ? (
          <span className="panel-letter" aria-hidden="true">
            {letter}
          </span>
        ) : null}
        <H id={`${id}-title`}>What can happen to a gene id</H>
      </div>
      <Plate
        claim={`${plural(count, "case")} of this graph, each drawn from its answer${
          total !== null && total > shown.length ? ", one up close below" : ""
        }`}
        request={`GET /api/v1/organisms/${graph.organism}/showcase`}
        legend={galleryKey(
          shown.map((c) => c.result),
          ended,
        )}
        summary={`${plural(shown.length, "case")} of Ensembl's history in the ${organismName(graph.organism)} graph, each its answer's path over releases ${String(first)} to ${String(last)}.`}
      >
        <ol className="cases" ref={sheet}>
          {shown.map((item, i) => {
            const text = KIND_TEXT[item.kind];
            const query = caseQueryOf(graph.organism, item.query);
            const marks = evidenceOf(item.result, vocabulary);
            const cautions = marks.filter((m) => m.tone === "caution");
            const key = `${item.kind}|${query.identifier}`;
            return (
              <li
                key={`${item.kind}-${i}`}
                className="case"
                data-kind={item.kind}
                data-case={key}
                onClickCapture={() => {
                  nameView(svgs.current.get(key) ?? null, "path");
                }}
              >
                <CaseDrawing
                  result={item.result}
                  life={lifeOf(item.result)}
                  first={first}
                  last={last}
                  label={sketchLabel(item.kind, item.result, lifeOf(item.result))}
                  onPen={(pen) => {
                    if (pen) pens.current.set(key, pen);
                    else pens.current.delete(key);
                  }}
                  onSvg={(svg) => {
                    if (svg) svgs.current.set(key, svg);
                    else svgs.current.delete(key);
                  }}
                />
                <div className="case__head">
                  <Card className="case__title">
                    <Link
                      to={caseHref(query)}
                      className="case__link"
                      label={`${text.title}: open the answer to ${query.identifier}`}
                    >
                      {text.title}
                    </Link>
                  </Card>
                  <HoverCard
                    className="case__about"
                    triggerClassName="case__about-button"
                    label={`About this case: ${text.title.toLowerCase()}, ${query.identifier}`}
                    trigger={
                      <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" focusable="false">
                        <circle cx="8" cy="8" r="6.6" fill="none" stroke="currentColor" strokeWidth="1.3" />
                        <path d="M8 7.2v4" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
                        <circle cx="8" cy="4.9" r="0.9" fill="currentColor" />
                      </svg>
                    }
                  >
                    <p className="case__concept">
                      {text.concept}{" "}
                      <a href={docsPage(text.href)} className="case__docs">
                        IDTrack&apos;s documentation
                        <span className="visually-hidden"> on {text.title.toLowerCase()}</span>
                      </a>
                    </p>
                    <p className="case__open-line">
                      <Link to={caseHref(query)}>Open the answer</Link>
                    </p>
                  </HoverCard>
                </div>
                <p className="case__line">
                  <Mono>{query.identifier}</Mono>
                  <span className="case__releases">
                    {" "}
                    {item.result.from_release ?? "inferred"}
                    <span aria-hidden="true">→</span>
                    <span className="visually-hidden"> to </span>
                    {item.result.to_release}
                  </span>
                </p>
                <p className="case__what">{caseLine(item.kind, item.result, assemblyName)}</p>
                {cautions.length ? (
                  <div className="case__evidence case__evidence--cautions">
                    <Evidence
                      result={item.result}
                      marks={cautions}
                      compact
                      max={cautions.length}
                      label={`Cautions of ${query.identifier}'s answer`}
                    />
                  </div>
                ) : null}
              </li>
            );
          })}
        </ol>
      </Plate>
    </section>
  );
}
