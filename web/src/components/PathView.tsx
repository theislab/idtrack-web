// The path view: an identifier's journey through Ensembl's releases, the answer's one drawing (the path drawing,
// components/path/PathDrawing.tsx, at its full scale; down the page on a phone), set in a plate signed by its claim,
// its Key and the request. The best path is drawn strong, the other candidates as threads of the context with their
// ranks; pointing at a knot or focusing it (one tab stop, then the arrow keys) shows its reading and marks its step in
// the answer's other views (the shared highlight). A candidate chosen in the decision is drawn strong; every
// candidate can be drawn ("Draw all").
import { startTransition, useCallback, useId, useMemo, useState, useSyncExternalStore, type ReactNode } from "react";
import type { GraphDescription } from "../api/types";
import type { Highlight } from "../lib/highlight";
import { pathSummary } from "../lib/pathLayout";
import type { PathModel } from "../lib/pathModel";
import { assemblyBands } from "./figure/releases";
import { Plate } from "./figure/Plate";
import { useWidth } from "./figure/useWidth";
import { PathDrawing, type PathStepEvent } from "./path/PathDrawing";
import { PathFrame } from "./PathFrame";
import { pathKeyOf } from "./path/key";
import { CANDIDATE_CAP } from "../lib/path/layout";
import { Button } from "./ui";

export interface PathViewProps {
  model: PathModel;
  description: GraphDescription;
  /** What the reader points at elsewhere in the answer: a candidate to draw strongly (a row of the candidates'
   *  table), a step to ring (a row of the path in words); the step shown in the drawing is told back. */
  highlight: Highlight;
  /** What stands first on the drawing's toolbar (the answer's switch between the drawing and the words). */
  lead?: ReactNode;
  /** The request the answer was asked with, as Copy gives it: the signature line's source. */
  request: string;
}

export function PathView({ model, description, highlight: store, lead = null, request }: PathViewProps) {
  const { ref, width } = useWidth<HTMLDivElement>(0);
  const r = model.result;
  const bands = useMemo(() => assemblyBands(description), [description]);
  const [all, setAll] = useState(false);
  const [down, setDown] = useState(false);
  const chosen = useSyncExternalStore(store.subscribe, store.candidate);
  const summaryId = `${useId().replace(/:/g, "")}-summary`;
  // The figure's Key also serves the verdict's miniature of the same path (which has none of its own): the marks the
  // miniature draws that this figure does not (a new version in a folded quiet run) are named after its own.
  const legend = useMemo(() => {
    const full = pathKeyOf([r], "full", bands);
    const named = new Set(full.map((e) => e.key));
    return [...full, ...pathKeyOf([r], "mini").filter((e) => !named.has(e.key))];
  }, [r, bands]);
  const onStep = useCallback(
    (event: PathStepEvent | null) => {
      store.setStep(event?.step ?? null);
    },
    [store],
  );
  const others = r.candidates.length - 1;
  return (
    <div className="pv fig" ref={ref}>
      <Plate
        className="pv-plate"
        claim={
          <>
            The path of{" "}
            <span className="mono">
              <bdi>{r.query_id}</bdi>
            </span>{" "}
            from release <span className="mono">{r.from_release ?? "—"}</span> to{" "}
            <span className="mono">{r.to_release}</span>
          </>
        }
        request={request}
        legend={legend}
      >
        {lead ? <div className="pv-toolbar">{lead}</div> : null}
        <p id={summaryId} className="visually-hidden">
          {pathSummary(model)}
        </p>
        <PathFrame className="pv-frame">
          {width > 0 ? (
            <PathDrawing
              result={r}
              scale="full"
              width={width}
              bands={bands}
              highlight={store}
              allCandidates={all}
              interactive
              othersNamed="Each is named in “In words”."
              onStep={onStep}
              onDown={setDown}
              pen="now"
              penKey={`answer|${description.organism}|${r.query_id}|${String(r.from_release)}|${String(r.to_release)}|${r.final_database ?? ""}`}
              label={`The path of ${r.query_id}; the arrow keys go along its knots (the other candidates are listed in the decision). ${pathSummary(model)}`}
            />
          ) : (
            <div className="pv-frame--waiting" aria-hidden="true" />
          )}
        </PathFrame>
        {chosen !== null && r.candidates[chosen] ? (
          <p className="pv__chosen" role="status">
            Candidate <span className="mono">{chosen + 1}</span>,{" "}
            <span className="mono">{r.candidates[chosen].target}</span>, is drawn strong, as chosen in the decision.{" "}
            <Button
              onClick={() => {
                store.setCandidate(null);
              }}
            >
              Draw the best answer strong
            </Button>
          </p>
        ) : null}
        {width > 0 && down && others > 0 ? (
          <p className="pv__more">
            {others === 1 ? "One other candidate is" : `${String(others)} other candidates are`} not drawn on a narrow
            screen; the decision lists {others === 1 ? "it" : "them"}.
          </p>
        ) : null}
        {width > 0 && !down && others > CANDIDATE_CAP ? (
          <p className="pv__more">
            {all
              ? `All ${String(others)} other candidates are drawn.`
              : `The best ${String(CANDIDATE_CAP)} of ${String(others)} other candidates are drawn; the decision lists all.`}{" "}
            <Button
              onClick={() => {
                startTransition(() => {
                  setAll((v) => !v);
                });
              }}
            >
              {all ? "Draw the best six" : `Draw all ${String(others)}`}
            </Button>
          </p>
        ) : null}
      </Plate>
    </div>
  );
}
