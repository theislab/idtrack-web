// A figure as one tab stop: the arrow keys move along its elements in reading order, Home and End jump; pointing at an
// element shows the same note as focusing it. The note holds the element's exact values (as the api sent them) and
// sits over the figure without moving anything around it. It can be pointed at itself without vanishing, and Escape
// hides it without moving focus (WCAG 1.4.13): it shows again on the next move of the pointer or of focus. A pointer
// chooses only by moving: one at rest that finds itself over an element (the figure drawn under it by the press that asked
// for it, or drawn anew, the window narrowed, the page scrolled) shows no note and takes none away. A finger has no other
// way to point than to touch.
import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { pointerMoved } from "../../lib/pointer";

/** How long a note stays after the pointer leaves its element, so that the pointer can reach the note. */
const LEAVE_MS = 160;

/** The element under the pointer, kept a moment after the pointer leaves it and while the pointer is on its note. */
export function useHover<K>() {
  const [hover, setHover] = useState<K | null>(null);
  const timer = useRef<number | null>(null);
  const clear = () => {
    if (timer.current !== null) window.clearTimeout(timer.current);
    timer.current = null;
  };
  useEffect(() => clear, []);
  const enter = useCallback((key: K) => {
    clear();
    setHover(key);
  }, []);
  const leave = useCallback((key?: K) => {
    clear();
    timer.current = window.setTimeout(() => {
      setHover((h) => (key === undefined || h === key ? null : h));
    }, LEAVE_MS);
  }, []);
  /** Props for the note: the pointer on it keeps it. */
  const note = {
    onPointerEnter: () => {
      clear();
    },
    onPointerLeave: () => {
      leave();
    },
  };
  const drop = useCallback(() => {
    clear();
    setHover(null);
  }, []);
  return { hover, enter, leave, note, drop };
}

/** Takes away the one note that is shown on the page. */
let takeAway: (() => void) | null = null;

/** Escape hides a shown note until the pointer or focus moves again, and so does the note of another figure: a page
 *  shows one at a time. */
export function useDismiss(shown: boolean) {
  const [dismissed, setDismissed] = useState(false);
  useEffect(() => {
    if (!shown || dismissed) return;
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key === "Escape") setDismissed(true);
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
    };
  }, [shown, dismissed]);
  useEffect(() => {
    if (!shown || dismissed) return;
    const mine = () => {
      setDismissed(true);
    };
    takeAway?.();
    takeAway = mine;
    return () => {
      if (takeAway === mine) takeAway = null;
    };
  }, [shown, dismissed]);
  const reset = useCallback(() => {
    setDismissed(false);
  }, []);
  const dismiss = useCallback(() => {
    setDismissed(true);
  }, []);
  return { dismissed, reset, dismiss };
}

export interface Roving {
  /** The element whose note is shown (focused or pointed at), or null. */
  shown: number | null;
  /** The element in focus (for its ring), or null. */
  focused: number | null;
  /** Props for the element at `index`. */
  bind: (index: number) => {
    tabIndex: number;
    onFocus: () => void;
    onBlur: () => void;
    onPointerEnter: (event: PointerEvent) => void;
    onPointerMove: () => void;
    onPointerLeave: (event: PointerEvent) => void;
    onKeyDown: (event: KeyboardEvent) => void;
    "data-index": number;
  };
  /** Props for the note. */
  note: { onPointerEnter: () => void; onPointerLeave: () => void };
  /** Take the note away until the pointer or the focus moves (a press that changed the figure under it). */
  dismiss: () => void;
}

/** Roving focus over elements, as many as `elements` or, where some can come and go, those of its keys: one that was
 *  chosen stays chosen wherever it then stands. `columns` makes the arrows move by rows too (a matrix). */
export function useRoving(
  elements: number | readonly string[],
  container: () => HTMLElement | SVGElement | null,
  columns = 0,
): Roving {
  const count = typeof elements === "number" ? elements : elements.length;
  const keyOf = (index: number) => (typeof elements === "number" ? String(index) : (elements[index] ?? ""));
  const placeOf = (key: string | null): number | null => {
    const index = key === null ? -1 : typeof elements === "number" ? Number(key) : elements.indexOf(key);
    return index < 0 ? null : index;
  };
  const [current, setCurrent] = useState<string | null>(null);
  const [focused, setFocused] = useState<string | null>(null);
  const pointer = useHover<string>();
  // The keyboard chose last: what it chose stays shown until the pointer moves.
  const [keyed, setKeyed] = useState(false);
  useEffect(() => {
    if (!keyed) return;
    const moved = () => {
      if (pointerMoved()) setKeyed(false);
    };
    window.addEventListener("pointermove", moved, { passive: true });
    return () => {
      window.removeEventListener("pointermove", moved);
    };
  }, [keyed]);
  // A press beside every element (and beside the note) takes the note away.
  const { hover, drop } = pointer;
  useEffect(() => {
    if (hover === null) return;
    const pressed = (event: globalThis.PointerEvent) => {
      if (event.target instanceof Element && event.target.closest("[data-index], .fig-note")) return;
      drop();
    };
    document.addEventListener("pointerdown", pressed);
    return () => {
      document.removeEventListener("pointerdown", pressed);
    };
  }, [hover, drop]);
  const visible = (keyed ? null : pointer.hover) ?? focused;
  const dismiss = useDismiss(visible !== null);
  const move = useCallback(
    (index: number) => {
      const next = Math.max(0, Math.min(count - 1, index));
      const element = container()?.querySelector<HTMLElement | SVGElement>(`[data-index="${next}"]`);
      element?.focus();
    },
    [count, container],
  );
  const choose = (index: number) => {
    const key = keyOf(index);
    if (keyed || pointer.hover !== key) dismiss.reset();
    setKeyed(false);
    pointer.enter(key);
  };
  const stop = Math.min(placeOf(current) ?? 0, count - 1);
  const bind = (index: number) => ({
    tabIndex: index === stop ? 0 : -1,
    "data-index": index,
    onFocus: () => {
      setCurrent(keyOf(index));
      setFocused(keyOf(index));
      dismiss.reset();
    },
    onBlur: () => {
      setFocused((f) => (f === keyOf(index) ? null : f));
    },
    onPointerEnter: (event: PointerEvent) => {
      if (event.pointerType === "touch" || event.pointerType === "pen") choose(index);
    },
    onPointerMove: () => {
      if (pointerMoved()) choose(index);
    },
    // A finger lifted is no pointer gone: what it tapped keeps its note until the next tap.
    onPointerLeave: (event: PointerEvent) => {
      if (event.pointerType !== "touch") pointer.leave(keyOf(index));
    },
    onKeyDown: (event: KeyboardEvent) => {
      const row = columns > 0 ? columns : 1;
      const keys: Record<string, () => void> = {
        ArrowRight: () => {
          move(index + 1);
        },
        ArrowLeft: () => {
          move(index - 1);
        },
        ArrowDown: () => {
          move(index + row);
        },
        ArrowUp: () => {
          move(index - row);
        },
        Home: () => {
          move(0);
        },
        End: () => {
          move(count - 1);
        },
      };
      const action = keys[event.key];
      if (action) {
        event.preventDefault();
        pointer.drop();
        setKeyed(true);
        action();
      }
    },
  });
  return {
    shown: dismiss.dismissed ? null : placeOf(visible),
    focused: placeOf(focused),
    bind,
    note: pointer.note,
    dismiss: dismiss.dismiss,
  };
}
