// The renderer of the lineage field (the home's default picture, and the History tab's field): WebGL2 where the page
// draws by a GPU, else one still drawing on a 2D canvas. What it draws is the layout of lib/hero/lineageLayout.ts (each
// gene id a line over the releases it is active at, a grain at each new version, a curve for each history edge to
// another id), nothing else, on a field seen in perspective: the first release far away at the left, the last near at
// the right, the release axis a line at the field's foot (`FieldFrame`, one map, the same for the shaders, the pointer
// and the words placed over it). The still field is drawn once into a texture of density (again only on a resize or a
// change of theme); each frame composites it into ink (light) or light (dark), revealed along the time axis once,
// brightened near the pointer, with light travelling along the lines with time (and along the edges it meets, and
// flaring at the new versions it passes) and the family under the pointer lifted. It draws only while seen, and under
// reduced motion one still frame.
import {
  DOT_FLOATS,
  EDGE_FLOATS,
  SEGMENT_FLOATS,
  simplified,
  type LineageLayout,
  type Lines,
} from "../../lib/hero/lineageLayout";
import { blurred, density, grain, line, writeRows, type ToneMap } from "../../lib/hero/density";
import {
  devicePixels,
  stillContext,
  hostPicture,
  programsDone,
  startProgram,
  uniformsOf,
  type FrameStats,
  type HeroRoom,
  type Inks,
  type Picture,
  type Point,
  type Rgb,
} from "./canvas";

/** One end of the field: its x and the y of its top and bottom edges, in CSS pixels of the canvas. */
interface FieldEdge {
  x: number;
  top: number;
  bottom: number;
}

/** Where the field lies: its far end (the graph's first release) and its near end (its last), each vertical. Between
 *  them the releases lie as on a plane receding from the eye (`depth`: how much closer together they lie at the far
 *  end than at the near; by default the ratio of the ends' heights, a true plane), and the field's height grows from
 *  the far end's to the near end's as the `flare`-th power of the way across (1, the default: linearly, a true plane;
 *  more: the field stays low longer and opens toward the present, a horn). */
export interface FieldFrame {
  far: FieldEdge;
  near: FieldEdge;
  depth?: number;
  flare?: number;
}

/** The numbers of a frame's map. */
function shapeOf(frame: FieldFrame) {
  const farHalf = Math.max(0.5, (frame.far.bottom - frame.far.top) / 2);
  const nearHalf = Math.max(0.5, (frame.near.bottom - frame.near.top) / 2);
  return { farHalf, nearHalf, depth: frame.depth ?? nearHalf / farHalf, flare: frame.flare ?? 1 };
}

/** The share of the way across the screen of a fraction of the time axis (perspective of ratio `depth`). */
const screenShare = (u: number, depth: number) => u / (depth - (depth - 1) * u);
/** Its inverse. */
const fieldShare = (s: number, depth: number) => (depth * s) / (1 + (depth - 1) * s);

/** The placing of points of the field (x from 0 at the first release to 1 at the last, y from -0.5 to 0.5 across) in
 *  CSS pixels, as the shaders place them. */
export function placer(frame: FieldFrame): (x: number, y: number) => { x: number; y: number } {
  const { farHalf, nearHalf, depth, flare } = shapeOf(frame);
  return (u, y) => {
    const s = screenShare(u, depth);
    const bottom = frame.far.bottom + (frame.near.bottom - frame.far.bottom) * s;
    const half = farHalf + (nearHalf - farHalf) * Math.max(0, s) ** flare;
    return { x: frame.far.x + (frame.near.x - frame.far.x) * s, y: bottom - half + 2 * half * y };
  };
}

/** A point of the field (fractions) in CSS pixels, as the shaders place it. */
export function placeOf(frame: FieldFrame, x: number, y: number): { x: number; y: number } {
  return placer(frame)(x, y);
}

/** The inverse of `placeOf`: fractions of the field for a point in CSS pixels. */
export function fieldAt(frame: FieldFrame, px: number, py: number): { x: number; y: number } {
  const { farHalf, nearHalf, depth, flare } = shapeOf(frame);
  const s = (px - frame.far.x) / (frame.near.x - frame.far.x || 1);
  const bottom = frame.far.bottom + (frame.near.bottom - frame.far.bottom) * s;
  const half = farHalf + (nearHalf - farHalf) * Math.max(0, s) ** flare;
  return { x: fieldShare(s, depth), y: (py - bottom + half) / (2 * half) };
}

/** The room the release axis takes under the field: the releases, the names under them, and a second row of names. */
export const AXIS_ROOM = 62;
/** The axis without its names (a narrow window). */
export const AXIS_ROOM_NARROW = 32;
/** How much closer together the releases lie at the far end than at the near (at 4 the first half of the releases
 *  took a fifth of the width). */
const DEPTH = 2.2;
/** How far the field's outermost line keeps from the words (CSS px). */
const CLEAR = 40;
/** The least height of a field worth drawing (CSS px at its near end), and its least width. */
const LEAST = { height: 48, width: 200 } as const;
/** Below this height of its near end the field is a flat band: no perspective. */
const FLAT_BELOW = 160;
/** The flares tried, the least first, and the ratios of the near end's height to the far end's (the plane's depth
 *  first): the field opens toward the present only as much as the words ask for its near end to reach the top of the
 *  hero's upper third. The releases stay spaced by `DEPTH` whatever the heights. */
const FLARES = [1, 1.25, 1.5, 1.75, 2, 2.5, 3];
const RATIOS = [DEPTH, 2.8, 3.5, 4.5];

/** Where the lineages lie in the hero, so that no line crosses a word: the field's foot a level line above the
 *  caption (with the axis under it), its far end at the content column's left edge, its near end at the right edge a
 *  picture may reach (`HeroRoom.reach`: the column's, or on a wide window 48 px short of the window's).
 *  Of three compositions the one that draws the field largest: beside the words (the field's outermost line, `top` by
 *  release as `LineageLayout.top`, kept `CLEAR` px from the words' box; its near end as high as the top of the hero's
 *  upper third where a flare lets it, the field opening toward the present), to the right of the words (a short
 *  window), or under them (a phone: a flat band where it is low). Null where no room is left for it. */
export function frameOf(room: HeroRoom, top: ArrayLike<number> = [], axis = AXIS_ROOM): FieldFrame | null {
  const foot = Math.min(room.height, room.captionTop) - axis;
  // The near end at the right edge a picture may reach (on a wide window past the column, toward the window's edge).
  const reach = room.reach ?? room.right;
  const pad = Math.max(12, room.height * 0.05);
  const n = top.length;
  const words = room.words;
  const build = (
    left: number,
    right: number,
    nearTop: number,
    flare: number,
    flat: boolean,
    ratio = DEPTH,
  ): FieldFrame => {
    const nearHalf = (foot - nearTop) / 2;
    const farHalf = flat ? nearHalf : nearHalf / ratio;
    return {
      far: { x: left, top: foot - 2 * farHalf, bottom: foot },
      near: { x: right, top: nearTop, bottom: foot },
      depth: flat ? 1.6 : DEPTH,
      flare,
    };
  };
  const clearOfWords = (frame: FieldFrame) => {
    if (!words) return true;
    const place = placer(frame);
    for (let k = 0; k < n; k++) {
      const p = place(n > 1 ? k / (n - 1) : 0.5, top[k] ?? -0.5);
      if (p.x < words.right + CLEAR && p.x > words.left - CLEAR && p.y < words.bottom + CLEAR) return false;
    }
    return true;
  };
  const options: FieldFrame[] = [];
  // Beside the words: across the content column, as tall as the words let it be.
  if (words && reach - room.left >= LEAST.width) {
    const target = room.height * 0.3;
    let best: FieldFrame | null = null;
    search: for (const ratio of RATIOS)
      for (const flare of FLARES) {
        const frameAt = (nearTop: number) => build(room.left, reach, nearTop, flare, false, ratio);
        const nearTop = highest(pad, foot - LEAST.height, (t) => clearOfWords(frameAt(t)));
        if (nearTop === null) continue;
        const frame = frameAt(nearTop);
        if (!best || frame.near.top < best.near.top - 1) best = frame;
        if (nearTop <= target) break search;
      }
    if (best) options.push(best);
    // To the right of the words (a short window): its own room, from the top.
    const left = words.right + CLEAR;
    if (reach - left >= LEAST.width && foot - pad >= LEAST.height)
      options.push(build(left, reach, pad, 1, foot - pad < FLAT_BELOW));
  }
  // Under the words (or the whole room where there are none).
  const below = words ? words.bottom + CLEAR / 2 : pad;
  if (foot - below >= LEAST.height) options.push(build(room.left, reach, below, 1, foot - below < FLAT_BELOW));
  const size = (f: FieldFrame) => (f.near.bottom - f.near.top) * (f.near.x - f.far.x);
  const chosen = options.sort((a, b) => size(b) - size(a))[0];
  return chosen && chosen.near.bottom - chosen.near.top >= LEAST.height ? chosen : null;
}

/** The highest (least) of the values from `lo` to `hi` that `fits`, where a larger value fits when a smaller one does;
 *  null where not even `hi` fits. */
function highest(lo: number, hi: number, fits: (value: number) => boolean): number | null {
  if (hi <= lo || !fits(hi)) return null;
  if (fits(lo)) return lo;
  let a = lo;
  let b = hi;
  for (let i = 0; i < 24; i++) {
    const mid = (a + b) / 2;
    if (fits(mid)) b = mid;
    else a = mid;
  }
  return b;
}

/** What one frame asks of the GPU, counted as it is drawn (the still pass only when it is redrawn). */
interface FieldWork {
  drawCalls: number;
  vertices: number;
  stillDrawCalls: number;
  stillVertices: number;
  /** The still field's texture: its size in device pixels and bytes (with its mipmaps). */
  texture: { width: number; height: number; bytes: number };
}

/** The lineage field's renderer. `setPointer` takes the id whose family is lifted (or -1). */
export type Field = Picture<FieldFrame>;

/** Steps of a curve between two releases: a smooth step in y, linear in x. */
const STEPS = 10;
/** The reveal along the time axis, once; the light fades in from part of the way through it. */
const REVEAL_MS = 2400;
const LIGHT_FROM = 0.55;
const LIGHT_IN_MS = 1800;

/** The light travelling along a line (or an edge, or reaching a grain): where its head is at a time, as a fraction of
 *  the field (about half of its cycle on the field), how long its tail is, and how bright it is at a point. The same
 *  for every pass, so that light leaving a line along an edge leaves it as it passes. */
const PULSE = `
float pulseSpeed(float phase) { return 0.034 + 0.03 * fract(phase * 7.13); }
float pulseHead(float phase, float time) { return fract(time * pulseSpeed(phase) + phase) * 2.2 - 0.35; }
float pulseTail(float phase) { return 1.5 * (0.05 + 0.06 * fract(phase * 3.7)); }
float pulseLight(float x, float phase, float time) {
  float d = pulseHead(phase, time) - x;
  float tail = pulseTail(phase);
  float light = d > 0.0 && d < tail ? pow(1.0 - d / tail, 2.6) : 0.0;
  return light + (d <= 0.0 && d > -0.006 ? 1.0 + d / 0.006 : 0.0);
}`;

/** The field's map in the shaders: `u_ends` the ends' x and feet, `u_shape` their half heights, the depth and the
 *  flare (device px). Returns the point and the field's scale there (1 at the near end). */
const PLACE = `
uniform vec4 u_ends;
uniform vec4 u_shape;
vec3 place(vec2 f) {
  float r = u_shape.z;
  float s = f.x / (r - (r - 1.0) * f.x);
  float bottom = mix(u_ends.z, u_ends.w, s);
  float spread = u_shape.x + (u_shape.y - u_shape.x) * pow(max(s, 0.0), u_shape.w);
  return vec3(mix(u_ends.x, u_ends.y, s), bottom - spread + 2.0 * spread * f.y, spread / u_shape.y);
}`;

const VERTEX = `#version 300 es
precision highp float;
in float a_t;
in vec4 a_seg;
in vec2 a_meta;
uniform vec2 u_res;
uniform float u_offset;
uniform float u_eras;
uniform float u_edges; // 1: the instances are edges (their kind, then the phase of the id they leave)
${PLACE}
out float v_fade;
out float v_x;
out float v_phase;
out float v_era;
out float v_scale;
out float v_kind;
void main() {
  float s = a_t * a_t * (3.0 - 2.0 * a_t);
  float x = mix(a_seg.x, a_seg.z, a_t);
  float y = mix(a_seg.y, a_seg.w, s);
  vec3 p = place(vec2(x, y));
  bool edge = u_edges > 0.5;
  v_fade = edge ? 1.0 : (a_meta.x == 1.0 ? a_t : (a_meta.x == 2.0 ? 1.0 - a_t : 1.0));
  v_kind = edge ? a_meta.x : -1.0;
  v_x = x;
  v_phase = fract(a_meta.y);
  // Growth rings: the ids of the first assembly in full ink, each later era a step lighter.
  v_era = u_eras > 1.0 ? floor(a_meta.y) / (u_eras - 1.0) : 0.0;
  v_scale = p.z;
  vec2 clip = (p.xy + vec2(0.0, u_offset)) / u_res * 2.0 - 1.0;
  gl_Position = vec4(clip.x, -clip.y, 0.0, 1.0);
}`;

const LINE_FRAGMENT = `#version 300 es
precision highp float;
in float v_fade;
in float v_x;
in float v_phase;
in float v_era;
in float v_scale;
in float v_kind;
uniform vec4 u_colour;
uniform vec3 u_young;
uniform float u_time;
uniform float u_pulse;
uniform float u_still;
uniform float u_kind;   // only edges of this kind (-1: every one)
uniform float u_phase;  // the light's phase for every line drawn (-1: each line's own)
uniform vec4 u_fibre;   // a thread's weight: floor + gain * h^power (h its hash); the haze at the far end
${PULSE}
out vec4 colour;
void main() {
  if (u_kind >= 0.0 && abs(v_kind - u_kind) > 0.5) discard;
  float a = u_colour.a * v_fade;
  vec3 rgb = u_colour.rgb;
  if (u_still > 0.5) {
    // Growth rings: the ids of the first assembly in the line's ink, each later era's further toward the young ids'
    // colour and lighter. Each thread its own weight, most of them faint and a few strong (the mean weight is the same
    // for every line), and as much ink per pixel at the far end as at the near (lines lie closer there), hazing with
    // distance.
    float weight = u_fibre.x + u_fibre.y * pow(fract(v_phase * 13.731), u_fibre.z);
    a *= weight * mix(1.0, 0.62, v_era) * v_scale * mix(u_fibre.w, 1.0, v_x);
    rgb = mix(u_colour.rgb, u_young, v_era);
  }
  if (u_pulse > 0.5) a *= pulseLight(v_x, u_phase >= 0.0 ? u_phase : v_phase, u_time);
  colour = vec4(rgb * a, a);
}`;

const DOT_VERTEX = `#version 300 es
precision highp float;
in vec3 a_dot;
uniform vec2 u_res;
uniform float u_size;
uniform float u_time;
uniform float u_flare; // 0: a grain of the still field; 1: the light passing it
uniform float u_crowd; // grains lie this many deep where a release re-versions many ids (each is lighter by it)
${PLACE}
${PULSE}
out float v_alpha;
out float v_flare;
float hash(float n) { return fract(sin(n * 12.9898) * 43758.5453); }
void main() {
  vec3 p = place(a_dot.xy);
  float h = hash(float(gl_VertexID));
  // A grain: a little to one side of its line or the other, of a weight of its own (a column of new versions reads as
  // grains, never a bar).
  vec2 jitter = u_flare > 0.5 ? vec2(0.0) : vec2((h - 0.5) * 2.4 * u_size / 2.0, 0.0);
  vec2 clip = (p.xy + jitter) / u_res * 2.0 - 1.0;
  gl_Position = vec4(clip.x, -clip.y, 0.0, 1.0);
  float phase = fract(a_dot.z);
  // The light reaching it: a flare of about 300 ms as the head passes.
  float width = 0.3 * pulseSpeed(phase) * 2.2;
  float d = pulseHead(phase, u_time) - a_dot.x;
  v_flare = u_flare > 0.5 ? exp(-pow(d / width, 2.0)) : 0.0;
  // Most grains faint and a few strong, all lighter where they lie deep (a release that re-versions many ids is a
  // column of grains, never a bar).
  float weight = 0.25 + 1.75 * pow(hash(float(gl_VertexID) * 1.7 + 3.1), 3.0);
  v_alpha = u_flare > 0.5 ? v_flare : weight / max(1.0, u_crowd / p.z);
  gl_PointSize = u_flare > 0.5 ? u_size * 3.2 * (0.6 + 0.4 * v_flare) : u_size;
}`;

const DOT_FRAGMENT = `#version 300 es
precision highp float;
in float v_alpha;
in float v_flare;
uniform vec4 u_colour;
uniform float u_flare;
out vec4 colour;
void main() {
  vec2 c = gl_PointCoord * 2.0 - 1.0;
  float shape = u_flare > 0.5 ? exp(-2.2 * dot(c, c)) : 1.0;
  float a = u_colour.a * v_alpha * shape;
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
uniform vec2 u_res;
uniform vec4 u_ends;
uniform vec4 u_shape;
uniform float u_reveal; // the release fraction shown so far
uniform vec3 u_pointer; // device px, and 1 where the pointer is on the field
uniform float u_radius;
uniform vec3 u_tint;
uniform vec3 u_glow;
uniform vec3 u_deep;   // dark: the ink of the sparse field (a two-stop ramp toward the lines' own light)
uniform float u_gain;
uniform float u_dark;
uniform float u_bloom;
uniform float u_cap;   // light: the most ink of a pixel (the densest core a deep grey, its lines still read)
out vec4 colour;
void main() {
  vec2 p = vec2(v_uv.x, 1.0 - v_uv.y) * u_res;
  float s = (p.x - u_ends.x) / max(1.0, u_ends.y - u_ends.x);
  float fx = u_shape.z * s / (1.0 + (u_shape.z - 1.0) * s);
  vec4 c = texture(u_field, v_uv);
  // The glow: the density itself, seen through its mipmaps (a wide soft blur at no cost per line).
  float near = textureLod(u_field, v_uv, 2.5).a;
  float wide = textureLod(u_field, v_uv, 4.5).a;
  float shown = 1.0 - smoothstep(u_reveal - 0.06, u_reveal, fx);
  float front = u_reveal < 1.04 ? exp(-pow((fx - u_reveal + 0.01) / 0.018, 2.0)) : 0.0;
  float glow = u_pointer.z * exp(-dot(p - u_pointer.xy, p - u_pointer.xy) / (u_radius * u_radius));
  // The still field holds the density of what is drawn, added up; it is mapped to ink (or light) as a veil that never
  // saturates (1 - e^-density), so the dense core is deep and every sparse edge, birth and retirement stays visible.
  vec3 hue = c.a > 1e-5 ? c.rgb / c.a : vec3(0.0);
  float a = 1.0 - exp(-u_gain * c.a * (1.0 + glow * 1.2));
  float halo = (1.0 - exp(-u_bloom * (0.6 * near + 0.4 * wide))) * (1.0 - a * 0.6);
  if (u_dark > 0.5) {
    // Light on the night: the sparse field a deep indigo, the dense core its lines' own pale light (two stops), with
    // a bloom of its own density.
    vec3 ramp = mix(u_deep, hue, smoothstep(0.05, 0.85, a));
    vec3 rgb = mix(ramp, u_tint, glow * 0.7) * a + u_glow * halo + u_tint * front * a * 1.4;
    colour = vec4(rgb, min(1.0, max(a, halo))) * shown;
  } else {
    // Ink on the paper, an engraving: the hairlines' density is the ink (the paper shows between them), at most
    // u_cap of it; the pointer's light draws them toward the history hue.
    a = min(a, u_cap);
    vec3 rgb = mix(hue, u_tint, glow * 0.6) * a + u_glow * halo + u_tint * front * a * 0.9;
    colour = vec4(rgb, min(1.0, a + halo * (1.0 - a))) * shown;
  }
}`;

/** The device pixels across which the ids of the widest release are spread at the field's near end. */
function spreadOf(frame: FieldFrame, dpr: number): number {
  return (frame.near.bottom - frame.near.top) * dpr;
}

/** A line's weight in the density: where the lines lie thickest they add up to about 1 (the composite's gain then
 *  sets how deep that is), and a line alone keeps a visible weight. */
function lineAlpha(layout: LineageLayout, spread: number): number {
  const perPixel = layout.widest / Math.max(1, spread);
  return Math.min(0.5, Math.max(0.02, 1 / perPixel));
}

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
  const { farHalf, nearHalf, depth, flare } = shapeOf(frame);
  return Int32Array.from(layout.fanGaps, (fans, k) => {
    if (fans <= 0 || n < 2) return 1;
    const s = screenShare((k + 0.5) / (n - 1), depth);
    const height = 2 * (farHalf + (nearHalf - farHalf) * Math.max(0, s) ** flare) * dpr;
    return Math.max(1, Math.ceil(fans / Math.max(1, height)));
  });
}

/** Whether edge `e` is drawn where the gaps are sampled as `every` says, and at which weight (0: not drawn). */
export function edgeWeight(layout: LineageLayout, every: Int32Array, e: number): number {
  const role = layout.edgeRole[e] ?? 0;
  if (role === 0) return EDGE_WEIGHT;
  const k = every[layout.edgeGap[e] ?? 0] ?? 1;
  if (k <= 1) return EDGE_WEIGHT;
  if (role === 1) return OUTER_WEIGHT;
  return Math.floor((layout.edgeHash[e] ?? 0) * k) === 0 ? EDGE_WEIGHT : 0;
}

/** The sampled gaps in words, for the pointer's card, the sentence for screen readers and the History tab: each gap
 *  whose inner fan curves are sampled, its releases, its fan curves and one in how many of the inner ones is drawn. */
export function sampledGaps(
  layout: LineageLayout,
  every: Int32Array,
): { from: number; to: number; fans: number; every: number }[] {
  const out: { from: number; to: number; fans: number; every: number }[] = [];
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

/** A stroke `width` CSS px wide as parallel hairlines of one device pixel: their offsets across it (device px). */
function strokeOffsets(width: number, dpr: number): number[] {
  const across = Math.max(1, width * dpr);
  const count = Math.max(1, Math.round(across));
  return Array.from({ length: count }, (_, i) =>
    count > 1 ? -(across - 1) / 2 + (i * (across - 1)) / (count - 1) : 0,
  );
}

const mixed = (p: Rgb, q: Rgb, t: number): Rgb => p.map((v, i) => v + ((q[i] ?? 0) - v) * t) as Rgb;
const lighten = (rgb: Rgb, by: number): Rgb => rgb.map((v) => v + (1 - v) * by) as Rgb;

/** The inks of each theme. Dark: light on the night (pale steel lines, the younger eras a neutral silver, added up with
 *  a bloom; most threads faint, a few bright; the sparse field deep indigo). Light: ink on the paper, an engraving
 *  (deep blue-black hairlines, the younger eras a lighter neutral ink; most threads a fine haze and a few cut strong;
 *  the densest core at most `cap` of ink). Blue is left to what the key gives it: a curve where one id is continued by
 *  another, a grain at a new version, and the journey of the visit. The travelling light: in the dark a comet of light;
 *  in the light a cut of the paper with a bead of deep ink in it (the event hue on an edge). */
function paletteOf(inks: Inks) {
  if (inks.dark)
    return {
      line: [0.7, 0.79, 0.96] as Rgb,
      young: [0.74, 0.76, 0.8] as Rgb,
      deep: [0.11, 0.15, 0.33] as Rgb,
      thread: [0.84, 0.88, 0.98] as Rgb,
      journey: lighten(inks.history, 0.15),
      dots: lighten(inks.history, 0.2),
      dotAlpha: 0.4,
      core: [0.88, 0.94, 1] as Rgb,
      halo: [0.36, 0.55, 1] as Rgb,
      lift: [0.97, 0.98, 1] as Rgb,
      glow: [0.3, 0.45, 0.85] as Rgb,
      gain: 0.85,
      cap: 1,
      bloom: 0.7,
      fibre: [0.25, 3.0, 5.0, 0.55] as [number, number, number, number],
    };
  return {
    line: mixed(inks.ink, inks.history, 0.12),
    young: mixed(inks.ink, inks.paper, 0.3),
    deep: inks.ink,
    thread: inks.ink,
    journey: inks.history,
    dots: inks.history,
    dotAlpha: 0.4,
    core: inks.ink,
    halo: inks.paper,
    lift: inks.ink,
    glow: lighten(inks.history, 0.6),
    gain: 1.05,
    cap: 0.7,
    bloom: 0.06,
    fibre: [0.1, 4.3, 8.0, 0.3] as [number, number, number, number],
  };
}

/** A stroke of the still field: the hairlines' offsets across it (device px), their colour and density; `halo`: the
 *  offsets of a margin of the paper cleared about it first (the density there kept at 1 − `clear`). */
interface Stroke {
  offsets: number[];
  rgb: Rgb;
  alpha: number;
  halo: number[];
  clear: number;
}

/** How the still field is drawn, the same by WebGL and on a 2D canvas: the strong threads (the ids the showcase's
 *  journeys pass: 1.25 px of ink, in the dark of light, with 2 px of the paper, or the night, cleared about them) and
 *  the journey of the visit (2 px of the history hue, the strongest mark, its margin cleared too). */
function strokesOf(inks: Inks, dpr: number): { thread: Stroke; journey: Stroke } {
  const palette = paletteOf(inks);
  // In the light a margin of paper; in the dark of the night (the journey's light then stands clear of the field's).
  const halo = (width: number) => strokeOffsets(width + 2 * 2, dpr);
  return {
    thread: {
      offsets: strokeOffsets(1.25, dpr),
      rgb: palette.thread,
      alpha: inks.dark ? 0.3 : 1.1,
      halo: halo(1.25),
      clear: 0.5,
    },
    journey: {
      offsets: strokeOffsets(2, dpr),
      rgb: palette.journey,
      alpha: inks.dark ? 3 : 2.2,
      halo: halo(2),
      clear: 0.85,
    },
  };
}

const LIGHT_INKS: Inks = {
  ink: [0.05, 0.07, 0.09],
  paper: [0.98, 0.98, 0.97],
  history: [0.18, 0.37, 0.82],
  event: [0.76, 0.29, 0],
  handoff: [0.75, 0.22, 0.6],
  external: [0, 0.5, 0.36],
  dark: false,
};

/** How the field is to be drawn: under reduced motion; the ids of the journey this visit follows (drawn strongest,
 *  the first light along them; empty for none); the ids drawn as strong threads (the ids the showcase's journeys pass;
 *  where not given, the ids of the showcase's families); the development switch; the layer of the page's words over
 *  the field, whose elements marked `data-reveal` (their release as a fraction of the time axis) the renderer shows as
 *  the field's reveal passes them, on its own clock. */
export interface FieldOptions {
  reduced: boolean;
  focus?: readonly number[];
  threads?: readonly number[];
  stepped?: boolean;
  layer?: HTMLElement;
  /** Called when the renderer's mode or canvas changes (its programs compiled, or WebGL given up). */
  changed?: () => void;
}

/** The ms after the field's start at which its reveal along time passes the fraction `u` of the time axis (the
 *  composite's front, `u_reveal`, eased as `draw` eases it). */
export function revealedAt(u: number): number {
  const eased = Math.min(1, Math.max(0, (u + 0.06) / 1.12));
  return REVEAL_MS * (1 - Math.cbrt(1 - eased));
}

/** How long a word of the axis takes to appear once the reveal has passed its release. */
const WORD_IN_MS = 200;

/** The opacity of the layer's revealed elements at `elapsed` ms after the field's start (every one shown where the
 *  field does not move). */
function revealWords(layer: HTMLElement | undefined, elapsed: number | null): void {
  if (!layer) return;
  for (const element of layer.querySelectorAll<HTMLElement>("[data-reveal]")) {
    const u = Number(element.dataset["reveal"]);
    const shown = elapsed === null ? 1 : Math.min(1, Math.max(0, (elapsed - revealedAt(u)) / WORD_IN_MS));
    element.style.opacity = String(shown);
  }
}

/** The renderer: WebGL2 where the page draws by a GPU (`canvas.ts`, `pageGraphics`), else the still on a 2D canvas. */
export function createField(canvas: HTMLCanvasElement, layout: LineageLayout, options: FieldOptions): Field {
  const focus = options.focus ?? [];
  const focal = focus.length ? simplified(layout, focus, layout.tolerance) : null;
  const threads = options.threads ? simplified(layout, options.threads, layout.tolerance) : layout.lines.focal;
  return hostPicture<FieldFrame>(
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
          build: () => createWebgl(gl, programs, layout, { focal, threads }, options),
        };
      },
    },
    (target) => createStill(target, layout, { focal, threads }, options.layer),
    options.stepped ?? false,
    options.changed,
  );
}

interface Programs {
  lines: WebGLProgram;
  dots: WebGLProgram;
  quad: WebGLProgram;
}

/** The lines a field draws beyond every id's: the journey of the visit (null: none) and the strong threads. */
interface Marked {
  focal: Lines | null;
  threads: Lines;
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

function createWebgl(
  gl: WebGL2RenderingContext,
  programs: Programs,
  layout: LineageLayout,
  marked: Marked,
  options: FieldOptions,
): Field {
  const reduced = options.reduced;
  const stepped = options.stepped ?? false;
  const { lines, dots: dotsProgram, quad } = programs;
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

  /** A vertex array of instanced curves over `data` (segments or edges), from instance `first`; `vertices` along
   *  each (2: a straight line). `load` gives it other data. */
  function curves(data: Float32Array, stride: number, vertices = STEPS + 1) {
    const vao = vertexArray();
    gl.bindVertexArray(vao);
    const t = buffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, t);
    gl.bufferData(gl.ARRAY_BUFFER, vertices === 2 ? new Float32Array([0, 1]) : steps, gl.STATIC_DRAW);
    const at = gl.getAttribLocation(lines, "a_t");
    gl.enableVertexAttribArray(at);
    gl.vertexAttribPointer(at, 1, gl.FLOAT, false, 0, 0);
    const instances = buffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, instances);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    const seg = gl.getAttribLocation(lines, "a_seg");
    const meta = gl.getAttribLocation(lines, "a_meta");
    const point = (first: number) => {
      gl.bindVertexArray(vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, instances);
      gl.enableVertexAttribArray(seg);
      gl.vertexAttribPointer(seg, 4, gl.FLOAT, false, stride * 4, first * stride * 4);
      gl.vertexAttribDivisor(seg, 1);
      gl.enableVertexAttribArray(meta);
      gl.vertexAttribPointer(meta, 2, gl.FLOAT, false, stride * 4, first * stride * 4 + 16);
      gl.vertexAttribDivisor(meta, 1);
    };
    point(0);
    const set = { vao, count: data.length / stride, point, vertices };
    return {
      ...set,
      get count() {
        return set.count;
      },
      load(next: Float32Array) {
        gl.bindBuffer(gl.ARRAY_BUFFER, instances);
        gl.bufferData(gl.ARRAY_BUFFER, next, gl.STATIC_DRAW);
        set.count = next.length / stride;
      },
    };
  }
  type Curves = ReturnType<typeof curves>;
  /** Simplified lines: the straight, then the curved. */
  const drawn = (parts: Lines) => ({
    straight: curves(parts.straight, SEGMENT_FLOATS, 2),
    curved: curves(parts.curved, SEGMENT_FLOATS),
  });
  const drawLines = (set: ReturnType<typeof drawn>) => {
    for (const part of [set.straight, set.curved]) drawCurves(part);
  };
  const drawCurves = (part: Curves, from = 0, to = part.count) => {
    if (to <= from) return;
    if (from) part.point(from);
    gl.bindVertexArray(part.vao);
    gl.drawArraysInstanced(gl.LINE_STRIP, 0, part.vertices, to - from);
    count(part.vertices * (to - from));
    if (from) part.point(0);
  };
  const everyId = curves(layout.segments, SEGMENT_FLOATS);
  const all = drawn(layout.lines.all);
  const threads = drawn(marked.threads);
  const pulses = drawn(layout.lines.pulses);
  const journey = marked.focal ? drawn(marked.focal) : null;
  // The edges by kind and weight, drawn as the gaps are sampled at this size (made again when the sampling changes).
  const empty = new Float32Array(0);
  const edgeDraws: { kind: number; weight: number; curves: Curves }[] = [];
  let sampledAs = "";
  const loadEdges = () => {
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
      } else edgeDraws.push({ kind: set.kind, weight: set.weight, curves: curves(set.data, EDGE_FLOATS) });
    });
    for (const slot of edgeDraws.slice(sets.length)) slot.curves.load(empty);
  };
  const allEdges = curves(layout.edges, EDGE_FLOATS);
  const pulseEdges = curves(layout.pulseEdges, EDGE_FLOATS);

  const dotArray = (data: Float32Array) => {
    const vao = vertexArray();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer());
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    const at = gl.getAttribLocation(dotsProgram, "a_dot");
    gl.enableVertexAttribArray(at);
    gl.vertexAttribPointer(at, 3, gl.FLOAT, false, DOT_FLOATS * 4, 0);
    return { vao, count: data.length / DOT_FLOATS };
  };
  const grains = dotArray(layout.dots);
  const flares = dotArray(layout.pulseDots);

  const quadVao = vertexArray();
  gl.bindVertexArray(quadVao);
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  const aCorner = gl.getAttribLocation(quad, "a_corner");
  gl.enableVertexAttribArray(aCorner);
  gl.vertexAttribPointer(aCorner, 2, gl.FLOAT, false, 0, 0);
  gl.bindVertexArray(null);

  const texture = gl.createTexture();
  const framebuffer = gl.createFramebuffer();
  // The density pass is drawn into a multisampled buffer and resolved into the texture (a context's own antialiasing
  // reaches only the canvas).
  const sampled = { framebuffer: gl.createFramebuffer(), renderbuffer: gl.createRenderbuffer(), samples: 0, size: "" };
  let dpr = 1;
  let width = 1;
  let height = 1;
  let frame: FieldFrame = { far: { x: 0, top: 0, bottom: 1 }, near: { x: 1, top: 0, bottom: 1 } };
  let inks: Inks = LIGHT_INKS;
  let dirty = true;
  let pointer: Point | null = null;
  let lift = -1;
  let running = false;
  let raf = 0;
  let start = -1;
  let ended = false;
  let revealed = false;
  const times = { frames: 0, frameMs: 0, drawMs: 0, last: 0 };
  const lu = uniformsOf(gl, lines);
  const du = uniformsOf(gl, dotsProgram);
  const qu = uniformsOf(gl, quad);
  // A still field of half floats where the browser can draw into them: thousands of faint lines add up without the
  // steps of 8 bits.
  const floats =
    gl.getExtension("EXT_color_buffer_float") !== null || gl.getExtension("EXT_color_buffer_half_float") !== null;
  const format = floats ? gl.RGBA16F : gl.RGBA8;
  const samples = (() => {
    const counts = gl.getInternalformatParameter(gl.RENDERBUFFER, format, gl.SAMPLES) as Int32Array | null;
    return Math.max(0, ...[...(counts ?? [])].filter((c) => c <= SAMPLES));
  })();
  let textureBytes = 0;

  /** The frame's map in device pixels, for the shaders. */
  const shape = () => {
    const s = shapeOf(frame);
    return {
      ends: [frame.far.x * dpr, frame.near.x * dpr, frame.far.bottom * dpr, frame.near.bottom * dpr] as const,
      shape: [s.farHalf * dpr, s.nearHalf * dpr, s.depth, s.flare] as const,
    };
  };
  let mapped = shape();
  const setPlace = (at: (name: string) => WebGLUniformLocation | null) => {
    gl.uniform4f(at("u_ends"), ...mapped.ends);
    gl.uniform4f(at("u_shape"), ...mapped.shape);
  };

  function applyLines(
    colour: [number, number, number, number],
    mode: { pulse?: boolean; still?: boolean; edges?: boolean; kind?: number; phase?: number },
    time: number,
    offset = 0,
  ) {
    gl.useProgram(lines);
    setPlace(lu);
    gl.uniform2f(lu("u_res"), width, height);
    gl.uniform1f(lu("u_offset"), offset);
    gl.uniform4f(lu("u_colour"), ...colour);
    const palette = paletteOf(inks);
    gl.uniform3f(lu("u_young"), ...palette.young);
    gl.uniform4f(lu("u_fibre"), ...palette.fibre);
    gl.uniform1f(lu("u_time"), time);
    gl.uniform1f(lu("u_pulse"), mode.pulse ? 1 : 0);
    gl.uniform1f(lu("u_still"), mode.still ? 1 : 0);
    gl.uniform1f(lu("u_edges"), mode.edges ? 1 : 0);
    gl.uniform1f(lu("u_kind"), mode.kind ?? -1);
    gl.uniform1f(lu("u_phase"), mode.phase ?? -1);
    gl.uniform1f(lu("u_eras"), layout.eras);
  }

  function applyDots(colour: [number, number, number, number], flare: boolean, time: number) {
    gl.useProgram(dotsProgram);
    setPlace(du);
    gl.uniform2f(du("u_res"), width, height);
    gl.uniform1f(du("u_size"), 2 * dpr);
    gl.uniform1f(du("u_time"), time);
    gl.uniform1f(du("u_flare"), flare ? 1 : 0);
    // How many grains deep a column of new versions lies at the near end: the ids' spacing against a grain's size.
    gl.uniform1f(du("u_crowd"), (2 * dpr) / Math.max(0.05, spreadOf(frame, dpr) / layout.widest));
    gl.uniform4f(du("u_colour"), ...colour);
  }

  /** The texture of the still field (and its multisampled buffer) at the canvas's size. */
  function sizeTexture() {
    gl.bindTexture(gl.TEXTURE_2D, texture);
    if (floats) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, width, height, 0, gl.RGBA, gl.HALF_FLOAT, null);
    else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    textureBytes = Math.round(
      width * height * (floats ? 8 : 4) * (4 / 3) + width * height * (floats ? 8 : 4) * samples,
    );
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
    const size = `${String(width)}x${String(height)}`;
    if (samples && sampled.size !== size) {
      gl.bindRenderbuffer(gl.RENDERBUFFER, sampled.renderbuffer);
      gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, format, width, height);
      gl.bindFramebuffer(gl.FRAMEBUFFER, sampled.framebuffer);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, sampled.renderbuffer);
      sampled.samples = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE ? samples : 0;
      sampled.size = size;
    }
  }

  /** A stroke of the still field: its margin of paper cleared, then its hairlines added. */
  function stroke(set: ReturnType<typeof drawn>, s: Stroke) {
    if (s.halo.length) {
      gl.blendFunc(gl.ZERO, gl.ONE_MINUS_SRC_ALPHA);
      for (const offset of s.halo) {
        applyLines([0, 0, 0, s.clear], {}, 0, offset);
        drawLines(set);
      }
    }
    gl.blendFunc(gl.ONE, gl.ONE);
    for (const offset of s.offsets) {
      applyLines([...s.rgb, s.alpha], {}, 0, offset);
      drawLines(set);
    }
  }

  /** The still field, into the texture, with its mipmaps (the composite's glow). */
  function drawStill() {
    const before = { ...work };
    loadEdges();
    sizeTexture();
    gl.bindFramebuffer(gl.FRAMEBUFFER, sampled.samples ? sampled.framebuffer : framebuffer);
    gl.viewport(0, 0, width, height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    // Density: everything is added up here (the composite maps it to ink).
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    const a = lineAlpha(layout, spreadOf(frame, dpr));
    const palette = paletteOf(inks);
    applyLines([...palette.line, a], { still: true }, 0);
    drawLines(all);
    // The strong threads, then the journey this visit follows, the strongest of all.
    const strokes = strokesOf(inks, dpr);
    stroke(threads, strokes.thread);
    if (journey) stroke(journey, strokes.journey);
    for (const set of edgeDraws) {
      applyLines([...(set.kind ? inks.event : inks.history), set.weight], { edges: true }, 0);
      drawCurves(set.curves);
    }
    applyDots([...palette.dots, palette.dotAlpha], false, 0);
    gl.bindVertexArray(grains.vao);
    gl.drawArrays(gl.POINTS, 0, grains.count);
    count(grains.count);
    if (sampled.samples) {
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, sampled.framebuffer);
      gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, framebuffer);
      gl.blitFramebuffer(0, 0, width, height, 0, 0, width, height, gl.COLOR_BUFFER_BIT, gl.NEAREST);
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.generateMipmap(gl.TEXTURE_2D);
    work.stillDrawCalls = work.drawCalls - before.drawCalls;
    work.stillVertices = work.vertices - before.vertices;
    dirty = false;
  }

  /** The travelling light: in the dark a comet of light added to the field; in the light a cut of the paper along the
   *  line with a bead of deep ink in it (the event hue along an edge), and the grains it passes flaring. */
  function drawLight(seconds: number, light: number) {
    const palette = paletteOf(inks);
    const cut: [number, number][] = inks.dark
      ? [
          [-1.2, 0.32],
          [1.2, 0.32],
          [-2.6, 0.1],
          [2.6, 0.1],
        ]
      : [
          [-2.5, 0.55],
          [-1.5, 0.85],
          [1.5, 0.85],
          [2.5, 0.55],
        ];
    const core: [number, number][] = inks.dark
      ? [[0, 0.95]]
      : [
          [-0.4, 0.95],
          [0.4, 0.95],
        ];
    // The journey of this visit carries the first light: its head leaves the far end as the light fades in.
    const startAt = (REVEAL_MS * LIGHT_FROM) / 1000;
    const journeyPhase = (speed: number) => (((0.16 - startAt * speed) % 1) + 1) % 1;
    const passes = (offsets: [number, number][], rgb: Rgb, edgeRgb: Rgb) => {
      for (const [offset, alpha] of offsets) {
        applyLines([...rgb, alpha * light], { pulse: true }, seconds, offset * dpr);
        drawLines(pulses);
        if (journey) {
          applyLines([...rgb, alpha * light], { pulse: true, phase: journeyPhase(0.05) }, seconds, offset * dpr);
          drawLines(journey);
        }
        applyLines([...edgeRgb, alpha * light], { pulse: true, edges: true }, seconds, offset * dpr);
        drawCurves(pulseEdges);
      }
    };
    if (inks.dark) gl.blendFunc(gl.ONE, gl.ONE);
    else gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    passes(cut, palette.halo, inks.dark ? inks.event : palette.halo);
    passes(core, palette.core, inks.event);
    applyDots([...(inks.dark ? palette.core : inks.history), 0.9 * light], true, seconds);
    gl.bindVertexArray(flares.vao);
    gl.drawArrays(gl.POINTS, 0, flares.count);
    count(flares.count);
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
    const eased = 1 - (1 - reveal) ** 3;
    const seconds = elapsed / 1000;
    gl.viewport(0, 0, width, height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.enable(gl.BLEND);
    if (inks.dark) gl.blendFunc(gl.ONE, gl.ONE);
    else gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.useProgram(quad);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.uniform1i(qu("u_field"), 0);
    gl.uniform2f(qu("u_res"), width, height);
    setPlace(qu);
    gl.uniform1f(qu("u_reveal"), reveal >= 1 ? 2 : -0.06 + 1.12 * eased);
    gl.uniform3f(qu("u_pointer"), (pointer?.x ?? 0) * dpr, (pointer?.y ?? 0) * dpr, pointer ? 1 : 0);
    gl.uniform1f(qu("u_radius"), 170 * dpr);
    const palette = paletteOf(inks);
    gl.uniform3f(qu("u_tint"), ...inks.history);
    gl.uniform3f(qu("u_glow"), ...palette.glow);
    gl.uniform3f(qu("u_deep"), ...palette.deep);
    gl.uniform1f(qu("u_gain"), palette.gain);
    gl.uniform1f(qu("u_dark"), inks.dark ? 1 : 0);
    gl.uniform1f(qu("u_bloom"), palette.bloom);
    gl.uniform1f(qu("u_cap"), palette.cap);
    gl.bindVertexArray(quadVao);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    count(4);
    const light = reduced ? 0 : Math.min(1, Math.max(0, (shown - REVEAL_MS * LIGHT_FROM) / LIGHT_IN_MS));
    if (light > 0) drawLight(seconds, light);
    if (lift >= 0 && !reduced) drawLift(palette.lift);
    gl.bindVertexArray(null);
    // The axis's words, on the field's clock (each moment on the development clock; else until all are shown).
    if (stepped || !revealed) {
      revealWords(options.layer, reduced ? null : shown);
      revealed = reduced || shown > REVEAL_MS + WORD_IN_MS;
    }
    times.drawMs += performance.now() - t0;
    times.frames++;
  }

  /** The family under the pointer, lifted: its lines in full ink, each of its edges in the hue of its kind. */
  function drawLift(ink: Rgb) {
    const first = layout.familyOf[2 * lift] ?? lift;
    const last = layout.familyOf[2 * lift + 1] ?? lift;
    const s0 = layout.segmentStart[first] ?? 0;
    const s1 = layout.segmentStart[last + 1] ?? 0;
    const e0 = layout.edgeStart[first] ?? 0;
    const e1 = layout.edgeStart[last + 1] ?? 0;
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    for (const offset of [-0.6 * dpr, 0, 0.6 * dpr]) {
      applyLines([...ink, 1], {}, 0, offset);
      drawCurves(everyId, s0, s1);
      applyLines([...inks.history, 1], { edges: true, kind: 0 }, 0, offset);
      drawCurves(allEdges, e0, e1);
      applyLines([...inks.event, 1], { edges: true, kind: 1 }, 0, offset);
      drawCurves(allEdges, e0, e1);
    }
  }

  function loop(now: number) {
    raf = 0;
    if (start < 0) start = now;
    if (times.last) times.frameMs += now - times.last;
    times.last = now;
    draw(now - start);
    if (running && !reduced) raf = requestAnimationFrame(loop);
  }

  function request() {
    if (stepped || ended) return;
    if (!raf) raf = requestAnimationFrame(loop);
  }

  return {
    mode: "webgl2",
    element: gl.canvas as HTMLCanvasElement,
    moving: !reduced,
    resize(w, h, f) {
      const size = devicePixels(w, h);
      dpr = size.dpr;
      width = size.width;
      height = size.height;
      const canvas = gl.canvas as HTMLCanvasElement;
      canvas.width = width;
      canvas.height = height;
      frame = f;
      mapped = shape();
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
      return { ...work, texture: { width, height, bytes: textureBytes } };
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
      for (const b of made.buffers) gl.deleteBuffer(b);
      for (const v of made.arrays) gl.deleteVertexArray(v);
      gl.deleteTexture(texture);
      gl.deleteFramebuffer(framebuffer);
      gl.deleteFramebuffer(sampled.framebuffer);
      gl.deleteRenderbuffer(sampled.renderbuffer);
    },
  };
}

/** The most pixels the 2D still's density holds (a field larger than this on the screen is drawn at fewer and scaled). */
const STILL_PIXELS = 1_600_000;

/** The still field on a 2D canvas (without WebGL2, or where WebGL draws in software): the same lines, strokes, edges
 *  and grains as the WebGL still, added up as density in floats on the CPU (`lib/hero/density.ts`) and written once,
 *  mapped as the composite maps it (1 − e^−density, the same ramp and bloom), so that its dense core keeps its lines;
 *  the fans laid over the field in the event hue after it, so that they keep their hue in the dense core. Drawn in
 *  slices of a few milliseconds one a frame, so that no long task holds the page. On a device of four cores or fewer,
 *  1,500 of the lines (an even share of them). No light, no lift; the axis's words are shown at once. */
function createStill(canvas: HTMLCanvasElement, layout: LineageLayout, marked: Marked, layer?: HTMLElement): Field {
  const context = stillContext(canvas);
  let job = 0;
  let painted = 0;
  let ended = false;
  let size: { w: number; h: number; frame: FieldFrame } = {
    w: 1,
    h: 1,
    frame: { far: { x: 0, top: 0, bottom: 1 }, near: { x: 1, top: 0, bottom: 1 } },
  };
  let inks: Inks = LIGHT_INKS;
  const slow = typeof navigator !== "undefined" && (navigator.hardwareConcurrency || 8) <= 4;
  const share = slow ? Math.min(1, 1500 / Math.max(1, layout.shown)) : 1;
  function paint() {
    if (!context || ended) return;
    if (job) cancelAnimationFrame(job);
    job = 0;
    const { dpr, width, height } = devicePixels(size.w, size.h);
    canvas.width = width;
    canvas.height = height;
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.clearRect(0, 0, width, height);
    revealWords(layer, null);
    const work = stillWork(layout, marked, size.frame, dpr, inks, share);
    const step = () => {
      job = 0;
      if (ended) return;
      const began = performance.now();
      while (performance.now() - began < 6) if (work.next()) break;
      if (!work.done()) {
        job = requestAnimationFrame(step);
        return;
      }
      work.put(context);
      painted++;
    };
    job = requestAnimationFrame(step);
  }
  return {
    mode: "canvas2d",
    element: canvas,
    moving: false,
    resize(w, h, frame) {
      size = { w, h, frame };
      paint();
    },
    setColours(c) {
      inks = c;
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
      if (job) cancelAnimationFrame(job);
      job = 0;
    },
  };
}

/** The work of one still, as small steps (`next`, true when a step has filled its slice): the lines, strokes, edges and
 *  grains added to the density in chunks, then its rows mapped into the canvas's pixels; `put` writes them. */
function stillWork(
  layout: LineageLayout,
  marked: Marked,
  frame: FieldFrame,
  canvasDpr: number,
  inks: Inks,
  share: number,
): { next(): boolean; done(): boolean; put(context: CanvasRenderingContext2D): void } {
  const place = placer(frame);
  const palette = paletteOf(inks);
  const { farHalf, nearHalf, depth, flare } = shapeOf(frame);
  // The density is held at the canvas's pixels, or at fewer where the field would take more than `STILL_PIXELS` of
  // them (a large screen of two device pixels to the CSS pixel), and drawn scaled.
  const css = {
    width: Math.abs(frame.near.x - frame.far.x) + 24,
    height: Math.max(frame.far.bottom, frame.near.bottom) - Math.min(frame.far.top, frame.near.top) + 24,
  };
  const dpr = Math.min(canvasDpr, Math.sqrt(STILL_PIXELS / Math.max(1, css.width * css.height)));
  // The box of the field in device px (with a margin for the strokes and the bloom).
  const margin = 12 * dpr;
  const left = Math.floor(Math.min(frame.far.x, frame.near.x) * dpr - margin);
  const top = Math.floor(Math.min(frame.far.top, frame.near.top) * dpr - margin);
  const right = Math.ceil(Math.max(frame.far.x, frame.near.x) * dpr + margin);
  const bottom = Math.ceil(Math.max(frame.far.bottom, frame.near.bottom) * dpr + margin);
  const field = density(left, top, right - left, bottom - top);
  const fans = density(left, top, right - left, bottom - top);
  const base = lineAlpha(layout, spreadOf(frame, dpr));
  const strokes = strokesOf(inks, dpr);
  const every = fanSampling(layout, frame, dpr);
  const eras = layout.eras;
  /** A curve of the field as the shaders draw it (x along, y by a smooth step), its points in device px. */
  const trace = (data: Float32Array, o: number, offset: number, draw: (a: Point, b: Point, x: number) => void) => {
    const x0 = data[o] ?? 0;
    const y0 = data[o + 1] ?? 0;
    const x1 = data[o + 2] ?? 0;
    const y1 = data[o + 3] ?? 0;
    const n = Math.abs(y1 - y0) < 1e-6 ? 1 : 8;
    let last: Point | null = null;
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      const p = place(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t * t * (3 - 2 * t));
      const at = { x: p.x * dpr, y: p.y * dpr + offset };
      if (last) draw(last, at, x0 + (x1 - x0) * t);
      last = at;
    }
  };
  /** Rows of a set of segments or edges, drawn by `each`. */
  const tasks: (() => void)[] = [];
  const rowsOf = (data: Float32Array, stride: number, each: (o: number) => void) => {
    const rows = data.length / stride;
    for (let r = 0; r < rows; r += 120) {
      const from = r;
      tasks.push(() => {
        for (let q = from; q < Math.min(rows, from + 120); q++) each(q * stride);
      });
    }
  };
  // Every id's line, each of its own weight and era as the shader gives it.
  for (const data of [layout.lines.all.straight, layout.lines.all.curved])
    rowsOf(data, SEGMENT_FLOATS, (o) => {
      const meta = data[o + 5] ?? 0;
      const phase = meta - Math.floor(meta);
      if (share < 1 && (phase * 7.77) % 1 > share) return;
      const era = eras > 1 ? Math.floor(meta) / (eras - 1) : 0;
      const weight = palette.fibre[0] + palette.fibre[1] * ((phase * 13.731) % 1) ** palette.fibre[2];
      const rgb = mixed(palette.line, palette.young, era);
      const fade = data[o + 4] ?? 0;
      trace(data, o, 0, (p, q, x) => {
        const s = screenShare(Math.min(1, Math.max(0, x)), depth);
        const scale = (farHalf + (nearHalf - farHalf) * Math.max(0, s) ** flare) / nearHalf;
        const u = (x - (data[o] ?? 0)) / Math.max(1e-6, (data[o + 2] ?? 0) - (data[o] ?? 0));
        const faded = fade === 1 ? u : fade === 2 ? 1 - u : 1;
        const a = base * weight * (1 - 0.38 * era) * scale * (palette.fibre[3] + (1 - palette.fibre[3]) * x) * faded;
        line(field, p, q, rgb, a);
      });
    });
  // The strong threads and the journey of the visit: their paper cleared, then their hairlines.
  const strokeOf = (set: Lines, s: Stroke) => {
    for (const data of [set.straight, set.curved]) {
      for (const offset of s.halo)
        rowsOf(data, SEGMENT_FLOATS, (o) => {
          trace(data, o, offset, (p, q) => {
            line(field, p, q, s.rgb, s.clear, true);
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
  strokeOf(marked.threads, strokes.thread);
  if (marked.focal) strokeOf(marked.focal, strokes.journey);
  // The edges: one id continued by another in the field; the fans (sampled as the WebGL field samples them) laid over
  // it.
  rowsOf(layout.edges, EDGE_FLOATS, (o) => {
    const e = o / EDGE_FLOATS;
    const weight = edgeWeight(layout, every, e);
    if (!weight) return;
    const fan = (layout.edges[o + 4] ?? 0) === 1;
    trace(layout.edges, o, 0, (p, q) => {
      line(fan ? fans : field, p, q, fan ? inks.event : inks.history, weight);
    });
  });
  // The grains of the new versions, each lighter where they lie deep (a column of grains, never a bar).
  const crowd = Math.max(1, (2 * dpr) / Math.max(0.05, spreadOf(frame, dpr) / layout.widest));
  rowsOf(layout.dots, DOT_FLOATS, (o) => {
    const p = place(layout.dots[o] ?? 0, layout.dots[o + 1] ?? 0);
    const jitter = ((((o * 0.618034) % 1) + 1) % 1) - 0.5;
    // Most grains faint and a few strong, as the shader weighs them.
    const weight = 0.25 + 1.75 * ((((o * 0.7548776662) % 1) + 1) % 1) ** 3;
    const at = { x: p.x * dpr + jitter * 1.2 * dpr, y: p.y * dpr };
    grain(field, at, Math.max(1, Math.round(2 * dpr)), palette.dots, (palette.dotAlpha * weight) / crowd);
  });
  const map: ToneMap = {
    dark: inks.dark,
    gain: palette.gain,
    cap: palette.cap,
    deep: palette.deep,
    glow: palette.glow,
    bloom: palette.bloom,
  };
  const fanMap: ToneMap = { ...map, dark: false, cap: 0.85, bloom: 0 };
  const image = new ImageData(field.width, field.height);
  const glow = { near: blurred(field, 6), wide: blurred(field, 22) };
  // The glow summed, then the rows mapped, in bands small enough for a slice.
  for (let y = 0; y < field.height; y += 64) {
    const from = y;
    tasks.push(() => {
      glow.near.add(from, from + 64);
      glow.wide.add(from, from + 64);
    });
  }
  for (let y = 0; y < field.height; y += 16) {
    const from = y;
    tasks.push(() => {
      writeRows(field, map, image.data, [from, from + 16], glow, { density: fans, map: fanMap });
    });
  }
  let next = 0;
  return {
    next() {
      tasks[next]?.();
      next++;
      return next >= tasks.length;
    },
    done: () => next >= tasks.length,
    put(context) {
      if (dpr === canvasDpr) {
        context.putImageData(image, field.left, field.top);
        return;
      }
      const held = document.createElement("canvas");
      held.width = field.width;
      held.height = field.height;
      held.getContext("2d")?.putImageData(image, 0, 0);
      const k = canvasDpr / dpr;
      context.drawImage(held, field.left * k, field.top * k, field.width * k, field.height * k);
    },
  };
}
