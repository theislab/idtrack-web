// A menu (web/DESIGN.md, "What a press does"): a few choices or actions behind one button, a box that ends in ▾. A press
// opens the list under it (Surface.tsx; a sheet on a phone); a press on a choice, a second press of the button, Escape or
// a press outside closes it. The list is one of buttons and links, and is announced as what it is: ↑ and ↓ move between
// them, Home and End go to the ends, Tab goes on through them and out. ↓ on the button opens it at its first choice, and
// so does a press from the keyboard.
import type { KeyboardEvent, ReactNode } from "react";
import { Surface } from "./Surface";

/** The choices of a list, in their order (one that waits, `aria-disabled`, takes the focus too and says so). */
const CHOICES = "a[href], button:not([disabled], .close)";

function choicesOf(surface: Element): HTMLElement[] {
  return [...surface.querySelectorAll<HTMLElement>(CHOICES)];
}

/** The choice an arrow key, Home or End leads to; null for any other key. */
function nextChoice(surface: Element, key: string): HTMLElement | null {
  const all = choicesOf(surface);
  const at = all.indexOf(document.activeElement as HTMLElement);
  const to =
    key === "ArrowDown"
      ? (at + 1) % all.length
      : key === "ArrowUp"
        ? (at <= 0 ? all.length : at) - 1
        : key === "Home"
          ? 0
          : key === "End"
            ? all.length - 1
            : -1;
  return all[to] ?? null;
}

/** What the button says (a word or two; the ▾ is drawn after it), and what the list's sheet writes at its head on a
 *  phone: the button's words, or a title where the button is drawn. A short card that hangs from its button is never a
 *  sheet (`sheets`) and needs none. */
type Named =
  | { trigger: string; title?: string; sheets?: true }
  | { trigger: ReactNode; title: string; sheets?: true }
  | { trigger: ReactNode; title?: undefined; sheets: false };

export function Menu({
  trigger,
  label,
  title,
  children,
  className = "",
  rootClassName = "",
  triggerClassName = "",
  sheets = true,
  onOpenChange,
}: Named & {
  /** The button's accessible name, where its words alone do not say what the menu holds. */
  label?: string;
  /** The list (given the way to close the menu, for a choice that closes it). */
  children: ReactNode | ((close: () => void) => ReactNode);
  /** The menu's family: on its surface, so a rule `.family.menu` holds. */
  className?: string;
  /** The class of what holds the button and the list, where a page places it. */
  rootClassName?: string;
  triggerClassName?: string;
  onOpenChange?: (open: boolean) => void;
}) {
  return (
    <Surface
      className={`menu ${className}`}
      rootClassName={rootClassName}
      sheets={sheets}
      title={title ?? trigger}
      label={label ?? (typeof trigger === "string" ? trigger : "Choices")}
      onOpenChange={onOpenChange}
      focus={(surface, { keys }) =>
        keys ? (surface.querySelector<HTMLElement>("[aria-current]") ?? choicesOf(surface)[0] ?? surface) : surface
      }
      onKeyDown={(event: KeyboardEvent<HTMLDialogElement>) => {
        if (event.target instanceof Element && event.target.closest("input, select, textarea")) return;
        const to = nextChoice(event.currentTarget, event.key);
        if (!to) return;
        event.preventDefault();
        to.focus();
      }}
      button={(props) => (
        <button
          type="button"
          {...props}
          className={`menu__trigger ${triggerClassName}`}
          aria-label={label}
          onKeyDown={(event) => {
            if (event.key !== "ArrowDown" || props["aria-expanded"]) return;
            event.preventDefault();
            event.currentTarget.click();
          }}
        >
          {trigger}
          <Caret />
        </button>
      )}
    >
      {({ close }) => (typeof children === "function" ? children(close) : children)}
    </Surface>
  );
}

/** The ▾ of a box that opens a list. */
export function Caret() {
  return (
    <svg className="caret" viewBox="0 0 8 5" aria-hidden="true" focusable="false">
      <path d="M0 0h8L4 5z" />
    </svg>
  );
}
