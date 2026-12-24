// The releases a list fits where it fits more than one, washed over its edge of the plate (DESIGN.md, "Several lists"): from
// the rule's own axis and numbers through the rows under it, but not through what a line opens to, whose releases are
// others.
import { edgesOf, type Banks } from "../../lib/join/bridge";
import type { RuleFrame } from "../figure/ReleaseRule";
import { bandEdges } from "../figure/rule";
import { inkOf } from "../life/inkOf";

export function Edges({
  banks,
  frame: { width, scale },
  height,
}: {
  banks: Banks;
  frame: RuleFrame;
  height: number | string;
}) {
  if (width <= 0) return null;
  return edgesOf(banks).map((edge) => {
    const [from, to] = bandEdges(scale, edge);
    return <rect key={edge.first} x={from} width={to - from} height={height} data-entry="fits" {...inkOf("range")} />;
  });
}
