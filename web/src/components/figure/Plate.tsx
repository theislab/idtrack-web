// A plate (web/DESIGN.md, "The figure grammar", the plate): every picture of the site is set in one. A control of the
// figure (a switch of its view) above the drawing; the drawing on the bare paper at the column's width, with no frame, card,
// shadow or title of its own, under the release rule where the picture has a time axis (ReleaseRule.tsx, at the head of
// what the plate holds); under that
// the signature line, of one shape on every plate: first the Key (its own boxed button with the key's sign; a press
// opens the figure's legend beside the drawing where the window has 360 px free, else under the signature line, in the
// page's flow, never over the drawing; pointing at an entry lights its marks; it stays open for the visit once opened),
// then what a reader does with it, and what is drawn (one claim, at most 14 words, no full stop) with its (i) where the
// drawing needs a word to be read. One `figcaption`. A plate with as many rows as the data has the line at its head
// (`headed`). On a phone the claim and its (i) stand beside the Key.
import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react";
import { usePrinting } from "../../lib/printing";
import { Line } from "../Line";
import { Unfold } from "../v2/fold";
import { usePlace } from "./arrival";
import { KeyGlyph } from "./KeyGlyph";
import { setKeysOpen, useKeysOpen } from "./keyState";
import { FigureLegend } from "./Legend";
import type { LegendEntry } from "./legendEntries";

export interface PlateProps {
  /** What is drawn, in one claim (at most 14 words, no full stop): the caption's first and only sentence at rest. */
  claim: ReactNode;
  /** The figure's own legend, one entry for each kind of mark it draws, generated from its marks; "Key" opens it (none,
   *  and no `keyExtra`: the plate has no Key, a defect where it draws marks). */
  legend?: LegendEntry[];
  /** What the Key holds besides the legend's entries (a figure's own legend component, its sets, its scale). */
  keyExtra?: ReactNode;
  /** The (i) after the claim: what the drawing shows (none where its page has said so). */
  info?: ReactNode;
  /** What a reader does with the figure (its picture to take away): beside the Key. */
  tools?: ReactNode;
  /** A control of the figure (a switch of its view): above the drawing. */
  controls?: ReactNode;
  /** The sentence a screen reader hears for the drawing: what is drawn, with its counts. */
  summary?: string;
  /** Its marks are on their way: its rule and its signature line stand already. */
  waiting?: boolean;
  /** Its rows are as many as the data (a list, every release of an organism, a table): under them its Key would be
   *  windows away, so its signature line stands at its head, there from the first moment (PlateWaiting, `claim`). */
  headed?: boolean;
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
/** Whether the window has `BESIDE_ROOM` px free at the right of the plate (its legend then stands there). */
function roomBeside(figure: HTMLElement | null): boolean {
  if (!figure) return false;
  const right = figure.getBoundingClientRect().right;
  return document.documentElement.clientWidth - EDGE - (right + BESIDE_GAP) >= BESIDE_ROOM;
}

export function Plate({
  claim,
  legend,
  keyExtra,
  info,
  tools,
  controls,
  summary,
  waiting = false,
  headed = false,
  className = "",
  children,
}: PlateProps) {
  // On paper the Key stands open (a mark that cannot be asked is named beside the drawing).
  const printing = usePrinting();
  const figure = useRef<HTMLElement>(null);
  usePlace(figure, waiting);
  const legendId = useId();
  const open = useKeysOpen() || printing;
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
    <figcaption className="plate__sign">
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
      {tools}
      <span className="plate__say">
        <span className="plate__claim" id={`${legendId}-claim`}>
          {typeof claim === "string" ? <Line text={claim} /> : claim}
        </span>
        {info}
      </span>
    </figcaption>
  );
  const legendPanel = hasKey ? (
    <Unfold open={open} className={beside && !printing ? "plate__key-room plate__key-room--beside" : "plate__key-room"}>
      <div
        id={legendId}
        ref={placeLegend}
        role="region"
        aria-labelledby={`${legendId}-of ${legendId}-claim`}
        className={`plate__legend${beside && !printing ? " plate__legend--beside" : ""}`}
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
    </Unfold>
  ) : null;
  return (
    <figure className={`plate ${className}`} ref={figure} aria-busy={waiting || undefined}>
      {summary ? <p className="visually-hidden">{summary}</p> : null}
      {headed ? sign : null}
      {headed ? legendPanel : null}
      {controls !== undefined ? <div className="plate__controls">{controls}</div> : null}
      <div className="plate__drawing">{children}</div>
      {headed ? null : sign}
      {headed ? null : legendPanel}
    </figure>
  );
}
