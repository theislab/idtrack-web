// The layout of a result while it loads (and while its code loads): the verdict on the paper between its hairlines,
// its query where the answer's stands and Edit where the answer's Edit stands (at the right end of the verdict's line;
// on a phone in the row under the verdict), the drawing's place with the release axis and its assembly bands; sized like the result so that nothing jumps when it
// arrives. The drawing's place holds the view transition's `path` (an example pressed on Convert grows into it) and the
// axis its `release-rule` (the line that continues), so a press that opens a thread is carried across while the answer
// is computed.
import { useCallback, useEffect, type ReactNode } from "react";
import { api } from "../api/client";
import type { GraphDescription } from "../api/types";
import { assemblyNames } from "./figure/assemblyNames";
import { assemblyBands, releaseScale } from "./figure/releases";
import { useWidth } from "./figure/useWidth";
import { useViewName } from "../lib/router";
import { usePhone } from "../lib/usePhone";
import { Skeleton } from "./ui";

export function ResultSkeleton({
  description,
  identifier = null,
  asked = null,
  edit = null,
}: {
  description: GraphDescription;
  /** The identifier asked (the verdict's query, drawn where the verdict will draw it). */
  identifier?: string | null;
  /** The settings it was asked with, as under the verdict's query. */
  asked?: ReactNode;
  /** Edit, the first of the verdict's quiet actions: the form unfolds while the conversion is on its way too. */
  edit?: ReactNode;
}) {
  // While the answer is computed, the organism's databases are asked (held for the session): the answer's symbols and
  // evidence need them, and so do not wait for a second round trip after it comes.
  useEffect(() => {
    api.databases(description.organism).catch(() => undefined);
  }, [description.organism]);
  const phone = usePhone();
  const bands = assemblyBands(description);
  const drawingRef = useViewName("path");
  const ruleRef = useViewName("release-rule");
  const total = description.releases.length || 1;
  // The assemblies' names by the axis's own rule (components/figure/axis.tsx, `assemblyNames`): a name that would run
  // over the next assembly's hairline is left out, the first and the current always stand.
  const axis = useWidth<HTMLDivElement>();
  const scale = releaseScale(description.releases, 0, axis.width);
  const named = assemblyNames(bands, scale, [0, axis.width], false);
  const axisRef = axis.ref;
  const holdAxis = useCallback(
    (element: HTMLDivElement | null) => {
      const stop = ruleRef(element);
      axisRef(element);
      return () => {
        stop();
        axisRef(null);
      };
    },
    [ruleRef, axisRef],
  );
  return (
    <div className="result result--v2 result--loading" aria-label="Converting">
      <p className="visually-hidden">Converting…</p>
      <div className="answer-panel skeleton-panel skeleton-panel--verdict">
        {identifier ? (
          <div className="answer__head">
            <div className="answer__flow">
              <div className="answer__from">
                <p className="answer__label">Query</p>
                <p className="answer__query-id">
                  <span className="mono">
                    <bdi>{identifier}</bdi>
                  </span>
                </p>
                {asked}
              </div>
              <Skeleton width="12%" height={2} />
              <Skeleton width="38%" height={36} />
            </div>
            {edit && !phone ? <Actions edit={edit} /> : null}
          </div>
        ) : (
          <div className="skeleton-panel__flow">
            <Skeleton width="30%" height={30} />
            <Skeleton width="12%" height={2} />
            <Skeleton width="38%" height={36} />
          </div>
        )}
        <Skeleton width="50%" height={14} />
        <Skeleton width="70%" height={14} />
        {identifier && edit && phone ? <Actions edit={edit} /> : null}
      </div>
      <div className="skeleton-panel" ref={drawingRef}>
        <Skeleton width="24%" height={12} />
        <div className="skeleton-axis" aria-hidden="true" ref={holdAxis}>
          {bands.map((band) => (
            <div
              key={band.assembly}
              className="skeleton-axis__band"
              style={{
                flexGrow: band.last - band.first + 1,
                flexBasis: `${((band.last - band.first + 1) / total) * 100}%`,
              }}
            >
              {named.has(`${band.assembly}-${band.first}`) ? (
                <span className="skeleton-axis__name">{named.get(`${band.assembly}-${band.first}`)?.text}</span>
              ) : null}
            </div>
          ))}
          <div className="skeleton-axis__track">
            <Skeleton width="55%" height={3} />
            <Skeleton width="35%" height={3} />
          </div>
        </div>
      </div>
    </div>
  );
}

/** The verdict's actions while the answer is on its way: Edit, and the room of Copy and Cite held (unseen, not
 *  pressable), so that Edit stands where the answer's Edit will stand. */
function Actions({ edit }: { edit: ReactNode }) {
  return (
    <div className="answer__actions">
      {edit}
      <span className="answer__actions-room" aria-hidden="true">
        <span className="hovercard answer__more">
          <button type="button" tabIndex={-1} className="hovercard__trigger button button--secondary">
            Copy
            <svg viewBox="0 0 10 10" width="10" height="10" focusable="false">
              <path d="M2 3.5 L5 6.5 L8 3.5" fill="none" stroke="currentColor" strokeWidth="1.5" />
            </svg>
          </button>
        </span>
        <button type="button" tabIndex={-1} className="button button--secondary">
          Cite
        </button>
      </span>
    </div>
  );
}
