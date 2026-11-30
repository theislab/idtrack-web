// A plate (web/DESIGN.md, "The figure grammar", the plate): every picture of the site is set in one. A control of the
// figure (a replay) above the drawing; the drawing on the bare paper at the column's width, with no frame, card,
// shadow or title of its own; under it the release rule where the picture has a time axis (the line that continues
// from page to page: it carries the view transition's name `release-rule` while it is the page's first); under that
// the signature line, of one shape on every plate: first the Key (its own boxed button with the key's sign; a press
// opens the figure's legend beside the drawing where the window has 360 px free, else under the signature line, in the
// page's flow, never over the drawing; pointing at an entry lights its marks; it stays open for the visit once opened),
// then what is drawn (one claim, at most 14 words, no full stop), "More" where there is more to say (a fold), and at
// the right the request the picture was drawn from, in the monospaced face, cut where it is long so that what names
// the source stays (`cutRequest`). One `figcaption`. A picture that cannot sign its source is not drawn. A drawing
// taller than the window carries the line at its head, by measure (no page sets it). On a phone the line is three rows
// at most: the Key with More beside it, the claim on one row cut at a word, the request on one row.
import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type RefObject,
  type ReactNode,
} from "react";
import { useViewName } from "../../lib/router";
import { useFold } from "../v2/fold";
import { KeyGlyph } from "./KeyGlyph";
import { setKeysOpen, useKeysOpen } from "./keyState";
import { cutRequest } from "./labels";
import { useWidth } from "./useWidth";
import { FigureLegend } from "./Legend";
import type { LegendEntry } from "./legendEntries";

export interface PlateProps {
  /** What is drawn, in one claim (at most 14 words, no full stop): the caption's first and only sentence at rest. */
  claim: ReactNode;
  /** The request the picture was drawn from, as Copy gives it (`GET /api/v1/organisms/homo_sapiens/showcase`). */
  request: string;
  /** The figure's own legend, one entry for each kind of mark it draws (generated from its marks: the path drawing's
   *  entries, `pathKeyOf`, or a figure's own from the `Mark`s it draws); "Key" opens it (none, and no `keyExtra`: the plate has no Key, a defect where it
   *  draws marks). */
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

/** The room a legend needs beside its drawing, and the gap between them. */
const BESIDE_ROOM = 360;
const BESIDE_GAP = 24;
const EDGE = 16;
/** What the masthead takes of the window's height: a drawing taller than the rest is a tall figure. */
const MASTHEAD = 64;

/** Whether a drawing is taller than the room the window leaves it (its signature line then stands at its head, so that
 *  its Key is found before the drawing): measured when it is drawn and when the window changes; a drawing that grows
 *  while it is in view keeps its line where it stands, so that nothing seen moves (the line moves where it is out of
 *  view). */
function useTall(): [RefObject<HTMLDivElement | null>, boolean] {
  const drawing = useRef<HTMLDivElement>(null);
  const [tall, setTall] = useState(false);
  useLayoutEffect(() => {
    const element = drawing.current;
    if (!element) return;
    const measure = () => {
      setTall(element.offsetHeight > window.innerHeight - MASTHEAD);
    };
    const grown = () => {
      const r = element.getBoundingClientRect();
      if (r.top < window.innerHeight && r.bottom > 0) return;
      measure();
    };
    measure();
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(grown);
    observer?.observe(element);
    window.addEventListener("resize", measure);
    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, []);
  return [drawing, tall];
}

/** Whether the window has `BESIDE_ROOM` px free at the right of the plate (its legend then stands there). */
function roomBeside(figure: HTMLElement | null): boolean {
  if (!figure) return false;
  const right = figure.getBoundingClientRect().right;
  return document.documentElement.clientWidth - EDGE - (right + BESIDE_GAP) >= BESIDE_ROOM;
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
  const [drawing, tall] = useTall();
  const signAt = tall ? "head" : "foot";
  const ruleRef = useViewName("release-rule", rule !== undefined);
  const fold = useFold();
  // The request is cut to the room of its line (the signature line's width): it never wraps.
  const { ref: signRef, width: signWidth } = useWidth<HTMLElement>(1232);
  const cut = cutRequest(request, signWidth);
  const figure = useRef<HTMLElement>(null);
  const legendId = useId();
  const open = useKeysOpen();
  const hasKey = Boolean(legend?.length) || keyExtra !== undefined;
  const [beside, setBeside] = useState(false);
  // Beside the drawing where the window has the room: measured when the legend is drawn, and when the window changes.
  const placeLegend = useCallback((panel: HTMLDivElement | null) => {
    if (panel) setBeside(roomBeside(figure.current));
  }, []);
  useEffect(() => {
    if (!open || !hasKey) return;
    const measure = () => {
      setBeside(roomBeside(figure.current));
    };
    window.addEventListener("resize", measure);
    return () => {
      window.removeEventListener("resize", measure);
    };
  }, [open, hasKey]);
  const sign = (
    <figcaption className="plate__sign" ref={signRef}>
      {hasKey ? (
        <button
          type="button"
          className="plate__key"
          aria-expanded={open}
          aria-controls={open ? legendId : undefined}
          onClick={() => {
            setKeysOpen(!open);
            if (open) figure.current?.removeAttribute("data-lit-glyph");
          }}
        >
          <KeyGlyph />
          Key
        </button>
      ) : null}
      <span className="plate__claim" id={`${legendId}-claim`}>
        {claim}
      </span>
      {more !== undefined ? fold.toggle : null}
      <span className="plate__request mono">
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
  );
  const legendPanel =
    hasKey && open ? (
      <div
        id={legendId}
        ref={placeLegend}
        role="region"
        aria-labelledby={`${legendId}-of ${legendId}-claim`}
        className={`plate__legend${beside ? " plate__legend--beside" : ""}`}
        onPointerOver={(event) => {
          lightEntry(figure.current, event);
        }}
        onPointerLeave={() => figure.current?.removeAttribute("data-lit-glyph")}
      >
        {/* Each open Key is named by its figure's claim: several stay open in a visit, each a region of its own. */}
        <span id={`${legendId}-of`} hidden>
          Key of the figure:
        </span>
        {legend?.length ? <FigureLegend entries={legend} label="Key of the figure" /> : null}
        {keyExtra}
      </div>
    ) : null;
  return (
    <figure className={`plate ${className}`} ref={figure}>
      {summary ? <p className="visually-hidden">{summary}</p> : null}
      {signAt === "head" ? sign : null}
      {signAt === "head" ? legendPanel : null}
      {controls !== undefined ? <div className="plate__controls">{controls}</div> : null}
      <div className="plate__drawing" ref={drawing}>
        {children}
      </div>
      {rule !== undefined ? (
        <div className="plate__rule" ref={ruleRef}>
          {rule}
        </div>
      ) : null}
      {signAt === "foot" ? sign : null}
      {signAt === "foot" ? legendPanel : null}
    </figure>
  );
}
