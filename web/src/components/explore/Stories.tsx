// Explore's stories, the page's first tab, for the organism in view (the masthead's chip, `?organism=`), from the
// server's showcase of that graph (`GET /organisms/{organism}/showcase`, one answer computed when the server started:
// the page converts nothing itself), under a folded primer for a reader new to gene ids (`GeneIdPrimer`, first in the
// tab; on a phone after the cases): the journeys of the graph (the first figure), what can happen to a gene id (the cases, each drawn from its answer: lib/explore/gallery.ts) and one
// journey up close with its replay, then a quiet way on to every id of the graph drawn as a line. The parts stand in
// their final order from the first paint, each in the room it will take, so that nothing the reader sees moves when
// the showcase and the gallery's code arrive.
import { Suspense } from "react";
import { usePhone } from "../../lib/usePhone";
import type { GraphDescription } from "../../api/types";
import { caseQueryOf } from "../../lib/home/links";
import { docsPage } from "../../lib/links";
import { storiesOf } from "../../lib/explore/gallery";
import { href } from "../../lib/router";
import { Expandable } from "../v2/Expandable";
import type { Glyph } from "../figure/glyph";
import { StepGlyph } from "../figure/glyphs";
import { Link } from "../ui";
import { lazyPart } from "../../lib/lazyPart";
import { organismName } from "../../lib/organismNames";
import { useOrganisms } from "../../lib/organisms";
import { useShowcase } from "../../lib/showcase";
import { ErrorBoundary } from "../ErrorBoundary";
import { JourneysStory } from "./Journeys";
import { JourneyUpClose } from "./JourneyUpClose";
import "../../styles/home.css";

// The cases (with the evidence marks' code) are their own chunk, asked for as soon as this module is, beside the
// showcase: neither waits for the other.
const CaseGallery = lazyPart(() => import("./CaseGallery").then((m) => ({ default: m.CaseGallery })));
void CaseGallery.preload();

/** The room of the stories while the showcase or the gallery's code come: at least the window's height, so that what
 *  stands below it is out of view until it is drawn. */
function GalleryReserve() {
  return <div className="stories-reserve stories-reserve--cases" aria-hidden="true" />;
}

/** One mark of the journeys' figure, drawn as the figure draws it, before its word. */
function PrimerMark({ glyph }: { glyph: Glyph | "answer" }) {
  return (
    <svg className="stories-primer__mark" width={14} height={14} viewBox="0 0 14 14" aria-hidden="true">
      {glyph === "answer" ? (
        <rect x={4} y={4} width={6} height={6} className="jr-end" />
      ) : (
        <StepGlyph glyph={glyph} x={7} y={7} size="thin" />
      )}
    </svg>
  );
}

/** The marks the primer teaches: the figure's own glyphs, each with its word. */
const PRIMER_MARKS: { glyph: Glyph | "answer"; word: string }[] = [
  { glyph: "form", word: "read" },
  { glyph: "version", word: "a new version" },
  { glyph: "event", word: "a split or merge" },
  { glyph: "handoff", word: "a new assembly" },
  { glyph: "answer", word: "the answer" },
];

/** For a reader new to gene ids: what an id is, what Ensembl's releases record of it and what IDTrack does with that,
 *  and the figure's marks, each with its word, folded under one line (IDTrack's documentation says it in full). */
export function GeneIdPrimer() {
  return (
    <Expandable className="stories-primer" summary="New to gene ids?">
      <p>
        Ensembl, the public catalogue of genomes and their genes, names every gene with a stable id, such as{" "}
        <span className="mono">ENSG00000141510</span>, and a version after its dot that changes when the gene&apos;s
        model changes. Each release of Ensembl records what became of every id since the release before: kept with a new
        version, replaced by another id, split into several or merged into one, or retired; and a gene&apos;s names and
        the ids other databases give it change too.
      </p>
      <p>
        IDTrack follows those records, release by release, to say what an identifier read at one release is at another,
        and answers with the path that led there.{" "}
        <a href={docsPage("concepts.html")}>
          How IDTrack answers<span aria-hidden="true"> ↗</span>
        </a>
        .
      </p>
      <p className="stories-primer__marks">
        {PRIMER_MARKS.map((m, i) => (
          <span key={m.word} className="stories-primer__entry">
            {i ? " · " : ""}
            <PrimerMark glyph={m.glyph} /> {m.word}
          </span>
        ))}
      </p>
    </Expandable>
  );
}

export function ExploreStories() {
  const { organisms, current } = useOrganisms();
  if (!current || !organisms.length) return <GalleryReserve />;
  return (
    <ErrorBoundary part="The stories" resetKey={current.organism}>
      <StoriesOf graph={current} />
    </ErrorBoundary>
  );
}

function StoriesOf({ graph }: { graph: GraphDescription }) {
  const answer = useShowcase(graph.organism);
  const phone = usePhone();
  // A showcase the server did not give is said once, in the journeys' place (with its wait and Try again).
  if (answer.state === "failed")
    return (
      <div className="stories">
        <JourneysStory graph={graph} />
      </div>
    );
  const showcase = answer.state === "done" ? answer.answer.data : null;
  const told = showcase ? storiesOf(showcase) : null;
  const lineage = told?.upClose ?? null;
  const cases = told?.cases ?? [];
  return (
    <div className="home stories">
      <JourneysStory graph={graph} />
      {!showcase ? (
        <GalleryReserve />
      ) : (
        <>
          {cases.length ? (
            <ErrorBoundary part="The cases" resetKey={graph.organism}>
              <Suspense fallback={<GalleryReserve />}>
                <CaseGallery
                  graph={graph}
                  cases={cases}
                  total={lineage?.result ? (told?.total ?? null) : null}
                  lacking={told?.lacking ?? []}
                />
              </Suspense>
            </ErrorBoundary>
          ) : null}
          {/* On a phone the primer follows the cases: its first screen holds the tabs, the journeys and their line. */}
          {phone ? <GeneIdPrimer /> : null}
          {lineage?.result ? (
            <ErrorBoundary part="The journey up close" resetKey={graph.organism}>
              <JourneyUpClose
                query={caseQueryOf(graph.organism, lineage.query)}
                result={lineage.result}
                graph={graph}
                letter={null}
                level={2}
                longest={told?.longest ?? null}
              />
            </ErrorBoundary>
          ) : null}
          <p className="stories-onward">
            <Link to={`${href(`/organisms/${graph.organism}`, { tab: "history" })}#history`}>
              Every id of the <em>{organismName(graph.organism)}</em> graph, a line: point at one
            </Link>
          </p>
        </>
      )}
    </div>
  );
}
