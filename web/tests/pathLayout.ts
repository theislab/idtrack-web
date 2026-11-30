// What the path drawing's tests measure on a layout (lib/path/layout.ts): every overlap of a label with a label, a
// mark or a line, of two marks, and every mark or label outside its drawing.
import { lineTouches, overlaps, grow, type Box, type Point } from "../src/lib/path/geometry";
import { DIM, hairlineParts, ringBox, type DrawnLabel, type PathLayout } from "../src/lib/path/layout";

export function inside(b: Box, width: number, height: number): boolean {
  return b.x0 >= -0.01 && b.y0 >= -0.01 && b.x1 <= width + 0.01 && b.y1 <= height + 0.01;
}

interface Line {
  points: Point[];
  width: number;
  what: string;
}

/** Each fault of a layout, in words (none: it is drawn well). */
export function faultsOf(layout: PathLayout): string[] {
  const out: string[] = [];
  const marks = layout.knots;
  marks.forEach((a, i) => {
    for (const b of marks.slice(i + 1))
      if (overlaps(a.box, b.box)) out.push(`marks ${a.key} (${a.kind}) and ${b.key} (${b.kind}) touch`);
  });
  const labels = [
    ...layout.labels,
    ...(layout.rule?.numbers ?? []),
    ...layout.assemblies.flatMap((a) => (a.name ? [a.name] : [])),
    ...(layout.rule?.folds.flatMap((f) => (f.count ? [f.count] : [])) ?? []),
    ...(layout.down?.numbers ?? []),
  ];
  const width = DIM[layout.scale].thread;
  const lines: Line[] = [
    ...layout.pieces.map((p) => ({
      points: p.points,
      width: layout.scale === "full" ? width + 3 : width,
      what: "the path",
    })),
    ...layout.loose.map((l) => ({ points: l.points, width: 1, what: `a loose end of ${l.knot}` })),
    ...layout.candidates.map((c) => ({ points: c.points, width: 1.5, what: `candidate ${String(c.rank)}` })),
    // The assemblies' hairlines as drawn (cut behind the lanes' ids that stand across them).
    ...layout.assemblies.flatMap((a) =>
      hairlineParts(a).map(([p, q]): Line => ({
        points: layout.down
          ? [
              [p, a.x],
              [q, a.x],
            ]
          : [
              [a.x, p],
              [a.x, q],
            ],
        width: 1,
        what: "an assembly's hairline",
      })),
    ),
  ];
  return [...out, ...labelFaults(labels, layout, lines), ...outsideOf(layout), ...ruleColumnOf(layout)];
}

/** Each label that touches a label, a mark or a line, or leaves the drawing. */
function labelFaults(labels: readonly DrawnLabel[], layout: PathLayout, lines: readonly Line[]): string[] {
  const out: string[] = [];
  labels.forEach((a, i) => {
    if (!inside(a.box, layout.width, layout.height)) out.push(`label "${a.text}" leaves the drawing`);
    for (const b of labels.slice(i + 1))
      if (overlaps(a.box, b.box)) out.push(`labels "${a.text}" and "${b.text}" touch`);
    // A mark's box with the ring it takes when pointed at or focused; the ring's room is open to the mark's own label
    // and to the names read and answered, never its box.
    for (const m of layout.knots) {
      const own = a.knot === m.key || a.role === "name";
      if (overlaps(a.box, own ? m.box : ringBox(m)))
        out.push(`label "${a.text}" touches mark ${m.key} (${m.kind})${own ? "" : " or its ring"}`);
    }
    for (const l of lines) {
      // A candidate's thread of the context passes behind a lane's id, cut by its halo; nothing else does.
      if (a.role === "lane" && l.what.startsWith("candidate")) continue;
      if (lineTouches(l.points, l.width, grow(a.box, 0.5))) out.push(`label "${a.text}" touches ${l.what}`);
    }
  });
  return out;
}

/** On a drawing down the page, what enters the rule's column (its line and its numbers at its left): nothing but the
 *  rule. */
function ruleColumnOf(layout: PathLayout): string[] {
  const rule = layout.down;
  if (!rule) return [];
  const edge = rule.x + 2;
  const out: string[] = [];
  for (const l of layout.loose)
    if (l.points.some(([x]) => x < edge)) out.push(`a loose end of ${l.knot} enters the rule's column`);
  for (const k of layout.knots) if (k.box.x0 < edge) out.push(`mark ${k.key} enters the rule's column`);
  for (const l of layout.labels) if (l.box.x0 < edge) out.push(`label "${l.text}" enters the rule's column`);
  return out;
}

/** What of a layout leaves its drawing: a mark, a candidate's square, a loose end. */
function outsideOf(layout: PathLayout): string[] {
  const out: string[] = [];
  const within = (b: Box) => inside(b, layout.width, layout.height);
  for (const m of layout.knots) if (!within(m.box)) out.push(`mark ${m.key} (${m.kind}) leaves the drawing`);
  for (const c of layout.candidates)
    if (!within({ x0: c.x - 3.5, y0: c.y - 3.5, x1: c.x + 3.5, y1: c.y + 3.5 }))
      out.push(`candidate ${String(c.rank)}'s square leaves the drawing`);
  for (const l of layout.loose)
    if (l.points.some(([x, y]) => x < 0 || y < 0 || x > layout.width || y > layout.height))
      out.push(`a loose end of ${l.knot} leaves the drawing`);
  return out;
}
