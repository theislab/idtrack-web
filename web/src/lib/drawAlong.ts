// A figure without a path drawn along time once (DESIGN.md, "How the page behaves"): the figure is uncovered from the
// left, the way time runs on its axis, once per key in a page session. The gutter before the axis is no time, so its
// words stand from the first frame. A
// Web Animation of the element's clip, which moves no mark: every mark stands at its true place from the first frame
// and is only uncovered. Under reduced motion, in forced colours and without the Web Animations API the figure stands
// whole at once; a figure seen again in the page session stands whole.
import { useLayoutEffect, type RefObject } from "react";
import { gutterOf } from "../components/figure/gutter";
import { forcedColors, reducedMotion } from "./motion";

/** The keys drawn in this page session. */
const drawn = new Set<string>();

/** Draw the element, as wide as its plate, along time over `ms` the first time `key` is shown (null: never; it stands
 *  whole). */
export function useDrawAlong(ref: RefObject<Element | null>, key: string | null, ms: number): void {
  useLayoutEffect(() => {
    const element = ref.current;
    if (!element || key === null || drawn.has(key)) return;
    drawn.add(key);
    if (reducedMotion() || forcedColors() || typeof element.animate !== "function") return;
    const gutter = gutterOf(element.clientWidth);
    const from = `inset(0 calc(100% - ${String(gutter)}px) 0 0)`;
    const animation = element.animate([{ clipPath: from }, { clipPath: "inset(0 0 0 0)" }], {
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
