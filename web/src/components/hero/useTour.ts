// The histories followed one after another on the home's disc: which one stands, which one leaves, and when the next
// comes. They wait while anybody reads or works on the page: while the path or a ring is in hand, while the pointer or
// the focus is on the path's words, while the focus is in a field, a menu or a dialog, while anything stands open over
// the page, in a hidden tab and out of view; and for good once the visitor stops them. Under reduced motion none comes by
// itself: the control brings the next.
import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from "react";
import type { GraphDescription } from "../../api/types";
import { isCheckedGraph } from "../../lib/examples";
import { historyFrom, type History, type Written } from "../../lib/hero/histories";
import { goOn, isStopped, setStopped, TIMES, tourOf, widen } from "../../lib/hero/tour";
import { reducedMotion } from "../figure/canvas";

const FILES = import.meta.glob<{ first: number; histories: Written[] }>("../../generated/histories/*.json", {
  import: "default",
});

export interface TourState {
  /** The history that stands or is drawn, and the one that leaves while it is. */
  now: History | null;
  before: History | null;
  /** How many changes there were: a new number is a new drawing. */
  turn: number;
  /** What the control does, where there is one: stop them, start them, or bring the next. */
  control: "stop" | "start" | "next" | null;
  press: () => void;
  /** Said by the drawing once it stands. */
  stood: () => void;
}

/** Whether the focus stands where somebody writes, chooses or reads a dialog, or on the disc and its words. */
function working(): boolean {
  const at = document.activeElement;
  return (
    at !== null &&
    at.matches("input, textarea, select, [role='combobox'], dialog *, [role='dialog'] *, [role='menu'] *, .rings *") &&
    !at.matches(".rings__play")
  );
}

/** Whether a menu, a panel or a dialog stands open over the page (components/v2/Surface.tsx). */
function covered(): boolean {
  if (document.querySelector("dialog[open]")) return true;
  // A browser that does not know the selector has no popovers.
  return typeof HTMLElement.prototype.showPopover === "function" && document.querySelector(":popover-open") !== null;
}

/** True while `box` is in view, the tab is seen and nobody works on the page. */
function useFree(box: RefObject<HTMLElement | null>): boolean {
  const [free, setFree] = useState(false);
  useEffect(() => {
    let seen = true;
    let frame = 0;
    const look = () => {
      setFree(seen && document.visibilityState === "visible" && !working() && !covered());
    };
    // The focus that leaves one element has not come to the next yet.
    const later = () => {
      window.clearTimeout(frame);
      frame = window.setTimeout(look, 0);
    };
    const view =
      typeof IntersectionObserver === "function"
        ? new IntersectionObserver(
            ([entry]) => {
              seen = entry?.isIntersecting ?? true;
              look();
            },
            { threshold: 0.3 },
          )
        : null;
    if (box.current) view?.observe(box.current);
    look();
    document.addEventListener("focusin", later);
    document.addEventListener("focusout", later);
    document.addEventListener("visibilitychange", look);
    // It does not rise through the document, but it passes down it.
    document.addEventListener("toggle", later, true);
    return () => {
      window.clearTimeout(frame);
      view?.disconnect();
      document.removeEventListener("focusin", later);
      document.removeEventListener("focusout", later);
      document.removeEventListener("visibilitychange", look);
      document.removeEventListener("toggle", later, true);
    };
  }, [box]);
  return free;
}

/** Whether the visitor asks for reduced motion, as it is now. */
function useReduced(): boolean {
  const [reduced, setReduced] = useState(reducedMotion);
  useEffect(() => {
    if (typeof window.matchMedia !== "function") return;
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    const change = () => {
      setReduced(media.matches);
    };
    media.addEventListener("change", change);
    return () => {
      media.removeEventListener("change", change);
    };
  }, []);
  return reduced;
}

/** The tour of a graph's histories, begun with `first` (null: the picture is drawn without a path).
 *  `held`: the path or a ring is in hand, or the pointer is on the path's words. `fits`: whether the disc has room for
 *  one. */
export function useTour(
  description: GraphDescription,
  first: History | null,
  box: RefObject<HTMLElement | null>,
  held: boolean,
  fits: (history: History) => boolean,
): TourState {
  const { organism } = description;
  const checked = isCheckedGraph(description);
  const tour = useMemo(() => (first ? tourOf(organism, first) : null), [organism, first]);
  const [shown, setShown] = useState<{ now: History; before: History | null; turn: number } | null>(null);
  const [standing, setStanding] = useState(false);
  const [ready, setReady] = useState(false);
  const [paused, setPaused] = useState(isStopped);
  const reduced = useReduced();
  const free = useFree(box);
  const turn = shown?.turn ?? 0;
  const now = shown?.now ?? tour?.now ?? null;

  // The other histories are asked for once the first stands: they compete with nothing the page is waited for.
  useEffect(() => {
    if (!standing || !tour || ready) return;
    const load = checked ? FILES[`../../generated/histories/${organism}.json`] : undefined;
    let gone = false;
    const give = () => {
      if (!gone) setReady(true);
    };
    if (tour.others) give();
    else
      load?.().then(
        (file) => {
          widen(tour, file.histories.map(historyFrom), file.first);
          give();
        },
        // Without the file the one history stands, as it does on a graph that has no other.
        () => undefined,
      );
    return () => {
      gone = true;
    };
  }, [standing, ready, checked, organism, tour]);

  /** When the last change began (ms). */
  const begun = useRef(0);
  const next = useCallback(() => {
    if (!tour) return;
    const before = tour.now;
    const history = goOn(tour, fits, Math.random);
    if (!history) return;
    begun.current = performance.now();
    setStanding(false);
    setShown((last) => ({ now: history, before, turn: (last?.turn ?? 0) + 1 }));
  }, [tour, fits]);

  const goes = ready && standing && !paused && !reduced && !held && free;
  useEffect(() => {
    if (!goes) return;
    const left = 1000 * TIMES.beat - (performance.now() - begun.current);
    // One that stood its time and more was held: it is not taken away as the hand leaves it.
    const waits = !turn ? 1000 * TIMES.beat : left > 0 ? left : 1000 * TIMES.letGo;
    const timer = window.setTimeout(next, waits);
    return () => {
      window.clearTimeout(timer);
    };
  }, [goes, next, turn]);

  const press = useCallback(() => {
    if (reduced) {
      next();
      return;
    }
    setStopped(!paused);
    setPaused(!paused);
  }, [reduced, paused, next]);
  const stood = useCallback(() => {
    setStanding(true);
    setShown((last) => (last?.before ? { ...last, before: null } : last));
  }, []);
  return {
    now,
    before: shown?.before ?? null,
    turn,
    control: !ready ? null : reduced ? "next" : paused ? "start" : "stop",
    press,
    stood,
  };
}
