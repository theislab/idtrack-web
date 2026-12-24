// How gene IDs change: what Ensembl's history does to a gene ID, one row for each kind of it with an identifier people know
// (the examples `explore` of the organism's file, lib/examples.ts, their recorded answers drawn as lives on one release
// rule). What happens to a name is the matter of pages/NamesPage.tsx. Over them the field of that page takes the reader's
// own ID.
import { useMemo } from "react";
import { ErrorBoundary } from "../components/ErrorBoundary";
import { Fates, type Fate } from "../components/explore/Fates";
import { LookUp } from "../components/explore/LookUp";
import { PlateWaiting } from "../components/figure/PlateWaiting";
import { WaysHead } from "../components/shell/Ways";
import type { GraphDescription } from "../api/types";
import { convertHref } from "../lib/convertParameters";
import { parametersOf, useExamples } from "../lib/examples";
import { lifeOfAnswer } from "../lib/life/model";
import { useOrganisms } from "../lib/organisms";
import { useRecordedAnswers } from "../lib/recordedAnswers";
import "../styles/gene.css";
import "../styles/explore.css";

/** The page's head: the same in every state, and drawn into the page the server sends before the code runs
 *  (scripts/prerender.ts). */
export function ExploreHead() {
  return <WaysHead page="organisms" />;
}

export function ExplorePage() {
  const { current } = useOrganisms();
  return (
    <div className="page page--explore">
      <ExploreHead />
      {current ? <LookYours description={current} /> : null}
      {current ? (
        <ErrorBoundary part="The examples" resetKey={current.organism}>
          <WhatHappens description={current} />
        </ErrorBoundary>
      ) : null}
    </div>
  );
}

/** The reader's own ID: its page says what became of it. */
function LookYours({ description }: { description: GraphDescription }) {
  const { placeholders } = useExamples(description);
  return (
    <LookUp organism={description.organism} label="Have an ID? See what became of it" placeholder={placeholders.gene} />
  );
}

/** A life for each kind of thing that happens, beside its words. Data without checked examples has none. */
function WhatHappens({ description }: { description: GraphDescription }) {
  const { explore } = useExamples(description);
  const { answers, waiting } = useRecordedAnswers(description);
  const fates = useMemo(
    () =>
      explore.flatMap((example): Fate[] => {
        const result = answers?.[example.key];
        const life = result ? lifeOfAnswer(result) : null;
        if (!life) return [];
        const to = convertHref(description.organism, parametersOf(example));
        return [{ key: example.key, life, href: to, name: example.label, text: example.text }];
      }),
    [explore, answers, description],
  );
  if (!explore.length) return null;
  if (!waiting && !fates.length) return null;
  return (
    <section className="explore-lives" aria-label="What happens to gene IDs">
      {waiting ? <PlateWaiting graph={description} opens /> : <Fates fates={fates} description={description} />}
    </section>
  );
}
