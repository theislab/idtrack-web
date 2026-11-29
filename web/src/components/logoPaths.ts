// IDTrack's mark, drawn as SVG paths (the source: idtrack/docs/_logo/logo.svg): a graph of identifiers, edges from
// centre to centre, five sizes of node (radii 40, 52, 68, 84 and 100). Beside it the site sets the name, IDTrack, in its own type.
export const MARK_WIDTH = 758;
export const MARK_HEIGHT = 571;
export const MARK_EDGES =
  "M151 136L250 278M40 274L250 278M250 278L196 471M250 278L463 343M463 343L440 73M463 343L706 288M706 288L631 84M463 343L581 531";
export const MARK_STROKE = 17;
export const MARK_NODES: readonly (readonly [number, number, number])[] = [
  [151, 136, 40],
  [40, 274, 40],
  [250, 278, 68],
  [196, 471, 40],
  [463, 343, 100],
  [440, 73, 40],
  [631, 84, 84],
  [706, 288, 52],
  [581, 531, 40],
];
