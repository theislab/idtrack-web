// The life of a name of a list as the marks of its lane (DESIGN.md, "The list"), for its row, for the Key and for the
// picture: green over the releases that have it, a tick where it came and where it ended, hollow where it was another
// gene's, and in blue the way on to the release asked, where its gene is found without it.
import type { LifeMark } from "../../lib/life/marks";
import type { Stretches } from "../../lib/list/bearers";
import type { Since } from "../../lib/list/plate";
import type { ReleaseScale } from "../figure/releases";
import { LANE } from "./measures";

/** `y`: the middle of the lane. */
export function laneMarks(
  { own: found, others }: Pick<Stretches, "own" | "others">,
  { x, step, first, last }: ReleaseScale,
  y: number,
  height = LANE,
): LifeMark[] {
  const top = y - height / 2;
  const entry = ["found"] as const;
  const [came, ended] = [found[0]?.[0] ?? first, found.at(-1)?.[1] ?? last];
  const ticks = [
    ...(came > first ? [x(came) - step / 2] : []),
    ...(found.length && ended < last ? [x(ended) + step / 2] : []),
  ];
  return [
    ...others.map(([a, b]): LifeMark => {
      // Its stroke stays inside its releases, beside the green of the next.
      const left = x(a) - step / 2 + 0.5;
      const width = x(b) + step / 2 - 0.5 - left;
      return { type: "rect", role: "lane-other", x: left, y: top + 0.5, width, height: height - 1, entry: ["other"] };
    }),
    ...found.map(([a, b]): LifeMark => {
      const left = x(a) - step / 2;
      return { type: "rect", role: "lane", x: left, y: top, width: x(b) + step / 2 - left, height, entry };
    }),
    ...ticks.map((at): LifeMark => ({
      type: "line",
      role: "asked-post",
      x1: at,
      x2: at,
      y1: top,
      y2: top + height,
      entry,
    })),
  ];
}

/** From the name's end through the whole column of the release asked. */
export function wayMark({ from, to }: Since, { x, step }: ReleaseScale, y: number): LifeMark {
  const end = x(to) + (to < from ? -step / 2 : step / 2);
  return { type: "line", role: "path", x1: x(from), x2: end, y1: y, y2: y, entry: ["since"] };
}
