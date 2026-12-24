// How the page paints a role of a life's marks: its tone as a class (life.css), the rest but a
// stroke's weight, which the screen decides (`weightOf`), as plain attributes, which a page
// whose policy allows no inline style may carry.
import { STYLE, type Role } from "../../lib/life/marks";

/** The class and the plain attributes of a role. */
export function inkOf(role: Role) {
  const s = STYLE[role];
  return {
    className: [
      "life-mark",
      s.fill ? `life-fill--${s.fill}` : "life-fill--none",
      s.stroke ? `life-stroke--${s.stroke}` : "",
      s.mono ? "life-mono" : "",
      s.serif ? "life-serif" : "",
    ]
      .filter(Boolean)
      .join(" "),
    ...(s.alpha ? { strokeOpacity: s.alpha } : {}),
    ...(s.dash ? { strokeDasharray: s.dash } : {}),
    ...(s.round ? { strokeLinecap: "round" as const } : {}),
    ...(s.size ? { fontSize: s.size } : {}),
    ...(s.weight ? { fontWeight: s.weight } : {}),
  };
}
