// A hover card and a popover (DIRECTION.md, "The disclosure components"). The trigger is a button; the card, raised
// above the page, opens on a press (Enter or Space) and, for a hover card, after 350 ms of pointing with a mouse or at
// once on the keyboard's focus. A card opened by pointing or by the focus stays while the pointer is on the trigger or
// the card and closes 200 ms after the pointer (or the focus) has left both (WCAG 1.4.13). A card opened by a press is
// pinned: it stays until a second press of its trigger, Escape, a press outside, or the focus moving on to another
// element; the pointer leaving does not close it, so it can be read beside what it explains. Escape closes a card
// from anywhere.
//
// A card whose content is taller than its room scrolls inside and is then a tab stop of its own (WCAG 2.1.1): Tab
// from its trigger reaches it, and a press that pins it gives it the focus, so its end can be read by keyboard.
//
// A figure's Key (`beside`, components/figure/Plate.tsx) never opens over the drawing it explains: beside the drawing
// where the window has 360 px free at its right or its left; else in the page's flow, under the signature line, as a
// legend that moves nothing above it (opened by a press only, since pointing must not move the page; a press outside
// does not fold it, since folding would move what the press aimed at).
//
// One rule places every card, whatever holds its trigger: it is drawn over the page (in the body, or in the dialog
// that holds its trigger), never clipped by a frame that scrolls or folds; it opens below its trigger where it fits,
// else above, else on the side with more room and scrolls inside; it lies at least 16 px inside every edge of the
// window, 8 px below the masthead, and is never taller than the window less 96 px. A card that closes while it holds
// the focus gives the focus back to its trigger, so a reader never lands on the page's top. Tab from the trigger of a
// card opened by a press goes into its card, and Tab from the card's last control goes on to what follows the trigger.
// A hover card opened by the focus alone (or by pointing) is read, not entered: Tab goes on past it, so the keyboard's
// path through a page of cards is one stop a card; Enter or Space on its trigger then moves the focus into the card
// and keeps it open.
//
// A card is never the only place of a caution or of the answer. A trigger that does something of its own when pressed
// (an example that fills a form: `onPress`) shows its card on pointing and on focus instead. `Hint` is a field's
// explanation: an (i) beside its label whose card holds the hint (DIRECTION.md, rule 5).
import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type FocusEvent as ReactFocusEvent,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { InfoMark } from "./InfoMark";
import { besideOf, EDGE, placeCard, roomOf } from "./placeCard";
import { useExit } from "./useExit";

const OPEN_MS = 350;
const CLOSE_MS = 200;

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select, textarea, [tabindex]:not([tabindex="-1"])';

/** The cards leaving now (their exit's fade), each ended when another card opens. */
const leaving = new Set<() => void>();

/** The stops of a card for Tab: the card itself where it scrolls (it is then a tab stop), then its controls. */
function stopsOf(card: HTMLElement | null): HTMLElement[] {
  if (!card) return [];
  const inner = [...card.querySelectorAll<HTMLElement>(FOCUSABLE)];
  return card.tabIndex === 0 ? [card, ...inner] : inner;
}

/** Give the focus back to a card's trigger, marked for the moment so that this focus opens no card. */
function giveBack(triggerId: string): void {
  const trigger = document.getElementById(triggerId);
  if (!trigger) return;
  trigger.setAttribute("data-given-back", "");
  trigger.focus({ preventScroll: true });
  trigger.removeAttribute("data-given-back");
}

export function HoverCard({
  trigger,
  label,
  children,
  hover = true,
  className = "",
  triggerClassName = "",
  onOpenChange,
  onPress,
  describedBy,
  beside,
}: {
  /** What the trigger shows. */
  trigger: ReactNode;
  /** The trigger's accessible name, where its content is not words. */
  label?: string;
  children: ReactNode | ((close: () => void) => ReactNode);
  /** Open on pointing too (a hover card); false: on a press only (a popover, a menu). */
  hover?: boolean;
  /** The card's family: on the trigger's wrapper and on the card's layer, so a rule `.family .hovercard__card` holds. */
  className?: string;
  triggerClassName?: string;
  onOpenChange?: (open: boolean) => void;
  /** What a press of the trigger does instead of toggling the card; the card then opens on pointing and on focus. */
  onPress?: () => void;
  /** The id of a text that describes the trigger (read by a screen reader with its name). */
  describedBy?: string;
  /** A figure's Key: the drawing it explains (`drawing`) and the place under the signature line where it flows where
   *  there is no room beside the drawing (`flow`). See the head of this file. */
  beside?: { drawing: () => Element | null; flow: () => Element | null };
}) {
  const id = useId();
  const [open, setOpenState] = useState(false);
  const { shown, closing, finish } = useExit(open);
  // A card still leaving is gone the moment another card opens: one card at a time over the page.
  useEffect(() => {
    if (!closing) return;
    leaving.add(finish);
    return () => {
      leaving.delete(finish);
    };
  }, [closing, finish]);
  const [host, setHost] = useState<Element | null>(null);
  const root = useRef<HTMLSpanElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const card = useRef<HTMLDivElement>(null);
  const timer = useRef(0);
  const refocus = useRef(0);
  // How the card was opened: by a press (it is pinned and may be entered with Tab), or by the focus or pointing (it is
  // only read).
  const pressed = useRef(false);
  // A Key's place, chosen as it opens: beside its drawing, or in the flow under the signature line.
  const [flowing, setFlowing] = useState(false);
  /** Whether a Key opened now would flow (no room beside its drawing). */
  const wouldFlow = () => {
    const drawing = beside?.drawing();
    return Boolean(drawing && !besideOf(drawing.getBoundingClientRect(), document.documentElement.clientWidth));
  };
  const triggerId = `${id}-trigger`;
  const cardId = `${id}-card`;
  // Opened: drawn over the page, in the dialog that holds the trigger where one does (a modal's page is inert).
  const setOpen = useCallback(
    (value: boolean) => {
      if (value) {
        const flow = wouldFlow() ? (beside?.flow() ?? null) : null;
        setFlowing(flow !== null);
        setHost(flow ?? document.getElementById(triggerId)?.closest("dialog") ?? document.body);
        for (const end of [...leaving]) end();
      }
      setOpenState(value);
      onOpenChange?.(value);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `beside` gives functions read at the moment of opening
    [onOpenChange, triggerId],
  );
  const later = (value: boolean, ms: number) => {
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      if (value && !open) pressed.current = false;
      setOpen(value);
    }, ms);
  };
  /** Close; a card that holds the focus gives it back to its trigger first (that focus opens no card). */
  const close = useCallback(() => {
    if (document.getElementById(cardId)?.contains(document.activeElement)) giveBack(triggerId);
    setOpen(false);
  }, [setOpen, cardId, triggerId]);
  // A card closed by any way leaves no timer to open it again.
  useEffect(() => {
    if (!open) window.clearTimeout(timer.current);
  }, [open]);
  useEffect(
    () => () => {
      window.clearTimeout(timer.current);
      window.clearTimeout(refocus.current);
    },
    [],
  );
  const inside = (target: EventTarget | null) =>
    target instanceof Node && ((root.current?.contains(target) ?? false) || (card.current?.contains(target) ?? false));
  useEffect(() => {
    if (!open) return;
    const escape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      // The card closes, not the dialog that may hold it.
      event.preventDefault();
      close();
    };
    const outside = (event: PointerEvent) => {
      // A Key in the flow stays: folding it under the press would move what the press aimed at.
      if (inside(event.target) || flowing) return;
      const held = Boolean(card.current?.contains(document.activeElement));
      setOpen(false);
      // A press on what takes no focus would leave it on the page's body: it goes back to the trigger.
      if (held)
        refocus.current = window.setTimeout(() => {
          if (document.activeElement === document.body || document.activeElement === null) giveBack(triggerId);
        }, 0);
    };
    document.addEventListener("keydown", escape);
    document.addEventListener("pointerdown", outside);
    return () => {
      document.removeEventListener("keydown", escape);
      document.removeEventListener("pointerdown", outside);
    };
  });
  // The card's place: measured before it is painted, and again while it is shown when the window scrolls or changes
  // size, or the card's own content does.
  useLayoutEffect(() => {
    if (!shown) return;
    const element = card.current;
    const anchor = button.current;
    if (!element || !anchor) return;
    /** A card that scrolls inside is a tab stop of its own; one that fits is not. */
    const stop = () => {
      if (element.scrollHeight > element.clientHeight + 1) element.tabIndex = 0;
      else element.removeAttribute("tabindex");
    };
    if (flowing) {
      stop();
      return;
    }
    const place = () => {
      Object.assign(element.style, {
        left: "0px",
        top: "0px",
        right: "auto",
        bottom: "auto",
        maxHeight: "",
        width: "",
        minWidth: "",
      });
      // A card wider than the window's room (a family's own width) takes the room, 16 px inside each edge.
      const room = document.documentElement.clientWidth - 2 * EDGE;
      if (element.offsetWidth > room) Object.assign(element.style, { width: `${room}px`, minWidth: "0px" });
      const drawing = beside?.drawing();
      const by = drawing ? besideOf(drawing.getBoundingClientRect(), document.documentElement.clientWidth) : null;
      if (drawing && by) {
        // Beside its drawing: level with the drawing's top (below the masthead), as tall as the window allows.
        const box = drawing.getBoundingClientRect();
        const least = roomOf(anchor).top ?? EDGE;
        const top = Math.max(least, Math.min(box.top, window.innerHeight - EDGE - element.offsetHeight));
        Object.assign(element.style, {
          left: `${by.left}px`,
          top: `${top}px`,
          width: `${by.width}px`,
          maxWidth: `${by.width}px`,
          maxHeight: `${window.innerHeight - top - EDGE}px`,
        });
        element.classList.remove("hovercard__card--above");
        stop();
        return;
      }
      const at = placeCard(
        anchor.getBoundingClientRect(),
        { width: element.offsetWidth, height: element.offsetHeight },
        roomOf(anchor),
      );
      element.style.left = `${at.left}px`;
      element.style.top = `${at.top}px`;
      if (at.maxHeight !== null) element.style.maxHeight = `${at.maxHeight}px`;
      element.classList.toggle("hovercard__card--above", at.above);
      stop();
    };
    place();
    let frame = 0;
    const again = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(place);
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
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `beside` gives functions read at each placing
  }, [shown, host, flowing]);
  /** Whether the card in hand is pinned (opened by a press): pointing away and a focus that goes nowhere keep it. */
  const pinned = () => open && pressed.current;
  /** A card's opening by pointing or focus: none for a Key that would flow (pointing must not move the page). */
  const mayHover = () => !(beside && !open && wouldFlow());
  const pointing = hover
    ? {
        onPointerEnter: (event: ReactPointerEvent) => {
          if (event.pointerType === "mouse" && mayHover()) later(true, open ? 0 : OPEN_MS);
        },
        onPointerLeave: (event: ReactPointerEvent) => {
          if (event.pointerType === "mouse" && !pinned()) later(false, CLOSE_MS);
        },
      }
    : {};
  // A hover card opens on the keyboard's focus (not on a click's, not on the focus a close gives back), and closes
  // when the focus leaves both the trigger and the card.
  const focusing = hover
    ? {
        onFocus: (event: ReactFocusEvent<HTMLButtonElement>) => {
          if (!event.target.hasAttribute("data-given-back") && event.target.matches(":focus-visible") && mayHover())
            later(true, 0);
        },
        onBlur: (event: ReactFocusEvent<HTMLButtonElement>) => {
          if (!inside(event.relatedTarget) && !(pinned() && event.relatedTarget === null)) later(false, CLOSE_MS);
        },
      }
    : {};
  const onTriggerKey = (event: ReactKeyboardEvent<HTMLButtonElement>) => {
    if (event.key !== "Tab" || event.shiftKey || !open || onPress || !pressed.current) return;
    const first = stopsOf(card.current)[0];
    if (!first) return;
    event.preventDefault();
    first.focus();
  };
  const onCardKey = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.key !== "Tab" || !card.current) return;
    const all = stopsOf(card.current);
    if (event.shiftKey && document.activeElement === all[0]) {
      event.preventDefault();
      giveBack(triggerId);
      setOpen(false);
    } else if (!event.shiftKey && document.activeElement === all[all.length - 1]) {
      // The Tab goes on from the trigger: to what follows it on the page.
      giveBack(triggerId);
      setOpen(false);
    }
  };
  const cardElement = shown ? (
    <div className={`hovercard__layer ${className}`}>
      <div
        ref={card}
        id={cardId}
        role={onPress ? undefined : "region"}
        aria-label={onPress ? undefined : label}
        aria-hidden={onPress ? true : undefined}
        className={`hovercard__card${flowing ? " hovercard__card--flow" : ""}${closing ? " hovercard__card--closing" : ""}`}
        onKeyDown={onCardKey}
        onBlur={(event) => {
          if (hover && !inside(event.relatedTarget) && !(pinned() && event.relatedTarget === null))
            later(false, CLOSE_MS);
        }}
        {...pointing}
      >
        {typeof children === "function" ? children(close) : children}
      </div>
    </div>
  ) : null;
  return (
    <span className={`hovercard ${className}`} ref={root} {...pointing}>
      <button
        ref={button}
        id={triggerId}
        type="button"
        className={`hovercard__trigger ${triggerClassName}`}
        aria-expanded={onPress ? undefined : open}
        aria-controls={open && !onPress ? cardId : undefined}
        aria-label={label}
        aria-describedby={describedBy}
        onClick={(event) => {
          window.clearTimeout(timer.current);
          if (onPress) {
            setOpen(false);
            onPress();
          } else if (open && !pressed.current) {
            // A press on the trigger of a card the focus or the pointer opened pins it; from the keyboard, the card
            // is entered.
            pressed.current = true;
            if (event.detail === 0) stopsOf(card.current)[0]?.focus();
          } else {
            pressed.current = !open;
            setOpen(!open);
            // A card pinned by a press that scrolls inside takes the focus, so its end can be read by keyboard.
            if (!open)
              refocus.current = window.setTimeout(() => {
                if (card.current?.tabIndex === 0) card.current.focus({ preventScroll: true });
              }, 0);
          }
        }}
        onKeyDown={onTriggerKey}
        {...focusing}
      >
        {trigger}
      </button>
      {cardElement && host ? createPortal(cardElement, host) : null}
    </span>
  );
}

/** A field's explanation (DIRECTION.md, rule 5): an (i) beside its label (`InfoMark`), its card holding the hint; the
 *  hint is also the field's description (`descriptionId`, a copy that is never shown), so a screen reader reads it with
 *  the field. The mark is named after the field it explains ("Hint: CPU", `label`), so that a list of controls says
 *  which hint each is, and the field itself is still found by its label alone. */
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
      <HoverCard
        trigger={<InfoMark />}
        label={`Hint: ${label}`}
        describedBy={descriptionId}
        className="hint"
        triggerClassName="hint__trigger"
      >
        {children}
      </HoverCard>
      <span id={descriptionId} hidden>
        {children}
      </span>
    </>
  );
}
