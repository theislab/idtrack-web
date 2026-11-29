// The roles of a figure's elements in a draw by the pen (usePen.ts): a module of its own, so that a figure that marks
// its elements (every glyph does) does not bring the pen's driver into the page's first code.

/** The role of an element in a draw (its `data-pen`). */
export type PenRole = "context" | "path" | "track" | "knot" | "label";

/** The attributes of an element's role in a draw (`{...penRole("knot")}`); none for null. */
export function penRole(role: PenRole | null | undefined, order?: number): Record<string, string> {
  if (!role) return {};
  return order === undefined ? { "data-pen": role } : { "data-pen": role, "data-pen-order": String(order) };
}
