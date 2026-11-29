// A term that explains itself on a press: a button styled as its text, which opens a small card under it (on a tap, a
// click, Enter or Space) and closes on a second press, Escape, or a press outside. Pointing at it with a mouse opens
// it too, so a definition is never hover-only and never touch-less. The card is the button's description while open.
// WCAG 1.4.13: a card opened by pointing stays while the pointer crosses to it and rests on it (it closes a moment
// after the pointer has left both), Escape closes a shown card from anywhere without moving the pointer. A card that
// closes while it holds the focus (Escape, a press outside) gives the focus back to its term (WCAG 2.4.3), so a reader
// never lands on the page's top.
//
// The card follows the one rule of every card (components/v2/placeCard.ts): below its term where it fits, else above,
// 16 px inside the window's edges and below the masthead, drawn over the page (fixed in the window, so no frame that
// scrolls or folds clips it); it stays in the page's order after its term, so Tab goes from the term into it. It opens
// and closes as every card does (v2.css: a pop of 200 ms, an exit of 160 ms).
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { placeCard, roomOf } from "./v2/placeCard";
import { useExit } from "./v2/useExit";

/** How long a card opened by pointing stays after the pointer leaves the term and the card. */
const LEAVE_MS = 200;

/** The origin of the box a fixed card is placed in: the window's, or that of an ancestor that makes itself the frame
 *  of what is fixed inside it (a transform). Read from a probe, so that the card's own motion does not enter. */
function frameOrigin(parent: HTMLElement): { left: number; top: number } {
  const probe = document.createElement("span");
  probe.style.cssText = "position:fixed;left:0;top:0;width:0;height:0;visibility:hidden";
  parent.append(probe);
  const { left, top } = probe.getBoundingClientRect();
  probe.remove();
  return { left, top };
}

/** Place `card` by the rule of every card, beside `term`, in the window's coordinates. */
function place(card: HTMLElement, term: HTMLElement): void {
  Object.assign(card.style, { left: "0px", top: "0px", right: "auto", bottom: "auto", maxHeight: "" });
  const origin = card.parentElement ? frameOrigin(card.parentElement) : { left: 0, top: 0 };
  const at = placeCard(
    term.getBoundingClientRect(),
    { width: card.offsetWidth, height: card.offsetHeight },
    roomOf(term),
  );
  card.style.left = `${at.left - origin.left}px`;
  card.style.top = `${at.top - origin.top}px`;
  if (at.maxHeight !== null) card.style.maxHeight = `${at.maxHeight}px`;
  card.classList.toggle("toggletip__card--above", at.above);
}

export function Toggletip({
  children,
  tip,
  className = "",
  label,
  hover: opensOnHover = true,
}: {
  /** The term as shown. */
  children: ReactNode;
  /** What the card says (a function: given the way to close the card, which gives the focus back to the term). */
  tip: ReactNode | ((close: () => void) => ReactNode);
  className?: string;
  /** The button's accessible name where its text alone does not say it. */
  label?: string;
  /** Pointing with a mouse opens the card too (a definition); off for a menu of actions, opened by a press only. */
  hover?: boolean;
}) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [hover, setHover] = useState(false);
  const wanted = open || hover;
  const { shown, closing } = useExit(wanted);
  const root = useRef<HTMLSpanElement>(null);
  const term = useRef<HTMLButtonElement>(null);
  const card = useRef<HTMLSpanElement>(null);
  const leaving = useRef<number | null>(null);
  const refocus = useRef(0);
  const stay = () => {
    if (leaving.current !== null) window.clearTimeout(leaving.current);
    leaving.current = null;
  };
  useEffect(
    () => () => {
      stay();
      window.clearTimeout(refocus.current);
    },
    [],
  );

  /** Close; a card that holds the focus gives it back to its term first. */
  const close = useCallback(() => {
    if (card.current?.contains(document.activeElement)) term.current?.focus({ preventScroll: true });
    setOpen(false);
    setHover(false);
  }, []);

  /** Close from inside the card (an action of its content): the card is found by its id, so that what the content is
   *  given reads no ref while it is drawn; the focus goes back to the term where the card held it. */
  const closeFromTip = () => {
    const shownCard = document.getElementById(id);
    const inside = shownCard?.contains(document.activeElement) ?? false;
    const termButton = shownCard?.parentElement?.querySelector<HTMLButtonElement>(".toggletip__term");
    setOpen(false);
    setHover(false);
    if (inside) termButton?.focus({ preventScroll: true });
  };

  // Escape closes a shown card wherever focus is (a card opened by pointing has no focus of its own).
  useEffect(() => {
    if (!wanted) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") close();
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
    };
  }, [wanted, close]);

  // A press outside closes an opened card; one that held the focus gives it back to its term where the press left
  // the focus nowhere (on what takes no focus).
  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => {
      if (!root.current || root.current.contains(event.target as Node)) return;
      const held = Boolean(card.current?.contains(document.activeElement));
      setOpen(false);
      if (held)
        refocus.current = window.setTimeout(() => {
          if (document.activeElement === document.body || document.activeElement === null)
            term.current?.focus({ preventScroll: true });
        }, 0);
    };
    document.addEventListener("pointerdown", outside);
    return () => {
      document.removeEventListener("pointerdown", outside);
    };
  }, [open]);

  // The card's place: measured before it is painted, and again while it is shown when the window scrolls or changes
  // size, or the card's own content does.
  useLayoutEffect(() => {
    const element = card.current;
    const anchor = term.current;
    if (!shown || !element || !anchor) return;
    place(element, anchor);
    let frame = 0;
    const again = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        place(element, anchor);
      });
    };
    window.addEventListener("scroll", again, { capture: true, passive: true });
    window.addEventListener("resize", again);
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(again);
    observer?.observe(element);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", again, { capture: true });
      window.removeEventListener("resize", again);
      observer?.disconnect();
    };
  }, [shown]);

  return (
    <span
      className={`toggletip ${wanted ? "is-open" : ""} ${className}`}
      ref={root}
      onPointerEnter={(e) => {
        if (e.pointerType !== "mouse") return;
        stay();
        if (opensOnHover) setHover(true);
      }}
      onPointerLeave={(e) => {
        if (e.pointerType !== "mouse") return;
        stay();
        leaving.current = window.setTimeout(() => {
          leaving.current = null;
          setHover(false);
        }, LEAVE_MS);
      }}
    >
      <button
        ref={term}
        type="button"
        className="toggletip__term"
        aria-expanded={open}
        aria-describedby={wanted ? id : undefined}
        aria-label={label}
        onClick={() => {
          setOpen((o) => !o);
        }}
        onKeyDown={(event) => {
          if (event.key === "Escape" && wanted) {
            // Closed here; not passed on, so that a dialog around the term stays open.
            event.stopPropagation();
            setOpen(false);
            setHover(false);
          }
        }}
      >
        {children}
      </button>
      {shown ? (
        <span
          className={`toggletip__card${closing ? " toggletip__card--closing" : ""}`}
          id={closing ? undefined : id}
          ref={card}
          inert={closing}
        >
          {typeof tip === "function" ? tip(closeFromTip) : tip}
        </span>
      ) : null}
    </span>
  );
}
