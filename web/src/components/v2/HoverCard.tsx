// A hint (web/DESIGN.md, "What a visitor can do"): a word with a dotted underline, or the small (i), that explains
// itself. Pointing at it or giving it the keyboard's focus shows a small note; leaving hides it. A press does nothing
// more (it is not a button, and its pointer is the help cursor, not the hand). On a touch screen, where there is no
// pointing, a touch shows the note and a touch elsewhere hides it.
//
// The note is small and inert: plain words, no link, no button, nothing to scroll (a fact a visitor needs to act stands
// on the page, not only here); its words are held inert, while the note itself takes the pointer, so it stays while the
// pointer rests on it. While it shows it is the hint's description (`role="tooltip"`), so a screen reader
// reads it with the hint the focus is on. WCAG 1.4.13 without a pinned state: the note stays while the hint or the note is pointed at
// or the hint holds the focus, the pointer can move onto it, and Escape hides it without moving the pointer or the
// focus. One note over the page at a time.
//
// The note is drawn over the page (in the body, or in the dialog that holds its hint) by the one rule of every surface
// (placeCard.ts): below its hint where it fits, else above, 16 px inside every edge of the window.
import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type FocusEvent as ReactFocusEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { PAGE_TURN } from "../../lib/router";
import { InfoMark } from "./InfoMark";
import { placeCard, roomOf } from "./placeCard";
import { useExit } from "./useExit";

/** How long the pointer rests on a hint before its note shows, and how long the note stays after the pointer left. */
const SHOW_MS = 120;
const HIDE_MS = 200;

/** The note shown now (one at a time): its way to hide. */
let shownNow: (() => void) | null = null;

export function HoverCard({
  trigger,
  label,
  children,
  className = "",
  triggerClassName = "",
  describedBy,
}: {
  /** The hint as it stands in the text (a word, a mark). */
  trigger: ReactNode;
  /** Its accessible name, where it is not words (the (i)): "Hint: CPU". */
  label?: string;
  /** The note: plain words, at most about 40. */
  children: ReactNode;
  /** The hint's family: on its wrapper and on the note's layer, so a rule `.family .hovercard__card` holds. */
  className?: string;
  triggerClassName?: string;
  /** The id of a text that also describes the hint (read with its note). */
  describedBy?: string;
}) {
  const id = useId();
  const noteId = `${id}-note`;
  const termId = `${id}-term`;
  const [shown, setShownState] = useState(false);
  const exit = useExit(shown);
  const [host, setHost] = useState<Element | null>(null);
  const root = useRef<HTMLSpanElement>(null);
  const term = useRef<HTMLSpanElement>(null);
  const note = useRef<HTMLSpanElement>(null);
  const timer = useRef(0);
  const setShown = useCallback(
    (value: boolean) => {
      window.clearTimeout(timer.current);
      if (value) {
        if (shownNow) shownNow();
        // In the dialog that holds the hint, else in the page's main or footer landmark that does (no content of the
        // page stands outside one; not the masthead, whose glass would hold a fixed note), else in the body.
        const at = document.getElementById(termId);
        setHost(at?.closest("dialog") ?? at?.closest("main, footer") ?? document.body);
      }
      setShownState(value);
    },
    [termId],
  );
  const later = (value: boolean, ms: number) => {
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      setShown(value);
    }, ms);
  };
  useEffect(() => {
    if (!shown) return;
    shownNow = () => {
      setShownState(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setShown(false);
    };
    // A touch elsewhere hides a note a touch showed.
    const elsewhere = (event: PointerEvent) => {
      if (
        event.target instanceof Node &&
        (root.current?.contains(event.target) || note.current?.contains(event.target))
      )
        return;
      setShown(false);
    };
    // A page that turns hides the note before the old page is pictured (lib/router.ts).
    const turn = () => {
      setShown(false);
    };
    document.addEventListener("keydown", escape);
    document.addEventListener("pointerdown", elsewhere);
    window.addEventListener(PAGE_TURN, turn);
    return () => {
      shownNow = null;
      document.removeEventListener("keydown", escape);
      document.removeEventListener("pointerdown", elsewhere);
      window.removeEventListener(PAGE_TURN, turn);
    };
  }, [shown, setShown]);
  useEffect(
    () => () => {
      window.clearTimeout(timer.current);
    },
    [],
  );
  useLayoutEffect(() => {
    if (!exit.shown) return;
    const element = note.current;
    const anchor = term.current;
    if (!element || !anchor) return;
    const at = placeCard(
      anchor.getBoundingClientRect(),
      { width: element.offsetWidth, height: element.offsetHeight },
      roomOf(anchor),
    );
    element.style.left = `${at.left}px`;
    element.style.top = `${at.top}px`;
    element.classList.toggle("hovercard__card--above", at.above);
    // Its words are inert (nothing in them is a control), so the note is named by them for a screen reader.
    element.setAttribute("aria-label", element.textContent.replace(/\s+/g, " ").trim());
  }, [exit.shown, host]);
  const pointing = {
    onPointerEnter: (event: ReactPointerEvent) => {
      if (event.pointerType !== "touch") later(true, shown ? 0 : SHOW_MS);
    },
    onPointerLeave: (event: ReactPointerEvent) => {
      if (event.pointerType !== "touch") later(false, HIDE_MS);
    },
  };
  const focusing = {
    onFocus: () => {
      setShown(true);
    },
    onBlur: (event: ReactFocusEvent) => {
      if (!(event.relatedTarget instanceof Node && root.current?.contains(event.relatedTarget))) later(false, 0);
    },
  };
  const noteElement = exit.shown ? (
    <span className={`hovercard__layer ${className}`}>
      <span
        ref={note}
        id={noteId}
        role="tooltip"
        className={`hovercard__card hint-note${exit.closing ? " hovercard__card--closing" : ""}`}
        {...pointing}
      >
        {/* The note itself takes the pointer (it stays while pointed at); its words are inert, so nothing in them can
            be pressed or focused. */}
        <span className="hint-note__words" inert>
          {children}
        </span>
      </span>
    </span>
  ) : null;
  /* eslint-disable jsx-a11y/no-noninteractive-tabindex -- a hint is reached by the keyboard's focus to show what it
     explains (the WAI-ARIA tooltip pattern); it is no control: a press does nothing */
  return (
    <span className={`hovercard hint ${className}`} ref={root} {...pointing}>
      <span
        ref={term}
        id={termId}
        tabIndex={0}
        role={label ? "img" : undefined}
        aria-label={label}
        aria-describedby={[noteId, describedBy].filter(Boolean).join(" ")}
        className={`hovercard__trigger hint__term ${triggerClassName}`}
        onPointerDown={(event) => {
          // A touch shows the note (there is no pointing on a touch screen); a press with a mouse does nothing.
          if (event.pointerType === "touch") setShown(!shown);
        }}
        {...focusing}
      >
        {trigger}
      </span>
      {noteElement && host ? createPortal(noteElement, host) : null}
    </span>
  );
  /* eslint-enable jsx-a11y/no-noninteractive-tabindex */
}

/** A field's explanation: an (i) beside its label (`InfoMark`), its note the hint; the hint is also the field's
 *  description (`descriptionId`, a copy that is never shown), so a screen reader reads it with the field. The mark is
 *  named after the field it explains ("Hint: CPU", `label`). */
export function Hint({
  children,
  descriptionId,
  label,
}: {
  children: ReactNode;
  descriptionId: string;
  /** The field's label, as it reads (the mark's name is "Hint: " and it). */
  label: string;
}) {
  return (
    <>
      <HoverCard trigger={<InfoMark />} label={`Hint: ${label}`} className="hint" triggerClassName="hint__trigger">
        {children}
      </HoverCard>
      <span id={descriptionId} hidden>
        {children}
      </span>
    </>
  );
}
