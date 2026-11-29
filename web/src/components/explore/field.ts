// The renderer of the lineage fields of the inner pages (an organism's History field, Explore's fields of the graphs,
// an organism's strip and the 404's ended thread): WebGL2 where the page draws by a GPU, else one still drawing on a
// 2D canvas. What it draws is the layout of lib/explore/lineageLayout.ts (each gene id a line over the releases it is
// active at, a grain at each new version, a curve for each history edge to another id), nothing else, seen square on
// (`FieldFrame`, one map, the same for the shaders, the pointer and the words placed over it). Where the field has
// room for fewer lines than ids, the lines drawn keep a pitch from one another (`linesDrawn`), so that the field is a
// hatch of real ids, never a grey mass. The still field is drawn once into a texture of density (again only on a
// resize or a change of theme); each frame composites it into ink (light) or light (dark), revealed along the time
// axis once, brightened near the pointer, with the family under the pointer lifted. It draws only while seen, and
// under reduced motion one still frame.
import {
  DOT_FLOATS,
  EDGE_FLOATS,
  SEGMENT_FLOATS,
  idAt,
  simplified,
  type LineageLayout,
  type Lines,
} from "../../lib/explore/lineageLayout";
import { groupedInteger } from "../../lib/numbers";
import { blurred, density, grain, line, writeRows, type Density, type ToneMap } from "../../lib/explore/density";
import {
  devicePixels,
  stillContext,
  hostPicture,
  programsDone,
  startProgram,
  uniformsOf,
  type FrameStats,
  type Inks,
  type Picture,
  type Point,
  type Rgb,
} from "../figure/canvas";

/** One end of the field: its x and the y of its top and bottom edges, in CSS pixels of the canvas. */
interface FieldEdge {
  x: number;
  top: number;
  bottom: number;
}

/** Where the field lies: its first release's end and its last's, each vertical; between them the releases lie evenly
 *  and the field's edges run straight from one end to the other. */
export interface FieldFrame {
  far: FieldEdge;
  near: FieldEdge;
}

/** The placing of points of the field (x from 0 at the first release to 1 at the last, y from -0.5 to 0.5 across) in
 *  CSS pixels, as the shaders place them. */
export function placer(frame: FieldFrame): (x: number, y: number) => { x: number; y: number } {
  return (u, y) => {
    const top = frame.far.top + (frame.near.top - frame.far.top) * u;
    const bottom = frame.far.bottom + (frame.near.bottom - frame.far.bottom) * u;
    return { x: frame.far.x + (frame.near.x - frame.far.x) * u, y: top + (bottom - top) * (y + 0.5) };
  };
}

/** A point of the field (fractions) in CSS pixels, as the shaders place it. */
export function placeOf(frame: FieldFrame, x: number, y: number): { x: number; y: number } {
  return placer(frame)(x, y);
}

/** The inverse of `placeOf`: fractions of the field for a point in CSS pixels. */
export function fieldAt(frame: FieldFrame, px: number, py: number): { x: number; y: number } {
  const u = (px - frame.far.x) / (frame.near.x - frame.far.x || 1);
  const top = frame.far.top + (frame.near.top - frame.far.top) * u;
  const bottom = frame.far.bottom + (frame.near.bottom - frame.far.bottom) * u;
  return { x: u, y: (py - top) / (bottom - top || 1) - 0.5 };
}

/** A canvas sized for a field: its backing store `width` × `height` device px, its box `w` × `h` CSS px whatever the
 *  page's style says, so that the box is never the backing store's size and a hairline is one device pixel. */
function sizeCanvas(canvas: HTMLCanvasElement, w: number, h: number, width: number, height: number): void {
  canvas.width = width;
  canvas.height = height;
  canvas.style.width = `${String(w)}px`;
  canvas.style.height = `${String(h)}px`;
}

/** What one frame asks of the GPU, counted as it is drawn (the still pass only when it is redrawn). */
interface FieldWork {
  drawCalls: number;
  vertices: number;
  stillDrawCalls: number;
  stillVertices: number;
  /** The still field's textures: their size in device pixels and bytes (with the field's mipmaps). */
  texture: { width: number; height: number; bytes: number };
}

/** The lineage field's renderer. `setPointer` takes the id whose family is lifted (or -1). */
export type Field = Picture<FieldFrame>;

/** Steps of a curve between two releases: a smooth step in y, linear in x. */
const STEPS = 10;
/** The reveal of a field along the time axis, once (a figure without a path draws along time in 900 ms). */
const REVEAL_MS = 900;

/** The field's map in the shaders: `u_ends` the ends' x and their tops' y, `u_shape` the ends' heights (device px). */
const PLACE = `
uniform vec4 u_ends;
uniform vec2 u_shape;
vec2 place(vec2 f) {
  float top = mix(u_ends.z, u_ends.w, f.x);
  return vec2(mix(u_ends.x, u_ends.y, f.x), top + mix(u_shape.x, u_shape.y, f.x) * (f.y + 0.5));
}`;

const VERTEX = `#version 300 es
precision highp float;
in float a_t;
in vec4 a_seg;
in float a_kind; // a segment's fade (0 none, 1 in, 2 out), an edge's kind
uniform vec2 u_res;
uniform float u_offset;
uniform float u_edges; // 1: the instances are edges (their kind first)
${PLACE}
out float v_fade;
out float v_kind;
void main() {
  float s = a_t * a_t * (3.0 - 2.0 * a_t);
  float x = mix(a_seg.x, a_seg.z, a_t);
  float y = mix(a_seg.y, a_seg.w, s);
  vec2 p = place(vec2(x, y));
  bool edge = u_edges > 0.5;
  v_fade = edge ? 1.0 : (a_kind == 1.0 ? a_t : (a_kind == 2.0 ? 1.0 - a_t : 1.0));
  v_kind = edge ? a_kind : -1.0;
  // A level run of a line on a whole row of device pixels (a hairline, never shared by two rows).
  vec2 at = p + vec2(0.0, u_offset);
  if (!edge && abs(a_seg.w - a_seg.y) < 1e-6) at.y = floor(at.y) + 0.5;
  vec2 clip = at / u_res * 2.0 - 1.0;
  gl_Position = vec4(clip.x, -clip.y, 0.0, 1.0);
}`;

const LINE_FRAGMENT = `#version 300 es
precision highp float;
in float v_fade;
in float v_kind;
uniform vec4 u_colour;
uniform float u_kind;   // only edges of this kind (-1: every one)
out vec4 colour;
void main() {
  if (u_kind >= 0.0 && abs(v_kind - u_kind) > 0.5) discard;
  float a = u_colour.a * v_fade;
  colour = vec4(u_colour.rgb * a, a);
}`;

const DOT_VERTEX = `#version 300 es
precision highp float;
in vec2 a_dot;
uniform vec2 u_res;
uniform float u_size;
uniform float u_crowd; // grains lie this many deep where a release re-versions many ids (each is lighter by it)
${PLACE}
out float v_alpha;
void main() {
  // A grain on its line (the lines drawn lie a pitch apart: a column of new versions reads as grains, never a bar).
  vec2 clip = place(a_dot.xy) / u_res * 2.0 - 1.0;
  gl_Position = vec4(clip.x, -clip.y, 0.0, 1.0);
  v_alpha = 1.0 / max(1.0, u_crowd);
  gl_PointSize = u_size;
}`;

const DOT_FRAGMENT = `#version 300 es
precision highp float;
in float v_alpha;
uniform vec4 u_colour;
out vec4 colour;
void main() {
  float a = u_colour.a * v_alpha;
  colour = vec4(u_colour.rgb * a, a);
}`;

const QUAD_VERTEX = `#version 300 es
precision highp float;
in vec2 a_corner;
out vec2 v_uv;
void main() {
  v_uv = a_corner * 0.5 + 0.5;
  gl_Position = vec4(a_corner, 0.0, 1.0);
}`;

const QUAD_FRAGMENT = `#version 300 es
precision highp float;
in vec2 v_uv;
uniform sampler2D u_field;
uniform sampler2D u_over; // the light theme's edges, their density on its own
uniform vec2 u_veil;      // its veil: gain and cap (0: none)
uniform vec2 u_res;
uniform vec4 u_ends;
uniform float u_reveal; // the release fraction shown so far
uniform vec3 u_pointer; // device px, and 1 where the pointer is on the field
uniform float u_radius;
uniform vec3 u_tint;
uniform vec3 u_glow;
uniform vec3 u_deep;   // dark: the ink of the sparse field (a two-stop ramp toward the lines' own light)
uniform float u_gain;
uniform float u_dark;
uniform float u_bloom;
uniform float u_cap;   // light: the most ink of a pixel
uniform vec2 u_ramp;   // light: the ink of the faintest line, and the density at which a line reaches it
out vec4 colour;
void main() {
  vec2 p = vec2(v_uv.x, 1.0 - v_uv.y) * u_res;
  float fx = (p.x - u_ends.x) / max(1.0, u_ends.y - u_ends.x);
  vec4 c = texture(u_field, v_uv);
  // The glow: the density itself, seen through its mipmaps (a wide soft blur at no cost per line).
  float near = textureLod(u_field, v_uv, 2.5).a;
  float wide = textureLod(u_field, v_uv, 4.5).a;
  float shown = 1.0 - smoothstep(u_reveal - 0.06, u_reveal, fx);
  float front = u_reveal < 1.04 ? exp(-pow((fx - u_reveal + 0.01) / 0.018, 2.0)) : 0.0;
  float glow = u_pointer.z * exp(-dot(p - u_pointer.xy, p - u_pointer.xy) / (u_radius * u_radius));
  // The still field holds the density of the lines drawn, added up (one a pixel at most, a pitch apart); it is mapped
  // to ink (or light) as a veil (1 - e^-density).
  vec3 hue = c.a > 1e-5 ? c.rgb / c.a : vec3(0.0);
  float a = 1.0 - exp(-u_gain * c.a * (1.0 + glow * 1.2));
  float halo = (1.0 - exp(-u_bloom * (0.6 * near + 0.4 * wide))) * (1.0 - a * 0.6);
  if (u_dark > 0.5) {
    // Light on the night: the faint lines a deep indigo, the full ones their own pale light (two stops), with a bloom
    // of the field's own density.
    vec3 ramp = mix(u_deep, hue, smoothstep(0.05, 0.85, a));
    vec3 rgb = mix(ramp, u_tint, glow * 0.7) * a + u_glow * halo + u_tint * front * a * 1.4;
    colour = vec4(rgb, min(1.0, max(a, halo))) * shown;
  } else {
    // Ink on the paper, an engraving in neutral ink: each line drawn a hairline of ink, the paper between them; no
    // halo. The pointer's light and the reveal's front deepen the ink (u_tint is the ink); hue only where the lines
    // drawn carry one.
    float ink = smoothstep(0.0, u_ramp.y, c.a) * (u_ramp.x + (u_cap - u_ramp.x) * a);
    vec3 rgb = mix(hue, u_tint, glow * 0.6) * ink + u_tint * front * ink * 0.9;
    // The edges over the ink, in their hue: a veil of their own density that deepens toward a hatch, never a block.
    vec4 e = texture(u_over, v_uv);
    float veil = u_veil.x > 0.0 ? min(u_veil.y, 1.0 - exp(-u_veil.x * e.a)) : 0.0;
    vec3 edgeHue = e.a > 1e-5 ? e.rgb / e.a : vec3(0.0);
    colour = vec4(edgeHue * veil + rgb * (1.0 - veil), veil + ink * (1.0 - veil)) * shown;
  }
}`;

/** The device pixels across which the ids of the widest release are spread at the field's near end. */
function spreadOf(frame: FieldFrame, dpr: number): number {
  return (frame.near.bottom - frame.near.top) * dpr;
}

/** The device pixels between two lines of a field drawn, at least: a field has room for one line in so many of its
 *  height, so that its lines stay lines, the paper between them, never a grey mass. */
const LINE_PITCH = 3;

/** The rows of the field a pitch spans in a frame (`LINE_PITCH`): the ids of the widest release per `LINE_PITCH`
 *  device pixels of the field's height, rounded up (1: every id has room). Where it is more than one, the field draws
 *  the ids that keep that many rows from one another (`linesDrawn`). */
export function lineSampling(layout: LineageLayout, frame: FieldFrame, dpr: number): number {
  return Math.max(1, Math.ceil((layout.widest * LINE_PITCH) / Math.max(1, spreadOf(frame, dpr))));
}

/** The rule of the lines drawn, in words, for a figure's notes. */
export const LINES_DRAWN = `Where a figure has room for fewer lines than its ids, the lines drawn are those that keep at least ${String(LINE_PITCH)} device pixels from one another at every release, the longest-lived first, so that the lines' outline follows the count of every id alive to within a few device pixels.`;

/** The lines, the grains and the ids a layout draws where a pitch spans `k` rows (`lineSampling`), made once for
 *  each k: the ids taken one by one, those active at the most releases first (then in the layout's order), each drawn
 *  where at every release it is active at it lies `k` rows or more from every id already drawn, so that no two lines
 *  drawn come within a pitch of each other and the field is a hatch of real ids, never a grey mass. */
interface DrawnLines {
  lines: Lines;
  dots: Float32Array;
  ids: Uint8Array;
  count: number;
}
const sampledLines = new WeakMap<LineageLayout, Map<number, DrawnLines>>();
export function linesDrawn(layout: LineageLayout, k: number): DrawnLines {
  let byK = sampledLines.get(layout);
  if (!byK) {
    byK = new Map();
    sampledLines.set(layout, byK);
  }
  const held = byK.get(k);
  if (held) return held;
  const ids = new Uint8Array(layout.shown);
  const chosen: number[] = [];
  const n = layout.releases.length;
  const half = Math.ceil(layout.widest / 2);
  const width = 2 * half + 1;
  // Per release, the rows taken (a row: the line's place in lines from the centre line, signed).
  const taken = new Uint8Array(n * width);
  const rowOf = (i: number, r: number) => {
    const y = layout.y[i * n + r] ?? Number.NaN;
    return Number.isNaN(y) ? null : Math.round(y * layout.widest - 0.5) + half;
  };
  const alive = new Int32Array(layout.shown);
  for (let r = 0; r < n; r++) for (const i of layout.columns[r] ?? []) alive[i] = (alive[i] ?? 0) + 1;
  const order = Array.from({ length: layout.shown }, (_, i) => i).sort(
    (p, q) => (alive[q] ?? 0) - (alive[p] ?? 0) || p - q,
  );
  for (const i of order) {
    let free = true;
    for (let r = 0; r < n && free; r++) {
      const row = rowOf(i, r);
      if (row === null) continue;
      for (let d = Math.max(0, row - k + 1); d <= Math.min(width - 1, row + k - 1); d++)
        if (taken[r * width + d]) {
          free = false;
          break;
        }
    }
    if (!free) continue;
    ids[i] = 1;
    chosen.push(i);
    for (let r = 0; r < n; r++) {
      const row = rowOf(i, r);
      if (row !== null) taken[r * width + row] = 1;
    }
  }
  chosen.sort((p, q) => p - q);
  const dots: number[] = [];
  for (let r = 0; r < layout.dotOwners.length; r++)
    if (ids[layout.dotOwners[r] ?? -1]) dots.push(...layout.dots.subarray(r * DOT_FLOATS, (r + 1) * DOT_FLOATS));
  const made = {
    lines: k === 1 ? layout.lines.all : simplified(layout, chosen, layout.tolerance),
    dots: Float32Array.from(dots),
    ids,
    count: chosen.length,
  };
  byK.set(k, made);
  return made;
}

/** A line's weight in the density: one line drawn (at most one in `LINE_PITCH` device px) at its full weight. */
const LINE_WEIGHT = 1;

/** An edge's weight in the density (every curve drawn is a curve at its full weight), and the weight of a fan's outer
 *  curves where a gap's inner curves are sampled (`fanSampling`): hairlines, so that the sheaf's outline reads and the
 *  curves drawn at full weight stand out of it. */
const EDGE_WEIGHT = 0.6;
const OUTER_WEIGHT = 0.12;

/** Per release gap (by the index of its earlier release), one in how many of its fans' inner curves are drawn: as many
 *  as its fan curves per device pixel of the field's height at the gap's middle, rounded up (1: every one), so that a
 *  gap's curves stay separable curves at any size; each fan's two outer curves are always drawn. Which inner curves are
 *  drawn is chosen by a hash of their source id (`LineageLayout.edgeHash`), the same at every size. */
export function fanSampling(layout: LineageLayout, frame: FieldFrame, dpr: number): Int32Array {
  const n = layout.releases.length;
  return Int32Array.from(layout.fanGaps, (fans, k) => {
    if (fans <= 0 || n < 2) return 1;
    const u = (k + 0.5) / (n - 1);
    const height =
      (frame.far.bottom -
        frame.far.top +
        (frame.near.bottom - frame.near.top - (frame.far.bottom - frame.far.top)) * u) *
      dpr;
    return Math.max(1, Math.ceil(fans / Math.max(1, height)));
  });
}

/** How the edges' density becomes their hue over the light field (and the fans' in the dark still): a veil
 *  (1 − e^(−gain · density)) that deepens as curves lie on one another and stays short of a flat block (`cap`), so that
 *  a sheaf reads as a hatch of curves. */
const FAN_GAIN = 1.2;
const FAN_CAP = 0.85;

/** Whether edge `e` is drawn where the gaps are sampled as `every` says, and at which weight (0: not drawn). In a
 *  sampled gap the outer curves are hairlines, together of no more weight than the inner curves drawn there, so that
 *  a gap of many fans stays a hatch of curves through them, never a block of the event hue. */
export function edgeWeight(layout: LineageLayout, every: Int32Array, e: number): number {
  const role = layout.edgeRole[e] ?? 0;
  if (role === 0) return EDGE_WEIGHT;
  const gap = layout.edgeGap[e] ?? 0;
  const k = every[gap] ?? 1;
  if (k <= 1) return EDGE_WEIGHT;
  if (role === 1) {
    const outer = layout.fanOuter[gap] ?? 0;
    const inner = Math.ceil(((layout.fanGaps[gap] ?? 0) - outer) / k);
    return OUTER_WEIGHT * Math.min(1, inner / Math.max(1, outer));
  }
  return Math.floor((layout.edgeHash[e] ?? 0) * k) === 0 ? EDGE_WEIGHT : 0;
}

/** The sampled gaps in words, for the pointer's card, the sentence for screen readers and the History tab: each gap
 *  whose inner fan curves are sampled, its releases, its fan curves and one in how many of the inner ones is drawn. */
export function sampledGaps(layout: LineageLayout, every: Int32Array): SampledGap[] {
  const out: SampledGap[] = [];
  every.forEach((k, g) => {
    if (k > 1)
      out.push({
        from: layout.releases[g] ?? 0,
        to: layout.releases[g + 1] ?? 0,
        fans: layout.fanGaps[g] ?? 0,
        every: k,
      });
  });
  return out;
}

/** The light theme's ramp of ink (an engraving in neutral ink, mostly paper): the faintest line at 6 % of the ink, a
 *  line reaching it at this density of the still, the ink growing as 1 − e^(−gain · density) toward at most 88 %. */
export const LIGHT_RAMP = { floor: 0.06, cap: 0.88, faint: 0.02, gain: 1.1 } as const;

/** The inks of each theme, the same picture in both: every line drawn of one weight and one ink. Dark: light on the
 *  night (pale steel lines with a bloom of their own density). Light: ink on the paper, an engraving in neutral black
 *  ink, mostly paper (the lines a pitch apart). Blue is left to what the key gives it: a curve where one id is
 *  continued by another and a grain at a new version; the event hue to the fans. */
export function paletteOf(inks: Inks) {
  if (inks.dark)
    return {
      line: [0.7, 0.79, 0.96] as Rgb,
      deep: [0.11, 0.15, 0.33] as Rgb,
      dots: inks.history.map((v) => v + (1 - v) * 0.2) as Rgb,
      dotAlpha: 0.4,
      lift: [0.97, 0.98, 1] as Rgb,
      glow: [0.3, 0.45, 0.85] as Rgb,
      tint: inks.history,
      gain: 0.85,
      cap: 1,
      ramp: [0, 0] as [number, number],
      bloom: 0.7,
    };
  return {
    line: inks.ink,
    deep: inks.ink,
    dots: inks.history,
    dotAlpha: 0.4,
    lift: inks.ink,
    glow: inks.ink,
    tint: inks.ink,
    gain: LIGHT_RAMP.gain,
    cap: LIGHT_RAMP.cap,
    ramp: [LIGHT_RAMP.floor, LIGHT_RAMP.faint] as [number, number],
    bloom: 0,
  };
}

/** A gap of the lineages whose fans' inner curves are sampled (`sampledGaps`). */
export interface SampledGap {
  from: number;
  to: number;
  fans: number;
  every: number;
}

/** The words of a sampled gap: how many fan curves it holds and how many of them are drawn. */
export function sampledWords(gap: SampledGap): string {
  return `${groupedInteger(gap.fans)} fan curves at ${String(gap.from)} to ${String(gap.to)}, each fan's outer two and one in ${String(gap.every)} of the others drawn`;
}

/** A strip's strongest thread (`--thread-3`): 3 px of ink with 1 px of the ground cleared on each side first, as
 *  hairlines of one device pixel side by side (their offsets across it, device px). */
function strongStroke(inks: Inks, dpr: number): { offsets: number[]; rgb: Rgb; alpha: number; halo: number[] } {
  const offsets = (width: number) => {
    const across = Math.max(1, width * dpr);
    const count = Math.max(1, Math.round(across));
    return Array.from({ length: count }, (_, i) =>
      count > 1 ? -(across - 1) / 2 + (i * (across - 1)) / (count - 1) : 0,
    );
  };
  return { offsets: offsets(3), rgb: inks.ink, alpha: 3, halo: offsets(5) };
}

const LIGHT_INKS: Inks = {
  ink: [0.05, 0.07, 0.09],
  context: [0.5, 0.52, 0.55],
  accent: [0.12, 0.31, 0.82],
  paper: [0.98, 0.98, 0.97],
  history: [0.18, 0.37, 0.82],
  event: [0.76, 0.29, 0],
  handoff: [0.75, 0.22, 0.6],
  external: [0, 0.5, 0.36],
  dark: false,
};

/** How a field is to be drawn: under reduced motion (one still frame); the development switch (`?hero-frames`: the
 *  moving path in software too); what is told when its mode or canvas changes (its programs compiled, or WebGL given
 *  up) and when its first pixels are on its canvas. */
export interface FieldOptions {
  reduced: boolean;
  stepped?: boolean;
  changed?: () => void;
  painted?: () => void;
}

/** One layout drawn in a field. */
interface Layer {
  layout: LineageLayout;
}

/** Where a field's layers stand: each layer's frame (in the order of the layers), and the frame of the time axis they
 *  share, on which the reveal along time and the pointer's light are read (for one layer, its own frame). */
export interface FieldPlace {
  frames: readonly FieldFrame[];
  axis: FieldFrame;
}

/** An organism's History field: one layout in one frame, WebGL2 where the page draws by a GPU (`hostPicture` of
 *  `figure/canvas.ts`), else the still on a 2D canvas; revealed along time once, then held still and drawn again only
 *  for the pointer. */
export function createField(canvas: HTMLCanvasElement, layout: LineageLayout, options: FieldOptions): Field {
  return fieldPicture<FieldFrame>(canvas, [{ layout }], options, (f) => ({ frames: [f], axis: f }));
}

/** The fields of several graphs in one canvas (Explore's graphs), each a band on one release axis (`bandsPlace`):
 *  each band the layout of a graph's `GET /organisms/{organism}/lineages` drawn as the History field is, seen square
 *  on; revealed together along time once, then held still and drawn again only for the
 *  pointer (`setPointer` with `bandLift` of what `bandAt` finds). One WebGL2 context for all of them where the page
 *  draws by a GPU, else the still on a 2D canvas; `work()` reads a frame's GPU work, and `drawAt` draws a moment on
 *  the development clock (`exposeClock` of `canvas.ts`). */
export type Bands = Picture<FieldPlace>;

export function createBands(
  canvas: HTMLCanvasElement,
  layouts: readonly LineageLayout[],
  options: FieldOptions,
): Bands {
  return fieldPicture<FieldPlace>(
    canvas,
    layouts.map((layout) => ({ layout })),
    options,
    (place) => place,
  );
}

/** A field seen square on: its releases from `left` to `right`, its lines between `top` and
 *  `bottom` (CSS px of the canvas). */
export function flatFrame(left: number, right: number, top: number, bottom: number): FieldFrame {
  return { far: { x: left, top, bottom }, near: { x: right, top, bottom } };
}

/** Whether a graph's releases are consecutive numbers, as Ensembl numbers its releases and as the layout spaces
 *  them (evenly). */
function consecutive(releases: readonly number[]): boolean {
  return releases.every((r, k) => k === 0 || r === (releases[k - 1] ?? r) + 1);
}

/** The places of bands on one release axis (`createBands`): the axis runs from release `first` at `left` to `last` at
 *  `right` (CSS px); each band from its graph's first release to its last, between its own `top` and `bottom`, so that
 *  a graph that begins later begins further right. A graph whose releases are not consecutive could not be set on
 *  the shared axis truly; it is refused (an error), never drawn misplaced. */
export function bandsPlace(
  axis: { left: number; right: number; first: number; last: number },
  bands: readonly { releases: readonly number[]; top: number; bottom: number }[],
): FieldPlace {
  const span = Math.max(1, axis.last - axis.first);
  const xOf = (release: number) => axis.left + ((axis.right - axis.left) * (release - axis.first)) / span;
  const frames = bands.map((band) => {
    if (!consecutive(band.releases)) throw new Error("A graph's releases are not consecutive.");
    const first = band.releases[0] ?? axis.first;
    const last = band.releases[band.releases.length - 1] ?? first;
    return flatFrame(xOf(first), xOf(last), band.top, band.bottom);
  });
  const tops = bands.map((b) => b.top);
  const bottoms = bands.map((b) => b.bottom);
  return {
    frames,
    axis: flatFrame(axis.left, axis.right, Math.min(0, ...tops), Math.max(0, ...bottoms)),
  };
}

/** The id of a layout under a point (CSS px) of its frame, or -1: the field's own picking (`idAt`). */
export function pickAt(layout: LineageLayout, frame: FieldFrame, p: Point): number {
  const at = fieldAt(frame, p.x, p.y);
  const inside = at.x >= 0 && at.x <= 1 && Math.abs(at.y) <= 0.5;
  return inside ? idAt(layout, at.x, at.y) : -1;
}

/** The band and the id under a point of bands (null: none). */
export function bandAt(
  place: FieldPlace,
  layouts: readonly LineageLayout[],
  p: Point,
): { band: number; id: number } | null {
  for (let band = 0; band < layouts.length; band++) {
    const frame = place.frames[band];
    const layout = layouts[band];
    if (!frame || !layout || p.y < frame.far.top || p.y > frame.far.bottom) continue;
    const id = pickAt(layout, frame, p);
    return id >= 0 ? { band, id } : null;
  }
  return null;
}

/** What `Bands.setPointer` takes to lift a band's id (its family drawn in full ink). */
const LIFT_STRIDE = 1 << 20;
export const bandLift = (band: number, id: number): number => band * LIFT_STRIDE + id;

/** A WebGL2 picture of layers, or their still. */
function fieldPicture<P>(
  canvas: HTMLCanvasElement,
  layers: readonly Layer[],
  options: FieldOptions,
  placeOf: (place: P) => FieldPlace,
): Picture<P> {
  return hostPicture<P>(
    canvas,
    {
      attributes: {
        alpha: true,
        antialias: true,
        premultipliedAlpha: true,
        powerPreference: "low-power",
        preserveDrawingBuffer: options.stepped ?? false,
      },
      start(gl) {
        const programs = {
          lines: startProgram(gl, VERTEX, LINE_FRAGMENT),
          dots: startProgram(gl, DOT_VERTEX, DOT_FRAGMENT),
          quad: startProgram(gl, QUAD_VERTEX, QUAD_FRAGMENT),
        };
        return {
          done: () => programsDone(gl, Object.values(programs)),
          build: () => createWebgl(gl, programs, layers, options, placeOf),
        };
      },
    },
    (target) => createStill(target, layers, placeOf, options),
    options.stepped ?? false,
    options.changed,
  );
}

interface Programs {
  lines: WebGLProgram;
  dots: WebGLProgram;
  quad: WebGLProgram;
}

/** The edges of the layout drawn at one weight, as rows of `layout.edges`, by kind (0 one id continued by another, 1 a
 *  fan) and weight, where the gaps are sampled as `every` says (`edgeWeight`). */
function edgeSets(layout: LineageLayout, every: Int32Array): { kind: number; weight: number; data: Float32Array }[] {
  const sets = new Map<string, { kind: number; weight: number; rows: number[] }>();
  for (let e = 0; e < layout.edges.length / EDGE_FLOATS; e++) {
    const weight = edgeWeight(layout, every, e);
    if (!weight) continue;
    const kind = layout.edges[e * EDGE_FLOATS + 4] ?? 0;
    const key = `${String(kind)}|${String(weight)}`;
    const set = sets.get(key) ?? { kind, weight, rows: [] };
    set.rows.push(e);
    sets.set(key, set);
  }
  return [...sets.values()].map(({ kind, weight, rows }) => {
    const data = new Float32Array(rows.length * EDGE_FLOATS);
    rows.forEach((e, i) => {
      data.set(layout.edges.subarray(e * EDGE_FLOATS, (e + 1) * EDGE_FLOATS), i * EDGE_FLOATS);
    });
    return { kind, weight, data };
  });
}

/** The most samples the density pass is drawn with (the hairlines' edges smooth, never the pixel grid's steps). */
const SAMPLES = 4;

/** Instanced curves on the GPU (segments or edges), drawn from instance `point`'s first; `load` gives them other data. */
interface Curves {
  vao: WebGLVertexArrayObject;
  readonly count: number;
  vertices: number;
  point(first: number): void;
  load(next: Float32Array): void;
}

/** Simplified lines on the GPU: the straight, then the curved. */
interface Drawn {
  straight: Curves;
  curved: Curves;
}

/** The GPU's means a field draws with: the buffers and vertex arrays it makes (given back when it goes), instanced
 *  curves and dots, and the count of a frame's work. */
function gpuKit(gl: WebGL2RenderingContext, programs: Programs) {
  const steps = new Float32Array(STEPS + 1).map((_, i) => i / STEPS);
  const work = { drawCalls: 0, vertices: 0, stillDrawCalls: 0, stillVertices: 0 };
  const count = (vertices: number) => {
    work.drawCalls++;
    work.vertices += vertices;
  };
  // Everything made on the context, given back when the field goes (the context itself is never given up).
  const made = { buffers: [] as WebGLBuffer[], arrays: [] as WebGLVertexArrayObject[] };
  const buffer = () => {
    const b = gl.createBuffer();
    made.buffers.push(b);
    return b;
  };
  const vertexArray = () => {
    const v = gl.createVertexArray();
    made.arrays.push(v);
    return v;
  };
  const { lines } = programs;
  /** A vertex array of instanced curves over `data` (segments or edges), `STEPS` + 1 vertices along each. */
  function curves(data: Float32Array, stride: number): Curves {
    const vertices = STEPS + 1;
    const vao = vertexArray();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer());
    gl.bufferData(gl.ARRAY_BUFFER, steps, gl.STATIC_DRAW);
    const at = gl.getAttribLocation(lines, "a_t");
    gl.enableVertexAttribArray(at);
    gl.vertexAttribPointer(at, 1, gl.FLOAT, false, 0, 0);
    const instances = buffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, instances);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    const seg = gl.getAttribLocation(lines, "a_seg");
    const meta = gl.getAttribLocation(lines, "a_kind");
    let n = data.length / stride;
    const point = (first: number) => {
      gl.bindVertexArray(vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, instances);
      gl.enableVertexAttribArray(seg);
      gl.vertexAttribPointer(seg, 4, gl.FLOAT, false, stride * 4, first * stride * 4);
      gl.vertexAttribDivisor(seg, 1);
      gl.enableVertexAttribArray(meta);
      gl.vertexAttribPointer(meta, 1, gl.FLOAT, false, stride * 4, first * stride * 4 + 16);
      gl.vertexAttribDivisor(meta, 1);
    };
    point(0);
    return {
      vao,
      vertices,
      point,
      get count() {
        return n;
      },
      load(next) {
        gl.bindBuffer(gl.ARRAY_BUFFER, instances);
        gl.bufferData(gl.ARRAY_BUFFER, next, gl.STATIC_DRAW);
        n = next.length / stride;
      },
    };
  }
  const drawCurves = (part: Curves, from = 0, to = part.count) => {
    if (to <= from) return;
    if (from) part.point(from);
    gl.bindVertexArray(part.vao);
    gl.drawArraysInstanced(gl.LINE_STRIP, 0, part.vertices, to - from);
    count(part.vertices * (to - from));
    if (from) part.point(0);
  };
  const dotArray = (data: Float32Array) => {
    const vao = vertexArray();
    gl.bindVertexArray(vao);
    const held = buffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, held);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    const at = gl.getAttribLocation(programs.dots, "a_dot");
    gl.enableVertexAttribArray(at);
    gl.vertexAttribPointer(at, 2, gl.FLOAT, false, DOT_FLOATS * 4, 0);
    let n = data.length / DOT_FLOATS;
    return {
      vao,
      get count() {
        return n;
      },
      load(next: Float32Array) {
        gl.bindBuffer(gl.ARRAY_BUFFER, held);
        gl.bufferData(gl.ARRAY_BUFFER, next, gl.STATIC_DRAW);
        n = next.length / DOT_FLOATS;
      },
    };
  };
  return {
    work,
    count,
    curves,
    drawCurves,
    drawn: (parts: Lines): Drawn => ({
      // A run of one height in as many steps as a curve: a level line of the field is a curve on the screen where the
      // frame flares (`stepsOf`).
      straight: curves(parts.straight, SEGMENT_FLOATS),
      curved: curves(parts.curved, SEGMENT_FLOATS),
    }),
    drawLines(set: Drawn) {
      for (const part of [set.straight, set.curved]) drawCurves(part);
    },
    dotArray,
    /** A vertex array of the screen's square (the composite). */
    square() {
      const vao = vertexArray();
      gl.bindVertexArray(vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer());
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
      const at = gl.getAttribLocation(programs.quad, "a_corner");
      gl.enableVertexAttribArray(at);
      gl.vertexAttribPointer(at, 2, gl.FLOAT, false, 0, 0);
      gl.bindVertexArray(null);
      return vao;
    },
    release() {
      for (const b of made.buffers) gl.deleteBuffer(b);
      for (const v of made.arrays) gl.deleteVertexArray(v);
    },
  };
}

type Kit = ReturnType<typeof gpuKit>;

/** One layer's lines, edges and grains on the GPU, and its edges as its gaps are sampled at its size (made again when
 *  the sampling changes). */
function layerGpu(kit: Kit, { layout }: Layer) {
  const empty = new Float32Array(0);
  const edgeDraws: { kind: number; weight: number; curves: Curves }[] = [];
  let sampledAs = "";
  let linesAs = -1;
  const all = kit.drawn({ straight: empty, curved: empty });
  const grains = kit.dotArray(empty);
  return {
    layout,
    everyId: kit.curves(layout.segments, SEGMENT_FLOATS),
    all,
    allEdges: kit.curves(layout.edges, EDGE_FLOATS),
    grains,
    edgeDraws,
    /** The lines drawn at this frame's size (`lineSampling`) and their grains, loaded where the sampling changes. */
    loadLines(frame: FieldFrame, dpr: number) {
      const k = lineSampling(layout, frame, dpr);
      if (k === linesAs) return;
      linesAs = k;
      const drawn = linesDrawn(layout, k);
      all.straight.load(drawn.lines.straight);
      all.curved.load(drawn.lines.curved);
      grains.load(drawn.dots);
    },
    loadEdges(frame: FieldFrame, dpr: number) {
      const every = fanSampling(layout, frame, dpr);
      const key = every.join(",");
      if (key === sampledAs) return;
      sampledAs = key;
      const sets = edgeSets(layout, every);
      sets.forEach((set, i) => {
        const slot = edgeDraws[i];
        if (slot) {
          slot.curves.load(set.data);
          slot.kind = set.kind;
          slot.weight = set.weight;
        } else edgeDraws.push({ kind: set.kind, weight: set.weight, curves: kit.curves(set.data, EDGE_FLOATS) });
      });
      for (const slot of edgeDraws.slice(sets.length)) slot.curves.load(empty);
    },
  };
}

type LayerGpu = ReturnType<typeof layerGpu>;

/** The textures the still field is drawn into, at the canvas's size: the field's density (with its mipmaps, the
 *  composite's glow) and, in the light theme, the density of the edges laid over it (`over`); half floats where the
 *  browser can draw into them (thousands of faint lines add up without the steps of 8 bits), each drawn through a
 *  multisampled buffer and resolved into it (a context's own antialiasing reaches only the canvas). The multisampled
 *  buffer is given back once the still is resolved and made again only when the still is drawn again. */
function stillTarget(gl: WebGL2RenderingContext) {
  const textures = { field: gl.createTexture(), over: gl.createTexture() };
  const framebuffer = gl.createFramebuffer();
  const floats =
    gl.getExtension("EXT_color_buffer_float") !== null || gl.getExtension("EXT_color_buffer_half_float") !== null;
  const format = floats ? gl.RGBA16F : gl.RGBA8;
  const texel = floats ? 8 : 4;
  const samples = (() => {
    const counts = gl.getInternalformatParameter(gl.RENDERBUFFER, format, gl.SAMPLES) as Int32Array | null;
    return Math.max(0, ...[...(counts ?? [])].filter((c) => c <= SAMPLES));
  })();
  let sampled: { framebuffer: WebGLFramebuffer; renderbuffer: WebGLRenderbuffer } | null = null;
  let size = "";
  let bytes = 0;
  const unsample = () => {
    if (!sampled) return;
    gl.deleteFramebuffer(sampled.framebuffer);
    gl.deleteRenderbuffer(sampled.renderbuffer);
    sampled = null;
  };
  return {
    textures,
    /** The bytes held now: the two textures (the field's with its mipmaps), and the multisampled buffer while one is
     *  drawn. */
    bytes: () => bytes,
    /** `which` texture sized to the canvas (where it is not yet) and bound to be drawn into, cleared. */
    open(which: "field" | "over", width: number, height: number) {
      const texture = textures[which];
      const at = `${String(width)}x${String(height)}`;
      if (size !== at) {
        for (const t of [textures.field, textures.over]) {
          gl.bindTexture(gl.TEXTURE_2D, t);
          if (floats) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, width, height, 0, gl.RGBA, gl.HALF_FLOAT, null);
          else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
          gl.texParameteri(
            gl.TEXTURE_2D,
            gl.TEXTURE_MIN_FILTER,
            t === textures.field ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR,
          );
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        }
        unsample();
        size = at;
      }
      gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
      if (samples && !sampled) {
        const made = { framebuffer: gl.createFramebuffer(), renderbuffer: gl.createRenderbuffer() };
        gl.bindRenderbuffer(gl.RENDERBUFFER, made.renderbuffer);
        gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, format, width, height);
        gl.bindFramebuffer(gl.FRAMEBUFFER, made.framebuffer);
        gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, made.renderbuffer);
        if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE) sampled = made;
        else {
          gl.deleteFramebuffer(made.framebuffer);
          gl.deleteRenderbuffer(made.renderbuffer);
        }
      }
      const textured = width * height * texel * (4 / 3 + 1);
      bytes = textured + (sampled ? width * height * texel * samples : 0);
      gl.bindFramebuffer(gl.FRAMEBUFFER, sampled ? sampled.framebuffer : framebuffer);
      gl.viewport(0, 0, width, height);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
    },
    /** The multisampled drawing resolved into `which` texture (the field's mipmaps made); `last`: the still is done,
     *  and its multisampled buffer is given back. */
    close(which: "field" | "over", width: number, height: number, last: boolean) {
      if (sampled) {
        gl.bindFramebuffer(gl.READ_FRAMEBUFFER, sampled.framebuffer);
        gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, framebuffer);
        gl.blitFramebuffer(0, 0, width, height, 0, 0, width, height, gl.COLOR_BUFFER_BIT, gl.NEAREST);
        gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null);
      }
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      if (which === "field") {
        gl.bindTexture(gl.TEXTURE_2D, textures.field);
        gl.generateMipmap(gl.TEXTURE_2D);
      }
      if (last) {
        unsample();
        bytes = width * height * texel * (4 / 3 + 1);
      }
    },
    release() {
      gl.deleteTexture(textures.field);
      gl.deleteTexture(textures.over);
      gl.deleteFramebuffer(framebuffer);
      unsample();
    },
  };
}

/** A frame's map in device pixels, as the shaders take it (`u_ends`: the ends' x and their tops' y; `u_shape`: their
 *  heights). */
interface Mapped {
  ends: readonly [number, number, number, number];
  shape: readonly [number, number];
}

function mappedOf(frame: FieldFrame, dpr: number): Mapped {
  return {
    ends: [frame.far.x * dpr, frame.near.x * dpr, frame.far.top * dpr, frame.near.top * dpr],
    shape: [(frame.far.bottom - frame.far.top) * dpr, (frame.near.bottom - frame.near.top) * dpr],
  };
}

const NO_FRAME: FieldFrame = { far: { x: 0, top: 0, bottom: 1 }, near: { x: 1, top: 0, bottom: 1 } };

/** The composite's uniforms that are the theme's (`paletteOf`). */
function compositeInks(gl: WebGL2RenderingContext, qu: (name: string) => WebGLUniformLocation | null, inks: Inks) {
  const palette = paletteOf(inks);
  gl.uniform3f(qu("u_tint"), ...palette.tint);
  gl.uniform2f(qu("u_ramp"), ...palette.ramp);
  gl.uniform3f(qu("u_glow"), ...palette.glow);
  gl.uniform3f(qu("u_deep"), ...palette.deep);
  gl.uniform1f(qu("u_gain"), palette.gain);
  gl.uniform1f(qu("u_dark"), inks.dark ? 1 : 0);
  gl.uniform1f(qu("u_bloom"), palette.bloom);
  gl.uniform1f(qu("u_cap"), palette.cap);
}

/** The id of a lift (`bandLift`): its layer and the id in it. */
const liftParts = (lift: number) => ({ layer: Math.floor(lift / LIFT_STRIDE), id: lift % LIFT_STRIDE });

function createWebgl<P>(
  gl: WebGL2RenderingContext,
  programs: Programs,
  specs: readonly Layer[],
  options: FieldOptions,
  placeOf: (place: P) => FieldPlace,
): Picture<P> {
  const reduced = options.reduced;
  const stepped = options.stepped ?? false;
  const { lines, dots: dotsProgram, quad } = programs;
  const kit = gpuKit(gl, programs);
  const work = kit.work;
  const layers = specs.map((spec) => layerGpu(kit, spec));
  const quadVao = kit.square();
  const target = stillTarget(gl);
  let dpr = 1;
  let width = 1;
  let height = 1;
  let place: FieldPlace = { frames: [], axis: NO_FRAME };
  let maps: Mapped[] = [];
  let axisMap = mappedOf(NO_FRAME, 1);
  let inks: Inks = LIGHT_INKS;
  let dirty = true;
  let pointer: Point | null = null;
  let lift = -1;
  let running = false;
  let raf = 0;
  let start = -1;
  let ended = false;
  let shownOnce = false;
  const times = { frames: 0, frameMs: 0, drawMs: 0, last: 0 };
  const lu = uniformsOf(gl, lines);
  const du = uniformsOf(gl, dotsProgram);
  const qu = uniformsOf(gl, quad);
  const setPlace = (at: (name: string) => WebGLUniformLocation | null, map: Mapped) => {
    gl.uniform4f(at("u_ends"), ...map.ends);
    gl.uniform2f(at("u_shape"), ...map.shape);
  };

  function applyLines(
    colour: [number, number, number, number],
    mode: { edges?: boolean; kind?: number },
    map: Mapped,
    offset = 0,
  ) {
    gl.useProgram(lines);
    setPlace(lu, map);
    gl.uniform2f(lu("u_res"), width, height);
    gl.uniform1f(lu("u_offset"), offset);
    gl.uniform4f(lu("u_colour"), ...colour);
    gl.uniform1f(lu("u_edges"), mode.edges ? 1 : 0);
    gl.uniform1f(lu("u_kind"), mode.kind ?? -1);
  }

  function applyDots(colour: [number, number, number, number], i: number) {
    const layout = specs[i]?.layout;
    gl.useProgram(dotsProgram);
    setPlace(du, maps[i] ?? axisMap);
    gl.uniform2f(du("u_res"), width, height);
    gl.uniform1f(du("u_size"), Math.max(1, Math.round(dpr)));
    // How many grains deep a column of new versions lies: the lines' spacing against a grain's size.
    const frame = place.frames[i] ?? NO_FRAME;
    const k = layout ? lineSampling(layout, frame, dpr) : 1;
    const spacing = (spreadOf(frame, dpr) * k) / (layout?.widest ?? 1);
    gl.uniform1f(du("u_crowd"), Math.max(1, dpr) / Math.max(0.05, spacing));
    gl.uniform4f(du("u_colour"), ...colour);
  }

  /** One layer's density: its lines drawn, in the dark its edges (light of the field, its bloom), and its grains. */
  function stillLayer(layer: LayerGpu, i: number) {
    const map = maps[i] ?? axisMap;
    const palette = paletteOf(inks);
    applyLines([...palette.line, LINE_WEIGHT], {}, map);
    kit.drawLines(layer.all);
    if (inks.dark)
      for (const set of layer.edgeDraws) {
        applyLines([...(set.kind ? inks.event : inks.history), set.weight], { edges: true }, map);
        kit.drawCurves(set.curves);
      }
    applyDots([...palette.dots, palette.dotAlpha], i);
    gl.bindVertexArray(layer.grains.vao);
    gl.drawArrays(gl.POINTS, 0, layer.grains.count);
    kit.count(layer.grains.count);
  }

  /** One layer's edges in the light theme, as density of their own (`over`). */
  function stillEdges(layer: LayerGpu, i: number) {
    const map = maps[i] ?? axisMap;
    for (const set of layer.edgeDraws) {
      applyLines([...(set.kind ? inks.event : inks.history), set.weight], { edges: true }, map);
      kit.drawCurves(set.curves);
    }
  }

  /** The still field, into the textures, with the field's mipmaps (the composite's glow). */
  function drawStill() {
    const before = { ...work };
    layers.forEach((layer, i) => {
      layer.loadEdges(place.frames[i] ?? NO_FRAME, dpr);
      layer.loadLines(place.frames[i] ?? NO_FRAME, dpr);
    });
    target.open("field", width, height);
    // Density: everything is added up here (the composite maps it to ink).
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    layers.forEach(stillLayer);
    target.close("field", width, height, inks.dark);
    // In the light, the edges' density on its own (the composite lays it over the ink in their hue, `FAN_GAIN`).
    if (!inks.dark) {
      target.open("over", width, height);
      gl.blendFunc(gl.ONE, gl.ONE);
      layers.forEach(stillEdges);
      target.close("over", width, height, true);
    }
    work.stillDrawCalls = work.drawCalls - before.drawCalls;
    work.stillVertices = work.vertices - before.vertices;
    dirty = false;
  }

  /** The composite: the still field mapped into ink (light) or light (dark), revealed along the shared time axis up
   *  to `reveal`, brightened near the pointer. */
  function composite(reveal: number, eased: number) {
    gl.viewport(0, 0, width, height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.enable(gl.BLEND);
    if (inks.dark) gl.blendFunc(gl.ONE, gl.ONE);
    else gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.useProgram(quad);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, target.textures.field);
    gl.uniform1i(qu("u_field"), 0);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, target.textures.over);
    gl.uniform1i(qu("u_over"), 1);
    gl.uniform2f(qu("u_veil"), inks.dark ? 0 : FAN_GAIN, FAN_CAP);
    gl.uniform2f(qu("u_res"), width, height);
    gl.uniform4f(qu("u_ends"), ...axisMap.ends);
    gl.uniform1f(qu("u_reveal"), reveal >= 1 ? 2 : -0.06 + 1.12 * eased);
    gl.uniform3f(qu("u_pointer"), (pointer?.x ?? 0) * dpr, (pointer?.y ?? 0) * dpr, pointer ? 1 : 0);
    gl.uniform1f(qu("u_radius"), 170 * dpr);
    compositeInks(gl, qu, inks);
    gl.bindVertexArray(quadVao);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    kit.count(4);
  }

  /** One frame at `elapsed` ms since the field began. */
  function draw(elapsed: number) {
    if (ended) return;
    const t0 = performance.now();
    work.drawCalls = 0;
    work.vertices = 0;
    if (dirty) drawStill();
    else {
      work.stillDrawCalls = 0;
      work.stillVertices = 0;
    }
    const shown = reduced ? REVEAL_MS : elapsed;
    const reveal = Math.min(1, shown / REVEAL_MS);
    composite(reveal, 1 - (1 - reveal) ** 3);
    if (lift >= 0 && !reduced) drawLift(paletteOf(inks).lift);
    gl.bindVertexArray(null);
    times.drawMs += performance.now() - t0;
    times.frames++;
    if (!shownOnce) {
      shownOnce = true;
      options.painted?.();
    }
  }

  /** The family under the pointer, lifted: its lines in full ink, each of its edges in the hue of its kind. */
  function drawLift(ink: Rgb) {
    const { layer: i, id } = liftParts(lift);
    const layer = layers[i];
    if (!layer) return;
    const { layout } = layer;
    const map = maps[i] ?? axisMap;
    const first = layout.familyOf[2 * id] ?? id;
    const last = layout.familyOf[2 * id + 1] ?? id;
    const s0 = layout.segmentStart[first] ?? 0;
    const s1 = layout.segmentStart[last + 1] ?? 0;
    const e0 = layout.edgeStart[first] ?? 0;
    const e1 = layout.edgeStart[last + 1] ?? 0;
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    for (const offset of [-0.6 * dpr, 0, 0.6 * dpr]) {
      applyLines([...ink, 1], {}, map, offset);
      kit.drawCurves(layer.everyId, s0, s1);
      applyLines([...inks.history, 1], { edges: true, kind: 0 }, map, offset);
      kit.drawCurves(layer.allEdges, e0, e1);
      applyLines([...inks.event, 1], { edges: true, kind: 1 }, map, offset);
      kit.drawCurves(layer.allEdges, e0, e1);
    }
  }

  function loop(now: number) {
    raf = 0;
    if (start < 0) start = now;
    if (times.last) times.frameMs += now - times.last;
    times.last = now;
    draw(now - start);
    // The reveal, once; then the field holds still and is drawn again only when it is asked (the pointer, a resize).
    if (running && !reduced && now - start < REVEAL_MS) raf = requestAnimationFrame(loop);
  }

  function request() {
    if (stepped || ended) return;
    if (!raf) raf = requestAnimationFrame(loop);
  }

  return {
    mode: "webgl2",
    element: gl.canvas as HTMLCanvasElement,
    moving: false,
    resize(w, h, p) {
      const size = devicePixels(w, h);
      dpr = size.dpr;
      width = size.width;
      height = size.height;
      sizeCanvas(gl.canvas as HTMLCanvasElement, w, h, width, height);
      place = placeOf(p);
      maps = place.frames.map((f) => mappedOf(f, dpr));
      axisMap = mappedOf(place.axis, dpr);
      dirty = true;
      request();
    },
    setColours(c) {
      inks = c;
      dirty = true;
      request();
    },
    setPointer(p, id) {
      if (reduced) return -1;
      pointer = p;
      lift = id;
      request();
      return id;
    },
    setRunning(on) {
      running = on;
      if (on) request();
      else if (raf) {
        cancelAnimationFrame(raf);
        raf = 0;
        times.last = 0;
      }
    },
    stats(): FrameStats {
      return {
        frames: times.frames,
        meanFrameMs: times.frames > 1 ? times.frameMs / (times.frames - 1) : 0,
        meanDrawMs: times.frames ? times.drawMs / times.frames : 0,
      };
    },
    work(): FieldWork {
      return { ...work, texture: { width, height, bytes: target.bytes() } };
    },
    drawAt(seconds) {
      draw(seconds * 1000);
    },
    destroy() {
      ended = true;
      running = false;
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
      // What was made on the context is given back at once (a page that remakes its picture holds no texture of the
      // last one until the browser collects it); the context itself is kept.
      kit.release();
      target.release();
    },
  };
}

/** The most pixels the 2D still's density holds: a field of a window 1 440 px wide at two device pixels to the CSS
 *  pixel is drawn at the device's own pixels; a field larger than this on the screen is drawn at fewer and scaled. */
const STILL_PIXELS = 3_600_000;
/** The resolution of the still's first, coarse drawing, against its own: a whole picture at a ninth of the pixels,
 *  refined in place when the drawing at its own resolution is done. */
const COARSE = 1 / 3;
/** The longest slice of a still's work in one frame (ms), checked inside each unit of work. */
const SLICE_MS = 6;
/** How long a still waits after the last pan before it is drawn again in place of the bitmap it moved (ms). */
const PAN_SETTLE_MS = 160;

/** A layer placed in its frame, as the still draws it. */
interface Placed extends Layer {
  frame: FieldFrame;
}

/** The horizontal shift (CSS px) that takes place `a` to place `b`: 0 where they are the same to within `tolerance`
 *  (half a device pixel: no change the drawing could show), null where `b` is not `a` moved along the time axis alone
 *  (a pan of the History field's view). */
function shiftOf(a: FieldPlace, b: FieldPlace, tolerance: number): number | null {
  const frames = [a.axis, ...a.frames];
  const others = [b.axis, ...b.frames];
  if (frames.length !== others.length) return null;
  const along = b.axis.far.x - a.axis.far.x;
  const dx = Math.abs(along) < tolerance ? 0 : along;
  const near = (p: number, q: number) => Math.abs(p - q) < tolerance;
  const moved = frames.every((f, i) => {
    const g = others[i];
    return (
      g !== undefined &&
      near(g.far.x, f.far.x + dx) &&
      near(g.near.x, f.near.x + dx) &&
      near(g.far.top, f.far.top) &&
      near(g.far.bottom, f.far.bottom) &&
      near(g.near.top, f.near.top) &&
      near(g.near.bottom, f.near.bottom)
    );
  });
  return moved ? dx : null;
}

/** The still field on a 2D canvas (without WebGL2, or where WebGL draws in software): the same lines, edges and grains
 *  as the WebGL still, added up as density in floats on the CPU (`lib/explore/density.ts`) at the device's
 *  resolution and written once, mapped as the composite maps it (1 − e^−density, the same ramp and bloom); the edges
 *  laid over the field in their hue after it. Drawn in slices of at most `SLICE_MS` one a frame (the clock read inside
 *  each unit of work, and the pixels written by bands of rows), so that no long task holds the page: first the whole
 *  field coarsely (at `COARSE` of its resolution), then again at its own, in place. Held once drawn: a field given no
 *  size (its tab hidden) or the same size and place keeps its bitmap; a pan along time moves the bitmap and draws again
 *  once the pan rests. No lift. */
function createStill<P>(
  canvas: HTMLCanvasElement,
  layers: readonly Layer[],
  placeOf: (place: P) => FieldPlace,
  options: Pick<FieldOptions, "painted">,
): Picture<P> {
  const context = stillContext(canvas);
  let job = 0;
  let settle = 0;
  let painted = 0;
  let ended = false;
  let firstPixels = false;
  let drawn = false;
  let size: { w: number; h: number; place: FieldPlace } = { w: 0, h: 0, place: { frames: [], axis: NO_FRAME } };
  let inks: Inks = LIGHT_INKS;
  let inked = false;
  const stop = () => {
    if (job) cancelAnimationFrame(job);
    job = 0;
    if (settle) window.clearTimeout(settle);
    settle = 0;
  };
  function paint() {
    if (!context || ended) return;
    stop();
    const { dpr, width, height } = devicePixels(size.w, size.h);
    const placed = layers.flatMap((layer, i) => {
      const frame = size.place.frames[i];
      return frame ? [{ ...layer, frame }] : [];
    });
    // Not yet placed (inked before its room is measured): nothing to draw.
    if (!placed.length) return;
    const view = { width: size.w, height: size.h };
    const passes = [stillWork(placed, dpr, inks, { scale: COARSE }, view), stillWork(placed, dpr, inks, {}, view)];
    let pass = 0;
    let before: Rect | null = null;
    const step = () => {
      job = 0;
      if (ended) return;
      const work = passes[pass];
      if (!work) return;
      const until = performance.now() + SLICE_MS;
      if (!work.next(until)) {
        job = requestAnimationFrame(step);
        return;
      }
      if (pass === 0) {
        // The canvas is cleared and sized only now, in the frame that draws on it, so that no frame shows it bare.
        sizeCanvas(canvas, size.w, size.h, width, height);
        context.setTransform(1, 0, 0, 1, 0, 0);
      }
      if (!work.put(context, until)) {
        job = requestAnimationFrame(step);
        return;
      }
      if (before) clearOutside(context, before, work.rect);
      before = work.rect;
      drawn = true;
      if (!firstPixels) {
        firstPixels = true;
        options.painted?.();
      }
      pass++;
      if (pass < passes.length) job = requestAnimationFrame(step);
      else painted++;
    };
    job = requestAnimationFrame(step);
  }
  /** The bitmap held moved by `dx` CSS px, and drawn again once the pan rests. */
  function translate(dx: number) {
    if (!context) return;
    stop();
    const { dpr } = devicePixels(size.w, size.h);
    context.save();
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.globalCompositeOperation = "copy";
    context.drawImage(canvas, Math.round(dx * dpr), 0);
    context.restore();
    settle = window.setTimeout(paint, PAN_SETTLE_MS);
  }
  return {
    mode: "canvas2d",
    element: canvas,
    moving: false,
    resize(w, h, p) {
      // A field given no size (its tab hidden) is not drawn: the bitmap it holds stays for its return.
      if (w < 1 || h < 1) return;
      const place = placeOf(p);
      // The same backing store and the same place to within half a device pixel: nothing the drawing could show.
      const now = devicePixels(w, h);
      const was = devicePixels(size.w, size.h);
      const same = drawn && now.width === was.width && now.height === was.height;
      const shift = same ? shiftOf(size.place, place, 0.5 / now.dpr) : null;
      size = { w, h, place };
      if (shift === 0) return;
      if (shift !== null) translate(shift);
      else paint();
    },
    setColours(c) {
      if (inked && JSON.stringify(c) === JSON.stringify(inks)) return;
      inks = c;
      inked = true;
      paint();
    },
    setPointer: () => -1,
    setRunning: () => undefined,
    // The drawings finished (one each time the field is drawn again).
    stats: () => ({ frames: painted, meanFrameMs: 0, meanDrawMs: 0 }),
    work: () => null,
    drawAt: () => undefined,
    destroy() {
      ended = true;
      stop();
    },
  };
}

/** The parts of the box `outer` (device px) outside `inner` cleared: what a coarse drawing left beyond the box of the
 *  drawing that replaced it. */
function clearOutside(context: CanvasRenderingContext2D, outer: Rect, inner: Rect) {
  const right = (r: Rect) => r.x + r.width;
  const bottom = (r: Rect) => r.y + r.height;
  if (outer.x < inner.x) context.clearRect(outer.x, outer.y, inner.x - outer.x, outer.height);
  if (right(outer) > right(inner)) context.clearRect(right(inner), outer.y, right(outer) - right(inner), outer.height);
  if (outer.y < inner.y) context.clearRect(outer.x, outer.y, outer.width, inner.y - outer.y);
  if (bottom(outer) > bottom(inner))
    context.clearRect(outer.x, bottom(inner), outer.width, bottom(outer) - bottom(inner));
}

/** A box of the canvas in device px. */
interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** How a still is drawn: its resolution against the canvas's (`scale`), its tone ("field": the density mapped to the
 *  theme's ink; "context": every line one hairline of the context ink), and ids drawn as the strongest thread (3 px of
 *  ink with a margin of the paper). */
interface StillHow {
  scale?: number;
  tone?: "field" | "context";
  strong?: Lines | null;
}

/** A unit of a still's work, done from where it was left until the clock reaches `until` (ms of `performance.now`):
 *  true when it is finished. */
type Task = (until: number) => boolean;

/** A task of `count` steps (`each`), the clock read after every `every` of them. */
function chunked(count: number, each: (i: number) => void, every = 8): Task {
  let i = 0;
  return (until) => {
    while (i < count) {
      const end = Math.min(count, i + every);
      for (; i < end; i++) each(i);
      if (i < count && performance.now() >= until) return false;
    }
    return true;
  };
}

/** How far the dark theme's bloom reaches beyond the lines (CSS px): the still's box is padded by it and the bloom
 *  fades to nothing over it, so that no edge of the box shows. */
const BLOOM_PAD = 48;
/** The rows of pixels written in one band. */
const PUT_ROWS = 32;

/** The work of one still: the lines, strokes, edges and grains of every layer added to one density, then its rows
 *  mapped into the canvas's pixels (`next`, until the clock given; true when all is done); `put` writes them by bands
 *  of rows (true when all are written), into `rect`; `image` gives them to be written otherwise. The box is that of
 *  the layers' frames within the canvas (`view`, CSS px), with a margin for the strokes and the bloom. */
function stillWork(
  placed: readonly Placed[],
  canvasDpr: number,
  inks: Inks,
  how: StillHow,
  view: { width: number; height: number },
): {
  next(until: number): boolean;
  put(context: CanvasRenderingContext2D, until: number): boolean;
  rect: Rect;
  image(): { data: ImageData; left: number; top: number; scale: number };
} {
  const palette = paletteOf(inks);
  const tone = how.tone ?? "field";
  const bloom = tone === "context" ? 0 : palette.bloom;
  // The box of every layer in CSS px, within the canvas, with a margin for the strokes and the bloom.
  const frames = placed.map((p) => p.frame);
  const box = {
    left: Math.max(0, Math.min(...frames.map((f) => Math.min(f.far.x, f.near.x)))),
    top: Math.max(0, Math.min(...frames.map((f) => Math.min(f.far.top, f.near.top)))),
    right: Math.min(view.width, Math.max(...frames.map((f) => Math.max(f.far.x, f.near.x)))),
    bottom: Math.min(view.height, Math.max(...frames.map((f) => Math.max(f.far.bottom, f.near.bottom)))),
  };
  const pad = bloom ? BLOOM_PAD : 12;
  // The density is held at the canvas's pixels, or at fewer where the field would take more than `STILL_PIXELS` of
  // them, and drawn scaled.
  const area = Math.max(1, (box.right - box.left + 2 * pad) * (box.bottom - box.top + 2 * pad));
  const dpr = Math.min(canvasDpr, Math.sqrt(STILL_PIXELS / area)) * (how.scale ?? 1);
  const margin = pad * dpr;
  const left = Math.floor(box.left * dpr - margin);
  const top = Math.floor(box.top * dpr - margin);
  const field = density(
    left,
    top,
    Math.max(1, Math.ceil(box.right * dpr + margin) - left),
    Math.max(1, Math.ceil(box.bottom * dpr + margin) - top),
  );
  const fans = density(field.left, field.top, field.width, field.height);
  const tasks: Task[] = [];
  for (const layer of placed) layerTasks(tasks, layer, { field, fans }, { dpr, inks, palette, how, tone });
  const map: ToneMap =
    tone === "context"
      ? { dark: false, gain: 3, cap: 1, deep: palette.deep, glow: palette.glow, bloom: 0 }
      : {
          dark: inks.dark,
          gain: palette.gain,
          cap: palette.cap,
          deep: palette.deep,
          glow: palette.glow,
          bloom,
          ...(inks.dark ? {} : { ramp: palette.ramp }),
        };
  const fanMap: ToneMap = { dark: false, gain: FAN_GAIN, cap: FAN_CAP, deep: map.deep, glow: map.glow, bloom: 0 };
  const image = new ImageData(field.width, field.height);
  const glow = edgeFaded({ near: blurred(field, 6), wide: blurred(field, 22) }, field, margin);
  // The glow summed, then the rows mapped.
  if (map.bloom)
    tasks.push(
      chunked(field.height, (y) => {
        glow.near.add(y, y + 1);
        glow.wide.add(y, y + 1);
      }),
    );
  tasks.push(
    chunked(
      field.height,
      (y) => {
        writeRows(field, map, image.data, [y, y + 1], glow, { density: fans, map: fanMap });
      },
      2,
    ),
  );
  let next = 0;
  let rows = 0;
  const scale = canvasDpr / dpr;
  const exact = dpr === canvasDpr;
  // Where the density is held at fewer pixels than the canvas's, its rows are written to a canvas of their own first
  // and drawn scaled once all are written.
  const held = exact ? null : document.createElement("canvas");
  const rect = exact
    ? { x: field.left, y: field.top, width: field.width, height: field.height }
    : {
        x: Math.floor(field.left * scale),
        y: Math.floor(field.top * scale),
        width: Math.ceil(field.width * scale) + 1,
        height: Math.ceil(field.height * scale) + 1,
      };
  return {
    next(until) {
      while (next < tasks.length) {
        if (!tasks[next]?.(until)) return false;
        next++;
        if (next < tasks.length && performance.now() >= until) return false;
      }
      return true;
    },
    put(context, until) {
      const into = held ? held.getContext("2d") : context;
      if (held && !rows) {
        held.width = field.width;
        held.height = field.height;
      }
      while (rows < field.height) {
        const band = Math.min(PUT_ROWS, field.height - rows);
        if (held) into?.putImageData(image, 0, 0, 0, rows, field.width, band);
        else into?.putImageData(image, field.left, field.top, 0, rows, field.width, band);
        rows += band;
        if (rows < field.height && performance.now() >= until) return false;
      }
      if (held)
        context.drawImage(held, field.left * scale, field.top * scale, field.width * scale, field.height * scale);
      return true;
    },
    rect,
    image: () => ({ data: image, left: field.left, top: field.top, scale }),
  };
}

/** The glow of a density read as `writeRows` reads it, faded to nothing over the box's `margin` (device px), so that
 *  the bloom ends inside the box and no edge of the box shows. */
function edgeFaded(
  glow: { near: ReturnType<typeof blurred>; wide: ReturnType<typeof blurred> },
  box: Density,
  margin: number,
): { near: ReturnType<typeof blurred>; wide: ReturnType<typeof blurred> } {
  const fade = (x: number, y: number) => {
    const d = Math.min(x, y, box.width - 1 - x, box.height - 1 - y) / Math.max(1, margin);
    const t = Math.min(1, Math.max(0, d));
    return t * t * (3 - 2 * t);
  };
  return {
    near: { add: glow.near.add, at: (x, y) => glow.near.at(x, y) * fade(x, y) },
    wide: { add: glow.wide.add, at: (x, y) => glow.wide.at(x, y) * fade(x, y) },
  };
}

/** The tasks that add one layer to a still's densities: every id's line (each of its own weight and era as the
 *  shader gives it, or every one alike in the context's tone), the strong threads, the journey and the strongest
 *  ids (their paper cleared, then their hairlines), the edges (the fans laid over the field) and the grains. */
function layerTasks(
  tasks: Task[],
  { layout, frame }: Placed,
  { field, fans }: { field: Density; fans: Density },
  {
    dpr,
    inks,
    palette,
    how,
    tone,
  }: { dpr: number; inks: Inks; palette: ReturnType<typeof paletteOf>; how: StillHow; tone: "field" | "context" },
): void {
  const place = placer(frame);
  const k = lineSampling(layout, frame, dpr);
  const drawn = linesDrawn(layout, k);
  const every = fanSampling(layout, frame, dpr);
  /** A curve of the field as the shaders draw it (x along, y by a smooth step), its points in device px. */
  const trace = (data: Float32Array, o: number, offset: number, draw: (a: Point, b: Point, x: number) => void) => {
    const x0 = data[o] ?? 0;
    const y0 = data[o + 1] ?? 0;
    const x1 = data[o + 2] ?? 0;
    const y1 = data[o + 3] ?? 0;
    const level = Math.abs(y1 - y0) < 1e-6;
    const n = level ? 1 : 8;
    let last: Point | null = null;
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      const p = place(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t * t * (3 - 2 * t));
      const y = p.y * dpr + offset;
      // A level run on a whole row of device pixels (a hairline, never shared by two rows).
      const at = { x: p.x * dpr, y: level ? Math.floor(y) + 0.5 : y };
      if (last) draw(last, at, x0 + (x1 - x0) * t);
      last = at;
    }
  };
  /** Rows of a set of segments or edges, drawn by `each`, as one task. */
  const rowsOf = (data: Float32Array, stride: number, each: (o: number) => void) => {
    tasks.push(
      chunked(data.length / stride, (q) => {
        each(q * stride);
      }),
    );
  };
  for (const data of [drawn.lines.straight, drawn.lines.curved])
    rowsOf(data, SEGMENT_FLOATS, (o) => {
      const rgb = tone === "context" ? inks.context : palette.line;
      const fade = data[o + 4] ?? 0;
      trace(data, o, 0, (p, q, x) => {
        const u = (x - (data[o] ?? 0)) / Math.max(1e-6, (data[o + 2] ?? 0) - (data[o] ?? 0));
        const faded = fade === 1 ? u : fade === 2 ? 1 - u : 1;
        line(field, p, q, rgb, LINE_WEIGHT * faded);
      });
    });
  const strokeOf = (set: Lines, s: ReturnType<typeof strongStroke>) => {
    for (const data of [set.straight, set.curved]) {
      for (const offset of s.halo)
        rowsOf(data, SEGMENT_FLOATS, (o) => {
          trace(data, o, offset, (p, q) => {
            line(field, p, q, s.rgb, 1, true);
          });
        });
      for (const offset of s.offsets)
        rowsOf(data, SEGMENT_FLOATS, (o) => {
          trace(data, o, offset, (p, q) => {
            line(field, p, q, s.rgb, s.alpha);
          });
        });
    }
  };
  if (how.strong) strokeOf(how.strong, strongStroke(inks, dpr));
  if (tone === "context") return;
  // The edges (the fans sampled as the WebGL field samples them): laid over the field in their hue, as the WebGL field
  // draws them; in the dark one id continued by another is light of the field (its bloom).
  rowsOf(layout.edges, EDGE_FLOATS, (o) => {
    const weight = edgeWeight(layout, every, o / EDGE_FLOATS);
    if (!weight) return;
    const fan = (layout.edges[o + 4] ?? 0) === 1;
    trace(layout.edges, o, 0, (p, q) => {
      line(fan || !inks.dark ? fans : field, p, q, fan ? inks.event : inks.history, weight);
    });
  });
  // The grains of the new versions of the ids drawn, each on its line.
  rowsOf(drawn.dots, DOT_FLOATS, (o) => {
    const p = place(drawn.dots[o] ?? 0, drawn.dots[o + 1] ?? 0);
    const at = { x: p.x * dpr, y: p.y * dpr };
    grain(field, at, Math.max(1, Math.round(dpr)), palette.dots, palette.dotAlpha);
  });
}

/** How a strip of a field is drawn (`createStrip`): under reduced motion (at once), the ids drawn as its strongest
 *  thread, its tone, and what is told when its first pixels are on the canvas. */
export interface StripOptions {
  reduced: boolean;
  /** Ids drawn as the strongest thread: 3 px of ink with a margin of the paper (`--thread-3`). */
  strong?: readonly number[];
  /** "field" (the default): the lines in the theme's ink, as every field draws them; "context": every line one hairline of the
   *  context ink (`--thread-context`), every one alike. */
  tone?: "field" | "context";
  painted?: () => void;
}

/** A strip of a field: the still of a layout in a frame (`flatFrame`, any height), drawn on a 2D canvas only (no
 *  WebGL context is made), computed in slices of at most `SLICE_MS` and then shown from the left along time
 *  (`STRIP_REVEAL_MS`, at once under reduced motion), held still after. For print (the browser's `beforeprint`, or
 *  print media applied) it is drawn again at once, in one pass, in ink on white (`PRINT_INKS`), whatever the theme,
 *  and in the theme's inks again after. The pointer is the page's: `pickAt` with the frame it was given names the id
 *  under a point. */
export interface Strip {
  readonly element: HTMLCanvasElement;
  resize(width: number, height: number, frame: FieldFrame): void;
  setColours(inks: Inks): void;
  destroy(): void;
}

/** The reveal of a strip along time, once. */
const STRIP_REVEAL_MS = 900;

/** The inks of a printed plate: the light theme's ink on white paper. */
const PRINT_INKS: Inks = { ...LIGHT_INKS, paper: [1, 1, 1] };

export function createStrip(canvas: HTMLCanvasElement, layout: LineageLayout, options: StripOptions): Strip {
  const context = stillContext(canvas);
  const strong = options.strong?.length ? simplified(layout, options.strong, layout.tolerance) : null;
  let size: { w: number; h: number; frame: FieldFrame } | null = null;
  let inks: Inks = LIGHT_INKS;
  let job = 0;
  let ended = false;
  let told = false;
  let printing = false;
  const media = typeof window.matchMedia === "function" ? window.matchMedia("print") : null;
  const stop = () => {
    if (job) cancelAnimationFrame(job);
    job = 0;
  };
  function paint(atOnce = false) {
    if (!context || ended || !size) return;
    stop();
    // Print media in force (a page laid out again for print draws its plates at once, in the print's inks).
    const print = printing || (media?.matches ?? false);
    const { dpr, width, height } = devicePixels(size.w, size.h);
    sizeCanvas(canvas, size.w, size.h, width, height);
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.clearRect(0, 0, width, height);
    const work = stillWork(
      [{ layout, frame: size.frame }],
      dpr,
      print ? PRINT_INKS : inks,
      { tone: options.tone ?? "field", strong },
      { width: size.w, height: size.h },
    );
    if (print || atOnce) {
      // For print, in one pass: the page is printed as it stands when the browser asks.
      work.next(Infinity);
      work.put(context, Infinity);
      return;
    }
    let began = -1;
    let shownTo = 0;
    const reveal = (now: number) => {
      job = 0;
      if (ended) return;
      if (began < 0) began = now;
      const { data, left, top, scale } = work.image();
      const to = options.reduced ? data.width : Math.ceil(data.width * Math.min(1, (now - began) / STRIP_REVEAL_MS));
      if (to > shownTo) {
        if (scale === 1) context.putImageData(data, left, top, shownTo, 0, to - shownTo, data.height);
        shownTo = to;
        if (!told) {
          told = true;
          options.painted?.();
        }
      }
      if (shownTo < data.width) job = requestAnimationFrame(reveal);
      else if (scale !== 1) work.put(context, Infinity);
    };
    const step = () => {
      job = 0;
      if (ended) return;
      job = requestAnimationFrame(work.next(performance.now() + SLICE_MS) ? reveal : step);
    };
    job = requestAnimationFrame(step);
  }
  const toPrint = () => {
    if (printing) return;
    printing = true;
    paint();
  };
  const fromPrint = () => {
    if (!printing) return;
    printing = false;
    paint(true);
  };
  const onMedia = (event: MediaQueryListEvent) => {
    if (event.matches) toPrint();
    else fromPrint();
  };
  window.addEventListener("beforeprint", toPrint);
  window.addEventListener("afterprint", fromPrint);
  media?.addEventListener("change", onMedia);
  return {
    element: canvas,
    resize(w, h, frame) {
      size = { w, h, frame };
      paint();
    },
    setColours(c) {
      inks = c;
      paint();
    },
    destroy() {
      ended = true;
      stop();
      window.removeEventListener("beforeprint", toPrint);
      window.removeEventListener("afterprint", fromPrint);
      media?.removeEventListener("change", onMedia);
    },
  };
}
