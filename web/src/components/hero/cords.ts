// The home's third picture: the showcase's most convoluted journeys as knotted cords hanging from one line, in the
// form of a quipu (the model: lib/hero/cordsModel.ts; its marks at rest: lib/hero/cordsGeometry.ts). Time runs down a
// release scale at the group's left, the first release at the top; each journey hangs as a cord over the releases it
// spans, twisted of one ply per stable id of its best path, knotted at each of its steps. The journey this visit
// follows is drawn at full ink, the others at 60 %. Motion: the cords unroll down from the line once (2.4 s, one after
// another), then sway as pendulums, each at the period of its length, at most 6 px at its foot; every 12 s one light
// travels the visit's cord in the walk's direction, from the id asked for to its answer; the pointer parts the cords
// near it (at most 10 px) and lifts the nearest, which the page names on a card. WebGL2 draws it; without it, or where
// WebGL draws in software, the same picture at rest on a 2D canvas, drawn in slices so no long task holds the page;
// under reduced motion one still frame.
import {
  cordsGeometry,
  FLAG,
  FOCUS_GROW,
  HUE,
  PASS,
  SHAPE,
  type CordsGeometry,
  type Rope,
} from "../../lib/hero/cordsGeometry";
import {
  cordsLayout,
  cordsRoom,
  nearestCord,
  yOf,
  type Cords,
  type CordsLayout,
  type Rect,
} from "../../lib/hero/cordsModel";
import {
  devicePixels,
  hostPicture,
  programsDone,
  startProgram,
  stillContext,
  uniformsOf,
  type Inks,
  type Picture,
  type Rgb,
} from "./canvas";

/** What the cords are placed by: the boxes of the words' blocks, the caption's box and the content column's edges, in
 *  the field's pixels. */
export interface CordsPlace {
  words: Rect[];
  caption: Rect | null;
  column: { left: number; right: number };
}

/** The cords' renderer; `layout` is where they stand (null where they are not drawn) and `labels` the boxes of the
 *  scale's words, so that the page names a lifted cord on a card clear of them. */
export type CordsView = Picture<CordsPlace> & { layout(): CordsLayout | null; labels(): Rect[] };

/** The most cords the shaders hold. */
const MOST = 24;
/** The unrolling: each cord begins 40 ms after the one before and takes `UNROLL` s; all are down by 2.4 s. */
const UNROLL = { start: 0.25, apart: 0.04, each: 1.45, done: 2.4 } as const;
/** The sway: at most 6 px at a cord's foot; the longest cord's period. */
const SWAY = { most: 6, least: 1, period: 7.5 } as const;
/** The pointer's reach across, and how far it parts the cords at most (CSS px). */
const LEAN = { reach: 120, most: 10 } as const;
/** The light: once every 12 s, travelling the visit's cord in 3.5 s. */
const LIGHT = { every: 12, travel: 3.5 } as const;
/** Ink of a cord not in focus: at rest, and while the pointer lifts another. */
const DIM = { rest: 0.6, lifted: 0.42 } as const;
/** Frames a second while it moves (its motion is slow). */
const FPS = 30;

const mixRgb = (a: Rgb, b: Rgb, f: number): Rgb => [0, 1, 2].map((i) => (a[i] ?? 0) * (1 - f) + (b[i] ?? 0) * f) as Rgb;

/** The inks of the marks (HUE's order) in a theme: in the light theme ink on paper, the plies in two inks (black and a
 *  deep blue); in the dark light on the night, silver and a pale blue. */
function palette(c: Inks): Rgb[] {
  const white: Rgb = [1, 1, 1];
  const lift = (rgb: Rgb) => (c.dark ? mixRgb(rgb, white, 0.12) : rgb);
  return [
    c.dark ? [0.84, 0.87, 0.93] : c.ink,
    c.dark ? mixRgb(c.history, white, 0.42) : mixRgb(c.ink, c.history, 0.62),
    lift(c.history),
    lift(c.event),
    lift(c.handoff),
    lift(c.external),
    mixRgb(c.ink, c.paper, c.dark ? 0.45 : 0.5),
    c.paper,
    c.ink,
  ];
}

/** The scale's words (hidden from assistive technology with the field): the first and the last release at its ends,
 *  and each change of assembly named where its hairline meets the scale; right-aligned left of the scale's line. */
function createLabels(layer: HTMLElement, model: Cords, names: ReadonlyMap<number, string>) {
  const box = document.createElement("div");
  box.className = "hero2__scale";
  const make = (className: string, text: string, release: number) => {
    const span = document.createElement("span");
    span.className = className;
    span.textContent = text;
    box.append(span);
    return { span, release };
  };
  const all = [
    make("hero2__scale-end mono", String(model.first), model.first),
    ...model.changes.map((r) => make("hero2__scale-change", `${String(r)} ${names.get(r) ?? ""}`.trim(), r - 0.5)),
    make("hero2__scale-end mono", String(model.last), model.last),
  ];
  layer.append(box);
  let boxes: Rect[] = [];
  return {
    /** The widest label (CSS px; estimated where the page lays nothing out). */
    width: () => Math.max(...all.map(({ span }) => span.offsetWidth || span.textContent.length * 6.4)),
    place(layout: CordsLayout, shown: number) {
      boxes = all.map(({ span, release }) => {
        const y = yOf(layout, model, release);
        const width = span.offsetWidth || span.textContent.length * 6.4;
        const height = span.offsetHeight || 13;
        span.style.transform = `translate(${(layout.labels - width).toFixed(1)}px, ${(y - height / 2).toFixed(1)}px)`;
        span.style.opacity = shown.toFixed(3);
        return { left: layout.labels - width, top: y - height / 2, right: layout.labels, bottom: y + height / 2 };
      });
    },
    hide() {
      for (const { span } of all) span.style.opacity = "0";
      boxes = [];
    },
    boxes: () => boxes,
    remove() {
      box.remove();
    },
  };
}

type Labels = ReturnType<typeof createLabels>;

/** How the cords are drawn: under reduced motion; the cord of the journey this visit follows; the names of the
 *  assemblies by their first release; the development switch. */
export interface CordsOptions {
  reduced: boolean;
  visit: number;
  names: ReadonlyMap<number, string>;
  stepped: boolean;
  changed?: () => void;
}

/** Where the cords stand, shared by the renderers: their room, layout, marks at rest and each cord's pendulum. */
function cordsState(model: Cords, labels: Labels) {
  const state = {
    layout: null as CordsLayout | null,
    geometry: null as CordsGeometry | null,
    /** Each cord's length from the line to its foot, and its period (s). */
    lengths: [] as number[],
    periods: [] as number[],
    place(width: number, height: number, laid: CordsPlace) {
      const room = cordsRoom(width, height, laid.words, laid.caption, laid.column);
      state.layout = room ? cordsLayout(model, room, labels.width()) : null;
      state.geometry = state.layout ? cordsGeometry(model, state.layout) : null;
      if (!state.layout || !state.geometry) {
        labels.hide();
        return;
      }
      const line = state.layout.line;
      state.lengths = state.geometry.feet.map((foot) => Math.max(1, foot - line));
      const longest = Math.max(1, ...state.lengths);
      // A pendulum's period grows with the square root of its length.
      state.periods = state.lengths.map((l) => SWAY.period * Math.sqrt(l / longest));
    },
  };
  return state;
}

type CordsState = ReturnType<typeof cordsState>;

const smooth = (a: number, b: number, x: number) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const easeOut = (t: number) => 1 - Math.pow(1 - Math.max(0, Math.min(1, t)), 3);

/** The motion at `seconds`: per cord its sway (px across per px below the line), lean (px), focus (0 to 1) and how far
 *  it has unrolled (CSS px); the scale's alpha and how far the line is drawn; the light on the visit's cord. */
function motionAt(
  model: Cords,
  state: CordsState,
  seconds: number,
  still: boolean,
  focus: { visit: number; lifted: number; leans: number[] },
) {
  const layout = state.layout;
  const cords = new Float32Array(MOST * 4);
  if (!layout) return { cords, scale: 0, lineX: 0, dim: DIM.rest, light: [0, 0, 0] as [number, number, number] };
  const ramp = still ? 0 : smooth(UNROLL.done, UNROLL.done + 2.6, seconds);
  model.cords.forEach((_, j) => {
    const length = state.lengths[j] ?? 1;
    // About half a degree, as a cord hanging still in a room: 6 px at the foot of a cord 750 px long, never more.
    const amplitude = Math.max(SWAY.least, Math.min(SWAY.most, 0.008 * length));
    const phase = j * 2.39996;
    const swing = Math.sin((2 * Math.PI * seconds) / (state.periods[j] ?? SWAY.period) + phase);
    const unrolled = still ? 1 : easeOut((seconds - UNROLL.start - UNROLL.apart * j) / UNROLL.each);
    cords[j * 4] = (ramp * amplitude * swing) / length;
    cords[j * 4 + 1] = focus.leans[j] ?? 0;
    cords[j * 4 + 2] = j === focus.lifted || (focus.lifted < 0 && j === focus.visit) ? 1 : 0;
    cords[j * 4 + 3] = layout.line + unrolled * (length + 24);
  });
  const lineX = still ? layout.end + 10 : layout.scale + (layout.end + 10 - layout.scale) * easeOut(seconds / 0.6);
  // The light: from the visit's id asked for to its answer, once every 12 s after the cords are down.
  const cycle = seconds - UNROLL.done - 0.6;
  const into = cycle - Math.floor(cycle / LIGHT.every) * LIGHT.every;
  const cord = model.cords[focus.visit];
  let light: [number, number, number] = [focus.visit, 0, 0];
  if (!still && cord && cycle >= 0 && into <= LIGHT.travel) {
    const f = into / LIGHT.travel;
    const y =
      yOf(layout, model, cord.from) + (yOf(layout, model, cord.to) - yOf(layout, model, cord.from)) * smooth(0, 1, f);
    light = [focus.visit, y, Math.sin(Math.PI * f) ** 0.6];
  }
  return {
    cords,
    scale: still ? 1 : smooth(0, 0.6, seconds),
    lineX,
    dim: focus.lifted >= 0 ? DIM.lifted : DIM.rest,
    light,
  };
}

type Motion = ReturnType<typeof motionAt>;

/** A point of a cord moved by its motion (as the shaders move it). */
function moved(motion: Motion, layout: CordsLayout, j: number, x: number, y: number, pointerY: number): number {
  const sway = motion.cords[j * 4] ?? 0;
  const lean = motion.cords[j * 4 + 1] ?? 0;
  return x + sway * (y - layout.line) + lean * Math.exp(-(((y - pointerY) / 150) ** 2));
}

const SHARED = `
uniform vec2 u_size;      // CSS px of the canvas
uniform float u_dpr;
uniform vec4 u_cord[${String(MOST)}];  // sway per px below the line, lean (px), focus, unrolled to (CSS px)
uniform float u_line;
uniform float u_py;       // the pointer's height (CSS px)
uniform float u_dim;
uniform vec4 u_static;    // the scale's alpha, how far the line is drawn (CSS px)
uniform vec4 u_light;     // its cord, its height (CSS px), its strength
uniform vec3 u_hues[9];
uniform float u_dark;
vec2 moved(vec2 p, int j) {
  vec4 c = u_cord[j];
  return vec2(p.x + c.x * (p.y - u_line) + c.y * exp(-pow((p.y - u_py) / 150.0, 2.0)), p.y);
}
vec4 clipOf(vec2 css) {
  vec2 c = css / u_size * 2.0 - 1.0;
  return vec4(c.x, -c.y, 0.0, 1.0);
}
`;

const LINE_VERTEX = `#version 300 es
precision highp float;
in vec2 a_corner;  // along (0, 1), across (-1, 1)
in vec4 a_p;       // the segment's ends (CSS px)
in vec4 a_s;       // width (CSS px), hue, alpha, cord (-1: the scale and the line)
in float a_flags;
${SHARED}
out vec3 v_rgb;
out float v_alpha;
out float v_across;
out float v_half;
out float v_along;
out vec2 v_css;
flat out float v_reveal;
flat out int v_flags;
flat out float v_light;
void main() {
  int j = int(a_s.w + 0.5);
  bool hung = a_s.w > -0.5;
  int flags = int(a_flags + 0.5);
  vec2 p0 = a_p.xy;
  vec2 p1 = a_p.zw;
  float focus = 0.0;
  if (hung) {
    p0 = moved(p0, j);
    p1 = moved(p1, j);
    focus = u_cord[j].z;
  }
  int hue = int(a_s.y + 0.5);
  float width = a_s.x;
  float half_ = 0.5 * width * u_dpr;
  float reach = max(half_, 0.5) + 1.0;
  vec2 d = (p1 - p0) * u_dpr;
  float len = length(d);
  vec2 dir = len > 1e-4 ? d / len : vec2(0.0, 1.0);
  vec2 n = vec2(-dir.y, dir.x);
  vec2 css = mix(p0, p1, a_corner.x) + n * a_corner.y * reach / u_dpr;
  gl_Position = clipOf(css);
  v_across = a_corner.y * reach;
  v_half = half_;
  v_along = a_corner.x * len / u_dpr;
  v_css = css;
  v_reveal = hung ? u_cord[j].w : 1e9;
  v_flags = flags;
  v_rgb = u_hues[hue];
  float ink = hue == 7 ? 1.0 : mix(u_dim, 1.0, focus);
  v_alpha = a_s.z * (hung ? ink : u_static.x);
  v_light = hung && abs(float(j) - u_light.x) < 0.5 ? u_light.z : 0.0;
}`;

const LINE_FRAGMENT = `#version 300 es
precision highp float;
in vec3 v_rgb;
in float v_alpha;
in float v_across;
in float v_half;
in float v_along;
in vec2 v_css;
flat in float v_reveal;
flat in int v_flags;
flat in float v_light;
uniform vec4 u_static;
uniform vec4 u_light;
uniform vec3 u_hues[9];
uniform float u_dark;
out vec4 colour;
void main() {
  float h = max(v_half, 0.5);
  float a = clamp(h - abs(v_across) + 0.5, 0.0, 1.0) * min(1.0, 2.0 * v_half) * v_alpha;
  if ((v_flags & 1) != 0 && fract(v_along / 4.0) > 0.36) discard;
  a *= 1.0 - smoothstep(v_reveal - 10.0, v_reveal, v_css.y);
  if ((v_flags & 4) != 0) a *= 1.0 - smoothstep(u_static.y - 8.0, u_static.y, v_css.x);
  vec3 rgb = v_rgb;
  if (v_light > 0.0) {
    float g = v_light * exp(-pow((v_css.y - u_light.y) / 26.0, 2.0));
    rgb = mix(rgb, u_dark > 0.5 ? vec3(1.0, 0.97, 0.9) : u_hues[2], 0.65 * g);
    a = min(1.0, a * (1.0 + 0.8 * g));
  }
  if (a <= 0.002) discard;
  colour = vec4(rgb * a, a);
}`;

/** The twist of a rope: the distance along it between two strands (CSS px, at a rope 4 px wide), and their slant. */
const TWIST = { strand: 3.2, slant: 1.7 } as const;

const ROPE_VERTEX = `#version 300 es
precision highp float;
in vec2 a_corner;  // along (0, 1), across (-1, 1)
in vec4 a_r;       // x, y0, y1, width (CSS px)
in vec4 a_h;       // the plies' hues (three), how many
in vec2 a_c;       // alpha, cord
${SHARED}
out float v_u;
out vec2 v_css;
out float v_half;
out float v_alpha;
flat out vec4 v_h;
flat out float v_reveal;
flat out float v_light;
void main() {
  int j = int(a_c.y + 0.5);
  float focus = u_cord[j].z;
  float width = a_r.w * mix(1.0, ${FOCUS_GROW.toFixed(3)}, focus);
  vec2 p0 = moved(vec2(a_r.x, a_r.y), j);
  vec2 p1 = moved(vec2(a_r.x, a_r.z), j);
  vec2 d = p1 - p0;
  float len = length(d);
  vec2 dir = len > 1e-4 ? d / len : vec2(0.0, 1.0);
  vec2 n = vec2(-dir.y, dir.x);
  float reach = 0.5 * width + 1.0 / u_dpr;
  // A little past each end along the cord, so that pieces meet without a seam.
  vec2 css = mix(p0 - dir * 0.3, p1 + dir * 0.3, a_corner.x) + n * a_corner.y * reach;
  gl_Position = clipOf(css);
  v_u = a_corner.y * reach / (0.5 * width);
  v_css = vec2(css.x, mix(a_r.y - 0.3, a_r.z + 0.3, a_corner.x));
  v_half = 0.5 * width;
  v_alpha = a_c.x * mix(u_dim, 1.0, focus);
  v_h = a_h;
  v_reveal = u_cord[j].w;
  v_light = abs(float(j) - u_light.x) < 0.5 ? u_light.z : 0.0;
}`;

const ROPE_FRAGMENT = `#version 300 es
precision highp float;
in float v_u;
in vec2 v_css;
in float v_half;
in float v_alpha;
flat in vec4 v_h;
flat in float v_reveal;
flat in float v_light;
uniform vec3 u_hues[9];
uniform float u_dpr;
uniform float u_dark;
uniform float u_line;
uniform vec4 u_light;
out vec4 colour;
void main() {
  float u = v_u;
  float cover = clamp((1.0 - abs(u)) * v_half * u_dpr + 0.5, 0.0, 1.0);
  // The strands: diagonal bands along the rope, each ply's in turn; a groove between two.
  float n = max(1.0, v_h.w);
  float s = (v_css.y - u_line + u * v_half * ${TWIST.slant.toFixed(2)}) / (${TWIST.strand.toFixed(2)} * v_half / 2.0);
  float f = fract(s);
  int ply = int(mod(floor(s), n));
  vec3 rgb = u_hues[int((ply == 0 ? v_h.x : ply == 1 ? v_h.y : v_h.z) + 0.5)];
  float groove = smoothstep(0.0, 0.22, f) * smoothstep(1.0, 0.78, f);
  // A cylinder lit from the upper left: lighter toward the left edge, darker at the right; each strand rounded.
  float z = sqrt(max(0.0, 1.0 - u * u));
  vec3 lit;
  if (u_dark > 0.5) {
    // Light on the night: each strand lit along its crown, the grooves in shadow.
    float shade = (0.55 + 0.5 * z) * (1.0 - 0.18 * u) * mix(0.62, 1.0, groove);
    lit = rgb * shade + vec3(0.22) * pow(z, 6.0) * smoothstep(-0.2, -0.7, u) * groove;
  } else {
    // An engraving: each strand's crown lightened toward the paper, its grooves and the shadowed side in full ink.
    float crown = groove * z * (1.0 - 0.45 * (u + 1.0) * 0.5);
    lit = mix(rgb, u_hues[7], 0.5 * crown);
  }
  if (v_light > 0.0) {
    float g = v_light * exp(-pow((v_css.y - u_light.y) / 26.0, 2.0));
    lit = mix(lit, u_dark > 0.5 ? vec3(1.0, 0.97, 0.9) : u_hues[2], 0.6 * g);
  }
  float a = cover * v_alpha * (1.0 - smoothstep(v_reveal - 10.0, v_reveal, v_css.y));
  if (a <= 0.002) discard;
  colour = vec4(lit * a, a);
}`;

const SPRITE_VERTEX = `#version 300 es
precision highp float;
in vec2 a_corner;  // (-1, 1) each way
in vec4 a_q;       // centre (CSS px), half its length, half its width
in vec4 a_m;       // shape, hue, alpha, cord
${SHARED}
uniform vec4 u_lightAt; // the light's centre (CSS px), its strength
out vec2 v_q;
out vec3 v_rgb;
out float v_alpha;
flat out int v_shape;
flat out vec2 v_ab;
flat out float v_lit;
void main() {
  int shape = int(a_m.x + 0.5);
  int j = int(a_m.w + 0.5);
  vec2 c = a_q.xy;
  float focus = 0.0;
  float shown = 1.0;
  v_lit = 0.0;
  if (shape == 6) {
    c = u_lightAt.xy;
    shown = u_lightAt.z;
  } else if (a_m.w > -0.5) {
    c = moved(c, j);
    focus = u_cord[j].z;
    shown = 1.0 - smoothstep(u_cord[j].w - 10.0, u_cord[j].w, c.y);
    if (abs(float(j) - u_light.x) < 0.5) v_lit = u_light.z * exp(-pow((c.y - u_light.y) / 22.0, 2.0));
  }
  vec2 ab = a_q.zw;
  float grow = shape == 0 ? mix(1.0, 1.12, focus) : 1.0;
  ab *= grow;
  float r = max(ab.x, ab.y) + (shape == 0 ? 4.0 : shape == 6 ? 0.0 : 2.0);
  vec2 q = a_corner * r;
  gl_Position = clipOf(c + q);
  v_q = q;
  v_ab = ab;
  v_shape = shape;
  v_rgb = u_hues[int(a_m.y + 0.5)];
  float ink = mix(u_dim, 1.0, focus);
  v_alpha = a_m.z * shown * (shape == 6 ? 1.0 : ink);
}`;

const SPRITE_FRAGMENT = `#version 300 es
precision highp float;
in vec2 v_q;
in vec3 v_rgb;
in float v_alpha;
flat in int v_shape;
flat in vec2 v_ab;
flat in float v_lit;
uniform vec3 u_hues[9];
uniform float u_dark;
uniform float u_dpr;
out vec4 colour;
vec4 over(vec4 top, vec4 under) { return top + under * (1.0 - top.a); }
float ring(float d, float r, float w) { return clamp(0.5 * w - abs(d - r) + 0.5 / u_dpr, 0.0, 1.0); }
void main() {
  vec3 paper = u_hues[7];
  float px = 1.0 / u_dpr;
  vec4 c = vec4(0.0);
  float d = length(v_q);
  if (v_shape == 0) {
    // A knot: a bead along the cord, lit from the upper left, wrapped by the turns of its knot, rimmed.
    vec2 e = v_q / v_ab;
    float s = length(e);
    float edge = 1.2 * px / min(v_ab.x, v_ab.y);
    float inside = 1.0 - smoothstep(1.0 - edge, 1.0 + edge, s);
    float z = sqrt(max(0.0, 1.0 - s * s));
    vec3 n = normalize(vec3(e.y * 0.9, e.x * 0.9, z + 0.2));
    vec3 l = normalize(vec3(-0.45, -0.6, 0.65));
    float lambert = max(dot(n, l), 0.0);
    float spec = pow(max(dot(reflect(-l, n), vec3(0.0, 0.0, 1.0)), 0.0), 14.0);
    float turns = 0.5 + 0.5 * sin((e.x * 3.4 + e.y * 1.2) * 3.14159);
    vec3 rgb = v_rgb * (0.58 + 0.55 * lambert) * (0.84 + 0.16 * turns) + vec3(spec * 0.42);
    float rim = smoothstep(0.72, 1.0, s);
    rgb = mix(rgb, u_dark > 0.5 ? v_rgb * 0.6 : v_rgb * 0.45, rim * 0.7);
    c = vec4(rgb, 1.0) * inside;
    // Light: a casing of the paper about it; dark: a glow of its hue.
    float casing = (1.0 - smoothstep(1.0 + edge, 1.0 + edge + 1.4 * px / min(v_ab.x, v_ab.y) + 0.12, s)) * (1.0 - inside);
    if (u_dark > 0.5) c = over(c, vec4(v_rgb, 1.0) * 0.32 * exp(-max(0.0, s - 1.0) * 3.0) * (1.0 - inside));
    else c = over(c, vec4(paper, 1.0) * casing * 0.9);
  } else if (v_shape == 1) {
    float core = clamp(v_ab.x - d + 0.5 * px, 0.0, 1.0);
    c = vec4(v_rgb, 1.0) * core;
    float halo = clamp(v_ab.x + 0.9 - d + 0.5 * px, 0.0, 1.0) * (1.0 - core);
    c = over(c, u_dark > 0.5 ? vec4(v_rgb, 1.0) * 0.25 * halo : vec4(paper, 1.0) * halo);
  } else if (v_shape == 2 || v_shape == 3 || v_shape == 4) {
    float w = v_shape == 4 ? 0.9 : 1.3;
    float r = v_ab.x;
    c = vec4(v_rgb, 1.0) * ring(d, r, w);
    if (v_shape == 3) c = over(c, vec4(v_rgb, 1.0) * clamp(0.42 * r - d + 0.5 * px, 0.0, 1.0));
    float casing = max(ring(d, r - w, 1.0), ring(d, r + w, 1.0));
    if (v_shape != 4) c = over(c, vec4(paper, 1.0) * casing * 0.85);
  } else if (v_shape == 5) {
    c = vec4(v_rgb, 1.0) * clamp(v_ab.x - d + 0.5 * px, 0.0, 1.0);
  } else {
    // The light: on the night a bead of warm light in a glow; on the paper a cut of the paper with a bead of ink.
    float g = exp(-d * d / 60.0);
    float bead = clamp(2.0 - d + 0.5 * px, 0.0, 1.0);
    c = u_dark > 0.5
      ? over(vec4(1.0, 0.97, 0.9, 1.0) * bead, vec4(1.0, 0.92, 0.75, 1.0) * 0.45 * g)
      : over(vec4(u_hues[2], 1.0) * bead, vec4(paper, 1.0) * 0.85 * g);
  }
  if (v_lit > 0.0 && v_shape <= 1) c.rgb = mix(c.rgb, (u_dark > 0.5 ? vec3(1.0) : v_rgb * 0.6) * c.a, 0.4 * v_lit);
  c *= v_alpha;
  if (c.a <= 0.002) discard;
  colour = c;
}`;

/** Floats per segment, rope piece and sprite in the buffers. */
const SEG = 9;
const ROPE = 10;
const SPR = 8;

/** The polylines as segments (each pair of points one instance; those under the ropes and those over them apart), the
 *  ropes' pieces, and the sprites with the light last. */
function buffersOf(geometry: CordsGeometry) {
  const under: number[] = [];
  const over: number[] = [];
  for (const l of geometry.lines)
    for (let i = 0; i + 3 < l.points.length; i += 2)
      (l.pass >= PASS.thread ? over : under).push(
        l.points[i] ?? 0,
        l.points[i + 1] ?? 0,
        l.points[i + 2] ?? 0,
        l.points[i + 3] ?? 0,
        l.width,
        l.hue,
        l.alpha,
        l.cord,
        l.flags,
      );
  const ropes: number[] = [];
  for (const r of geometry.ropes)
    ropes.push(
      r.x,
      r.y0,
      r.y1,
      r.width,
      r.hues[0] ?? 0,
      r.hues[1] ?? 0,
      r.hues[2] ?? 0,
      r.hues.length,
      r.alpha,
      r.cord,
    );
  const sprites: number[] = [];
  for (const s of geometry.sprites) sprites.push(s.x, s.y, s.a, s.b, s.shape, s.hue, s.alpha, s.cord);
  sprites.push(0, 0, 14, 14, SHAPE.light, HUE.history, 1, -1);
  return {
    under: Float32Array.from(under),
    over: Float32Array.from(over),
    ropes: Float32Array.from(ropes),
    sprites: Float32Array.from(sprites),
  };
}

export function createCords(
  canvas: HTMLCanvasElement,
  layer: HTMLElement,
  model: Cords,
  options: CordsOptions,
): CordsView {
  const labels = createLabels(layer, model, options.names);
  const state = cordsState(model, labels);
  const host = hostPicture<CordsPlace>(
    canvas,
    {
      attributes: { alpha: true, antialias: false, premultipliedAlpha: true, preserveDrawingBuffer: options.stepped },
      start(gl) {
        const programs = {
          lines: startProgram(gl, LINE_VERTEX, LINE_FRAGMENT),
          ropes: startProgram(gl, ROPE_VERTEX, ROPE_FRAGMENT),
          sprites: startProgram(gl, SPRITE_VERTEX, SPRITE_FRAGMENT),
        };
        return {
          done: () => programsDone(gl, Object.values(programs)),
          build: () => createWebgl(gl, programs, model, state, labels, options),
        };
      },
    },
    (target) => createStill(target, state, labels, options),
    options.stepped,
    options.changed,
  );
  return {
    ...host,
    get mode() {
      return host.mode;
    },
    get element() {
      return host.element;
    },
    get moving() {
      return host.moving;
    },
    layout: () => state.layout,
    labels: () => labels.boxes(),
    destroy() {
      host.destroy();
      labels.remove();
    },
  };
}

/** A vertex array of instances of one quad: the corners `corners`, the instance attributes `layout` (name, floats). */
function instanced(
  gl: WebGL2RenderingContext,
  program: WebGLProgram,
  corners: number[],
  layout: readonly (readonly [string, number])[],
  stride: number,
) {
  const vao = gl.createVertexArray();
  const quad = gl.createBuffer();
  const data = gl.createBuffer();
  gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, quad);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(corners), gl.STATIC_DRAW);
  const corner = gl.getAttribLocation(program, "a_corner");
  gl.enableVertexAttribArray(corner);
  gl.vertexAttribPointer(corner, 2, gl.FLOAT, false, 0, 0);
  gl.bindBuffer(gl.ARRAY_BUFFER, data);
  let offset = 0;
  for (const [name, size] of layout) {
    const at = gl.getAttribLocation(program, name);
    if (at >= 0) {
      gl.enableVertexAttribArray(at);
      gl.vertexAttribPointer(at, size, gl.FLOAT, false, stride * 4, offset * 4);
      gl.vertexAttribDivisor(at, 1);
    }
    offset += size;
  }
  gl.bindVertexArray(null);
  return {
    vao,
    count: 0,
    fill(values: Float32Array) {
      gl.bindBuffer(gl.ARRAY_BUFFER, data);
      gl.bufferData(gl.ARRAY_BUFFER, values, gl.STATIC_DRAW);
      this.count = values.length / stride;
    },
  };
}

/** The pointer's effect, eased: the lean of each cord toward its target, and the cord lifted. */
function pointerState(model: Cords) {
  const leans = model.cords.map(() => 0);
  const targets = model.cords.map(() => 0);
  return {
    leans,
    lifted: -1,
    y: 0,
    aim(layout: CordsLayout | null, point: { x: number; y: number } | null) {
      this.lifted = layout && point ? nearestCord(layout, point) : -1;
      if (point) this.y = point.y;
      model.cords.forEach((_, j) => {
        const dx = point && layout ? (layout.x[j] ?? 0) - point.x : Infinity;
        // Parted: pushed away from the pointer, most at 28 px across, nothing beyond 120 px.
        const u = dx / 40;
        const lean = Math.abs(dx) < LEAN.reach ? LEAN.most * 2.33 * u * Math.exp(-u * u) : 0;
        // Never past the room: the outermost cords lean no farther than their margin less the sway.
        const x = layout?.x[j] ?? 0;
        const room = layout?.room;
        targets[j] = room ? Math.max(room.left + 8 - x, Math.min(room.right - 8 - x, lean)) : 0;
      });
    },
    ease(dt: number) {
      const f = 1 - Math.exp(-dt * 6);
      let moving = false;
      leans.forEach((v, j) => {
        const next = v + ((targets[j] ?? 0) - v) * f;
        leans[j] = Math.abs(next) < 0.01 ? 0 : next;
        if (Math.abs((targets[j] ?? 0) - next) > 0.02) moving = true;
      });
      return moving;
    },
  };
}

function createWebgl(
  gl: WebGL2RenderingContext,
  programs: { lines: WebGLProgram; ropes: WebGLProgram; sprites: WebGLProgram },
  model: Cords,
  state: CordsState,
  labels: Labels,
  options: CordsOptions,
): CordsView {
  const reduced = options.reduced;
  const size = { w: 1, h: 1, dpr: 1 };
  let inks: Inks | null = null;
  const pointer = pointerState(model);
  const clock = { raf: 0, running: false, start: -1, previous: -1, last: 0, drawn: -1 };
  const times = { frames: 0, frameMs: 0, drawMs: 0 };
  let forced: number | null = options.stepped ? 0 : null;
  let ended = false;
  const lu = uniformsOf(gl, programs.lines);
  const ru = uniformsOf(gl, programs.ropes);
  const su = uniformsOf(gl, programs.sprites);
  const strip = [0, -1, 0, 1, 1, -1, 1, 1];
  const segment = [
    ["a_p", 4],
    ["a_s", 4],
    ["a_flags", 1],
  ] as const;
  const under = instanced(gl, programs.lines, strip, segment, SEG);
  const over = instanced(gl, programs.lines, strip, segment, SEG);
  const ropes = instanced(
    gl,
    programs.ropes,
    strip,
    [
      ["a_r", 4],
      ["a_h", 4],
      ["a_c", 2],
    ],
    ROPE,
  );
  const sprites = instanced(
    gl,
    programs.sprites,
    [-1, -1, -1, 1, 1, -1, 1, 1],
    [
      ["a_q", 4],
      ["a_m", 4],
    ],
    SPR,
  );
  const work = { drawCalls: 0, segments: 0, ropes: 0, sprites: 0 };

  function uniforms(at: (name: string) => WebGLUniformLocation | null, motion: Motion, colours: Rgb[]) {
    const layout = state.layout;
    gl.uniform2f(at("u_size"), size.w, size.h);
    gl.uniform1f(at("u_dpr"), size.dpr);
    gl.uniform4fv(at("u_cord"), motion.cords);
    gl.uniform1f(at("u_line"), layout?.line ?? 0);
    gl.uniform1f(at("u_py"), pointer.y);
    gl.uniform1f(at("u_dim"), motion.dim);
    gl.uniform4f(at("u_static"), motion.scale, motion.lineX, 0, 0);
    gl.uniform4f(at("u_light"), motion.light[0], motion.light[1], motion.light[2], 0);
    gl.uniform3fv(at("u_hues"), colours.flat());
    gl.uniform1f(at("u_dark"), inks?.dark ? 1 : 0);
  }

  function draw(now: number) {
    const layout = state.layout;
    gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    if (ended || !inks || !layout) return;
    const t0 = performance.now();
    if (clock.start < 0) clock.start = now;
    const seconds = forced ?? (now - clock.start) / 1000;
    const dt = clock.previous < 0 ? 0 : Math.min(0.1, Math.max(0, (now - clock.previous) / 1000));
    clock.previous = now;
    if (forced !== null) pointer.ease(10);
    else pointer.ease(dt);
    const motion = motionAt(model, state, reduced ? 1e6 : seconds, reduced, {
      visit: options.visit,
      lifted: pointer.lifted,
      leans: pointer.leans,
    });
    const colours = palette(inks);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.useProgram(programs.lines);
    uniforms(lu, motion, colours);
    gl.bindVertexArray(under.vao);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, under.count);
    gl.useProgram(programs.ropes);
    uniforms(ru, motion, colours);
    gl.bindVertexArray(ropes.vao);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, ropes.count);
    gl.useProgram(programs.lines);
    gl.bindVertexArray(over.vao);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, over.count);
    gl.useProgram(programs.sprites);
    uniforms(su, motion, colours);
    const visit = options.visit;
    const lightX = moved(motion, layout, visit, layout.x[visit] ?? 0, motion.light[1], pointer.y);
    gl.uniform4f(su("u_lightAt"), lightX, motion.light[1], motion.light[2], 0);
    gl.bindVertexArray(sprites.vao);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, sprites.count);
    gl.bindVertexArray(null);
    work.drawCalls = 4;
    labels.place(layout, motion.scale);
    times.drawMs += performance.now() - t0;
    if (clock.last) times.frameMs += now - clock.last;
    clock.last = now;
    times.frames++;
  }
  const loop = (now: number) => {
    clock.raf = 0;
    if (!clock.running || ended) return;
    if (clock.drawn < 0 || now - clock.drawn >= 1000 / FPS - 2) {
      clock.drawn = now;
      draw(now);
    }
    clock.raf = requestAnimationFrame(loop);
  };
  const request = () => {
    if (ended) return;
    if (forced !== null || reduced) {
      draw(performance.now());
      return;
    }
    if (!clock.raf && clock.running) clock.raf = requestAnimationFrame(loop);
  };
  return {
    mode: "webgl2",
    element: gl.canvas as HTMLCanvasElement,
    moving: !reduced,
    resize(w, h, laid) {
      const device = devicePixels(w, h);
      size.w = w;
      size.h = h;
      size.dpr = device.dpr;
      const canvas = gl.canvas as HTMLCanvasElement;
      canvas.width = device.width;
      canvas.height = device.height;
      state.place(w, h, laid);
      const buffers = state.geometry ? buffersOf(state.geometry) : null;
      const none = new Float32Array(0);
      under.fill(buffers?.under ?? none);
      over.fill(buffers?.over ?? none);
      ropes.fill(buffers?.ropes ?? none);
      sprites.fill(buffers?.sprites ?? none);
      work.segments = under.count + over.count;
      work.ropes = ropes.count;
      work.sprites = sprites.count;
      request();
    },
    setColours(c) {
      inks = c;
      request();
    },
    setPointer(point) {
      if (reduced) return -1;
      pointer.aim(state.layout, point);
      request();
      return pointer.lifted;
    },
    setRunning(on) {
      clock.running = on;
      if (on) request();
      else if (clock.raf) {
        cancelAnimationFrame(clock.raf);
        clock.raf = 0;
        clock.last = 0;
        clock.previous = -1;
      }
    },
    stats: () => ({
      frames: times.frames,
      meanFrameMs: times.frames > 1 ? times.frameMs / (times.frames - 1) : 0,
      meanDrawMs: times.frames ? times.drawMs / times.frames : 0,
    }),
    work: () => ({ ...work }),
    drawAt(seconds) {
      forced = seconds;
      draw(performance.now());
    },
    layout: () => state.layout,
    labels: () => labels.boxes(),
    destroy() {
      ended = true;
      clock.running = false;
      if (clock.raf) cancelAnimationFrame(clock.raf);
      clock.raf = 0;
    },
  };
}

const css = (rgb: Rgb, a: number) =>
  `rgb(${rgb.map((v) => Math.round(Math.max(0, Math.min(1, v)) * 255)).join(" ")} / ${Math.max(0, Math.min(1, a)).toFixed(3)})`;

type Mark = (context: CanvasRenderingContext2D) => void;

/** A polyline on a 2D canvas. */
function drawLine(context: CanvasRenderingContext2D, l: CordsGeometry["lines"][number], colours: Rgb[], ink: number) {
  context.strokeStyle = css(colours[l.hue] ?? [0, 0, 0], l.alpha * ink);
  context.lineWidth = l.width;
  context.lineCap = "butt";
  context.lineJoin = "round";
  context.setLineDash(l.flags & FLAG.dotted ? [1.45, 2.55] : []);
  context.beginPath();
  context.moveTo(l.points[0] ?? 0, l.points[1] ?? 0);
  for (let i = 2; i + 1 < l.points.length; i += 2) context.lineTo(l.points[i] ?? 0, l.points[i + 1] ?? 0);
  context.stroke();
}

/** A piece of rope on a 2D canvas, as the shader draws it: its strands as diagonal bands of their plies' inks, a groove
 *  between two, and the cylinder's light over them. */
function drawRope(
  context: CanvasRenderingContext2D,
  r: Rope,
  colours: Rgb[],
  look: { dark: boolean; ink: number; grow: number; line: number },
) {
  const { dark, ink, grow, line } = look;
  const w = r.width * grow;
  const half = w / 2;
  const left = r.x - half;
  const strand = (TWIST.strand * half) / 2;
  const slant = TWIST.slant * half;
  context.save();
  context.beginPath();
  context.rect(left, r.y0 - 0.3, w, r.y1 - r.y0 + 0.6);
  context.clip();
  context.setLineDash([]);
  // The strand index at a y on the rope's axis; a strand's band runs from (y - slant) at the left to (y + slant) at
  // the right... as s = (y - line + u·half·slant)/strand, its edges are y = line + k·strand - u·half·slant.
  const k0 = Math.floor((r.y0 - line - slant) / strand) - 1;
  const k1 = Math.ceil((r.y1 - line + slant) / strand) + 1;
  for (let k = k0; k <= k1; k++) {
    const hue = r.hues[((k % r.hues.length) + r.hues.length) % r.hues.length] ?? HUE.plyA;
    const y = line + k * strand;
    context.fillStyle = css(colours[hue] ?? [0, 0, 0], r.alpha * ink);
    context.beginPath();
    context.moveTo(left, y + slant);
    context.lineTo(left + w, y - slant);
    context.lineTo(left + w, y - slant + strand);
    context.lineTo(left, y + slant + strand);
    context.closePath();
    context.fill();
    context.strokeStyle = css(dark ? [0, 0, 0] : (colours[hue] ?? [0, 0, 0]), (dark ? 0.35 : 0.6) * r.alpha * ink);
    context.lineWidth = Math.max(0.5, strand * 0.22);
    context.beginPath();
    context.moveTo(left, y + slant);
    context.lineTo(left + w, y - slant);
    context.stroke();
  }
  const light = context.createLinearGradient(left, 0, left + w, 0);
  light.addColorStop(0, `rgb(0 0 0 / ${(0.3 * ink).toFixed(3)})`);
  light.addColorStop(0.3, `rgb(255 255 255 / ${((dark ? 0.16 : 0.45) * ink).toFixed(3)})`);
  light.addColorStop(0.55, "rgb(0 0 0 / 0)");
  light.addColorStop(1, `rgb(0 0 0 / ${(0.42 * ink).toFixed(3)})`);
  context.fillStyle = light;
  context.fillRect(left, r.y0 - 0.3, w, r.y1 - r.y0 + 0.6);
  context.restore();
}

/** The still's marks, in the order the renderer draws them: the polylines under the ropes, the ropes, the polylines
 *  over them, then the sprites. */
function stillMarks(geometry: CordsGeometry, colours: Rgb[], dark: boolean, visit: number, line: number): Mark[] {
  const ink = (cord: number) => (cord < 0 || cord === visit ? 1 : DIM.rest);
  const lines = (over: boolean) =>
    geometry.lines
      .filter((l) => l.pass >= PASS.thread === over)
      .map((l): Mark => (context) => {
        drawLine(context, l, colours, ink(l.cord));
      });
  const marks: Mark[] = [
    ...lines(false),
    ...geometry.ropes.map((r): Mark => (context) => {
      drawRope(context, r, colours, { dark, ink: ink(r.cord), grow: r.cord === visit ? FOCUS_GROW : 1, line });
    }),
    ...lines(true),
  ];
  for (const s of geometry.sprites)
    if (s.shape !== SHAPE.light)
      marks.push((context) => {
        drawSprite(context, s, colours, dark, s.hue === HUE.paper ? 1 : ink(s.cord), s.cord === visit);
      });
  return marks;
}

/** One sprite on a 2D canvas, as the shader draws it. */
function drawSprite(
  context: CanvasRenderingContext2D,
  s: CordsGeometry["sprites"][number],
  colours: Rgb[],
  dark: boolean,
  ink: number,
  focus: boolean,
): void {
  const rgb = colours[s.hue] ?? [0, 0, 0];
  const paper = colours[HUE.paper] ?? [1, 1, 1];
  const alpha = s.alpha * ink;
  context.setLineDash([]);
  const circle = (r: number) => {
    context.beginPath();
    context.arc(s.x, s.y, Math.max(0.1, r), 0, Math.PI * 2);
  };
  if (s.shape === SHAPE.knot) {
    const a = s.a * (focus ? 1.12 : 1);
    const b = s.b * (focus ? 1.12 : 1);
    const ellipse = (grow: number) => {
      context.beginPath();
      context.ellipse(s.x, s.y, b + grow, a + grow, 0, 0, Math.PI * 2);
    };
    if (dark) {
      const glow = context.createRadialGradient(s.x, s.y, 0, s.x, s.y, a + 4);
      glow.addColorStop(0, css(rgb, 0.35 * alpha));
      glow.addColorStop(1, css(rgb, 0));
      context.fillStyle = glow;
      ellipse(4);
      context.fill();
    } else {
      context.fillStyle = css(paper, 0.9);
      ellipse(1.2);
      context.fill();
    }
    const shade = context.createRadialGradient(s.x - b * 0.35, s.y - a * 0.4, 0, s.x, s.y, a * 1.05);
    shade.addColorStop(0, css(rgb.map((v) => Math.min(1, v * 1.15 + 0.3)) as Rgb, alpha));
    shade.addColorStop(0.55, css(rgb, alpha));
    shade.addColorStop(1, css(rgb.map((v) => v * (dark ? 0.6 : 0.5)) as Rgb, alpha));
    context.fillStyle = shade;
    ellipse(0);
    context.fill();
    // The turns of the knot.
    context.save();
    ellipse(0);
    context.clip();
    context.strokeStyle = css(rgb.map((v) => v * 0.55) as Rgb, 0.35 * alpha);
    context.lineWidth = 0.7;
    for (let k = -2; k <= 2; k++) {
      context.beginPath();
      context.moveTo(s.x - b, s.y + k * a * 0.42 + b * 0.35);
      context.lineTo(s.x + b, s.y + k * a * 0.42 - b * 0.35);
      context.stroke();
    }
    context.restore();
    return;
  }
  if (s.shape === SHAPE.grain || s.shape === SHAPE.end) {
    if (s.shape === SHAPE.grain) {
      context.fillStyle = dark ? css(rgb, 0.25 * alpha) : css(paper, 0.95);
      circle(s.a + 0.9);
      context.fill();
    }
    context.fillStyle = css(rgb, alpha);
    circle(s.a);
    context.fill();
    return;
  }
  const width = s.shape === SHAPE.loop ? 0.9 : 1.3;
  if (s.shape !== SHAPE.loop) {
    context.strokeStyle = css(paper, 0.85);
    context.lineWidth = width + 2;
    circle(s.a);
    context.stroke();
  }
  context.strokeStyle = css(rgb, alpha);
  context.lineWidth = width;
  circle(s.a);
  context.stroke();
  if (s.shape === SHAPE.answer) {
    context.fillStyle = css(rgb, alpha);
    circle(0.42 * s.a);
    context.fill();
  }
}

/** The still cords on a 2D canvas: the marks at rest, drawn once (in slices of about 6 ms a frame). */
function createStill(canvas: HTMLCanvasElement, state: CordsState, labels: Labels, options: CordsOptions): CordsView {
  const context = stillContext(canvas);
  let job = 0;
  let painted = 0;
  let size = { w: 1, h: 1 };
  let inks: Inks | null = null;
  const paint = () => {
    if (!context) return;
    if (job) cancelAnimationFrame(job);
    job = 0;
    const { dpr, width, height } = devicePixels(size.w, size.h);
    canvas.width = width;
    canvas.height = height;
    context.setTransform(dpr, 0, 0, dpr, 0, 0);
    context.clearRect(0, 0, size.w, size.h);
    const layout = state.layout;
    if (!inks || !layout || !state.geometry) return;
    const queue = stillMarks(state.geometry, palette(inks), inks.dark, options.visit, layout.line);
    labels.place(layout, 1);
    let i = 0;
    const slice = () => {
      job = 0;
      const until = performance.now() + 6;
      while (i < queue.length && performance.now() < until) {
        const end = Math.min(queue.length, i + 100);
        for (; i < end; i++) queue[i]?.(context);
      }
      if (i < queue.length) job = requestAnimationFrame(slice);
      else painted++;
    };
    job = requestAnimationFrame(slice);
  };
  return {
    mode: "canvas2d",
    element: canvas,
    moving: false,
    resize(w, h, laid) {
      size = { w, h };
      state.place(w, h, laid);
      paint();
    },
    setColours(c) {
      inks = c;
      paint();
    },
    setPointer: () => -1,
    setRunning: () => undefined,
    stats: () => ({ frames: painted, meanFrameMs: 0, meanDrawMs: 0 }),
    work: () => null,
    drawAt: () => undefined,
    layout: () => state.layout,
    labels: () => labels.boxes(),
    destroy() {
      if (job) cancelAnimationFrame(job);
    },
  };
}
