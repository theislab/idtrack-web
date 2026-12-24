// A surface that a press opens over the page (web/DESIGN.md, "What a press does"): the one mechanism of the (i)'s panel
// (InfoPanel.tsx), a menu's list (Menu.tsx) and a choice's list (Picker.tsx). It stands under what opened it, above
// where there is no room, 16 px inside every edge of the window; on a phone it is a sheet from the bottom over a scrim.
//
// It is the browser's own: an `auto` popover (the top layer, so nothing clips it; Escape, a press outside and the
// opening of another surface close it), and on a phone, or in a browser without popovers, the same `<dialog>` opened as
// a modal. It opens on a press only, never on pointing or focus. Its element follows its button in the document, so Tab
// goes from the button into it and on to what follows the button; leaving it by Tab closes it. What closes it by a
// press of its own (Escape, a choice, the ×) gives the focus back to the button; a press outside leaves the focus where
// it was pressed.
import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type FocusEvent as ReactFocusEvent,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  type ReactNode,
  type RefObject,
} from "react";
import { PHONE, windowIs } from "../../lib/media";
import { pressing } from "../../lib/pointer";
import { PAGE_TURN } from "../../lib/router";
import { EDGE, placeCard, roomOf } from "./placeCard";
import { useExit } from "./useExit";

/** What the button of a surface carries: spread it on a `<button>`. */
export interface SurfaceButtonProps {
  ref: RefObject<HTMLButtonElement | null>;
  id: string;
  "aria-expanded": boolean;
  "aria-controls": string | undefined;
  popoverTarget: string;
  onClick: (event: ReactMouseEvent<HTMLButtonElement>) => void;
  onBlur: (event: ReactFocusEvent<HTMLButtonElement>) => void;
}

/** A surface as its content sees it. */
export interface SurfaceView {
  /** Close it; the focus goes back to its button. */
  close: () => void;
  /** It is a sheet (a phone). */
  sheet: boolean;
}

/** Whether a surface opens as a sheet: on a phone where it is one there (`sheets`), and in a browser without popovers
 *  (the modal dialog is older). */
function opensAsSheet(sheets: boolean): boolean {
  return (sheets && windowIs(PHONE)) || !("showPopover" in HTMLElement.prototype);
}

function boxOf(elements: readonly Element[]) {
  const boxes = elements.map((e) => e.getBoundingClientRect());
  return {
    left: Math.min(...boxes.map((b) => b.left)),
    right: Math.max(...boxes.map((b) => b.right)),
    top: Math.min(...boxes.map((b) => b.top)),
    bottom: Math.max(...boxes.map((b) => b.bottom)),
  };
}

export function Surface({
  button,
  children,
  className = "",
  rootClassName = "",
  sheets = true,
  title,
  label,
  labelledBy,
  describedBy,
  anchor,
  focus,
  holds,
  onOpenChange,
  onKeyDown,
}: {
  /** The button that opens it (its props spread on a `<button>`). */
  button: (props: SurfaceButtonProps) => ReactNode;
  children: (view: SurfaceView) => ReactNode;
  className?: string;
  /** The class of what holds the button and the surface, where a page places it. */
  rootClassName?: string;
  /** Whether it is a sheet on a phone (a short card that hangs from its button is not). */
  sheets?: boolean;
  /** What a sheet writes at its head, beside its ×; a surface whose content has a head of its own gives none. */
  title?: ReactNode;
  /** The surface's name for a screen reader, or the id of the words that name it. */
  label?: string;
  labelledBy?: string | undefined;
  describedBy?: string | undefined;
  /** What it stands under and never covers, with its button (a field and its label); the button alone by default. */
  anchor?: () => readonly (Element | null | undefined)[];
  /** The element the focus goes to when it opens (`keys`: opened from the keyboard), or null to leave the focus where it
   *  is. By default the surface itself, which a screen reader then reads. */
  focus?: (surface: HTMLElement, opened: { keys: boolean; sheet: boolean }) => HTMLElement | null;
  /** What it holds, where that comes after it opened (a text still on its way): its side is chosen anew when this
   *  changes, by the size it then has. */
  holds?: string;
  onOpenChange?: ((open: boolean) => void) | undefined;
  onKeyDown?: ((event: ReactKeyboardEvent<HTMLDialogElement>, view: SurfaceView) => void) | undefined;
}) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [sheet, setSheet] = useState(false);
  const { shown, closing, finish } = useExit(open);
  const root = useRef<HTMLSpanElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const surface = useRef<HTMLDialogElement>(null);
  const keys = useRef(false);
  const latest = useRef({ anchor, focus, onOpenChange });
  useLayoutEffect(() => {
    latest.current = { anchor, focus, onOpenChange };
  });

  const now = useRef(false);
  const change = useCallback((value: boolean) => {
    if (now.current === value) return;
    now.current = value;
    setOpen(value);
    latest.current.onOpenChange?.(value);
  }, []);
  const show = useCallback(
    (fromKeys: boolean) => {
      keys.current = fromKeys;
      setSheet(opensAsSheet(sheets));
      change(true);
    },
    [change, sheets],
  );
  const close = useCallback(() => {
    trigger.current?.focus({ preventScroll: true });
    change(false);
  }, [change]);

  /** Its place under its anchor (the window's coordinates); a sheet's is the style sheet's. */
  const place = useCallback((keep: boolean) => {
    const element = surface.current;
    const from = trigger.current;
    if (!element || !from || element.hasAttribute("data-sheet")) return;
    const side = keep ? (element.dataset["side"] as "above" | "below" | undefined) : undefined;
    Object.assign(element.style, { left: "0px", top: "0px", maxHeight: "", width: "", minWidth: "" });
    const room = document.documentElement.clientWidth - 2 * EDGE;
    if (element.offsetWidth > room) Object.assign(element.style, { width: `${room}px`, minWidth: "0px" });
    const under = [from, ...(latest.current.anchor?.() ?? [])].filter((e) => e instanceof Element);
    const named = under.length > 1 ? under.slice(1) : under;
    const all = boxOf(under);
    const at = placeCard(
      // Its left edge is the anchor's; the button may stand beside it.
      { ...all, left: boxOf(named).left },
      { width: element.offsetWidth, height: element.offsetHeight },
      roomOf(from),
      side,
    );
    element.dataset["side"] = at.above ? "above" : "below";
    element.style.left = `${at.left}px`;
    element.style.top = `${at.top}px`;
    if (at.maxHeight !== null) element.style.maxHeight = `${at.maxHeight}px`;
  }, []);

  // Open: shown, placed before it is painted, and given the focus. Closed: hidden (its way out is the style sheet's).
  const stands = useRef<"sheet" | "popover" | null>(null);
  useLayoutEffect(() => {
    const element = surface.current;
    if (!open) {
      // Where it leaves without a fade (reduced motion) its element is gone already.
      if (stands.current === "sheet") element?.close();
      if (stands.current === "popover") element?.hidePopover();
      stands.current = null;
      return;
    }
    if (!element) return;
    if (stands.current === null) {
      if (sheet) element.showModal();
      else element.showPopover();
      stands.current = sheet ? "sheet" : "popover";
    }
    place(false);
    const to = latest.current.focus ? latest.current.focus(element, { keys: keys.current, sheet }) : element;
    to?.focus({ preventScroll: true });
  }, [open, sheet, place]);

  // What it waited for has come: the side that was right for a line may have no room for the text.
  useLayoutEffect(() => {
    if (stands.current === "popover") place(false);
  }, [holds, place]);

  // It follows its anchor while the page scrolls, and its own content as it grows, on the side it stands on; a window of
  // another size has other room, so there the side is chosen anew. One that turns from a phone's width to a wide one, or
  // back, closes it.
  useEffect(() => {
    if (!open || sheet) return;
    let frame = 0;
    // The window alone turns: what the page scrolls or the surface holds is no sign of it.
    let turned = false;
    const again = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        if (turned && opensAsSheet(sheets)) change(false);
        else place(!turned);
        turned = false;
      });
    };
    const resized = () => {
      turned = true;
      again();
    };
    const scrolled = (event: Event) => {
      if (!(event.target instanceof Node && surface.current?.contains(event.target))) again();
    };
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(again);
    if (surface.current?.firstElementChild) observer?.observe(surface.current.firstElementChild);
    window.addEventListener("scroll", scrolled, { capture: true, passive: true });
    window.addEventListener("resize", resized);
    return () => {
      cancelAnimationFrame(frame);
      observer?.disconnect();
      window.removeEventListener("scroll", scrolled, { capture: true });
      window.removeEventListener("resize", resized);
    };
  }, [open, sheet, sheets, place, change]);

  // A page that turns takes it away before the old page is pictured (lib/router.ts).
  useEffect(() => {
    if (!open) return;
    const turn = () => {
      change(false);
      finish();
    };
    window.addEventListener(PAGE_TURN, turn);
    return () => {
      window.removeEventListener(PAGE_TURN, turn);
    };
  }, [open, change, finish]);

  /** The browser closes it (Escape, a press outside, another surface), and the page follows before it is hidden: the
   *  browser says that it has closed it in a later task, and a press in between would find it open. A focus inside it
   *  goes back to the button. One that is moving elsewhere stands on nothing for a moment, so whether it was lost is
   *  read once the press is over. */
  const closed = () => {
    stands.current = null;
    change(false);
    const back = () => trigger.current?.focus({ preventScroll: true });
    if (surface.current?.contains(document.activeElement)) back();
    window.setTimeout(() => {
      const held = document.activeElement;
      if (!now.current && (held === null || held === document.body)) back();
    });
  };
  /** The focus went elsewhere by Tab: it closes behind it. A press is no such leaving: the browser closes it for a press
   *  outside, and the press of its own button is the page's, whether or not the button takes the focus. */
  const left = (event: ReactFocusEvent) => {
    if (!open || sheet || pressing() || !(event.relatedTarget instanceof Node)) return;
    if (!root.current?.contains(event.relatedTarget)) change(false);
  };
  const view: SurfaceView = { close, sheet };
  return (
    <span className={`surface-root ${rootClassName}`} ref={root}>
      {button({
        ref: trigger,
        id: `${id}-button`,
        "aria-expanded": open,
        "aria-controls": open ? id : undefined,
        // Names the surface to the browser, so that a press of the button is not a press outside it; the press itself
        // is the page's.
        popoverTarget: id,
        onClick: (event) => {
          event.preventDefault();
          if (open) close();
          else show(event.detail === 0);
        },
        onBlur: left,
      })}
      {shown ? (
        // eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions -- a press on the scrim closes the sheet, and the arrow keys move in its list
        <dialog
          ref={surface}
          id={id}
          popover="auto"
          tabIndex={-1}
          className={`surface ${className}${closing ? " surface--closing" : ""}`}
          data-sheet={sheet ? "" : undefined}
          aria-label={label}
          aria-labelledby={labelledBy}
          aria-describedby={describedBy}
          onBlur={left}
          onKeyDown={(event) => onKeyDown?.(event, view)}
          // Its own events alone: React hands a parent those of a surface that stands in it too.
          onBeforeToggle={(event) => {
            if (event.target === event.currentTarget && event.newState === "closed") closed();
          }}
          onCancel={(event) => {
            // Escape on a sheet.
            if (event.target !== event.currentTarget) return;
            event.preventDefault();
            close();
          }}
          onClick={(event) => {
            // The sheet's content fills its box: a press on the dialog itself is a press on the scrim.
            if (sheet && event.target === event.currentTarget) close();
          }}
        >
          <div className="surface__content">
            {sheet && title !== undefined ? (
              <div className="surface__head">
                <span className="surface__title">{title}</span>
                <CloseButton onClick={close} />
              </div>
            ) : null}
            <Content of={children} view={view} />
          </div>
        </dialog>
      ) : null}
    </span>
  );
}

function Content({ of, view }: { of: (view: SurfaceView) => ReactNode; view: SurfaceView }) {
  return of(view);
}

/** The × of a surface: 32 px square (40 px in a sheet), at the right of its head. */
export function CloseButton({ onClick, label = "Close" }: { onClick: () => void; label?: string }) {
  return (
    <button type="button" className="close" onClick={onClick} aria-label={label}>
      <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" focusable="false">
        <path d="M3.5 3.5l9 9M12.5 3.5l-9 9" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      </svg>
    </button>
  );
}
