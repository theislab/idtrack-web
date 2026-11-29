// A menu (web/DESIGN.md, "What a visitor can do"): a few choices or actions behind one button. Its trigger is a box
// that ends in ▾; a press opens the list under it (above where there is no room), and a press on a choice, a second
// press of the trigger, Escape or a press outside closes it. It never opens on pointing. One surface over the page at
// a time: a menu opened closes the one before.
//
// It is drawn over the page (in the body, or in the dialog that holds its trigger), never clipped by a frame that
// scrolls or folds, by the one rule of every surface (placeCard.ts): below its trigger where it fits, else above, else
// on the side with more room with its own scroll; 16 px inside every edge of the window, 8 px below the masthead.
// A press from the keyboard (Enter or Space) moves the focus to its first control; Tab from its last control goes on to
// what follows the trigger; a menu that closes while it holds the focus gives it back to its trigger.
import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { PAGE_TURN } from "../../lib/router";
import { EDGE, placeCard, roomOf } from "./placeCard";
import { useExit } from "./useExit";

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select, textarea, [tabindex]:not([tabindex="-1"])';

/** The menu open now (one surface over the page at a time): its way to close. */
let openNow: (() => void) | null = null;

/** Give the focus back to a menu's trigger. */
function giveBack(triggerId: string): void {
  document.getElementById(triggerId)?.focus({ preventScroll: true });
}

export function Menu({
  trigger,
  label,
  children,
  className = "",
  triggerClassName = "",
  onOpenChange,
  describedBy,
}: {
  /** What the trigger says (a word or two; the ▾ is drawn after it). */
  trigger: ReactNode;
  /** The trigger's accessible name, where its words alone do not say what the menu holds. */
  label?: string;
  /** The list (given the way to close the menu, for a choice that closes it). */
  children: ReactNode | ((close: () => void) => ReactNode);
  /** The menu's family: on the trigger's wrapper and on the list's layer, so a rule `.family .hovercard__card` holds. */
  className?: string;
  triggerClassName?: string;
  onOpenChange?: (open: boolean) => void;
  /** The id of a text that describes the trigger. */
  describedBy?: string;
}) {
  const id = useId();
  const triggerId = `${id}-trigger`;
  const cardId = `${id}-menu`;
  const [open, setOpenState] = useState(false);
  const { shown, closing } = useExit(open);
  const [host, setHost] = useState<Element | null>(null);
  const root = useRef<HTMLSpanElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const card = useRef<HTMLDivElement>(null);
  const refocus = useRef(0);
  useEffect(
    () => () => {
      window.clearTimeout(refocus.current);
    },
    [],
  );
  const setOpen = useCallback(
    (value: boolean) => {
      if (value) {
        if (openNow) openNow();
        setHost(document.getElementById(triggerId)?.closest("dialog") ?? document.body);
      }
      setOpenState(value);
      onOpenChange?.(value);
    },
    [onOpenChange, triggerId],
  );
  /** Close; a menu that holds the focus gives it back to its trigger first. */
  const close = useCallback(() => {
    if (document.getElementById(cardId)?.contains(document.activeElement)) giveBack(triggerId);
    setOpen(false);
  }, [setOpen, cardId, triggerId]);
  useEffect(() => {
    if (!open) return;
    openNow = () => {
      setOpen(false);
    };
    // A page that turns closes the list before the old page is pictured (lib/router.ts).
    const turn = () => {
      setOpen(false);
    };
    window.addEventListener(PAGE_TURN, turn);
    return () => {
      openNow = null;
      window.removeEventListener(PAGE_TURN, turn);
    };
  }, [open, setOpen]);
  const inside = (target: EventTarget | null) =>
    target instanceof Node && ((root.current?.contains(target) ?? false) || (card.current?.contains(target) ?? false));
  useEffect(() => {
    if (!open) return;
    const escape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      // The menu closes, not the dialog that may hold it.
      event.preventDefault();
      close();
    };
    const outside = (event: PointerEvent) => {
      if (inside(event.target)) return;
      const held = Boolean(card.current?.contains(document.activeElement));
      setOpen(false);
      if (held) {
        window.clearTimeout(refocus.current);
        refocus.current = window.setTimeout(() => {
          if (document.activeElement === document.body || document.activeElement === null) giveBack(triggerId);
        }, 0);
      }
    };
    document.addEventListener("keydown", escape);
    document.addEventListener("pointerdown", outside);
    return () => {
      document.removeEventListener("keydown", escape);
      document.removeEventListener("pointerdown", outside);
    };
  });
  // The list's place: measured before it is painted, and again when the window scrolls or changes size.
  useLayoutEffect(() => {
    if (!shown) return;
    const element = card.current;
    const anchor = button.current;
    if (!element || !anchor) return;
    const place = () => {
      Object.assign(element.style, { left: "0px", top: "0px", maxHeight: "", width: "", minWidth: "" });
      const room = document.documentElement.clientWidth - 2 * EDGE;
      if (element.offsetWidth > room) Object.assign(element.style, { width: `${room}px`, minWidth: "0px" });
      const at = placeCard(
        anchor.getBoundingClientRect(),
        { width: element.offsetWidth, height: element.offsetHeight },
        roomOf(anchor),
      );
      element.style.left = `${at.left}px`;
      element.style.top = `${at.top}px`;
      if (at.maxHeight !== null) element.style.maxHeight = `${at.maxHeight}px`;
      element.classList.toggle("hovercard__card--above", at.above);
    };
    place();
    let frame = 0;
    const again = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(place);
    };
    window.addEventListener("scroll", again, { capture: true, passive: true });
    window.addEventListener("resize", again);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", again, { capture: true });
      window.removeEventListener("resize", again);
    };
  }, [shown, host]);
  const onCardKey = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.key !== "Tab" || !card.current) return;
    const all = [...card.current.querySelectorAll<HTMLElement>(FOCUSABLE)];
    const leaving = event.shiftKey ? document.activeElement === all[0] : document.activeElement === all[all.length - 1];
    if (!leaving) return;
    if (event.shiftKey) event.preventDefault();
    giveBack(triggerId);
    setOpen(false);
  };
  const list = shown ? (
    <div className={`hovercard__layer menu__layer ${className}`}>
      {/* eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions -- Tab from the list's last control goes on to what follows its trigger */}
      <div
        ref={card}
        id={cardId}
        role="region"
        aria-label={label}
        className={`hovercard__card menu__card${closing ? " hovercard__card--closing" : ""}`}
        onKeyDown={onCardKey}
      >
        {typeof children === "function" ? children(close) : children}
      </div>
    </div>
  ) : null;
  return (
    <span className={`hovercard menu ${className}`} ref={root}>
      <button
        ref={button}
        id={triggerId}
        type="button"
        className={`hovercard__trigger menu__trigger ${triggerClassName}`}
        aria-expanded={open}
        aria-haspopup="true"
        aria-controls={open ? cardId : undefined}
        aria-label={label}
        aria-describedby={describedBy}
        onClick={(event) => {
          const opening = !open;
          setOpen(opening);
          // From the keyboard the list is entered at once.
          if (opening && event.detail === 0) {
            window.clearTimeout(refocus.current);
            refocus.current = window.setTimeout(() => card.current?.querySelector<HTMLElement>(FOCUSABLE)?.focus(), 0);
          }
        }}
      >
        {trigger}
        <span className="menu__caret" aria-hidden="true">
          ▾
        </span>
      </button>
      {list && host ? createPortal(list, host) : null}
    </span>
  );
}
