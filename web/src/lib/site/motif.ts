// One figure for the site's "no such" and "not now" states and its card (the 404's figure, the maintenance page's line,
// the social card): hairlines of the home's lineages through the releases, one of them in ink, which ends at its last
// release with a cap; after it, a dotted run of the releases it never reached. On the maintenance page the ended line
// comes back after its dotted gap. The geometry is kept here once and drawn by each (components/NotFound.tsx, JSX;
// scripts/maintenance.ts and scripts/icons.ts, as SVG text), so the three never differ.

/** The strip's own coordinates: 480 by 72. */
export const MOTIF_VIEW = { width: 480, height: 72 } as const;

/** The other lineages, faint hairlines: where each is born and its row. */
export const MOTIF_LINES: readonly { x0: number; x1: number; y: number }[] = [
  { x0: 8, x1: 472, y: 8 },
  { x0: 64, x1: 472, y: 22 },
  { x0: 150, x1: 472, y: 50 },
  { x0: 36, x1: 472, y: 64 },
];

/** The line in ink: born at `x0`, ended at `end` (its cap), dotted to `x1`; on the maintenance page it comes back at
 *  `back`. */
export const MOTIF_ENDED = { x0: 8, end: 280, back: 400, x1: 472, y: 36, cap: 6 } as const;

/** Where the strip is drawn, in the drawing's own units (its view, or a box of a larger drawing). */
export interface MotifBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** The strip's lines as SVG text (the maintenance page and the card, which draw no React), in `ink` with the faint
 *  lines at `faint` opacity, mapped into `box` (the hairline `stroke` wide whatever the box's proportions);
 *  `returns`: the ended line comes back after its gap. */
export function motifLines({
  ink,
  box = { x: 0, y: 0, ...MOTIF_VIEW },
  stroke = 1,
  faint = 0.3,
  returns = false,
}: {
  ink: string;
  box?: MotifBox;
  stroke?: number;
  faint?: number;
  returns?: boolean;
}): string {
  const X = (x: number) => Number((box.x + (x * box.width) / MOTIF_VIEW.width).toFixed(2));
  const Y = (y: number) => Number((box.y + (y * box.height) / MOTIF_VIEW.height).toFixed(2));
  const e = MOTIF_ENDED;
  const cap = e.cap * Math.min(box.height / MOTIF_VIEW.height, 3);
  const line = (x1: number, x2: number, y1: number, y2: number, more = "") =>
    `<line x1="${X(x1)}" x2="${X(x2)}" y1="${y1}" y2="${y2}" stroke="${ink}" stroke-width="${stroke}" fill="none"${more}/>`;
  const level = (x1: number, x2: number, y: number, more = "") => line(x1, x2, Y(y), Y(y), more);
  const tick = (x: number) => line(x, x, Y(e.y) - cap, Y(e.y) + cap, ' stroke-linecap="round"');
  return [
    ...MOTIF_LINES.map((l) => level(l.x0, l.x1, l.y, ` opacity="${faint}"`)),
    level(e.x0, e.end, e.y),
    tick(e.end),
    level(
      e.end + 8,
      returns ? e.back - 8 : e.x1,
      e.y,
      ` stroke-dasharray="${stroke} ${5 * stroke}" stroke-linecap="round" opacity="0.6"`,
    ),
    ...(returns ? [tick(e.back), level(e.back, e.x1, e.y)] : []),
  ].join("");
}

/** The strip as an SVG element of its own view (`attributes` added to it). */
export function motifSvg(options: { ink: string; returns?: boolean; attributes?: string }): string {
  const { attributes = "", ...rest } = options;
  return `<svg viewBox="0 0 ${MOTIF_VIEW.width} ${MOTIF_VIEW.height}" ${attributes}>${motifLines(rest)}</svg>`;
}
