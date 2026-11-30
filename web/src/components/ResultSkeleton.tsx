// The layout of a result while it loads (and while its code loads): the verdict on the paper between its hairlines,
// its query where the answer's stands, the thread's and the answer's places, Edit where the answer's Edit stands (at
// the right end of the verdict's line), its status row (where a long wait is said), the tab row's place and the
// drawing's place (no rule or assembly it cannot know yet); sized like an answer with a path, so that nothing jumps
// when it arrives. Before the server's graphs are known (the page's frame, drawn without script) it has the same
// shape, the query a bar.
// The axis stands in the answer's one drawing frame (`PathFrame`), which carries the view transition's `path` from the
// first commit through the wait to the drawing: an example pressed on Convert grows into it while the answer is
// computed. The drawing's rule is inside its svg, so the frame carries the rule too (no `release-rule` of its own).
import { useEffect, type ReactNode } from "react";
import { api } from "../api/client";
import type { GraphDescription } from "../api/types";
import { PathFrame } from "./PathFrame";
import { usePhone } from "../lib/usePhone";
import { Skeleton } from "./ui";

export function ResultSkeleton({
  description,
  identifier = null,
  asked = null,
  edit = null,
  status = null,
}: {
  /** The graph (null: not known yet, as in the page's frame). */
  description: GraphDescription | null;
  /** The identifier asked (the verdict's query, drawn where the verdict will draw it). */
  identifier?: string | null;
  /** The settings it was asked with, as under the verdict's query. */
  asked?: ReactNode;
  /** Edit, the first of the verdict's quiet actions: the form unfolds while the conversion is on its way too. */
  edit?: ReactNode;
  /** The verdict's status row while the answer is on its way, given the bar it holds at first (the Convert page's line
   *  that a conversion takes longer than usual takes the bar's place). */
  status?: ((bar: ReactNode) => ReactNode) | null;
}) {
  // While the answer is computed, the organism's databases are asked (held for the session): the answer's symbols and
  // evidence need them, and so do not wait for a second round trip after it comes.
  const organism = description?.organism ?? null;
  useEffect(() => {
    if (organism) api.databases(organism).catch(() => undefined);
  }, [organism]);
  const phone = usePhone();
  const bar = <Skeleton className="skeleton--status" />;
  return (
    <div className="result result--v2 result--loading" aria-label="Converting">
      <p className="visually-hidden">Converting…</p>
      <div className="answer-panel skeleton-panel skeleton-panel--verdict">
        {/* The answer's own measure (its width is the unit of its grid, `.answer`), as the verdict's. */}
        <div className="answer">
          <div className="answer__head">
            <div className="answer__flow">
              <div className="answer__lead">
                <div className="answer__from">
                  <p className="answer__label">Query</p>
                  <p className="answer__query-id">
                    {identifier ? (
                      <span className="mono">
                        <bdi>{identifier}</bdi>
                      </span>
                    ) : (
                      <Skeleton className="skeleton--query" />
                    )}
                  </p>
                  {asked}
                </div>
                <span className="answer__arrow answer__arrow--thread" aria-hidden="true">
                  <Skeleton className="skeleton--thread" />
                </span>
              </div>
              <div className="answer__to">
                <Skeleton className="skeleton--label" />
                <Skeleton className="skeleton--answer" />
              </div>
            </div>
            {edit ? <Actions edit={edit} phone={phone} /> : null}
          </div>
          <div className="skeleton-panel__status">{status ? status(bar) : bar}</div>
          <Skeleton className="skeleton--sentence" />
        </div>
      </div>
      {/* The tab row's place, then the plate's: nothing is drawn there that the answer may not hold (no rule, no
          assembly), only the room an answer with a path takes, so that nothing moves when it comes. */}
      <div className="skeleton-tabs" aria-hidden="true" />
      <div className="skeleton-panel">
        <PathFrame className="pv-frame pv-frame--skeleton">
          <Axis bands={null} />
        </PathFrame>
      </div>
    </div>
  );
}

/** The waiting axis: the release rule's place, its assemblies where the graph is known (none in the page's frame), two
 *  quiet bars where the path will be drawn. */
function Axis({
  bands,
  measure,
}: {
  bands: { key: number; grow: number; basis: string; name: string | null }[] | null;
  measure?: (element: HTMLDivElement | null) => void;
}) {
  return (
    <div className="skeleton-axis" aria-hidden="true" ref={measure}>
      {(bands ?? []).map((band) => (
        <div key={band.key} className="skeleton-axis__band" style={{ flexGrow: band.grow, flexBasis: band.basis }}>
          {band.name !== null ? <span className="skeleton-axis__name">{band.name}</span> : null}
        </div>
      ))}
      <div className="skeleton-axis__track">
        <Skeleton className="skeleton--track-a" />
        <Skeleton className="skeleton--track-b" />
      </div>
    </div>
  );
}

/** The verdict's actions while the answer is on its way: Edit, and the room of the menu held (unseen, not pressable),
 *  so that Edit stands where the answer's Edit will stand; on a phone the one "⋯" (Edit is in it once the answer is
 *  drawn: while it is on its way, Edit stands alone in its place). */
function Actions({ edit, phone }: { edit: ReactNode; phone: boolean }) {
  return (
    <div className="answer__actions">
      {edit}
      {phone ? null : (
        <span className="answer__actions-room" aria-hidden="true">
          <span className="hovercard answer__more">
            <button type="button" tabIndex={-1} className="hovercard__trigger menu__trigger answer__action">
              This answer<span className="menu__caret">▾</span>
            </button>
          </span>
        </span>
      )}
    </div>
  );
}
