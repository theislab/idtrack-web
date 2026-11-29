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
  idAt,
  simplified,
  type LineageLayout,
  type Lines,
} from "../../lib/hero/lineageLayout";
import { blurred, density, grain, line, writeRows, type Density, type ToneMap } from "../../lib/hero/density";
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
out float v_pxPer;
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
  // Device px along the screen per unit of the field's x here (the perspective's derivative), for lengths in px.
  float r = u_shape.z;
  float den = r - (r - 1.0) * x;
  v_pxPer = (u_ends.y - u_ends.x) * r / (den * den);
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
in float v_pxPer;
uniform vec4 u_colour;
uniform vec3 u_young;
uniform float u_time;
uniform float u_pulse;
uniform float u_still;
uniform float u_kind;   // only edges of this kind (-1: every one)
uniform float u_phase;  // the light's phase for every line drawn (-1: each line's own)
uniform vec4 u_fibre;   // a thread's weight: floor + gain * h^power (h its hash); the haze at the far end
uniform vec3 u_drop;    // the light as a drop of ink (the light theme): its kind (0 none: the light of the dark; 1 the
                        // drop's head and tail; 2 the line darker behind it), the tail (device px), the trail (s)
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
  if (u_pulse > 0.5) {
    float phase = u_phase >= 0.0 ? u_phase : v_phase;
    if (u_drop.x < 0.5) a *= pulseLight(v_x, phase, u_time);
    else {
      // Behind the head: device px along the line, and seconds since the head passed.
      float behind = (pulseHead(phase, u_time) - v_x) * v_pxPer;
      float since = (pulseHead(phase, u_time) - v_x) / (2.2 * pulseSpeed(phase));
      if (u_drop.x < 1.5) a *= behind > -1.5 && behind <= 0.0 ? 1.0 : (behind > 0.0 && behind < u_drop.y ? pow(1.0 - behind / u_drop.y, 1.4) : 0.0);
      else a *= since > 0.0 && since < u_drop.z ? 1.0 : 0.0;
    }
  }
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
uniform vec2 u_ramp;   // light: the ink of the faintest line, and the density at which a line reaches it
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
    // Ink on the paper, an engraving in neutral ink: the hairlines' density is the ink (the paper shows between them),
    // from u_ramp.x of it for the faintest line to u_cap where it is densest; no halo. The pointer's light and the
    // reveal's front deepen the ink (u_tint is the ink); hue only where the lines drawn carry one.
    float ink = smoothstep(0.0, u_ramp.y, c.a) * (u_ramp.x + (u_cap - u_ramp.x) * a);
    vec3 rgb = mix(hue, u_tint, glow * 0.6) * ink + u_tint * front * ink * 0.9;
    colour = vec4(rgb, ink) * shown;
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

/** The light theme's ramp of ink (an engraving in neutral ink): the faintest line at 6 % of the ink, the densest core
 *  at most 88 %, a line reaching the faintest ink at this density of the still. */
export const LIGHT_RAMP = { floor: 0.06, cap: 0.88, faint: 0.02 } as const;

/** The inks of each theme. Dark: light on the night (pale steel lines, the younger eras a neutral silver, added up with
 *  a bloom; most threads faint, a few bright; the sparse field deep indigo). Light: ink on the paper, an engraving
 *  (deep blue-black hairlines, the younger eras a lighter neutral ink; most threads a fine haze and a few cut strong;
 *  the densest core at most `cap` of ink). Blue is left to what the key gives it: a curve where one id is continued by
 *  another, a grain at a new version, and the journey of the visit. The travelling light: in the dark a comet of light;
 *  in the light a cut of the paper with a bead of deep ink in it (the event hue on an edge). */
export function paletteOf(inks: Inks) {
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
      tint: inks.history,
      gain: 0.85,
      cap: 1,
      ramp: [0, 0] as [number, number],
      bloom: 0.7,
      fibre: [0.25, 3.0, 5.0, 0.55] as [number, number, number, number],
    };
  return {
    line: inks.ink,
    young: mixed(inks.ink, inks.paper, 0.3),
    deep: inks.ink,
    thread: inks.ink,
    journey: inks.history,
    dots: inks.history,
    dotAlpha: 0.4,
    core: inks.ink,
    halo: inks.paper,
    lift: inks.ink,
    glow: inks.ink,
    tint: inks.ink,
    gain: 1.6,
    cap: LIGHT_RAMP.cap,
    ramp: [LIGHT_RAMP.floor, LIGHT_RAMP.faint] as [number, number],
    bloom: 0,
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
 *  journeys pass: in the light 1 px of ink with 2 px of the paper cleared about them; in the dark 1.25 px of light with
 *  2 px of the night), the threads this browser followed (`--thread-2`, 1.5 px, in the ink at full strength, a margin
 *  cleared about them), the journey of the visit (the history hue, the one coloured thread: in the light 1.5 px with
 *  1 px of the paper cleared on each side; in the dark 2 px with 2 px of the night), and a strip's strongest thread
 *  (`--thread-3`, 3 px of ink with 1 px of the ground). */
function strokesOf(inks: Inks, dpr: number): Record<"thread" | "followed" | "journey" | "strong", Stroke> {
  const palette = paletteOf(inks);
  // A margin of the ground about a stroke, `side` px on each side.
  const halo = (width: number, side: number) => strokeOffsets(width + 2 * side, dpr);
  const dark = inks.dark;
  return {
    strong: { offsets: strokeOffsets(3, dpr), rgb: inks.ink, alpha: 3, halo: halo(3, 1), clear: 1 },
    thread: dark
      ? { offsets: strokeOffsets(1.25, dpr), rgb: palette.thread, alpha: 0.3, halo: halo(1.25, 2), clear: 0.5 }
      : { offsets: strokeOffsets(1, dpr), rgb: palette.thread, alpha: 1.1, halo: halo(1, 2), clear: 0.5 },
    followed: { offsets: strokeOffsets(1.5, dpr), rgb: inks.ink, alpha: 1, halo: halo(1.5, 2), clear: 1 },
    journey: dark
      ? { offsets: strokeOffsets(2, dpr), rgb: palette.journey, alpha: 3, halo: halo(2, 2), clear: 0.85 }
      : { offsets: strokeOffsets(1.5, dpr), rgb: palette.journey, alpha: 2.6, halo: halo(1.5, 1), clear: 1 },
  };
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

/** How the field is to be drawn: under reduced motion; the ids of the journey this visit follows (drawn strongest,
 *  the first light along them; empty for none); the ids drawn as strong threads (the ids the showcase's journeys pass;
 *  where not given, the ids of the showcase's families); the development switch; the layer of the page's words over
 *  the field, whose elements marked `data-reveal` (their release as a fraction of the time axis) the renderer shows as
 *  the field's reveal passes them, on its own clock. */
export interface FieldOptions {
  reduced: boolean;
  focus?: readonly number[];
  threads?: readonly number[];
  /** The ids this browser followed and their families (`idtrack-recent`), drawn in `--thread-2` of the ink. */
  followed?: readonly number[];
  stepped?: boolean;
  layer?: HTMLElement;
  /** Called when the renderer's mode or canvas changes (its programs compiled, or WebGL given up). */
  changed?: () => void;
  /** Called once, when the field's first pixels are on its canvas (WebGL's first frame, or the still's first, coarse,
   *  drawing): the words set over the field wait for them, so that no axis stands alone over bare paper. */
  painted?: () => void;
}

/** The ms after the field's start at which its reveal along time passes the fraction `u` of the time axis (the
 *  composite's front, `u_reveal`, eased as `draw` eases it), for a reveal of `revealMs`. */
export function revealedAt(u: number, revealMs = REVEAL_MS): number {
  const eased = Math.min(1, Math.max(0, (u + 0.06) / 1.12));
  return revealMs * (1 - Math.cbrt(1 - eased));
}

/** How long a word of the axis takes to appear once the reveal has passed its release. */
const WORD_IN_MS = 200;

/** The opacity of the layer's revealed elements at `elapsed` ms after the field's start (every one shown where the
 *  field does not move). */
function revealWords(layer: HTMLElement | undefined, elapsed: number | null, revealMs = REVEAL_MS): void {
  if (!layer) return;
  for (const element of layer.querySelectorAll<HTMLElement>("[data-reveal]")) {
    const u = Number(element.dataset["reveal"]);
    const shown = elapsed === null ? 1 : Math.min(1, Math.max(0, (elapsed - revealedAt(u, revealMs)) / WORD_IN_MS));
    element.style.opacity = String(shown);
  }
}

/** One layout drawn in a field, with the lines it draws beyond every id's. */
interface Layer {
  layout: LineageLayout;
  marked: Marked;
}

/** Where a field's layers stand: each layer's frame (in the order of the layers), and the frame of the time axis they
 *  share, on which the reveal along time and the pointer's light are read (for one layer, its own frame). */
export interface FieldPlace {
  frames: readonly FieldFrame[];
  axis: FieldFrame;
}

/** How a field moves: its reveal along time (ms), and whether light then travels along its lines; a field without
 *  light holds still once revealed and is drawn again only for the pointer. */
interface Motion {
  revealMs: number;
  light: boolean;
}

/** The renderer of the home's field: WebGL2 where the page draws by a GPU (`canvas.ts`, `pageGraphics`), else the
 *  still on a 2D canvas. */
export function createField(canvas: HTMLCanvasElement, layout: LineageLayout, options: FieldOptions): Field {
  const focus = options.focus ?? [];
  const marked: Marked = {
    focal: focus.length ? simplified(layout, focus, layout.tolerance) : null,
    threads: options.threads ? simplified(layout, options.threads, layout.tolerance) : layout.lines.focal,
    followed: options.followed?.length ? simplified(layout, options.followed, layout.tolerance) : null,
  };
  return fieldPicture<FieldFrame>(canvas, [{ layout, marked }], options, { revealMs: REVEAL_MS, light: true }, (f) => ({
    frames: [f],
    axis: f,
  }));
}

/** How long the threads a visitor followed take to come in once the field is revealed. */
const FOLLOWED_IN_MS = 400;

/** The reveal of bands along time, once. */
const BANDS_REVEAL_MS = 1200;

/** The fields of several graphs in one canvas (Explore's graphs), each a band on one release axis (`bandsPlace`):
 *  each band the layout of a graph's `GET /organisms/{organism}/lineages` drawn as the home draws its field, seen
 *  square on; revealed together along time once (`BANDS_REVEAL_MS`), then held still and drawn again only for the
 *  pointer (`setPointer` with `bandLift` of what `bandAt` finds). One WebGL2 context for all of them where the page
 *  draws by a GPU, else the still on a 2D canvas; `work()` reads a frame's GPU work, and `drawAt` draws a moment on
 *  the development clock (`exposeClock` of `canvas.ts`). */
export type Bands = Picture<FieldPlace>;

export interface BandsOptions {
  reduced: boolean;
  /** Per band, ids drawn as strong threads (none where not given). */
  threads?: readonly (readonly number[] | undefined)[];
  stepped?: boolean;
  layer?: HTMLElement;
  changed?: () => void;
  painted?: () => void;
}

export function createBands(
  canvas: HTMLCanvasElement,
  layouts: readonly LineageLayout[],
  options: BandsOptions,
): Bands {
  const layers = layouts.map((layout, b) => ({
    layout,
    marked: { focal: null, followed: null, threads: simplified(layout, options.threads?.[b] ?? [], layout.tolerance) },
  }));
  return fieldPicture<FieldPlace>(
    canvas,
    layers,
    options,
    { revealMs: BANDS_REVEAL_MS, light: false },
    (place) => place,
  );
}

/** A field seen square on (no perspective): its releases from `left` to `right`, its lines between `top` and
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
  options: Omit<FieldOptions, "focus" | "threads" | "followed">,
  motion: Motion,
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
          build: () => createWebgl(gl, programs, layers, options, motion, placeOf),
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

/** The lines a field draws beyond every id's: the journey of the visit (null: none), the strong threads and the
 *  threads this browser followed (null: none). */
interface Marked {
  focal: Lines | null;
  threads: Lines;
  followed: Lines | null;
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
  /** A vertex array of instanced curves over `data` (segments or edges); `vertices` along each (2: a straight line). */
  function curves(data: Float32Array, stride: number, vertices = STEPS + 1): Curves {
    const vao = vertexArray();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer());
    gl.bufferData(gl.ARRAY_BUFFER, vertices === 2 ? new Float32Array([0, 1]) : steps, gl.STATIC_DRAW);
    const at = gl.getAttribLocation(lines, "a_t");
    gl.enableVertexAttribArray(at);
    gl.vertexAttribPointer(at, 1, gl.FLOAT, false, 0, 0);
    const instances = buffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, instances);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    const seg = gl.getAttribLocation(lines, "a_seg");
    const meta = gl.getAttribLocation(lines, "a_meta");
    let n = data.length / stride;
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
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer());
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    const at = gl.getAttribLocation(programs.dots, "a_dot");
    gl.enableVertexAttribArray(at);
    gl.vertexAttribPointer(at, 3, gl.FLOAT, false, DOT_FLOATS * 4, 0);
    return { vao, count: data.length / DOT_FLOATS };
  };
  return {
    work,
    count,
    curves,
    drawCurves,
    drawn: (parts: Lines): Drawn => ({
      straight: curves(parts.straight, SEGMENT_FLOATS, 2),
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
function layerGpu(kit: Kit, { layout, marked }: Layer) {
  const empty = new Float32Array(0);
  const edgeDraws: { kind: number; weight: number; curves: Curves }[] = [];
  let sampledAs = "";
  return {
    layout,
    everyId: kit.curves(layout.segments, SEGMENT_FLOATS),
    all: kit.drawn(layout.lines.all),
    threads: kit.drawn(marked.threads),
    followed: marked.followed ? kit.drawn(marked.followed) : null,
    pulses: kit.drawn(layout.lines.pulses),
    journey: marked.focal ? kit.drawn(marked.focal) : null,
    allEdges: kit.curves(layout.edges, EDGE_FLOATS),
    pulseEdges: kit.curves(layout.pulseEdges, EDGE_FLOATS),
    grains: kit.dotArray(layout.dots),
    flares: kit.dotArray(layout.pulseDots),
    edgeDraws,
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

/** The texture the still field is drawn into, at the canvas's size: half floats where the browser can draw into them
 *  (thousands of faint lines add up without the steps of 8 bits), drawn through a multisampled buffer and resolved
 *  into it (a context's own antialiasing reaches only the canvas), with its mipmaps (the composite's glow). */
function stillTarget(gl: WebGL2RenderingContext) {
  const texture = gl.createTexture();
  const framebuffer = gl.createFramebuffer();
  const sampled = { framebuffer: gl.createFramebuffer(), renderbuffer: gl.createRenderbuffer(), samples: 0, size: "" };
  const floats =
    gl.getExtension("EXT_color_buffer_float") !== null || gl.getExtension("EXT_color_buffer_half_float") !== null;
  const format = floats ? gl.RGBA16F : gl.RGBA8;
  const samples = (() => {
    const counts = gl.getInternalformatParameter(gl.RENDERBUFFER, format, gl.SAMPLES) as Int32Array | null;
    return Math.max(0, ...[...(counts ?? [])].filter((c) => c <= SAMPLES));
  })();
  let bytes = 0;
  return {
    texture,
    bytes: () => bytes,
    /** Sized to the canvas and bound to be drawn into. */
    open(width: number, height: number) {
      gl.bindTexture(gl.TEXTURE_2D, texture);
      if (floats) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, width, height, 0, gl.RGBA, gl.HALF_FLOAT, null);
      else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      bytes = Math.round(width * height * (floats ? 8 : 4) * (4 / 3) + width * height * (floats ? 8 : 4) * samples);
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
      gl.bindFramebuffer(gl.FRAMEBUFFER, sampled.samples ? sampled.framebuffer : framebuffer);
      gl.viewport(0, 0, width, height);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
    },
    /** The multisampled drawing resolved into the texture, and its mipmaps made. */
    close(width: number, height: number) {
      if (sampled.samples) {
        gl.bindFramebuffer(gl.READ_FRAMEBUFFER, sampled.framebuffer);
        gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, framebuffer);
        gl.blitFramebuffer(0, 0, width, height, 0, 0, width, height, gl.COLOR_BUFFER_BIT, gl.NEAREST);
        gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null);
      }
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.generateMipmap(gl.TEXTURE_2D);
    },
    release() {
      gl.deleteTexture(texture);
      gl.deleteFramebuffer(framebuffer);
      gl.deleteFramebuffer(sampled.framebuffer);
      gl.deleteRenderbuffer(sampled.renderbuffer);
    },
  };
}

/** A frame's map in device pixels, as the shaders take it (`u_ends`, `u_shape`). */
interface Mapped {
  ends: readonly [number, number, number, number];
  shape: readonly [number, number, number, number];
}

function mappedOf(frame: FieldFrame, dpr: number): Mapped {
  const s = shapeOf(frame);
  return {
    ends: [frame.far.x * dpr, frame.near.x * dpr, frame.far.bottom * dpr, frame.near.bottom * dpr],
    shape: [s.farHalf * dpr, s.nearHalf * dpr, s.depth, s.flare],
  };
}

const NO_FRAME: FieldFrame = { far: { x: 0, top: 0, bottom: 1 }, near: { x: 1, top: 0, bottom: 1 } };

/** The travelling light, the same lines, count and pace in both themes (`PULSE`): in the dark a comet of light (a core
 *  and its glow, each an offset across its line in CSS px and a strength), added to the field; in the light the light
 *  is ink: behind each drop its line stays a step darker (`trail`: that much more ink, 1.5 px across, for its seconds), and
 *  the drop itself is the accent, a head 1.5 px across and a tail 28 px long that thins (its sides 7 px) and fades
 *  (`drop`: offset across, strength, tail in CSS px). */
export const PULSE_PASSES = {
  dark: {
    cut: [
      [-1.2, 0.32],
      [1.2, 0.32],
      [-2.6, 0.1],
      [2.6, 0.1],
    ] as [number, number][],
    core: [[0, 0.95]] as [number, number][],
  },
  light: {
    trail: { alpha: 0.6, seconds: 1.6, offsets: [-0.25, 0.25] as readonly number[] },
    drop: [
      [0, 1, 28],
      [-0.25, 1, 7],
      [0.25, 1, 7],
    ] as [number, number, number][],
  },
} as const;

/** The composite's uniforms that are the theme's (`paletteOf`) and the history hue the pointer's light draws toward. */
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
  options: Omit<FieldOptions, "focus" | "threads" | "followed">,
  motion: Motion,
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
  let revealed = false;
  let shownOnce = false;
  const times = { frames: 0, frameMs: 0, drawMs: 0, last: 0 };
  const lu = uniformsOf(gl, lines);
  const du = uniformsOf(gl, dotsProgram);
  const qu = uniformsOf(gl, quad);
  const setPlace = (at: (name: string) => WebGLUniformLocation | null, map: Mapped) => {
    gl.uniform4f(at("u_ends"), ...map.ends);
    gl.uniform4f(at("u_shape"), ...map.shape);
  };

  function applyLines(
    colour: [number, number, number, number],
    mode: {
      pulse?: boolean;
      still?: boolean;
      edges?: boolean;
      kind?: number;
      phase?: number;
      drop?: readonly [number, number, number];
    },
    time: number,
    at: { map: Mapped; eras: number },
    offset = 0,
  ) {
    gl.useProgram(lines);
    setPlace(lu, at.map);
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
    gl.uniform3f(lu("u_drop"), ...(mode.drop ?? ([0, 0, 0] as const)));
    gl.uniform1f(lu("u_eras"), at.eras);
  }

  function applyDots(colour: [number, number, number, number], flare: boolean, time: number, i: number) {
    const layout = specs[i]?.layout;
    gl.useProgram(dotsProgram);
    setPlace(du, maps[i] ?? axisMap);
    gl.uniform2f(du("u_res"), width, height);
    gl.uniform1f(du("u_size"), 2 * dpr);
    gl.uniform1f(du("u_time"), time);
    gl.uniform1f(du("u_flare"), flare ? 1 : 0);
    // How many grains deep a column of new versions lies at the near end: the ids' spacing against a grain's size.
    const spread = spreadOf(place.frames[i] ?? NO_FRAME, dpr);
    gl.uniform1f(du("u_crowd"), (2 * dpr) / Math.max(0.05, spread / (layout?.widest ?? 1)));
    gl.uniform4f(du("u_colour"), ...colour);
  }

  /** A stroke of the still field: its margin of paper cleared, then its hairlines added. */
  function stroke(set: Drawn, s: Stroke, at: { map: Mapped; eras: number }) {
    if (s.halo.length) {
      gl.blendFunc(gl.ZERO, gl.ONE_MINUS_SRC_ALPHA);
      for (const offset of s.halo) {
        applyLines([0, 0, 0, s.clear], {}, 0, at, offset);
        kit.drawLines(set);
      }
    }
    gl.blendFunc(gl.ONE, gl.ONE);
    for (const offset of s.offsets) {
      applyLines([...s.rgb, s.alpha], {}, 0, at, offset);
      kit.drawLines(set);
    }
  }

  /** One layer's density: every id's line, its strong threads and journey, its edges and its grains. */
  function stillLayer(layer: LayerGpu, i: number) {
    const frame = place.frames[i] ?? NO_FRAME;
    const at = { map: maps[i] ?? axisMap, eras: layer.layout.eras };
    const a = lineAlpha(layer.layout, spreadOf(frame, dpr));
    const palette = paletteOf(inks);
    applyLines([...palette.line, a], { still: true }, 0, at);
    kit.drawLines(layer.all);
    // The strong threads, then the journey this visit follows, the strongest of all.
    const strokes = strokesOf(inks, dpr);
    stroke(layer.threads, strokes.thread, at);
    if (layer.journey) stroke(layer.journey, strokes.journey, at);
    for (const set of layer.edgeDraws) {
      applyLines([...(set.kind ? inks.event : inks.history), set.weight], { edges: true }, 0, at);
      kit.drawCurves(set.curves);
    }
    applyDots([...palette.dots, palette.dotAlpha], false, 0, i);
    gl.bindVertexArray(layer.grains.vao);
    gl.drawArrays(gl.POINTS, 0, layer.grains.count);
    kit.count(layer.grains.count);
  }

  /** The still field, into the texture, with its mipmaps (the composite's glow). */
  function drawStill() {
    const before = { ...work };
    layers.forEach((layer, i) => {
      layer.loadEdges(place.frames[i] ?? NO_FRAME, dpr);
    });
    target.open(width, height);
    // Density: everything is added up here (the composite maps it to ink).
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    layers.forEach(stillLayer);
    target.close(width, height);
    work.stillDrawCalls = work.drawCalls - before.drawCalls;
    work.stillVertices = work.vertices - before.vertices;
    dirty = false;
  }

  /** The travelling light of one layer (`PULSE_PASSES`), along its lines that carry it, the journey of the visit
   *  (which carries the first: its head leaves the far end as the light fades in) and the edges they meet; in the dark
   *  the grains it passes flare. */
  function drawLight(layer: LayerGpu, i: number, seconds: number, light: number) {
    const at = { map: maps[i] ?? axisMap, eras: layer.layout.eras };
    const startAt = (REVEAL_MS * LIGHT_FROM) / 1000;
    const journeyPhase = (((0.16 - startAt * 0.05) % 1) + 1) % 1;
    const along = (
      colour: [number, number, number, number],
      drop: readonly [number, number, number],
      offset: number,
    ) => {
      applyLines(colour, { pulse: true, drop }, seconds, at, offset * dpr);
      kit.drawLines(layer.pulses);
      if (layer.journey) {
        applyLines(colour, { pulse: true, drop, phase: journeyPhase }, seconds, at, offset * dpr);
        kit.drawLines(layer.journey);
      }
    };
    const edges = (
      colour: [number, number, number, number],
      drop: readonly [number, number, number],
      offset: number,
    ) => {
      applyLines(colour, { pulse: true, edges: true, drop }, seconds, at, offset * dpr);
      kit.drawCurves(layer.pulseEdges);
    };
    if (!inks.dark) {
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      const { trail, drop } = PULSE_PASSES.light;
      const behind = [2, 0, trail.seconds] as const;
      for (const offset of trail.offsets) {
        along([...inks.ink, trail.alpha * light], behind, offset);
        edges([...inks.ink, trail.alpha * light], behind, offset);
      }
      for (const [offset, alpha, tail] of drop) {
        along([...inks.accent, alpha * light], [1, tail * dpr, 0], offset);
        edges([...inks.accent, alpha * light], [1, tail * dpr, 0], offset);
      }
      return;
    }
    const palette = paletteOf(inks);
    gl.blendFunc(gl.ONE, gl.ONE);
    const none = [0, 0, 0] as const;
    for (const [offset, alpha] of PULSE_PASSES.dark.cut) {
      along([...palette.halo, alpha * light], none, offset);
      edges([...inks.event, alpha * light], none, offset);
    }
    for (const [offset, alpha] of PULSE_PASSES.dark.core) {
      along([...palette.core, alpha * light], none, offset);
      edges([...inks.event, alpha * light], none, offset);
    }
    applyDots([...palette.core, 0.9 * light], true, seconds, i);
    gl.bindVertexArray(layer.flares.vao);
    gl.drawArrays(gl.POINTS, 0, layer.flares.count);
    kit.count(layer.flares.count);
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
    gl.bindTexture(gl.TEXTURE_2D, target.texture);
    gl.uniform1i(qu("u_field"), 0);
    gl.uniform2f(qu("u_res"), width, height);
    setPlace(qu, axisMap);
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
    const shown = reduced ? motion.revealMs : elapsed;
    const reveal = Math.min(1, shown / motion.revealMs);
    composite(reveal, 1 - (1 - reveal) ** 3);
    // The threads this browser followed, over the field at full strength once it is revealed.
    const followedIn = reduced ? 1 : Math.min(1, Math.max(0, (shown - motion.revealMs) / FOLLOWED_IN_MS));
    if (followedIn > 0)
      layers.forEach((layer, i) => {
        drawFollowed(layer, i, followedIn);
      });
    const light =
      reduced || !motion.light ? 0 : Math.min(1, Math.max(0, (shown - REVEAL_MS * LIGHT_FROM) / LIGHT_IN_MS));
    if (light > 0)
      layers.forEach((layer, i) => {
        drawLight(layer, i, elapsed / 1000, light);
      });
    if (lift >= 0 && !reduced) drawLift(paletteOf(inks).lift);
    gl.bindVertexArray(null);
    // The axis's words, on the field's clock (each moment on the development clock; else until all are shown).
    if (stepped || !revealed) {
      revealWords(options.layer, reduced ? null : shown, motion.revealMs);
      revealed = reduced || shown > motion.revealMs + WORD_IN_MS;
    }
    times.drawMs += performance.now() - t0;
    times.frames++;
    if (!shownOnce) {
      shownOnce = true;
      options.painted?.();
      // The words the page sets over the field once it is painted are shown as this frame shows its own (on the
      // development clock no other frame may follow).
      requestAnimationFrame(() =>
        requestAnimationFrame(() => {
          if (!ended) revealWords(options.layer, reduced ? null : shown, motion.revealMs);
        }),
      );
    }
  }

  /** The threads a layer's visitor followed (`strokesOf`'s `followed`): a margin of the ground, then the ink at full
   *  strength, `alpha` of it as they come in. */
  function drawFollowed(layer: LayerGpu, i: number, alpha: number) {
    if (!layer.followed) return;
    const at = { map: maps[i] ?? axisMap, eras: layer.layout.eras };
    const s = strokesOf(inks, dpr).followed;
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    for (const offset of s.halo) {
      applyLines([...inks.paper, alpha], {}, 0, at, offset);
      kit.drawLines(layer.followed);
    }
    for (const offset of s.offsets) {
      applyLines([...s.rgb, alpha], {}, 0, at, offset);
      kit.drawLines(layer.followed);
    }
  }

  /** The family under the pointer, lifted: its lines in full ink, each of its edges in the hue of its kind. */
  function drawLift(ink: Rgb) {
    const { layer: i, id } = liftParts(lift);
    const layer = layers[i];
    if (!layer) return;
    const { layout } = layer;
    const at = { map: maps[i] ?? axisMap, eras: layout.eras };
    const first = layout.familyOf[2 * id] ?? id;
    const last = layout.familyOf[2 * id + 1] ?? id;
    const s0 = layout.segmentStart[first] ?? 0;
    const s1 = layout.segmentStart[last + 1] ?? 0;
    const e0 = layout.edgeStart[first] ?? 0;
    const e1 = layout.edgeStart[last + 1] ?? 0;
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    for (const offset of [-0.6 * dpr, 0, 0.6 * dpr]) {
      applyLines([...ink, 1], {}, 0, at, offset);
      kit.drawCurves(layer.everyId, s0, s1);
      applyLines([...inks.history, 1], { edges: true, kind: 0 }, 0, at, offset);
      kit.drawCurves(layer.allEdges, e0, e1);
      applyLines([...inks.event, 1], { edges: true, kind: 1 }, 0, at, offset);
      kit.drawCurves(layer.allEdges, e0, e1);
    }
  }

  /** Whether the field still moves on its own at `elapsed` (its light, or its reveal not yet ended). */
  const moves = (elapsed: number) => motion.light || elapsed < motion.revealMs + WORD_IN_MS;

  function loop(now: number) {
    raf = 0;
    if (start < 0) start = now;
    if (times.last) times.frameMs += now - times.last;
    times.last = now;
    draw(now - start);
    if (running && !reduced && moves(now - start)) raf = requestAnimationFrame(loop);
  }

  function request() {
    if (stepped || ended) return;
    if (!raf) raf = requestAnimationFrame(loop);
  }

  return {
    mode: "webgl2",
    element: gl.canvas as HTMLCanvasElement,
    moving: !reduced,
    resize(w, h, p) {
      const size = devicePixels(w, h);
      dpr = size.dpr;
      width = size.width;
      height = size.height;
      const canvas = gl.canvas as HTMLCanvasElement;
      canvas.width = width;
      canvas.height = height;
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

/** The most pixels the 2D still's density holds (a field larger than this on the screen is drawn at fewer and scaled). */
const STILL_PIXELS = 1_600_000;
/** The resolution of the still's first, coarse drawing, against its own: a whole picture within a third of the time,
 *  refined in place when the drawing at its own resolution is done. */
const COARSE = 1 / 3;

/** A layer placed in its frame, as the still draws it. */
interface Placed extends Layer {
  frame: FieldFrame;
}

/** The still field on a 2D canvas (without WebGL2, or where WebGL draws in software): the same lines, strokes, edges
 *  and grains as the WebGL still, added up as density in floats on the CPU (`lib/hero/density.ts`) and written once,
 *  mapped as the composite maps it (1 − e^−density, the same ramp and bloom), so that its dense core keeps its lines;
 *  the fans laid over the field in the event hue after it, so that they keep their hue in the dense core. Drawn in
 *  slices of a few milliseconds one a frame, so that no long task holds the page: first the whole field coarsely (at
 *  `COARSE` of its resolution), then again at its own, in place. On a device of four cores or fewer, 1,500 of the
 *  lines of each layer (an even share of them). No light, no lift; the axis's words are shown with the first pixels. */
function createStill<P>(
  canvas: HTMLCanvasElement,
  layers: readonly Layer[],
  placeOf: (place: P) => FieldPlace,
  options: Pick<FieldOptions, "layer" | "painted">,
): Picture<P> {
  const context = stillContext(canvas);
  let job = 0;
  let painted = 0;
  let ended = false;
  let firstPixels = false;
  let size: { w: number; h: number; place: FieldPlace } = { w: 1, h: 1, place: { frames: [], axis: NO_FRAME } };
  let inks: Inks = LIGHT_INKS;
  const slow = typeof navigator !== "undefined" && (navigator.hardwareConcurrency || 8) <= 4;
  function paint() {
    if (!context || ended) return;
    if (job) cancelAnimationFrame(job);
    job = 0;
    const { dpr, width, height } = devicePixels(size.w, size.h);
    canvas.width = width;
    canvas.height = height;
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.clearRect(0, 0, width, height);
    const placed = layers.flatMap((layer, i) => {
      const frame = size.place.frames[i];
      return frame ? [{ ...layer, frame }] : [];
    });
    // Not yet placed (inked before its room is measured): nothing to draw.
    if (!placed.length) return;
    const share = (layout: LineageLayout) => (slow ? Math.min(1, 1500 / Math.max(1, layout.shown)) : 1);
    const passes = [stillWork(placed, dpr, inks, { share, scale: COARSE }), stillWork(placed, dpr, inks, { share })];
    let pass = 0;
    let drawn: Rect | null = null;
    const step = () => {
      job = 0;
      if (ended) return;
      const began = performance.now();
      const work = passes[pass];
      if (!work) return;
      while (performance.now() - began < 6) if (work.next()) break;
      if (!work.done()) {
        job = requestAnimationFrame(step);
        return;
      }
      if (drawn) context.clearRect(drawn.x, drawn.y, drawn.width, drawn.height);
      drawn = work.put(context);
      for (const layer of placed) strokeFollowed(context, layer, dpr, inks);
      if (!firstPixels) {
        firstPixels = true;
        revealWords(options.layer, null);
        options.painted?.();
      }
      pass++;
      if (pass < passes.length) job = requestAnimationFrame(step);
      else painted++;
    };
    job = requestAnimationFrame(step);
  }
  return {
    mode: "canvas2d",
    element: canvas,
    moving: false,
    resize(w, h, p) {
      size = { w, h, place: placeOf(p) };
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

/** The threads a visitor followed over a still (as the WebGL field draws them over its composite): their margin of
 *  the ground, then the ink at full strength, `--thread-2`, traced as the shaders trace a segment. */
function strokeFollowed(context: CanvasRenderingContext2D, { marked, frame }: Placed, dpr: number, inks: Inks) {
  if (!marked.followed) return;
  const place = placer(frame);
  const css = (rgb: Rgb) => `rgb(${rgb.map((v) => Math.round(v * 255)).join(" ")})`;
  const path = new Path2D();
  for (const data of [marked.followed.straight, marked.followed.curved])
    for (let o = 0; o < data.length; o += SEGMENT_FLOATS) {
      // The half release that fades in or out at a line's end (its lead) is the field's; the thread is its releases.
      if ((data[o + 4] ?? 0) !== 0) continue;
      const [x0, y0, x1, y1] = [data[o] ?? 0, data[o + 1] ?? 0, data[o + 2] ?? 0, data[o + 3] ?? 0];
      const n = Math.abs(y1 - y0) < 1e-6 ? 1 : STEPS;
      for (let i = 0; i <= n; i++) {
        const t = i / n;
        const p = place(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t * t * (3 - 2 * t));
        if (i === 0) path.moveTo(p.x * dpr, p.y * dpr);
        else path.lineTo(p.x * dpr, p.y * dpr);
      }
    }
  context.save();
  context.lineCap = "round";
  context.lineJoin = "round";
  context.strokeStyle = css(inks.paper);
  context.lineWidth = 5.5 * dpr;
  context.stroke(path);
  context.strokeStyle = css(inks.ink);
  context.lineWidth = 1.5 * dpr;
  context.stroke(path);
  context.restore();
}

/** A box of the canvas in device px. */
interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** How a still is drawn: the share of each layout's lines drawn (`share`), its resolution against the canvas's
 *  (`scale`), its tone ("field": the density mapped as the home maps it; "context": every line one hairline of the
 *  context ink at one weight), and ids drawn as the strongest thread (3 px of ink with a margin of the paper). */
interface StillHow {
  share: (layout: LineageLayout) => number;
  scale?: number;
  tone?: "field" | "context";
  strong?: Lines | null;
}

/** The work of one still, as small steps (`next`, true when a step has filled its slice): the lines, strokes, edges and
 *  grains of every layer added to one density in chunks, then its rows mapped into the canvas's pixels; `put` writes
 *  them (and returns the box written), `image` gives them to be written otherwise. */
function stillWork(
  placed: readonly Placed[],
  canvasDpr: number,
  inks: Inks,
  how: StillHow,
): {
  next(): boolean;
  done(): boolean;
  put(context: CanvasRenderingContext2D): Rect;
  image(): { data: ImageData; left: number; top: number; scale: number };
} {
  const palette = paletteOf(inks);
  const tone = how.tone ?? "field";
  // The box of every layer in CSS px, with a margin for the strokes and the bloom.
  const frames = placed.map((p) => p.frame);
  const box = {
    left: Math.min(...frames.map((f) => Math.min(f.far.x, f.near.x))),
    top: Math.min(...frames.map((f) => Math.min(f.far.top, f.near.top))),
    right: Math.max(...frames.map((f) => Math.max(f.far.x, f.near.x))),
    bottom: Math.max(...frames.map((f) => Math.max(f.far.bottom, f.near.bottom))),
  };
  // The density is held at the canvas's pixels, or at fewer where the field would take more than `STILL_PIXELS` of
  // them (a large screen of two device pixels to the CSS pixel), and drawn scaled.
  const area = Math.max(1, (box.right - box.left + 24) * (box.bottom - box.top + 24));
  const dpr = Math.min(canvasDpr, Math.sqrt(STILL_PIXELS / area)) * (how.scale ?? 1);
  const margin = 12 * dpr;
  const left = Math.floor(box.left * dpr - margin);
  const top = Math.floor(box.top * dpr - margin);
  const field = density(
    left,
    top,
    Math.ceil(box.right * dpr + margin) - left,
    Math.ceil(box.bottom * dpr + margin) - top,
  );
  const fans = density(field.left, field.top, field.width, field.height);
  const tasks: (() => void)[] = [];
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
          bloom: palette.bloom,
          ...(inks.dark ? {} : { ramp: palette.ramp }),
        };
  const fanMap: ToneMap = { dark: false, gain: map.gain, cap: 0.85, deep: map.deep, glow: map.glow, bloom: 0 };
  const image = new ImageData(field.width, field.height);
  const glow = { near: blurred(field, 6), wide: blurred(field, 22) };
  // The glow summed, then the rows mapped, in bands small enough for a slice.
  if (map.bloom)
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
  const scale = canvasDpr / dpr;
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
        return { x: field.left, y: field.top, width: field.width, height: field.height };
      }
      const held = document.createElement("canvas");
      held.width = field.width;
      held.height = field.height;
      held.getContext("2d")?.putImageData(image, 0, 0);
      const rect = {
        x: Math.floor(field.left * scale),
        y: Math.floor(field.top * scale),
        width: Math.ceil(field.width * scale) + 1,
        height: Math.ceil(field.height * scale) + 1,
      };
      context.drawImage(held, field.left * scale, field.top * scale, field.width * scale, field.height * scale);
      return rect;
    },
    image: () => ({ data: image, left: field.left, top: field.top, scale }),
  };
}

/** The tasks that add one layer to a still's densities: every id's line (each of its own weight and era as the
 *  shader gives it, or every one alike in the context's tone), the strong threads, the journey and the strongest
 *  ids (their paper cleared, then their hairlines), the edges (the fans laid over the field) and the grains. */
function layerTasks(
  tasks: (() => void)[],
  { layout, marked, frame }: Placed,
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
  const { farHalf, nearHalf, depth, flare } = shapeOf(frame);
  const base = tone === "context" ? 1 : lineAlpha(layout, spreadOf(frame, dpr));
  const strokes = strokesOf(inks, dpr);
  const every = fanSampling(layout, frame, dpr);
  const eras = layout.eras;
  const share = how.share(layout);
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
  /** Rows of a set of segments or edges, drawn by `each`, 120 a task. */
  const rowsOf = (data: Float32Array, stride: number, each: (o: number) => void) => {
    const rows = data.length / stride;
    for (let r = 0; r < rows; r += 120) {
      const from = r;
      tasks.push(() => {
        for (let q = from; q < Math.min(rows, from + 120); q++) each(q * stride);
      });
    }
  };
  for (const data of [layout.lines.all.straight, layout.lines.all.curved])
    rowsOf(data, SEGMENT_FLOATS, (o) => {
      const meta = data[o + 5] ?? 0;
      const phase = meta - Math.floor(meta);
      if (share < 1 && (phase * 7.77) % 1 > share) return;
      const era = eras > 1 ? Math.floor(meta) / (eras - 1) : 0;
      const weight =
        tone === "context" ? 1 : palette.fibre[0] + palette.fibre[1] * ((phase * 13.731) % 1) ** palette.fibre[2];
      const rgb = tone === "context" ? inks.context : mixed(palette.line, palette.young, era);
      const fade = data[o + 4] ?? 0;
      trace(data, o, 0, (p, q, x) => {
        const s = screenShare(Math.min(1, Math.max(0, x)), depth);
        const scale = (farHalf + (nearHalf - farHalf) * Math.max(0, s) ** flare) / nearHalf;
        const u = (x - (data[o] ?? 0)) / Math.max(1e-6, (data[o + 2] ?? 0) - (data[o] ?? 0));
        const faded = fade === 1 ? u : fade === 2 ? 1 - u : 1;
        const kept =
          tone === "context" ? 1 : (1 - 0.38 * era) * scale * (palette.fibre[3] + (1 - palette.fibre[3]) * x);
        line(field, p, q, rgb, base * weight * kept * faded);
      });
    });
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
  if (how.strong) strokeOf(how.strong, strokes.strong);
  if (tone === "context") return;
  // The edges: one id continued by another in the field; the fans (sampled as the WebGL field samples them) laid over
  // it.
  rowsOf(layout.edges, EDGE_FLOATS, (o) => {
    const weight = edgeWeight(layout, every, o / EDGE_FLOATS);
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
}

/** How a strip of a field is drawn (`createStrip`): under reduced motion (at once), the ids drawn as its strongest
 *  thread, its tone, and what is told when its first pixels are on the canvas. */
export interface StripOptions {
  reduced: boolean;
  /** Ids drawn as the strongest thread: 3 px of ink with a margin of the paper (`--thread-3`). */
  strong?: readonly number[];
  /** "field" (the default): the density in ink as the home's still; "context": every line one hairline of the
   *  context ink (`--thread-context`), every one alike. */
  tone?: "field" | "context";
  painted?: () => void;
}

/** A strip of a field: the still of a layout in a frame (`flatFrame`, any height), drawn on a 2D canvas only (no
 *  WebGL context is made), computed in slices of a few milliseconds and then shown from the left along time
 *  (`STRIP_REVEAL_MS`, at once under reduced motion), held still after. The pointer is the page's: `pickAt` with the
 *  frame it was given names the id under a point. */
export interface Strip {
  readonly element: HTMLCanvasElement;
  resize(width: number, height: number, frame: FieldFrame): void;
  setColours(inks: Inks): void;
  destroy(): void;
}

/** The reveal of a strip along time, once. */
const STRIP_REVEAL_MS = 900;

export function createStrip(canvas: HTMLCanvasElement, layout: LineageLayout, options: StripOptions): Strip {
  const context = stillContext(canvas);
  const strong = options.strong?.length ? simplified(layout, options.strong, layout.tolerance) : null;
  const marked: Marked = { focal: null, followed: null, threads: simplified(layout, [], layout.tolerance) };
  let size: { w: number; h: number; frame: FieldFrame } | null = null;
  let inks: Inks = LIGHT_INKS;
  let job = 0;
  let ended = false;
  let told = false;
  const stop = () => {
    if (job) cancelAnimationFrame(job);
    job = 0;
  };
  function paint() {
    if (!context || ended || !size) return;
    stop();
    const { dpr, width, height } = devicePixels(size.w, size.h);
    canvas.width = width;
    canvas.height = height;
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.clearRect(0, 0, width, height);
    const work = stillWork([{ layout, marked, frame: size.frame }], dpr, inks, {
      share: () => 1,
      tone: options.tone ?? "field",
      strong,
    });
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
      else if (scale !== 1) work.put(context);
    };
    const step = () => {
      job = 0;
      if (ended) return;
      const t0 = performance.now();
      while (performance.now() - t0 < 6) if (work.next()) break;
      job = requestAnimationFrame(work.done() ? reveal : step);
    };
    job = requestAnimationFrame(step);
  }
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
    },
  };
}
