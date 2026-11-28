// Cases of Ensembl's history in the graph in view, from the server's showcase. A card is its sketch (the case's own
// answer as a small figure), the kind's name and one line (the identifier and its releases), and the answer's cautions,
// which never fold; the kind's concept in plain words (after IDTrack's documentation, linked) is one gesture away, in
// the card's hover card (its (i): on pointing, focus or a press), with "Open the answer": the walk's particulars (its
// ids, scores and products) are the answer's, whose tabs show them. A press on the card opens the full answer, where a
// strip steps through the cases. The key of the sketches is a hover card in the gallery's head.
import { docsPage } from "../../lib/links";
import { useEffect, useId, useState, type ReactNode } from "react";
import type { ConversionResult, GraphDescription, ShowcaseResponse } from "../../api/types";
import { bestSteps, isCaseKind, type CaseKind } from "../../lib/home/caseKinds";
import { caseLine, KIND_TEXT } from "../../lib/home/cases";
import { isEnsembl } from "../../lib/home/journeyModel";
import { caseHref, caseQueryOf } from "../../lib/home/links";
import { plural } from "../../lib/numbers";
import { useVocabulary } from "../../lib/vocabularyContext";
import { Evidence } from "../Evidence";
import { evidenceOf } from "../../lib/evidence";
import { HoverCard } from "../v2/HoverCard";
import { useShowcaseSymbols } from "../../lib/explore/useShowcaseSymbols";
import { api } from "../../api/client";
import { useRequest } from "../../lib/useRequest";
import { Link, Mono } from "../ui";
import { CaseSketch, type SketchLife } from "./CaseSketch";
import { GeneBar, GlyphSwatch } from "../figure/glyphs";
import { keyMarks, lastRelease, sketchLayout, type KeyMark } from "../../lib/explore/sketch";

type ShowcaseCase = ShowcaseResponse["cases"][number];

/** How long the gallery waits for the symbols and the lives of genes that answer nothing, which change the cards'
 *  sketches, before it draws the cards without what has not come (ms): within it nothing moves. */
const SETTLE_MS = 2500;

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

/** A swatch of a mark the sketches draw that is not one glyph of the grammar, with the sketches' own classes. */
function Swatch({ children }: { children: ReactNode }) {
  return (
    <svg className="fig-swatch" width={30} height={16} viewBox="0 0 30 16" aria-hidden="true" focusable="false">
      {children}
    </svg>
  );
}

/** The key of the sketches: each mark beside its word, drawn by the same components and classes as the sketches. */
const KEY: [KeyMark, ReactNode, string][] = [
  ["form", <GlyphSwatch key="form" glyph="form" />, "the release read"],
  ["read", <GlyphSwatch key="read" glyph="read" />, "read in an external database"],
  [
    "answer",
    <Swatch key="answer">
      <rect x={12} y={5} width={6} height={6} className="jr-end" />
    </Swatch>,
    "the answer",
  ],
  ["final", <GlyphSwatch key="final" glyph="final" />, "the answer in an external database"],
  ["version", <GlyphSwatch key="version" glyph="version" />, "a new version or a replacement"],
  ["event", <GlyphSwatch key="event" glyph="event" />, "a split or a merge"],
  ["loop", <GlyphSwatch key="loop" glyph="loop" />, "a re-mapping of a gene to itself"],
  ["handoff", <GlyphSwatch key="handoff" glyph="handoff" />, "a step across an assembly change"],
  ["bridge", <GlyphSwatch key="bridge" glyph="bridge" />, "a bridge through an id two genes carried"],
  [
    "branch",
    <Swatch key="branch">
      <line x1={6} x2={6} y1={3} y2={12} className="case-sketch__branch" />
      <GeneBar x0={6} x1={26} y={12} size="thin" strong={false} />
    </Swatch>,
    "another gene of a split or a tie",
  ],
  [
    "ended",
    <Swatch key="ended">
      <line x1={2} x2={12} y1={8} y2={8} className="case-sketch__stop" />
      <line x1={12} x2={12} y1={3} y2={13} className="case-sketch__cap" />
      <line x1={15} x2={22} y1={8} y2={8} className="jr-wait" />
      <rect x={23} y={5} width={6} height={6} className="case-sketch__empty" />
    </Swatch>,
    "a gene's last release, and no answer",
  ],
  [
    "other",
    <Swatch key="other">
      <rect x={3} y={5} width={24} height={6} className="case-sketch__other" />
    </Swatch>,
    "the releases a name meant another gene",
  ],
];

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
  // The symbols of the Ensembl genes the cards name: the answers and the genes next to them, at the release asked.
  const named = shown.flatMap(({ result }) => {
    if (result.final_database !== null && !isEnsembl(result.final_database)) return [];
    const genes = new Set(result.candidates.slice(0, 3).map((c) => c.target));
    for (const s of bestSteps(result)) if (s.kind === "bridge_far") genes.add(s.target);
    return [...genes].filter((g) => /^ENS[A-Z]*G\d/.test(g)).map((gene) => ({ gene, release: result.to_release }));
  });
  const { symbols, settled } = useShowcaseSymbols(graph.organism, named);
  const lives = useLives(graph.organism, shown);
  // The cards are drawn once what changes their words has come (or after SETTLE_MS), in the room held for them, so
  // that no card grows under the reader's eyes.
  const [waited, setWaited] = useState(false);
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setWaited(true);
    }, SETTLE_MS);
    return () => {
      window.clearTimeout(timer);
    };
  }, []);
  const ready = waited || (settled && lives.state !== "loading");
  const lifeOf = (result: ConversionResult) =>
    lives.state === "done" ? (lives.answer.data.get(result) ?? null) : null;
  const drawn = keyMarks(shown.map((c) => c.result));
  // Every sketch stands in the room of the tallest, so that the cards of a row share their lines.
  const room = Math.max(0, ...shown.map((c) => sketchLayout(c.result).height));
  if (!shown.length) return null;
  if (!ready) return <div className="stories-reserve stories-reserve--cases" aria-busy="true" />;
  return (
    <section className="home-cases" aria-labelledby={`${id}-title`}>
      <div className="home-section-head">
        {letter ? (
          <span className="panel-letter" aria-hidden="true">
            {letter}
          </span>
        ) : null}
        <H id={`${id}-title`}>What can happen to a gene id</H>
        <p className="home-section-head__aside">
          {plural(total ?? shown.length, "case")} of this graph, each drawn from its answer
          {total !== null && total > shown.length ? ", one up close below" : ""}
        </p>
        <HoverCard
          className="cases-key"
          triggerClassName="cases-key__button"
          label="Key: reading the sketches"
          trigger={
            <>
              <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true" focusable="false">
                <circle cx="8" cy="8" r="6.6" fill="none" stroke="currentColor" strokeWidth="1.3" />
                <path d="M8 7.2v4" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
                <circle cx="8" cy="4.9" r="0.9" fill="currentColor" />
              </svg>
              Key
            </>
          }
        >
          <p className="cases-key__lead">
            Each sketch draws its case&apos;s answer on the stretch of releases it spans, zoomed: where that is a
            stretch of the axis, the line above it is the graph&apos;s whole axis ({graph.releases[0]}–
            {graph.snapshot_release}, a tick at each change of assembly) with the stretch marked, two hairlines opening
            from it to the view. The cards are drawn from{" "}
            <span className="mono">GET /api/v1/organisms/{graph.organism}/showcase</span>.
          </p>
          <ul className="case-key" aria-label="The marks of the sketches">
            {KEY.filter(([key]) => drawn.has(key)).map(([key, swatch, words]) => (
              <li key={key}>
                {swatch}
                <span>{words}</span>
              </li>
            ))}
          </ul>
        </HoverCard>
      </div>
      <ol className="cases">
        {shown.map((item, i) => {
          const text = KIND_TEXT[item.kind];
          const query = caseQueryOf(graph.organism, item.query);
          const marks = evidenceOf(item.result, vocabulary);
          const cautions = marks.filter((m) => m.tone === "caution");
          return (
            <li key={`${item.kind}-${i}`} className="case" data-kind={item.kind}>
              <CaseSketch
                result={item.result}
                graph={graph}
                label={sketchLabel(item.kind, item.result, lifeOf(item.result))}
                life={lifeOf(item.result)}
                symbols={symbols}
                room={room}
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
    </section>
  );
}
