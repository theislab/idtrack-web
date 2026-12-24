// One figure for the site's "no such" and "not now" states (the 404's figure, the maintenance page's line): hairlines
// through the releases, one of them in ink, which ends at its last release with a cap; after it, a dotted run of the
// releases it never reached. On the maintenance page the ended line comes back after its dotted gap. The geometry is
// kept here once and drawn by each (components/EndedLine.tsx, JSX; scripts/maintenance.ts, as SVG text), so the two never
// differ.

/** The strip's own coordinates: its lines run from its left edge to its right one. */
export const MOTIF_VIEW = { x: 8, width: 464, height: 72 } as const;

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

/** The strip as an SVG element of its own view, in `ink`, the other lines at 30 % of it (the maintenance page, which
 *  draws no React); `returns`: the ended line comes back after its gap; `attributes`: added to the element. */
export function motifSvg({
  ink,
  returns = false,
  attributes = "",
}: {
  ink: string;
  returns?: boolean;
  attributes?: string;
}): string {
  const e = MOTIF_ENDED;
  const line = (x1: number, x2: number, y1: number, y2: number, more = "") =>
    `<line x1="${x1}" x2="${x2}" y1="${y1}" y2="${y2}" stroke="${ink}" stroke-width="1" fill="none"${more}/>`;
  const level = (x1: number, x2: number, y: number, more = "") => line(x1, x2, y, y, more);
  const tick = (x: number) => line(x, x, e.y - e.cap, e.y + e.cap, ' stroke-linecap="round"');
  const lines = [
    ...MOTIF_LINES.map((l) => level(l.x0, l.x1, l.y, ' opacity="0.3"')),
    level(e.x0, e.end, e.y),
    tick(e.end),
    level(e.end + 8, returns ? e.back - 8 : e.x1, e.y, ' stroke-dasharray="1 5" stroke-linecap="round" opacity="0.6"'),
    ...(returns ? [tick(e.back), level(e.back, e.x1, e.y)] : []),
  ].join("");
  return `<svg viewBox="${MOTIF_VIEW.x} 0 ${MOTIF_VIEW.width} ${MOTIF_VIEW.height}" ${attributes}>${lines}</svg>`;
}
