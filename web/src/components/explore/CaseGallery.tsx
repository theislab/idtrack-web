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
import { useEffect, useId, useMemo, useRef, useState } from "react";
import type { ConversionResult, GraphDescription, ShowcaseResponse } from "../../api/types";
import { isCaseKind, type CaseKind } from "../../lib/home/caseKinds";
import { answerWords, caseLine, KIND_TEXT } from "../../lib/home/cases";
import { caseHref, caseQueryOf } from "../../lib/home/links";
import { plural } from "../../lib/numbers";
import { organismName } from "../../lib/organismNames";
import { lineageOf } from "../../lib/path/lineage";
import { nameView } from "../../lib/router";
import { useVocabulary } from "../../lib/vocabularyContext";
import { EvidenceGlyph } from "../Evidence";
import { evidenceOf } from "../../lib/evidence";
import { api } from "../../api/client";
import { useRequest } from "../../lib/useRequest";
import { Link, Mono, Prose } from "../ui";
import { Mark } from "../path/marks";
import { PathDrawing } from "../path/PathDrawing";
import { Plate } from "../figure/Plate";
import { assemblyBands, type Band } from "../figure/releases";
import type { PenControl } from "../figure/usePen";
import { useWidth } from "../figure/useWidth";
import { activeRuns, CASE_SKETCH, lastRelease } from "../../lib/explore/sketch";
import { galleryKey } from "./caseKey";

type ShowcaseCase = ShowcaseResponse["cases"][number];

/** No kind lacking: the default of a gallery that names none. */
const NO_KINDS: readonly CaseKind[] = [];

/** The life of a gene the answer reaches nothing from: its id and the releases at which it exists (its `active`
 *  ranges, read by converting the identifier at the release it is read at). */
interface SketchLife {
  gene: string;
  active: [number, number | null][];
}

/** How long the gallery waits for the lives of genes that answer nothing, which its cards draw, before it draws the
 *  cards without what has not come (ms): within it nothing moves. */
const SETTLE_MS = 2500;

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

/** A gene that answers nothing, drawn on the sheet's axis as a figure of a life (the plain rule of the graph's
 *  releases): its thread from its first release on the axis to its last, a cap there, the release read (a ring) and
 *  the empty answer at the release asked, by the path drawing's own marks. */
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
  const y = Math.round(height / 2) + 0.5;
  const asked = result.to_release;
  const read = result.from_release;
  const runs = life ? activeRuns(life.active, end) : [];
  const last = life ? lastRelease(life.active) : null;
  return (
    <svg className="sketch case-life pd pd--row" width={width} height={height} aria-hidden="true" focusable="false">
      {runs.map(([a, b]) => (
        <path key={a} className="pd-thread" d={`M${x(a).toFixed(1)},${String(y)}H${x(b).toFixed(1)}`} />
      ))}
      {last !== null ? (
        <path className="pd-thread" d={`M${x(last).toFixed(1)},${String(y - 5)}V${String(y + 5)}`} />
      ) : null}
      {read !== null ? <Mark kind="read" x={x(read)} y={y} scale="row" /> : null}
      <Mark kind="no-answer" x={x(asked)} y={y} scale="row" />
    </svg>
  );
}

/** A card's drawing: its answer's path, the site's one path drawing at row scale on its own rule (or a life where the
 *  answer reaches nothing), centred in the box every card gives it. */
function CaseDrawing({
  result,
  life,
  first,
  last,
  label,
  bands,
  onPen,
  onSvg,
}: {
  result: ConversionResult;
  life: SketchLife | null;
  first: number;
  last: number;
  label: string;
  /** The graph's assemblies: an answer's drawing marks where the serving assembly changes in its span. */
  bands: Band[];
  onPen: (pen: PenControl | null) => void;
  onSvg: (svg: SVGSVGElement | null) => void;
}) {
  const { ref, width } = useWidth<HTMLDivElement>(320);
  const w = Math.max(96, width);
  const { HEIGHT, PAD } = CASE_SKETCH;
  const span = Math.max(1, last - first);
  const x = (r: number) => PAD + ((Math.min(last, Math.max(first, r)) - first) / span) * (w - 2 * PAD);
  const drawn = lineageOf(result) !== null;
  return (
    <div className="case__drawing" ref={ref} role="img" aria-label={label} style={{ height: HEIGHT }}>
      {drawn ? (
        <PathDrawing
          result={result}
          scale="row"
          width={w}
          gutter={false}
          bands={bands}
          className="sketch"
          pen="call"
          penKey={`case|${result.query_id}|${String(result.from_release)}|${String(result.to_release)}`}
          onPen={onPen}
          svgRef={onSvg}
        />
      ) : (
        <LifeSketch life={life} result={result} width={w} height={HEIGHT} end={last} x={x} />
      )}
    </div>
  );
}

export function CaseGallery({
  graph,
  cases,
  total = null,
  lacking = NO_KINDS,
  letter = null,
  level = 2,
}: {
  graph: GraphDescription;
  cases: readonly ShowcaseCase[];
  /** The kinds the graph's showcase holds no case of, named in one quiet line under the sheet. */
  lacking?: readonly CaseKind[];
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
  const bands = useMemo(() => assemblyBands(graph), [graph]);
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
  const ended = shown.some((c) => lineageOf(c.result) === null && lifeOf(c.result) !== null);
  return (
    <section className="home-cases" aria-labelledby={`${id}-title`}>
      <div className="home-section-head">
        {letter ? (
          <span className="panel-letter" aria-hidden="true">
            {letter}
          </span>
        ) : null}
        <H id={`${id}-title`}>What can happen</H>
      </div>
      <Plate
        claim={`${plural(count, "case")} of this graph${
          total !== null && total > shown.length ? ", one up close below" : ""
        }`}
        request={`GET /api/v1/organisms/${graph.organism}/showcase`}
        legend={galleryKey(
          shown.map((c) => c.result),
          ended,
          bands,
        )}
        more={
          <>
            Each card is one case of the graph&apos;s showcase, its answer&apos;s best path drawn on its own rule; its
            title opens the answer. What each kind is, in IDTrack&apos;s words:
            <span className="cases__kinds">
              {[...new Set(shown.map((c) => c.kind))].map((kind) => (
                <span key={kind} className="cases__kind">
                  <strong>{KIND_TEXT[kind].title}.</strong> {KIND_TEXT[kind].concept}{" "}
                  <a href={docsPage(KIND_TEXT[kind].href)}>
                    IDTrack&apos;s documentation<span aria-hidden="true"> ↗</span>
                    <span className="visually-hidden"> on {KIND_TEXT[kind].title.toLowerCase()}</span>
                  </a>
                </span>
              ))}
            </span>
          </>
        }
        summary={`${plural(count, "case")} of Ensembl's history in the ${organismName(graph.organism)} graph${
          total !== null && total > shown.length ? ", one of them up close below" : ""
        }, each its answer's path over releases ${String(first)} to ${String(last)}.`}
      >
        <ol className="cases" ref={sheet}>
          {shown.map((item, i) => {
            const text = KIND_TEXT[item.kind];
            const query = caseQueryOf(graph.organism, item.query);
            const marks = evidenceOf(item.result, vocabulary);
            const cautions = marks.filter((m) => m.tone === "caution");
            const key = `${item.kind}|${query.identifier}`;
            const answered = answerWords(item.kind, item.result, item.query.final_database ?? null);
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
                  bands={bands}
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
                <p className="case__what">
                  {caseLine(item.kind, item.result, assemblyName)}
                  {answered ? ` ${answered}` : ""}
                </p>
                {cautions.length ? (
                  // Every caution of the answer, by its one sentence that says why: on the card, never folded (the
                  // answer says what it rests on).
                  <ul className="case__cautions" aria-label={`Cautions of ${query.identifier}'s answer`}>
                    {cautions.map((m) => (
                      <li key={`${m.kind}|${m.label}`} className="case__caution">
                        <EvidenceGlyph tone={m.tone} />
                        <span>
                          <Prose text={m.line} />
                        </span>
                      </li>
                    ))}
                  </ul>
                ) : null}
              </li>
            );
          })}
        </ol>
      </Plate>
      {lacking.length ? (
        <p className="cases__lacking">
          Not in this graph&apos;s showcase: {lacking.map((k) => KIND_TEXT[k].title).join(" · ")}
        </p>
      ) : null}
    </section>
  );
}
