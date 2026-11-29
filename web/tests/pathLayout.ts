// What the path drawing's tests measure on a layout (lib/path/layout.ts): every overlap of a label with a label, a
// mark or a line, of two marks, and every mark or label outside its drawing.
import { lineTouches, overlaps, grow, type Box } from "../src/lib/path/geometry";
import { DIM, type PathLayout } from "../src/lib/path/layout";

export function inside(b: Box, width: number, height: number): boolean {
  return b.x0 >= -0.01 && b.y0 >= -0.01 && b.x1 <= width + 0.01 && b.y1 <= height + 0.01;
}

/** Each fault of a layout, in words (none: it is drawn well). */
export function faultsOf(layout: PathLayout): string[] {
  const out: string[] = [];
  const marks = layout.knots;
  for (let i = 0; i < marks.length; i++) {
    for (let j = i + 1; j < marks.length; j++) {
      const a = marks[i];
      const b = marks[j];
      if (a && b && overlaps(a.box, b.box)) out.push(`marks ${a.key} (${a.kind}) and ${b.key} (${b.kind}) touch`);
    }
  }
  const labels = [
    ...layout.labels,
    ...(layout.rule?.numbers ?? []),
    ...layout.assemblies.flatMap((a) => (a.name ? [a.name] : [])),
    ...(layout.rule?.folds.flatMap((f) => (f.count ? [f.count] : [])) ?? []),
  ];
  const width = DIM[layout.scale].thread;
  const lines = [
    ...layout.pieces.map((p) => ({
      points: p.points,
      width: layout.scale === "full" ? width + 3 : width,
      what: "the path",
    })),
    ...layout.loose.map((l) => ({ points: l.points, width: 1, what: `a loose end of ${l.knot}` })),
    ...layout.candidates.map((c) => ({ points: c.points, width: 1.5, what: `candidate ${String(c.rank)}` })),
  ];
  for (let i = 0; i < labels.length; i++) {
    const a = labels[i];
    if (!a) continue;
    if (!inside(a.box, layout.width, layout.height)) out.push(`label "${a.text}" leaves the drawing`);
    for (let j = i + 1; j < labels.length; j++) {
      const b = labels[j];
      if (b && overlaps(a.box, b.box)) out.push(`labels "${a.text}" and "${b.text}" touch`);
    }
    for (const m of marks) if (overlaps(a.box, m.box)) out.push(`label "${a.text}" touches mark ${m.key} (${m.kind})`);
    if (a.role === "rule") continue;
    for (const l of lines) {
      // A candidate's thread of the context passes behind a lane's id, cut by its halo; nothing else does.
      if (a.role === "lane" && l.what.startsWith("candidate")) continue;
      if (lineTouches(l.points, l.width, grow(a.box, 0.5))) out.push(`label "${a.text}" touches ${l.what}`);
    }
  }
  for (const m of marks)
    if (!inside(m.box, layout.width, layout.height)) out.push(`mark ${m.key} (${m.kind}) leaves the drawing`);
  for (const c of layout.candidates)
    if (!inside({ x0: c.x - 3.5, y0: c.y - 3.5, x1: c.x + 3.5, y1: c.y + 3.5 }, layout.width, layout.height))
      out.push(`candidate ${String(c.rank)}'s square leaves the drawing`);
  for (const l of layout.loose)
    for (const [x, y] of l.points)
      if (x < 0 || y < 0 || x > layout.width || y > layout.height) {
        out.push(`a loose end of ${l.knot} leaves the drawing`);
        break;
      }
  return out;
}
