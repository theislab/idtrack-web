// A plate (DESIGN.md, "The figure grammar", the plate): every picture of the site is set in one. The drawing on the
// bare paper at the column's width, with no frame, card, shadow or title of its own; under it the release rule where
// the picture has a time axis (the line that continues from page to page: it carries the view transition's name
// `release-rule` while it is the page's first); under that the signature line: what is drawn (one claim), "Key" (a
// hover card made from the figure's own legend), "More" where there is more to say (it unfolds under the line), and
// at the right the request the picture was drawn from, in the monospaced face, cut in its middle where it is long.
// One `figcaption`. A picture that cannot sign its source is not drawn.
import type { ReactNode } from "react";
import { useViewName } from "../../lib/router";
import { useMore } from "../v2/useMore";
import { HoverCard } from "../v2/HoverCard";
import { cutRequest } from "./labels";
import { FigureLegend, type LegendEntry } from "./Legend";

export interface PlateProps {
  /** What is drawn, in one claim (at most 14 words): the caption's first and only sentence at rest. */
  claim: ReactNode;
  /** The request the picture was drawn from, as Copy gives it (`GET /api/v1/organisms/homo_sapiens/showcase`). */
  request: string;
  /** The figure's own legend: "Key" opens it (none, and no `keyExtra`: the plate has no Key). */
  legend?: LegendEntry[];
  /** What the Key holds besides the legend's entries (a figure's own legend component, its sets, its scale). */
  keyExtra?: ReactNode;
  /** What more is true of the figure: "More" unfolds it under the signature line (none: no "More"). */
  more?: ReactNode;
  /** The release rule under the drawing (an svg of `ReleaseTicks`, or a scale in HTML), with its row of years where
   *  the graph's release dates are known (`ReleaseTicks`' `years`, from `yearRow` of lib/releaseDates.ts). */
  rule?: ReactNode;
  /** The sentence a screen reader hears for the drawing: what is drawn, with its counts. */
  summary?: string;
  /** The plate's own class, for its page's layout (never a frame: a plate has none). */
  className?: string;
  /** The drawing. */
  children: ReactNode;
}

export function Plate({ claim, request, legend, keyExtra, more, rule, summary, className = "", children }: PlateProps) {
  const ruleRef = useViewName("release-rule", rule !== undefined);
  const fold = useMore();
  const cut = cutRequest(request);
  return (
    <figure className={`plate ${className}`}>
      {summary ? <p className="visually-hidden">{summary}</p> : null}
      <div className="plate__drawing">{children}</div>
      {rule !== undefined ? (
        <div className="plate__rule" ref={ruleRef}>
          {rule}
        </div>
      ) : null}
      <figcaption className="plate__sign">
        <span className="plate__claim">{claim}</span>
        {legend?.length || keyExtra ? (
          <HoverCard trigger="Key" label="Key of the figure" className="plate-key" triggerClassName="plate__key">
            {legend?.length ? <FigureLegend entries={legend} label="Key of the figure" /> : null}
            {keyExtra}
          </HoverCard>
        ) : null}
        {more !== undefined ? fold.toggle : null}
        <span className="plate__request mono" title={cut === request ? undefined : request}>
          {cut === request ? (
            request
          ) : (
            <>
              <span aria-hidden="true">{cut}</span>
              <span className="visually-hidden">{request}</span>
            </>
          )}
        </span>
        {more !== undefined ? fold.rest(more, "plate__more") : null}
      </figcaption>
    </figure>
  );
}
