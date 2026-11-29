// A plate (DESIGN.md, "The figure grammar", the plate): every picture of the site is set in one. A control of the
// figure (a replay) above the drawing; the drawing on the bare paper at the column's width, with no frame, card,
// shadow or title of its own; under it the release rule where the picture has a time axis (the line that continues
// from page to page: it carries the view transition's name `release-rule` while it is the page's first); under that
// the signature line, of one shape on every plate: what is drawn (one claim, at most 14 words, no full stop), "Key"
// (the figure's own legend; it opens beside the drawing where the window has room, else under the line, never over
// the drawing; pointing at an entry lights its marks), "More" where there is more to say (it unfolds under the line),
// and at the right the request the picture was drawn from, in the monospaced face, cut where it is long so that what
// names the source stays (`cutRequest`). One `figcaption`. A picture that cannot sign its source is not drawn.
import { useRef, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { useViewName } from "../../lib/router";
import { useMore } from "../v2/useMore";
import { HoverCard } from "../v2/HoverCard";
import { cutRequest } from "./labels";
import { FigureLegend, type LegendEntry } from "./Legend";

export interface PlateProps {
  /** What is drawn, in one claim (at most 14 words, no full stop): the caption's first and only sentence at rest. */
  claim: ReactNode;
  /** The request the picture was drawn from, as Copy gives it (`GET /api/v1/organisms/homo_sapiens/showcase`). */
  request: string;
  /** The figure's own legend: "Key" opens it (none, and no `keyExtra`: the plate has no Key). */
  legend?: LegendEntry[];
  /** What the Key holds besides the legend's entries (a figure's own legend component, its sets, its scale). */
  keyExtra?: ReactNode;
  /** What more is true of the figure: "More" unfolds it under the signature line (none: no "More"). */
  more?: ReactNode;
  /** A control of the figure (a replay): above the drawing, so that the signature line stays 12 px under the rule. */
  controls?: ReactNode;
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

/** Light the marks of the Key's entry under the pointer (its glyph, `data-glyph`): the plate carries
 *  `data-lit-glyph` while it is pointed at, and the drawing's other knots recede (figure.css). */
function lightEntry(figure: HTMLElement | null, event: ReactPointerEvent) {
  const entry = event.target instanceof Element ? event.target.closest("[data-glyph]") : null;
  const glyph = entry?.getAttribute("data-glyph") ?? null;
  if (!figure) return;
  if (glyph) figure.setAttribute("data-lit-glyph", glyph);
  else figure.removeAttribute("data-lit-glyph");
}

export function Plate({
  claim,
  request,
  legend,
  keyExtra,
  more,
  controls,
  rule,
  summary,
  className = "",
  children,
}: PlateProps) {
  const ruleRef = useViewName("release-rule", rule !== undefined);
  const fold = useMore();
  const cut = cutRequest(request);
  const figure = useRef<HTMLElement>(null);
  const drawing = useRef<HTMLDivElement>(null);
  const flow = useRef<HTMLDivElement>(null);
  return (
    <figure className={`plate ${className}`} ref={figure}>
      {summary ? <p className="visually-hidden">{summary}</p> : null}
      {controls !== undefined ? <div className="plate__controls">{controls}</div> : null}
      <div className="plate__drawing" ref={drawing}>
        {children}
      </div>
      {rule !== undefined ? (
        <div className="plate__rule" ref={ruleRef}>
          {rule}
        </div>
      ) : null}
      <figcaption className="plate__sign">
        <span className="plate__claim">{claim}</span>
        {legend?.length || keyExtra ? (
          <HoverCard
            trigger="Key"
            label="Key of the figure"
            className="plate-key"
            triggerClassName="plate__key"
            beside={{ drawing: () => drawing.current, flow: () => flow.current }}
            onOpenChange={(open) => {
              if (!open) figure.current?.removeAttribute("data-lit-glyph");
            }}
          >
            <div
              className="plate-key__entries"
              onPointerOver={(event) => {
                lightEntry(figure.current, event);
              }}
              onPointerLeave={() => figure.current?.removeAttribute("data-lit-glyph")}
            >
              {legend?.length ? <FigureLegend entries={legend} label="Key of the figure" /> : null}
              {keyExtra}
            </div>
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
        <div className="plate__keyflow" ref={flow} />
        {more !== undefined ? fold.rest(more, "plate__more") : null}
      </figcaption>
    </figure>
  );
}
