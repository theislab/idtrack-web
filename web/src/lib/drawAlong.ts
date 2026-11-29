// A figure without a path drawn along time once (DESIGN.md, "How the page behaves"): the figure is uncovered from the
// left, the way time runs on its axis (a list's strip, in the order of the list), once per key in a page session. A
// Web Animation of the element's clip, which moves no mark: every mark stands at its true place from the first frame
// and is only uncovered. Under reduced motion, in forced colours and without the Web Animations API the figure stands
// whole at once; a figure seen again in the page session stands whole.
import { useLayoutEffect, type RefObject } from "react";
import { forcedColors, reducedMotion } from "./motion";

/** The keys drawn in this page session. */
const drawn = new Set<string>();

/** Draw the element along time over `ms` the first time `key` is shown (null: never; it stands whole). */
export function useDrawAlong(ref: RefObject<Element | null>, key: string | null, ms: number): void {
  useLayoutEffect(() => {
    const element = ref.current;
    if (!element || key === null || drawn.has(key)) return;
    drawn.add(key);
    if (reducedMotion() || forcedColors() || typeof element.animate !== "function") return;
    const animation = element.animate([{ clipPath: "inset(0 100% 0 0)" }, { clipPath: "inset(0 0 0 0)" }], {
      duration: ms,
      easing: "cubic-bezier(0.45, 0, 0.25, 1)",
    });
    return () => {
      // Taken away before it ended (a figure drawn anew at once): the next one draws it again.
      if (animation.playState !== "finished") {
        animation.cancel();
        drawn.delete(key);
      }
    };
  }, [ref, key, ms]);
}
