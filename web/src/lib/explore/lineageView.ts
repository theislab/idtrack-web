// The view of an organism's lineage field (components/explore/LineageField.tsx): where the field stands in its box for
// a view of the release axis, how a view moves and zooms, and an id's words and the release it is opened at. Pure
// functions of the layout (lib/explore/lineageLayout.ts) and the renderer's frame (components/explore/field.ts).
import { liftRows, placeOf, type FieldFrame } from "../../components/explore/field";
import { ruleSpan } from "../../components/figure/gutter";
import { EDGE_FLOATS, runsOf, stableName, type LineageLayout } from "./lineageLayout";

/** The room at the field's head, over its lines, for the assemblies' names (px), as every figure names its assemblies
 *  at the head of their hairlines; its release rule stands under the field. */
export const AXIS_ROOM = 24;
/** The narrowest view: this share of the axis (about seven releases of a graph of sixty-eight). */
export const LEAST_SPAN = 0.1;

/** The field's frame for a box and a view of the axis (`[from, to]`, fractions): the view fills the box from the plates'
 *  gutter to its right edge, the plane seen square on. */
export function viewFrame(width: number, height: number, view: readonly [number, number]): FieldFrame {
  const pad = width < 720 ? 8 : 16;
  // The view begins where every inner plate's rule does (the plates' gutter, `ruleSpan`; the box's edge on a phone).
  const gutter = ruleSpan(width).gutter;
  const start = gutter || pad;
  const inner = Math.max(1, width - start - pad);
  const span = Math.max(1e-6, view[1] - view[0]);
  const left = start - (view[0] / span) * inner;
  const usable = Math.max(1, height - AXIS_ROOM);
  // Both ends alike: the field is read square on, every release as wide as the next.
  const edge = { top: AXIS_ROOM + usable / 2 - usable * 0.47, bottom: AXIS_ROOM + usable / 2 + usable * 0.47 };
  return { far: { x: left, ...edge }, near: { x: left + inner / span, ...edge } };
}

/** A view moved by `delta` (fractions of the axis) and scaled by `factor` about `at`, kept within the axis. */
export function moveView(
  view: readonly [number, number],
  { delta = 0, factor = 1, at = (view[0] + view[1]) / 2 }: { delta?: number; factor?: number; at?: number | undefined },
): [number, number] {
  const span = Math.min(1, Math.max(LEAST_SPAN, (view[1] - view[0]) * factor));
  let from = at - (at - view[0]) * (span / (view[1] - view[0])) + delta;
  from = Math.min(1 - span, Math.max(0, from));
  return [from, from + span];
}

/** An id's words: its runs of active releases, its new versions, its family. */
export function lineWords(layout: LineageLayout, id: number): string {
  const runs = runsOf(layout, id);
  const family = (layout.familyOf[2 * id + 1] ?? 0) - (layout.familyOf[2 * id] ?? 0) + 1;
  const versions = layout.versionCounts[id] ?? 0;
  const releases = runs.map(([a, b]) => (a === b ? `${a}` : `${a}–${b}`)).join(", ");
  return `active at ${releases}${versions ? ` · ${versions} new version${versions === 1 ? "" : "s"}` : ""}${
    family > 1 ? ` · a family of ${family} ids` : ""
  }${id < layout.focusIds ? " · on a journey of the showcase" : ""}`;
}

/** The release an id is opened at: the release `k` points at where the id is active there, else its last. */
export function releaseFor(layout: LineageLayout, id: number, k: number): number {
  const n = layout.releases.length;
  if (!Number.isNaN(layout.y[id * n + k] ?? NaN)) return layout.releases[k] ?? 0;
  const runs = runsOf(layout, id);
  return runs[runs.length - 1]?.[1] ?? layout.releases[n - 1] ?? 0;
}

/** An id picked in the field and the release index it is picked at. */
export interface Picked {
  id: number;
  k: number;
}

/** Where a key moves the pick: ← → along the id's releases (to the next release it is active at), ↑ ↓ to the next
 *  line drawn beside it at that release (a row drawn: one in `every`, as the renderer draws them), Home and End to its
 *  first and last release; null where it cannot move (past the last line drawn: a figure of bands goes on to the
 *  next band), undefined for a key that does not move it. */
export function keyMove(layout: LineageLayout, current: Picked, key: string, every = 1): Picked | null | undefined {
  const n = layout.releases.length;
  const active = (k: number) => !Number.isNaN(layout.y[current.id * n + k] ?? Number.NaN);
  if (key === "ArrowRight" || key === "ArrowLeft") {
    const step = key === "ArrowRight" ? 1 : -1;
    for (let k = current.k + step; k >= 0 && k < n; k += step) if (active(k)) return { id: current.id, k };
    return null;
  }
  if (key === "ArrowUp" || key === "ArrowDown") {
    const column = layout.columns[current.k] ?? new Int32Array();
    const drawn = (id: number) => (layout.rows[id] ?? -1) >= 0 && (layout.rows[id] ?? 0) % every === 0;
    const at = column.indexOf(current.id);
    const step = key === "ArrowDown" ? 1 : -1;
    for (let j = at < 0 ? Math.floor(column.length / 2) : at + step; j >= 0 && j < column.length; j += step) {
      const other = column[j];
      if (other !== undefined && drawn(other)) return { id: other, k: current.k };
    }
    return null;
  }
  if (key === "Home" || key === "End") {
    const runs = runsOf(layout, current.id);
    const release = key === "Home" ? runs[0]?.[0] : runs[runs.length - 1]?.[1];
    const k = release === undefined ? -1 : layout.releases.indexOf(release);
    return k >= 0 ? { id: current.id, k } : null;
  }
  return undefined;
}

/** The path of a picked id over the releases it is active at (broken where it is not), and the point picked, in the
 *  frame's pixels. */
export function linePath(
  layout: LineageLayout,
  picked: Picked,
  frame: FieldFrame,
): { d: string; at: { x: number; y: number } } {
  const n = layout.releases.length;
  const xAt = (k: number) => (n > 1 ? k / (n - 1) : 0.5);
  const parts: string[] = [];
  let drawing = false;
  for (let k = 0; k < n; k++) {
    const y = layout.y[picked.id * n + k];
    if (y === undefined || Number.isNaN(y)) {
      drawing = false;
      continue;
    }
    const p = placeOf(frame, xAt(k), y);
    parts.push(`${drawing ? "L" : "M"}${p.x.toFixed(1)},${p.y.toFixed(1)}`);
    drawing = true;
  }
  const y = layout.y[picked.id * n + picked.k] ?? 0;
  return { d: parts.join(""), at: placeOf(frame, xAt(picked.k), Number.isNaN(y) ? 0 : y) };
}

/** The most edges of one family drawn over the field (a family larger is drawn in its first edges). */
const FAMILY_MOST = 400;

/** The family of a picked id, drawn over the field in its frame: its relatives' lines (as `linePath`), those of the
 *  rows the lift keeps (`liftRows`: no two within the field's row pitch, so that they never pile into a bar); each
 *  history edge between two ids drawn, a curve leaving and entering level, with its kind (a fan of Ensembl's mapping,
 *  or one id continued by another); and a knot where two or more of a fan's curves meet. */
export function familyDrawing(
  layout: LineageLayout,
  id: number,
  frame: FieldFrame,
): { lines: string[]; edges: { d: string; fan: boolean }[]; knots: { x: number; y: number }[] } {
  const rows = liftRows(layout, frame, id);
  const kept = new Set(rows);
  const lines = rows.filter((other) => other !== id).map((other) => linePath(layout, { id: other, k: 0 }, frame).d);
  const edges: { d: string; fan: boolean }[] = [];
  const ends = new Map<string, { x: number; y: number; n: number }>();
  const meet = (p: { x: number; y: number }) => {
    const key = `${p.x.toFixed(1)},${p.y.toFixed(1)}`;
    const end = ends.get(key) ?? { ...p, n: 0 };
    end.n++;
    ends.set(key, end);
  };
  const first = layout.familyOf[2 * id] ?? id;
  const e0 = layout.edgeStart[first] ?? 0;
  const e1 = Math.min(layout.edgeStart[(layout.familyOf[2 * id + 1] ?? id) + 1] ?? e0, e0 + FAMILY_MOST);
  for (let e = e0; e < e1; e++) {
    if (!kept.has(layout.edgeIds[2 * e] ?? -1) || !kept.has(layout.edgeIds[2 * e + 1] ?? -1)) continue;
    const o = e * EDGE_FLOATS;
    const a = placeOf(frame, layout.edges[o] ?? 0, layout.edges[o + 1] ?? 0);
    const b = placeOf(frame, layout.edges[o + 2] ?? 0, layout.edges[o + 3] ?? 0);
    const mx = (a.x + b.x) / 2;
    const f = (v: number) => v.toFixed(1);
    const fan = (layout.edges[o + 4] ?? 0) > 0.5;
    edges.push({ d: `M${f(a.x)},${f(a.y)}C${f(mx)},${f(a.y)} ${f(mx)},${f(b.y)} ${f(b.x)},${f(b.y)}`, fan });
    if (fan) {
      meet(a);
      meet(b);
    }
  }
  const knots = [...ends.values()].filter((end) => end.n > 1).map(({ x, y }) => ({ x, y }));
  return { lines, edges, knots };
}

/** The drawn ids that begin with what is typed (at least three characters, in any letter case), at most `most`. */
export function idsStarting(layout: LineageLayout, typed: string, most = 8): string[] {
  const start = stableName(typed);
  if (start.length < 3) return [];
  const out: string[] = [];
  for (const id of layout.ids) {
    if (id.toUpperCase().startsWith(start)) out.push(id);
    if (out.length >= most) break;
  }
  return out;
}

/** The frame of a family's band: the field's releases and view across (the same x as the field's), its rows inside
 *  the band's own box, `FAMILY_PAD` px from its top and its foot, so that no line of the family is cut. */
export function familyFrame(width: number, height: number, view: readonly [number, number]): FieldFrame {
  const field = viewFrame(width, height, view);
  const rows = { top: FAMILY_PAD, bottom: Math.max(FAMILY_PAD, height - FAMILY_PAD) };
  return { far: { ...field.far, ...rows }, near: { ...field.near, ...rows } };
}

/** How far a family's rows stand inside its band, px. */
const FAMILY_PAD = 8;

/** The releases in view on the field (their x inside its width): the words over it and its rule say these. */
export function releasesInView(layout: LineageLayout, frame: FieldFrame, width: number): number[] {
  return layout.releases.filter((r) => {
    const x = fieldX(layout, frame, r);
    return x >= -0.5 && x <= width + 0.5;
  });
}

/** The x of a release on the field as it is viewed (a fraction of a release between two: the graph's releases are
 *  consecutive). */
export function fieldX(layout: LineageLayout, frame: FieldFrame, release: number): number {
  const n = layout.releases.length;
  const first = layout.releases[0] ?? release;
  return placeOf(frame, n > 1 ? (release - first) / (n - 1) : 0.5, 0).x;
}
