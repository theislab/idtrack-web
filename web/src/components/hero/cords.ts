// The home's third picture: the showcase's most convoluted journeys as cords of a quipu (a record kept in knots on
// hanging cords; the model: lib/hero/cordsModel.ts; the marks and their motion: lib/hero/cordsGeometry.ts). A primary
// cord, a rope of three strands, hangs across the room in its sag; from it each journey hangs by a hitch and a thin
// leader, then as rope whose plies are the gene ids of its best path, wound one turn a release, knotted at each step,
// whipped where it passes another database, its end fraying into one thread for each answer. Time runs down a release
// scale at the group's left; every mark stands at the height of its release, and only its place across moves.
//
// Light theme: an engraving in ink on the paper, each yarn shaded across its width, each cord, knot and the primary
// cord throwing a soft shadow on the paper that falls farther toward the foot. Dark theme: light on the night, lit
// from the upper left and falling to 70 % at the foot; no shadow; only the visit's cord glows.
//
// Motion: the primary cord is drawn left to right (600 ms); the cords drop from it one after another (2.0 s in all),
// each overshooting in its end threads and settling, a knot tied as the front passes; the pen runs the visit's cord
// once; then the air: a wave crossing the cords every 9 s. The pointer is a breath: the cords near it lean away; the
// nearest comes forward and is named on a card. WebGL2 draws it in two passes of one instanced quad (the shadows or
// the glow, then the marks); without it, or where WebGL draws in software, the same marks once on a 2D canvas, with
// their shadows, in slices so that no long task holds the page; under reduced motion one still frame.
import {
  cordsGeometry,
  cordsMotion,
  depthAt,
  FLAG,
  HUE,
  leansAt,
  offsetAt,
  penAt,
  plyInks,
  SHADOW,
  stillAir,
  TYPE,
  type CordMotion,
  type CordsGeometry,
  type Mark,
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
import { drawDuration, RING_MS, WET_PX } from "../../lib/motion";
import {
  devicePixels,
  hostPicture,
  programsDone,
  reachOf,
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
/** Frames a second while it moves (its motion is slow). */
const FPS = 30;

const mixRgb = (a: Rgb, b: Rgb, f: number): Rgb => [0, 1, 2].map((i) => (a[i] ?? 0) * (1 - f) + (b[i] ?? 0) * f) as Rgb;

let probe: CanvasRenderingContext2D | null | undefined;

/** A CSS colour as fractions of 255 (`fallback` where the browser cannot read it). */
function rgbOf(value: string, fallback: Rgb): Rgb {
  probe ??= document.createElement("canvas").getContext("2d");
  if (!probe || !value.trim()) return fallback;
  probe.fillStyle = "#000";
  probe.fillStyle = value.trim();
  const text = probe.fillStyle;
  if (text.startsWith("#") && text.length === 7)
    return [1, 3, 5].map((i) => parseInt(text.slice(i, i + 2), 16) / 255) as Rgb;
  const parts = /(\d+(?:\.\d+)?)\D+(\d+(?:\.\d+)?)\D+(\d+(?:\.\d+)?)/.exec(text);
  return parts ? [Number(parts[1]) / 255, Number(parts[2]) / 255, Number(parts[3]) / 255] : fallback;
}

/** The system's colour `name` (forced colours), as a span of that colour computes it. */
function systemColour(layer: HTMLElement, name: string, fallback: Rgb): Rgb {
  const span = document.createElement("span");
  span.style.color = name;
  layer.append(span);
  const value = getComputedStyle(span).color;
  span.remove();
  return rgbOf(value, fallback);
}

/** The inks of the cords beyond the picture's own (`Inks`): the quiet ink of the plies, the context's, the pen's; and
 *  whether the system's colours are forced. */
interface CordInks extends Inks {
  ink3: Rgb;
  context: Rgb;
  pen: Rgb;
  glow: Rgb;
  forced: boolean;
}

function cordInks(element: HTMLElement, c: Inks): CordInks {
  const style = getComputedStyle(element);
  const token = (name: string, fallback: Rgb) => rgbOf(style.getPropertyValue(name), fallback);
  const forced = typeof window.matchMedia === "function" && window.matchMedia("(forced-colors: active)").matches;
  if (forced) {
    const text = systemColour(element, "CanvasText", c.ink);
    const ground = systemColour(element, "Canvas", c.paper);
    const grey = systemColour(element, "GrayText", mixRgb(text, ground, 0.45));
    return {
      ink: text,
      paper: ground,
      history: text,
      event: text,
      handoff: text,
      external: text,
      accent: text,
      dark: c.dark,
      ink3: text,
      context: grey,
      pen: text,
      glow: text,
      forced,
    };
  }
  return {
    ...c,
    ink3: token("--ink-3", mixRgb(c.ink, c.paper, 0.3)),
    context: token("--thread-context", mixRgb(c.ink, c.paper, 0.5)),
    pen: token("--pen", c.history),
    glow: token("--accent", c.history),
    forced,
  };
}

/** The palette (HUE's order): the plies undyed, `--ink-1` at 92 % and `--ink-3` at 70 %; the four hues of the steps;
 *  the context's ink; the ground; full ink; the scale's quiet ink; the pen and its glow. */
function palette(c: CordInks): Rgb[] {
  const [plyA, plyB] = c.forced ? [c.ink, c.ink] : plyInks(c.ink, c.ink3, c.paper);
  return [
    plyA,
    plyB,
    c.history,
    c.event,
    c.handoff,
    c.external,
    c.context,
    c.paper,
    c.ink,
    c.forced ? c.ink : mixRgb(c.ink, c.paper, c.dark ? 0.45 : 0.5),
    c.pen,
    c.glow,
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

/** How the cords are drawn: under reduced motion; the cord of the journey this visit follows (its place in the
 *  model); the names of the assemblies by their first release; the development switch. */
export interface CordsOptions {
  reduced: boolean;
  visit: number;
  names: ReadonlyMap<number, string>;
  stepped: boolean;
  changed?: () => void;
  /** Told the cords drawn (indices into the model) and the lay's releases a turn, each time they change. */
  drawn?: (drawn: CordsDrawn) => void;
  /** Told each time the still has finished a drawing (the picture menu's thumbnail waits for it). */
  painted?: () => void;
  /** The still on a 2D canvas whatever the page's graphics (a thumbnail: never a second WebGL context). */
  still?: boolean;
}

/** The cords drawn (indices into the model) and the lay's releases a turn. */
export interface CordsDrawn {
  chosen: number[];
  turn: number;
}

/** Where the cords stand, shared by the renderers: their layout, their marks at rest and the air at t = 0. */
function cordsState(model: Cords, labels: Labels, options: CordsOptions) {
  const state = {
    layout: null as CordsLayout | null,
    geometry: null as CordsGeometry | null,
    air: { phase: 0, waves: 2, salt: 0 },
    said: "",
    /** The visit's cord: its place among the cords drawn (-1 where it is not drawn). */
    visit: -1,
    place(width: number, height: number, laid: CordsPlace) {
      const room = cordsRoom(width, height, laid.words, laid.caption, laid.column);
      state.layout = room
        ? cordsLayout(model, room, labels.width(), { reach: reachOf(width, laid.column.right), visit: options.visit })
        : null;
      state.geometry = state.layout ? cordsGeometry(model, state.layout) : null;
      if (!state.layout || !state.geometry) {
        labels.hide();
        return;
      }
      state.visit = state.layout.chosen.indexOf(options.visit);
      state.air = stillAir(state.layout, state.geometry, model);
      const said = `${state.layout.chosen.join(",")}|${String(state.layout.turn)}`;
      if (said !== state.said) {
        state.said = said;
        options.drawn?.({ chosen: [...state.layout.chosen], turn: state.layout.turn });
      }
    },
  };
  return state;
}

type CordsState = ReturnType<typeof cordsState>;

/** The pen's moments, as the site's pen keeps them (lib/motion.ts). */
const PEN_TIMING = { duration: drawDuration, ringMs: RING_MS };

const SHARED = `
uniform vec2 u_size;
uniform float u_dpr;
uniform vec4 u_c0[${String(MOST)}];   // tie, foot, sway at the foot, lean
uniform vec4 u_c1[${String(MOST)}];   // the lean's height, ink, the drop's front, the end threads' stretch
uniform vec4 u_c2[${String(MOST)}];   // the shadow's lift, its blur, glow, toward the viewer
uniform vec4 u_frame;                 // pass (0 the marks, 1 the shadows, 2 the glow), dark, the primary cord drawn to x, -
uniform vec4 u_pen;                   // x, y (CSS px), strength, its cord
uniform vec4 u_pen2;                  // the ring's radius, its alpha, the pen's direction (1 down, -1 up), -
uniform vec4 u_shadow;                // offset at depth 1 (x, y), blur, ink
uniform vec3 u_hues[12];
float offsetAt(int j, float y) {
  vec4 c0 = u_c0[j];
  float q = clamp((y - c0.x) / max(1.0, c0.y - c0.x), 0.0, 1.0);
  float r = clamp((y - c0.x) / max(1.0, u_c1[j].x - c0.x), 0.0, 1.0);
  return c0.z * q * q + c0.w * r * (2.0 - r);
}
float depthAt(int j, float y) {
  vec4 c0 = u_c0[j];
  float q = clamp((y - c0.x) / max(1.0, c0.y - c0.x), 0.0, 1.0);
  return (0.3 + 0.7 * q) * (1.0 + 0.05 * u_c2[j].w * q);
}
`;

const VERTEX = `#version 300 es
precision highp float;
in vec2 a_corner;   // along (0, 1), across (-1, 1)
in vec4 a_p;        // the axis at rest: x0, y0, x1, y1 (CSS px)
in vec4 a_w;        // half its width, type, cord (-1: the scale and the primary cord), flags
in vec4 a_k;        // three inks, alpha
in vec4 a_x;        // extra
${SHARED}
out vec2 v_local;   // along (CSS px from the axis's start), across (CSS px)
out float v_restY;
flat out float v_len;
flat out float v_restLen;
flat out float v_half;
flat out int v_type;
flat out int v_flags;
flat out int v_cord;
flat out vec4 v_k;
flat out vec4 v_x;
flat out float v_tied;
flat out float v_wet;
out float v_restX;
void main() {
  int type = int(a_w.y + 0.5);
  int j = int(a_w.z + 0.5);
  bool hung = a_w.z > -0.5;
  int flags = int(a_w.w + 0.5);
  int pass = int(u_frame.x + 0.5);
  vec2 p0 = a_p.xy;
  vec2 p1 = a_p.zw;
  float half_ = a_w.x;
  bool skip = (pass > 0 && (flags & 1) != 0) || (pass == 2 && (!hung || u_c2[j].z < 0.5));
  if (type == 11) {
    skip = skip || pass > 0 || (u_pen.z <= 0.0 && u_pen2.y <= 0.0);
    p0 = u_pen.xy - vec2(0.0, 14.0);
    p1 = u_pen.xy + vec2(0.0, 14.0);
    half_ = 14.0;
  }
  if (skip) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    return;
  }
  float restLen = length(p1 - p0);
  // An end thread, stretched by the drop's overshoot from where it hangs.
  if (hung && (flags & 8) != 0) {
    float f = 1.0 + u_c1[j].w / max(1.0, a_x.y);
    p0.y = a_x.x + (p0.y - a_x.x) * f;
    p1.y = a_x.x + (p1.y - a_x.x) * f;
  }
  // Tied as the drop's front passes it (from 0.6 of its size); on the visit's cord tied again as the pen passes.
  float tied = 1.0;
  float grow = 1.0;
  if (hung && (flags & 4) != 0) {
    float mid = 0.5 * (a_p.y + a_p.w);
    tied = clamp((u_c1[j].z - mid) / 14.0, 0.0, 1.0);
    grow = 0.6 + 0.4 * tied;
    if (float(j) == u_pen.w && u_pen.z > 0.0) {
      float passed = (u_pen.y - mid) * u_pen2.z / 900.0;
      if (passed > 0.0 && passed < 0.16) grow *= 1.0 + 0.35 * sin(3.14159 * passed / 0.16);
    }
    if (type >= 2) {
      vec2 c = 0.5 * (p0 + p1);
      p0 = c + (p0 - c) * grow;
      p1 = c + (p1 - c) * grow;
      half_ *= grow;
    }
  }
  float r0 = p0.y;
  float r1 = p1.y;
  v_restX = 0.5 * (p0.x + p1.x);
  if (hung) {
    p0.x += offsetAt(j, p0.y);
    p1.x += offsetAt(j, p1.y);
  }
  // The wet ink behind the pen: the visit's rope 1.5 px heavier over 36 px.
  float wet = 0.0;
  if (hung && type == 1 && float(j) == u_pen.w && u_pen.z > 0.0) {
    float behind = (u_pen.y - 0.5 * (r0 + r1)) * u_pen2.z;
    wet = u_pen.z * clamp(1.0 - behind / ${WET_PX.toFixed(1)}, 0.0, 1.0) * step(-2.0, behind);
  }
  float blur = 0.0;
  if (pass == 1) {
    float lift = hung ? u_c2[j].x : 1.0;
    vec2 o0 = u_shadow.xy * (hung ? depthAt(j, r0) : 0.3) * lift;
    vec2 o1 = u_shadow.xy * (hung ? depthAt(j, r1) : 0.3) * lift;
    p0 += o0;
    p1 += o1;
    blur = u_shadow.z * (hung ? u_c2[j].y : 1.0);
  }
  float glow = pass == 2 ? 9.0 : 0.0;
  vec2 d = p1 - p0;
  float len = length(d);
  vec2 dir = len > 1e-4 ? d / len : vec2(0.0, 1.0);
  vec2 n = vec2(dir.y, -dir.x);
  float reach = half_ + 0.75 * wet + 1.0 / u_dpr + blur + glow;
  float ahead = (type == 1 && pass == 0) ? 1.0 : reach;
  float along = a_corner.x * (len + 2.0 * ahead) - ahead;
  vec2 css = p0 + dir * along + n * a_corner.y * reach;
  vec2 c = css / u_size * 2.0 - 1.0;
  gl_Position = vec4(c.x, -c.y, 0.0, 1.0);
  v_local = vec2(along, a_corner.y * reach);
  v_restY = mix(r0, r1, len > 1e-4 ? along / len : 0.5);
  v_len = len;
  v_restLen = restLen;
  v_half = half_;
  v_type = type;
  v_flags = flags;
  v_cord = hung ? j : -1;
  v_k = a_k;
  v_x = a_x;
  v_tied = tied;
  v_wet = wet;
}`;

const FRAGMENT = `#version 300 es
precision highp float;
in vec2 v_local;
in float v_restY;
flat in float v_len;
flat in float v_restLen;
flat in float v_half;
flat in int v_type;
flat in int v_flags;
flat in int v_cord;
flat in vec4 v_k;
flat in vec4 v_x;
flat in float v_tied;
flat in float v_wet;
in float v_restX;
${SHARED}
out vec4 colour;
const float TAU = 6.2831853;
bool dark;
vec3 ground;
vec3 hue(float i) { return u_hues[int(i + 0.5)]; }
float cov(float sd) { return clamp(0.5 - sd * u_dpr, 0.0, 1.0); }
// A round body lit from the upper left: lit (-1 the far side to 1 the lit side) and its roundness z (0 at the edge).
vec3 shade(vec3 base, float lit, float z) {
  if (dark) {
    vec3 c = base * (0.55 + 0.45 * z) * (1.0 + 0.2 * lit);
    return c + vec3(0.34) * pow(max(lit, 0.0), 3.0) * z;
  }
  vec3 c = mix(base, ground, 0.4 * pow(max(lit, 0.0), 1.6) * z);
  return c * mix(1.0, 0.8, max(-lit, 0.0));
}
// The signed distance to a mark's shape (CSS px; negative inside): for the shadow and the glow.
float shapeDistance(vec2 q) {
  if (v_type == 0) {
    float a = max(-q.x, max(q.x - v_len, 0.0));
    return length(vec2(a, q.y)) - v_half;
  }
  if (v_type == 1) return abs(q.y) - (v_x.w + 1.5 * v_wet) * 0.5;
  vec2 e = vec2(q.y, q.x - 0.5 * v_len) / vec2(v_half, max(0.5, 0.5 * v_len));
  return (length(e) - 1.0) * min(v_half, 0.5 * v_len);
}
vec4 rope(vec2 q) {
  if (q.x < 0.0 || q.x >= v_len) discard;
  float u = q.y;
  float width = v_x.w + 1.5 * v_wet;
  int plies = int(v_x.x + 0.5);
  float pitch = v_x.y;
  float lay = v_x.z + q.x * v_restLen / max(v_len, 1e-3);
  float yarn = plies == 1 ? width : ${(2.2).toFixed(2)} + 1.5 * v_wet;
  float radius = 0.5 * (width - yarn);
  float th = TAU * lay / pitch;
  vec3 col[3];
  float z[3];
  float c[3];
  float g[3];
  for (int i = 0; i < 3; i++) {
    col[i] = vec3(0.0);
    z[i] = -9.0;
    c[i] = 0.0;
    g[i] = 0.0;
    if (i >= plies) continue;
    float ph = th + TAU * float(i) / float(plies);
    float centre = radius * sin(ph);
    float slope = radius * TAU / pitch * cos(ph);
    float d = (u - centre) * inversesqrt(1.0 + slope * slope);
    float v = clamp(d / (0.5 * yarn), -1.0, 1.0);
    float zz = sqrt(max(0.0, 1.0 - v * v));
    vec3 base = hue(i == 0 ? v_k.x : i == 1 ? v_k.y : v_k.z);
    vec3 s = shade(base, -v, zz);
    if (plies == 1) {
      // A spun yarn: one groove a turn, slanted across it.
      float f = fract((lay + u * 0.7) / pitch);
      float groove = cov(min(f, 1.0 - f) * pitch - 0.38);
      s = mix(s, dark ? ground : mix(ground, base, 0.35), 0.62 * groove);
      s *= 0.94 + 0.06 * cos(TAU * f);
      z[i] = 1.0;
    } else {
      z[i] = cos(ph);
      s = dark ? s * mix(1.0, 0.66, max(-z[i], 0.0)) : mix(s, ground, 0.14 * max(-z[i], 0.0));
    }
    col[i] = s;
    c[i] = cov(abs(d) - 0.5 * yarn);
    g[i] = cov(abs(d) - 0.5 * yarn - 0.75) - c[i];
  }
  // Front to back: the strand in front, cut out of those behind by 0.75 px of the ground (the engraver's over and
  // under).
  int o0 = 0; int o1 = 1; int o2 = 2; int t;
  if (z[o1] > z[o0]) { t = o0; o0 = o1; o1 = t; }
  if (z[o2] > z[o1]) { t = o1; o1 = o2; o2 = t; }
  if (z[o1] > z[o0]) { t = o0; o0 = o1; o1 = t; }
  int order[3] = int[3](o0, o1, o2);
  vec3 acc = vec3(0.0);
  float rest = 1.0;
  for (int k = 0; k < 3; k++) {
    int i = order[k];
    float behind = 0.0;
    for (int m = k + 1; m < 3; m++) behind = max(behind, c[order[m]]);
    acc += rest * c[i] * col[i];
    rest *= 1.0 - c[i];
    float gap = g[i] * behind;
    acc += rest * gap * ground;
    rest *= 1.0 - gap;
  }
  return vec4(acc, 1.0 - rest);
}
// A body along the cord (a slub, a knot, an end knot): an ellipse, shaded, wound with its bands of hue.
vec4 knotBody(vec2 q, int bands, float slant, float spacing, float width) {
  vec2 ab = vec2(v_half, max(0.6, 0.5 * v_len));
  vec2 e = vec2(q.y, q.x - 0.5 * v_len) / ab;
  float s = length(e);
  float inside = cov((s - 1.0) * min(ab.x, ab.y));
  float z = sqrt(max(0.0, 1.0 - s * s));
  float lit = clamp(-0.72 * e.x - 0.5 * e.y, -1.0, 1.0);
  vec3 body = shade(hue(v_k.x), lit, z);
  float w = e.y * spacing + e.x * slant;
  float band = 0.0;
  for (int b = 0; b < 3; b++) {
    if (b >= bands) break;
    float centre = (float(b) - 0.5 * float(bands - 1)) * 1.0;
    band = max(band, cov((abs(w - centre) - width) * min(ab.x, ab.y) / max(1.0, spacing)));
  }
  vec3 c = mix(body, shade(hue(v_k.y), lit, z), band);
  if (dark) c += vec3(0.55) * pow(max(0.0, 1.0 - length(e - vec2(-0.38, -0.42)) * 2.4), 3.0);
  else c = mix(c, ground, 0.55 * pow(max(0.0, 1.0 - length(e - vec2(-0.4, -0.45)) * 2.8), 2.0));
  // The ground about a knot cut out of the rope (not about a slub: the yarn itself thickens).
  float casing = v_type == 2 ? 0.0 : cov((s - 1.0) * min(ab.x, ab.y) - 0.75) - inside;
  return vec4(c * inside + ground * casing, inside + casing);
}
// Turns of thread about the cord across its width: pitch px apart, each covering fill of a turn, slanted.
vec4 turns(vec2 q, float pitch, float fill, vec3 base) {
  float u = q.y;
  float across = cov(abs(u) - v_half);
  float alongIn = cov(max(-q.x, q.x - v_len));
  float f = fract((q.x + u * 0.25) / pitch);
  float on = cov((abs(f - 0.5) - 0.5 * fill) * pitch);
  float z = sqrt(max(0.0, 1.0 - (u / v_half) * (u / v_half)));
  vec3 c = mix(shade(base, -u / v_half, z) * (dark ? 0.55 : 0.72), shade(base, -u / v_half, z), on);
  float a = across * alongIn;
  return vec4(c * a, a);
}
vec4 bandsAcross(vec2 q, float at, float thick, float slant, float extent, float cut) {
  vec4 out_ = vec4(0.0);
  for (int b = -1; b <= 1; b += 2) {
    float t = q.x - (0.5 * v_len + float(b) * at) + q.y * slant;
    float gap = cov(max(abs(t) - thick - 0.6, abs(q.y) - cut));
    out_ = vec4(ground, 1.0) * gap + out_ * (1.0 - gap);
  }
  for (int b = -1; b <= 1; b += 2) {
    float t = q.x - (0.5 * v_len + float(b) * at) + q.y * slant;
    float a = cov(max(abs(t) - thick, abs(q.y) - extent));
    float z = sqrt(max(0.0, 1.0 - (q.y / extent) * (q.y / extent)));
    vec3 c = shade(hue(v_k.y), -q.y / extent, z);
    out_ = vec4(c, 1.0) * a + out_ * (1.0 - a);
  }
  return out_;
}
void main() {
  int pass = int(u_frame.x + 0.5);
  dark = u_frame.y > 0.5;
  ground = u_hues[7];
  vec2 q = v_local;
  // Revealed: the primary cord along x; a cord down to its drop's front.
  float shown = 1.0;
  if ((v_flags & 2) != 0) shown = 1.0 - smoothstep(u_frame.z - 10.0, u_frame.z, v_restX);
  // The scale and the hairlines appear with the scale's words.
  if (v_cord < 0 && (v_flags & 1) != 0 && v_type != 11) shown *= u_frame.w;
  if (v_cord >= 0) shown *= 1.0 - smoothstep(u_c1[v_cord].z - 6.0, u_c1[v_cord].z, v_restY);
  if ((v_flags & 4) != 0) shown *= v_tied;
  if (shown <= 0.002) discard;
  if (pass > 0) {
    float sd = shapeDistance(q);
    float a;
    vec3 rgb;
    if (pass == 1) {
      float blur = u_shadow.z * (v_cord >= 0 ? u_c2[v_cord].y : 1.0);
      float t = clamp(sd / blur, 0.0, 1.0);
      a = u_shadow.w * (1.0 - t * t * (3.0 - 2.0 * t));
      rgb = u_hues[8];
    } else {
      a = 0.3 * exp(-max(sd, 0.0) / 2.6) * u_c2[v_cord].z;
      rgb = u_hues[11];
    }
    a *= shown;
    if (a <= 0.002) discard;
    colour = vec4(rgb * a, a);
    return;
  }
  vec4 c;
  if (v_type == 0) {
    float a = max(-q.x, max(q.x - v_len, 0.0));
    float cover = cov(length(vec2(a, q.y)) - v_half);
    c = vec4(mix(ground, hue(v_k.x), v_k.w), 1.0) * cover;
  } else if (v_type == 1) {
    c = rope(q);
  } else if (v_type == 2) {
    c = knotBody(q, 1, 0.55, 1.2, 0.36);
  } else if (v_type == 3) {
    c = knotBody(q, 1, 0.6, 1.0, 0.3);
  } else if (v_type == 4) {
    c = knotBody(q, 3, 0.95, 1.45, 0.42);
  } else if (v_type == 5) {
    c = bandsAcross(q, 1.15, 0.65, 0.22, v_half, v_x.x * 0.5);
  } else if (v_type == 6) {
    c = turns(q, 2.0, 0.74, hue(v_k.x));
  } else if (v_type == 7) {
    float d = length(vec2(q.y, q.x - 0.5 * v_len));
    float r = v_x.y;
    // Open: the ground inside it and 0.75 px about it, the cord leaving it at its release.
    float ring = cov(abs(d - r) - 0.75);
    float casing = cov(d - r - 1.5) - ring;
    c = vec4(hue(v_k.x), 1.0) * ring + vec4(ground, 1.0) * casing;
  } else if (v_type == 8) {
    c = knotBody(q, 1, 0.35, 1.0, 0.1);
  } else if (v_type == 9) {
    c = bandsAcross(q, 1.7, 0.5, 0.35, v_half, ${(2.5).toFixed(1)});
  } else if (v_type == 10) {
    c = turns(q, 1.4, 0.7, hue(v_k.x));
  } else {
    // The pen: in light a disc of the accent with a halo of the paper; in dark a white disc in a glow of the accent;
    // at the answer one ring that widens and fades.
    float d = length(vec2(q.y, q.x - 0.5 * v_len));
    float strength = u_pen.z;
    vec4 light = dark
      ? vec4(1.0) * cov(d - 3.5) + vec4(u_hues[11], 1.0) * 0.5 * exp(-d * d / 40.0) * (1.0 - cov(d - 3.5))
      : vec4(u_hues[10], 1.0) * cov(d - 3.5) + vec4(ground, 1.0) * cov(d - 6.5) * (1.0 - cov(d - 3.5));
    vec4 ring = vec4(u_hues[10], 1.0) * cov(abs(d - u_pen2.x) - 0.75) * u_pen2.y;
    c = light * strength + ring * (1.0 - light.a * strength);
    colour = c;
    if (colour.a <= 0.002) discard;
    return;
  }
  // The ink of its cord (full, 70 % at rest, 55 % beside a lifted cord) and, in the dark, the light falling to 70 %
  // at the foot: mixed toward the ground, so that a cord stays opaque.
  float ink = 1.0;
  if (v_cord >= 0) {
    ink = u_c1[v_cord].y;
    if (dark) {
      vec4 c0 = u_c0[v_cord];
      ink *= 1.0 - 0.3 * clamp((v_restY - c0.x) / max(1.0, c0.y - c0.x), 0.0, 1.0);
    }
  }
  c = vec4(mix(ground * c.a, c.rgb, ink), c.a) * shown;
  if (c.a <= 0.002) discard;
  colour = c;
}`;

/** Floats per mark in the instance buffer. */
const STRIDE = 16;

/** The marks as instances: axis (4), half, type, cord, flags (4), inks and alpha (4), extra (4). */
function instancesOf(geometry: CordsGeometry): Float32Array {
  const out = new Float32Array(geometry.marks.length * STRIDE);
  geometry.marks.forEach((m, i) => {
    out.set(
      [m.x0, m.y0, m.x1, m.y1, m.half, m.type, m.cord, m.flags, m.hues[0], m.hues[1], m.hues[2], m.alpha, ...m.extra],
      i * STRIDE,
    );
  });
  return out;
}

export function createCords(
  canvas: HTMLCanvasElement,
  layer: HTMLElement,
  model: Cords,
  options: CordsOptions,
): CordsView {
  const labels = createLabels(layer, model, options.names);
  const state = cordsState(model, labels, options);
  if (options.still) {
    const view = createStill(canvas, model, state, labels, options.painted);
    return {
      ...view,
      destroy() {
        view.destroy();
        labels.remove();
      },
    };
  }
  const host = hostPicture<CordsPlace>(
    canvas,
    {
      attributes: { alpha: true, antialias: false, premultipliedAlpha: true, preserveDrawingBuffer: options.stepped },
      start(gl) {
        const program = startProgram(gl, VERTEX, FRAGMENT);
        return {
          done: () => programsDone(gl, [program]),
          build: () => createWebgl(gl, program, model, state, labels, options),
        };
      },
    },
    (target) => createStill(target, model, state, labels, options.painted),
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

/** The pointer's effect, eased: the lean of each cord drawn toward its target, and the cord lifted (its place among
 *  the cords drawn; the page names it by its place in the model). */
function pointerState() {
  let leans: number[] = [];
  let targets: number[] = [];
  return {
    get leans() {
      return leans;
    },
    lifted: -1,
    y: 0,
    aim(layout: CordsLayout | null, point: { x: number; y: number } | null) {
      const j = layout && point ? nearestCord(layout, point) : -1;
      this.lifted = layout ? layout.chosen.indexOf(j) : -1;
      if (point) this.y = point.y;
      targets = layout ? leansAt(layout, point, this.lifted) : [];
      if (leans.length !== targets.length) leans = targets.map(() => 0);
      return j;
    },
    ease(dt: number) {
      const f = 1 - Math.exp(-dt * 6);
      let moving = false;
      leans = leans.map((v, i) => {
        const next = v + ((targets[i] ?? 0) - v) * f;
        if (Math.abs((targets[i] ?? 0) - next) > 0.02) moving = true;
        return Math.abs(next) < 0.01 ? 0 : next;
      });
      return moving;
    },
  };
}

type Pointer = ReturnType<typeof pointerState>;

/** The motion of a frame at `seconds` (`still`: at rest, the wave at t = 0). */
function frameMotion(model: Cords, state: CordsState, pointer: Pointer, seconds: number, still: boolean) {
  const layout = state.layout;
  const geometry = state.geometry;
  if (!layout || !geometry) return null;
  const motion = cordsMotion(model, layout, geometry, {
    seconds,
    still,
    air: state.air,
    visit: state.visit,
    lifted: pointer.lifted,
    leans: pointer.leans,
    pointerY: pointer.y,
  });
  const pen = still || state.visit < 0 ? null : penAt(model, layout, state.visit, seconds, PEN_TIMING);
  return { ...motion, pen };
}

type Frame = NonNullable<ReturnType<typeof frameMotion>>;

function createWebgl(
  gl: WebGL2RenderingContext,
  program: WebGLProgram,
  model: Cords,
  state: CordsState,
  labels: Labels,
  options: CordsOptions,
): CordsView {
  const reduced = options.reduced;
  const size = { w: 1, h: 1, dpr: 1 };
  let inks: CordInks | null = null;
  const pointer = pointerState();
  const clock = { raf: 0, running: false, start: -1, previous: -1, last: 0, drawn: -1 };
  const times = { frames: 0, frameMs: 0, drawMs: 0 };
  let forced: number | null = options.stepped ? 0 : null;
  let ended = false;
  const at = uniformsOf(gl, program);
  const vao = gl.createVertexArray();
  const quad = gl.createBuffer();
  const data = gl.createBuffer();
  gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, quad);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, -1, 0, 1, 1, -1, 1, 1]), gl.STATIC_DRAW);
  const corner = gl.getAttribLocation(program, "a_corner");
  gl.enableVertexAttribArray(corner);
  gl.vertexAttribPointer(corner, 2, gl.FLOAT, false, 0, 0);
  gl.bindBuffer(gl.ARRAY_BUFFER, data);
  (["a_p", "a_w", "a_k", "a_x"] as const).forEach((name, i) => {
    const location = gl.getAttribLocation(program, name);
    if (location < 0) return;
    gl.enableVertexAttribArray(location);
    gl.vertexAttribPointer(location, 4, gl.FLOAT, false, STRIDE * 4, i * 16);
    gl.vertexAttribDivisor(location, 1);
  });
  gl.bindVertexArray(null);
  let count = 0;
  const work = { drawCalls: 0, instances: 0, vertices: 0, passes: [] as string[] };

  function setUniforms(frame: Frame, colours: Rgb[]) {
    const c0 = new Float32Array(MOST * 4);
    const c1 = new Float32Array(MOST * 4);
    const c2 = new Float32Array(MOST * 4);
    frame.cords.slice(0, MOST).forEach((m: CordMotion, i) => {
      c0.set([m.tie, m.foot, m.sway, m.lean], i * 4);
      c1.set([m.leanY, m.ink, m.front, m.stretch], i * 4);
      c2.set([m.lift, m.blur, m.glow, m.toward], i * 4);
    });
    gl.uniform2f(at("u_size"), size.w, size.h);
    gl.uniform1f(at("u_dpr"), size.dpr);
    gl.uniform4fv(at("u_c0"), c0);
    gl.uniform4fv(at("u_c1"), c1);
    gl.uniform4fv(at("u_c2"), c2);
    gl.uniform3fv(at("u_hues"), colours.flat());
    gl.uniform4f(at("u_shadow"), SHADOW.offset[0], SHADOW.offset[1], SHADOW.blur, SHADOW.ink);
    const pen = frame.pen;
    const visit = frame.cords[state.visit];
    const penX = pen && visit ? (state.layout?.x[state.visit] ?? 0) + offsetAt(visit, pen.y) : 0;
    gl.uniform4f(at("u_pen"), penX, pen?.y ?? 0, pen && !inks?.forced ? pen.strength : 0, pen ? state.visit : -1);
    gl.uniform4f(
      at("u_pen2"),
      pen?.ring ?? 0,
      pen && !inks?.forced ? pen.ringAlpha : 0,
      pen && pen.to < pen.from ? -1 : 1,
      0,
    );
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
    pointer.ease(forced !== null ? 10 : dt);
    const frame = frameMotion(model, state, pointer, seconds, reduced);
    if (!frame) return;
    const colours = palette(inks);
    gl.useProgram(program);
    setUniforms(frame, colours);
    gl.bindVertexArray(vao);
    gl.enable(gl.BLEND);
    work.drawCalls = 0;
    work.passes = [];
    // The first pass: the shadows on the light paper, or the visit's glow on the night (the union of every mark's,
    // never added up); the second: the marks.
    const first = inks.forced ? -1 : inks.dark ? 2 : 1;
    if (first > 0) {
      gl.blendEquation(gl.MAX);
      gl.blendFunc(gl.ONE, gl.ONE);
      gl.uniform4f(at("u_frame"), first, inks.dark ? 1 : 0, frame.primaryX, frame.scale);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, count);
      work.drawCalls++;
      work.passes.push(first === 1 ? "shadows" : "glow");
    }
    gl.blendEquation(gl.FUNC_ADD);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.uniform4f(at("u_frame"), 0, inks.dark ? 1 : 0, frame.primaryX, frame.scale);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, count);
    work.drawCalls++;
    work.passes.push("marks");
    work.instances = count;
    work.vertices = 4 * count * work.drawCalls;
    gl.bindVertexArray(null);
    labels.place(layout, frame.scale);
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
      const instances = state.geometry ? instancesOf(state.geometry) : new Float32Array(0);
      gl.bindBuffer(gl.ARRAY_BUFFER, data);
      gl.bufferData(gl.ARRAY_BUFFER, instances, gl.STATIC_DRAW);
      count = instances.length / STRIDE;
      request();
    },
    setColours(c) {
      inks = cordInks(gl.canvas as HTMLCanvasElement, c);
      request();
    },
    setPointer(point) {
      if (reduced) return -1;
      const j = pointer.aim(state.layout, point);
      request();
      return j;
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
    work: () => ({ ...work, passes: [...work.passes] }),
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
      gl.deleteBuffer(quad);
      gl.deleteBuffer(data);
      gl.deleteVertexArray(vao);
    },
  };
}

const css = (rgb: Rgb, a = 1) =>
  `rgb(${rgb.map((v) => Math.round(Math.max(0, Math.min(1, v)) * 255)).join(" ")} / ${Math.max(0, Math.min(1, a)).toFixed(3)})`;

type Paint = (context: CanvasRenderingContext2D) => void;

/** How the still draws: its palette, the theme, the cords' motion at rest and the inks of each cord. */
interface Look {
  colours: Rgb[];
  dark: boolean;
  forced: boolean;
  motion: CordMotion[];
}

/** A colour of the palette as a cord's ink sets it (mixed toward the ground; in the dark the light falling to 70 % at
 *  the foot). */
function inkOf(look: Look, hue: number, cord: number, y: number): Rgb {
  const rgb = look.colours[hue] ?? [0, 0, 0];
  const m = look.motion[cord];
  if (!m) return rgb;
  const fall = look.dark ? 1 - 0.3 * Math.min(1, Math.max(0, (y - m.tie) / Math.max(1, m.foot - m.tie))) : 1;
  return mixRgb(look.colours[HUE.paper] ?? [1, 1, 1], rgb, m.ink * fall);
}

/** A point of a mark moved by its cord's motion (across only). */
const movedPoint = (look: Look, m: Mark, x: number, y: number): [number, number] => {
  const c = look.motion[m.cord];
  return [c ? x + offsetAt(c, y) : x, y];
};

/** A thread, a rule, a leader (2D). */
function stillLine(context: CanvasRenderingContext2D, m: Mark, look: Look): void {
  const ground = look.colours[HUE.paper] ?? [1, 1, 1];
  const rgb = mixRgb(ground, inkOf(look, m.hues[0], m.cord, m.y0), m.alpha);
  context.strokeStyle = css(rgb);
  context.lineWidth = m.half * 2;
  context.lineCap = "round";
  context.beginPath();
  context.moveTo(...movedPoint(look, m, m.x0, m.y0));
  context.lineTo(...movedPoint(look, m, m.x1, m.y1));
  context.stroke();
}

/** A stretch of rope (2D), as the shader draws it: each ply a yarn on its helix, sampled every pixel, the strands
 *  behind first and those in front over them with 0.75 px of the ground beside them; a single yarn with its groove
 *  each turn; a highlight along each yarn's lit edge. */
function stillRope(context: CanvasRenderingContext2D, m: Mark, look: Look): void {
  const [plies, pitch, lay0, width] = m.extra;
  const length = Math.hypot(m.x1 - m.x0, m.y1 - m.y0);
  if (length <= 0) return;
  const ux = (m.x1 - m.x0) / length;
  const uy = (m.y1 - m.y0) / length;
  // Across: to the right of a downward axis.
  const nx = uy;
  const ny = -ux;
  const yarn = plies === 1 ? width : 2.2;
  const radius = (width - yarn) / 2;
  const ground = look.colours[HUE.paper] ?? [1, 1, 1];
  const steps = Math.max(2, Math.ceil(length));
  const point = (s: number, across: number): [number, number] => {
    const x = m.x0 + ux * s + nx * across;
    const y = m.y0 + uy * s + ny * across;
    return movedPoint(look, m, x, y);
  };
  context.lineCap = "butt";
  const strand = (i: number, front: boolean) => {
    const hue = m.hues[i] ?? HUE.plyA;
    const base = inkOf(look, hue, m.cord, m.y0);
    const runs: [number, number][][] = [];
    let run: [number, number][] = [];
    for (let k = 0; k <= steps; k++) {
      const s = (k / steps) * length;
      const ph = (2 * Math.PI * (lay0 + s)) / pitch + (2 * Math.PI * i) / plies;
      const z = plies === 1 ? 1 : Math.cos(ph);
      if (z >= 0 === front) run.push(point(s, radius * Math.sin(ph)));
      else if (run.length) {
        runs.push(run);
        run = [];
      }
    }
    if (run.length) runs.push(run);
    const tone = front || look.dark ? base : mixRgb(base, ground, 0.14);
    for (const r of runs) {
      if (r.length < 2) continue;
      const path = () => {
        context.beginPath();
        context.moveTo(...(r[0] ?? [0, 0]));
        for (const p of r.slice(1)) context.lineTo(...p);
      };
      if (front && plies > 1) {
        context.strokeStyle = css(ground);
        context.lineWidth = yarn + 1.5;
        path();
        context.stroke();
      }
      context.strokeStyle = css(look.dark && !front ? (tone.map((v) => v * 0.66) as Rgb) : tone);
      context.lineWidth = yarn;
      path();
      context.stroke();
      // The lit edge: toward the upper left.
      context.strokeStyle = look.dark ? css([1, 1, 1], 0.22) : css(ground, 0.32);
      context.lineWidth = Math.max(0.5, yarn * 0.3);
      context.save();
      context.translate(-yarn * 0.22, 0);
      path();
      context.stroke();
      context.restore();
    }
  };
  for (let i = 0; i < plies; i++) strand(i, false);
  for (let i = 0; i < plies; i++) strand(i, true);
  if (plies === 1) {
    // One groove each turn, slanted across the yarn.
    const groove = look.dark ? ground : mixRgb(ground, inkOf(look, m.hues[0], m.cord, m.y0), 0.35);
    context.strokeStyle = css(groove, 0.62);
    context.lineWidth = 0.75;
    const first = Math.ceil(lay0 / pitch);
    for (let g = first; g * pitch <= lay0 + length; g++) {
      const s = g * pitch - lay0;
      context.beginPath();
      context.moveTo(...point(s + 0.7 * (width / 2), -width / 2));
      context.lineTo(...point(s - 0.7 * (width / 2), width / 2));
      context.stroke();
    }
  }
}

/** A knot, a slub or an end knot (2D): an ellipse shaded from the upper left, wound with its bands of hue. */
function stillKnot(context: CanvasRenderingContext2D, m: Mark, look: Look): void {
  const cy = (m.y0 + m.y1) / 2;
  const [cx] = movedPoint(look, m, m.x0, cy);
  const a = Math.max(0.6, (m.y1 - m.y0) / 2);
  const b = m.half;
  const ground = look.colours[HUE.paper] ?? [1, 1, 1];
  const body = inkOf(look, m.hues[0], m.cord, cy);
  const band = inkOf(look, m.hues[1], m.cord, cy);
  const ellipse = (grow: number) => {
    context.beginPath();
    context.ellipse(cx, cy, b + grow, a + grow, 0, 0, Math.PI * 2);
  };
  if (m.type !== TYPE.slub) {
    context.fillStyle = css(ground);
    ellipse(0.75);
    context.fill();
  }
  const light = context.createRadialGradient(cx - b * 0.4, cy - a * 0.45, 0, cx, cy, Math.max(a, b) * 1.1);
  light.addColorStop(0, css(look.dark ? mixRgb(body, [1, 1, 1], 0.35) : mixRgb(body, ground, 0.42)));
  light.addColorStop(0.55, css(body));
  light.addColorStop(1, css(body.map((v) => v * (look.dark ? 0.5 : 0.8)) as Rgb));
  context.fillStyle = light;
  ellipse(0);
  context.fill();
  const bands = m.type === TYPE.fan ? 3 : m.type === TYPE.end ? 0 : 1;
  context.save();
  ellipse(0);
  context.clip();
  context.strokeStyle = css(band);
  const spacing = m.type === TYPE.fan ? (2 * a) / 3.2 : 0;
  context.lineWidth = m.type === TYPE.fan ? Math.max(1, (2 * a) / 5) : m.type === TYPE.slub ? 1.4 : 1.6;
  for (let k = 0; k < bands; k++) {
    const y = cy + (k - (bands - 1) / 2) * spacing;
    context.beginPath();
    context.moveTo(cx - b, y + b * 0.5);
    context.lineTo(cx + b, y - b * 0.5);
    context.stroke();
  }
  if (m.type === TYPE.end) {
    context.strokeStyle = css(body.map((v) => v * 0.6) as Rgb);
    context.lineWidth = 0.75;
    context.beginPath();
    context.moveTo(cx - b, cy + b * 0.3);
    context.lineTo(cx + b, cy - b * 0.3);
    context.stroke();
  }
  context.restore();
}

/** Turns of thread about the cord (2D): whipping, a seizing, the two turns of an assembly change, a hitch. */
function stillTurns(context: CanvasRenderingContext2D, m: Mark, look: Look): void {
  const hue = m.type === TYPE.handoff || m.type === TYPE.hitch ? m.hues[1] : m.hues[0];
  const rgb = inkOf(look, hue, m.cord, m.y0);
  const ground = look.colours[HUE.paper] ?? [1, 1, 1];
  const length = Math.hypot(m.x1 - m.x0, m.y1 - m.y0) || 1;
  const ux = (m.x1 - m.x0) / length;
  const uy = (m.y1 - m.y0) / length;
  const nx = uy;
  const ny = -ux;
  const centres =
    m.type === TYPE.handoff
      ? [length / 2 - 1.15, length / 2 + 1.15]
      : m.type === TYPE.hitch
        ? [length / 2 - 1.7, length / 2 + 1.7]
        : Array.from({ length: Math.max(1, Math.floor(length / (m.type === TYPE.seize ? 1.4 : 2))) }, (_, k) =>
            Math.min(length, (k + 0.5) * (m.type === TYPE.seize ? 1.4 : 2)),
          );
  const thick = m.type === TYPE.whip ? 1.5 : m.type === TYPE.seize ? 1 : m.type === TYPE.hitch ? 1 : 1.3;
  const slant = m.type === TYPE.hitch ? 0.35 : 0.25;
  for (const s of centres) {
    const a = movedPoint(look, m, m.x0 + ux * s - nx * m.half + ux * slant * m.half, m.y0 + uy * s - ny * m.half);
    const b = movedPoint(look, m, m.x0 + ux * s + nx * m.half - ux * slant * m.half, m.y0 + uy * s + ny * m.half);
    if (m.type === TYPE.hitch || m.type === TYPE.handoff) {
      context.strokeStyle = css(ground);
      context.lineWidth = thick + 1.2;
      context.lineCap = "butt";
      context.beginPath();
      context.moveTo(...a);
      context.lineTo(...b);
      context.stroke();
    }
    context.strokeStyle = css(rgb);
    context.lineWidth = thick;
    context.lineCap = "round";
    context.beginPath();
    context.moveTo(...a);
    context.lineTo(...b);
    context.stroke();
  }
}

/** The ring of the id asked for (2D): an open ring of 1.5 px with the ground about it. */
function stillRing(context: CanvasRenderingContext2D, m: Mark, look: Look): void {
  const cy = (m.y0 + m.y1) / 2;
  const [cx] = movedPoint(look, m, m.x0, cy);
  const r = m.extra[1];
  const ground = look.colours[HUE.paper] ?? [1, 1, 1];
  context.fillStyle = css(ground);
  context.beginPath();
  context.arc(cx, cy, r + 1.5, 0, Math.PI * 2);
  context.fill();
  context.lineWidth = 1.5;
  context.strokeStyle = css(inkOf(look, m.hues[0], m.cord, cy));
  context.beginPath();
  context.arc(cx, cy, r, 0, Math.PI * 2);
  context.stroke();
}

/** One mark on a 2D canvas. */
function stillMark(context: CanvasRenderingContext2D, m: Mark, look: Look): void {
  if (m.type === TYPE.line) stillLine(context, m, look);
  else if (m.type === TYPE.rope) stillRope(context, m, look);
  else if (m.type === TYPE.slub || m.type === TYPE.knot || m.type === TYPE.fan || m.type === TYPE.end)
    stillKnot(context, m, look);
  else if (m.type === TYPE.ring) stillRing(context, m, look);
  else if (m.type !== TYPE.pen) stillTurns(context, m, look);
}

/** The shadows of the still (2D): every mark that is not printed on the paper, offset by its depth and grown by half
 *  the blur, drawn opaque on a canvas of its own and laid on the paper at 10 % softened over the blur, so that shadows
 *  that overlap are one shadow. */
function stillShadows(geometry: CordsGeometry, look: Look, size: { w: number; h: number; dpr: number }) {
  const layer = document.createElement("canvas");
  layer.width = Math.max(1, Math.round(size.w * size.dpr));
  layer.height = Math.max(1, Math.round(size.h * size.dpr));
  const context = layer.getContext("2d");
  if (!context) return null;
  context.setTransform(size.dpr, 0, 0, size.dpr, 0, 0);
  context.strokeStyle = "#000";
  context.fillStyle = "#000";
  context.lineCap = "round";
  for (const m of geometry.marks) {
    if (m.flags & FLAG.flat || m.type === TYPE.pen) continue;
    const c = look.motion[m.cord];
    const shift = (x: number, y: number): [number, number] => {
      const depth = c ? depthAt(c, y) : 0.3;
      const [mx] = movedPoint(look, m, x, y);
      return [mx + SHADOW.offset[0] * depth, y + SHADOW.offset[1] * depth];
    };
    if (m.type === TYPE.line || m.type === TYPE.rope) {
      context.lineWidth = (m.type === TYPE.rope ? m.extra[3] : m.half * 2) + SHADOW.blur;
      context.beginPath();
      context.moveTo(...shift(m.x0, m.y0));
      context.lineTo(...shift(m.x1, m.y1));
      context.stroke();
    } else {
      const cy = (m.y0 + m.y1) / 2;
      const [x, y] = shift(m.x0, cy);
      context.beginPath();
      context.ellipse(
        x,
        y,
        m.half + SHADOW.blur / 2,
        Math.max(0.6, (m.y1 - m.y0) / 2) + SHADOW.blur / 2,
        0,
        0,
        Math.PI * 2,
      );
      context.fill();
    }
  }
  return layer;
}

/** The still cords on a 2D canvas: the marks at rest (the wave at t = 0), drawn once (in slices of about 6 ms a frame),
 *  over their shadows in the light theme; the cord nearest the pointer named, as on the moving cords. */
function createStill(
  canvas: HTMLCanvasElement,
  model: Cords,
  state: CordsState,
  labels: Labels,
  done: () => void = () => undefined,
): CordsView {
  const context = stillContext(canvas);
  let job = 0;
  let painted = 0;
  let size = { w: 1, h: 1 };
  let inks: CordInks | null = null;
  const pointer = pointerState();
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
    const geometry = state.geometry;
    const frame = frameMotion(model, state, pointer, 0, true);
    if (!inks || !layout || !geometry || !frame) return;
    const look: Look = { colours: palette(inks), dark: inks.dark, forced: inks.forced, motion: frame.cords };
    labels.place(layout, 1);
    const queue: Paint[] = [];
    if (!inks.dark && !inks.forced)
      queue.push((c) => {
        const shadows = stillShadows(geometry, look, { w: size.w, h: size.h, dpr });
        if (!shadows) return;
        c.save();
        c.setTransform(1, 0, 0, 1, 0, 0);
        c.globalAlpha = SHADOW.ink;
        // The edge softened over the shadow's 4 px of blur, as the shader's falloff.
        c.filter = `blur(${String((SHADOW.blur / 3) * dpr)}px)`;
        c.drawImage(shadows, 0, 0);
        c.restore();
      });
    for (const m of geometry.marks) queue.push((c) => stillMark(c, m, look));
    let i = 0;
    const slice = () => {
      job = 0;
      const until = performance.now() + 6;
      while (i < queue.length && performance.now() < until) {
        const end = Math.min(queue.length, i + 40);
        for (; i < end; i++) queue[i]?.(context);
      }
      if (i < queue.length) job = requestAnimationFrame(slice);
      else {
        painted++;
        done();
      }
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
      inks = cordInks(canvas, c);
      paint();
    },
    // The still answers the pointer as the moving cords do: it names the cord nearest the pointer (the page puts its
    // card), without drawing it again.
    setPointer: (point) => (state.layout && point ? nearestCord(state.layout, point) : -1),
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
