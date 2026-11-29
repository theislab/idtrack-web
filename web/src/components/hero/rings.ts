// The home's second picture: the releases as rings, an architectural piece in hairlines, sparse and exact. Each
// Ensembl release of the graph is one ring, the first innermost (`GET /organisms/{organism}/history`), its line the
// brighter the more gene ids are active there. Outside a ring, a tick for every `unit` gene ids whose first release it
// is (`created`); inside it, a tick for every `unit` retirements of a gene id on the way into it (`retired`), running
// the other way round; between it and the ring inside it, a spoke for every `unit` gene versions whose history edges
// fan out to two or more versions or in from two or more (`one_to_many` + `many_to_one`, exact), in the event hue,
// running from where its new ids' ticks start. Ticks and spokes of every ring stand at one angular pitch, the unit
// chosen so that the busiest run of any ring makes one turn: each run fills an arc of its own count, and equal counts
// are equal angles (a radial chart). A count that is not a whole number of units ends in a shorter tick as long as the
// rest is of a unit, so nothing is rounded; every tenth tick is longer, as on a ruler. On half a disc the pitch is
// halved and every run lies on the upper half, so no count is cut at the horizon. The first ring of each later
// assembly is drawn in the assembly-change hue. In the dark a ring glows softly, in a neutral light, by how much
// Ensembl changed in it (new versions, new ids and retirements over the ids active: its churn); in the light theme the
// rings are true ink alone (the new ids' ticks in the ink, the retirements' in the context's ink), with no glow on the
// paper. Each turns at a pace set by its churn: a calm release barely moves, a churned one turns (on half a disc,
// sways across the upper half). A sweep passes outward through the releases on a slow cycle: in the dark a neutral
// light, in the light its ticks a step darker. The releases at which the journey this visit
// follows takes the steps its words count carry a grain of the history hue on the ray straight up from the centre,
// joined by a hairline from its first step's ring to its last. Labels name the first ring and its assembly, each
// later assembly's first ring with its name, the busiest ring with its count of new ids and the last ring, each on a
// ray of its own, appearing as its ring grows in, on the picture's own clock.
//
// One fragment shader draws all of it over the disc's square (WebGL2): every line anti-aliased at device pixels, the
// glow without a blur pass, one draw call a frame. Without WebGL2, or where WebGL draws in software, the same picture
// is drawn once on a 2D canvas (in slices, so that no long task holds the page) and holds still.
import type { HistoryResponse } from "../../api/types";
import { groupedInteger } from "../../lib/numbers";
import {
  devicePixels,
  stillContext,
  hostPicture,
  programsDone,
  startProgram,
  uniformsOf,
  type HeroRoom,
  type Inks,
  type Picture,
  type Rgb,
} from "./canvas";

export interface RingsModel {
  releases: number[];
  /** The assembly each release is served on (its name). */
  assemblies: string[];
  active: number[];
  created: number[];
  retired: number[];
  fans: number[];
  /** New versions, id changes and retirements on the way into a release, over its active gene ids. */
  churn: number[];
  /** Gene ids per tick. */
  unit: number;
  /** The ticks of the busiest run of any ring (new ids, retirements or fans): they make one turn on a whole disc (the
   *  pitch of every ring's ticks and spokes is a turn over this) and half a turn on half a disc. */
  turn: number;
  /** Ring indices at which a later assembly begins. */
  changes: number[];
}

/** The rings of a graph's history; `bands` its assemblies by release (the first band is where the graph begins). */
export function ringsOf(
  history: HistoryResponse,
  bands: readonly { name: string; first: number; last: number }[],
): RingsModel {
  const releases = history.releases.map((r) => r.release);
  const at = new Map(releases.map((r, k) => [r, k]));
  const retired = releases.map(() => 0);
  const fans = releases.map(() => 0);
  const changed = releases.map(() => 0);
  for (const t of history.transitions) {
    const k = at.get(t.to_release);
    if (k === undefined) continue;
    retired[k] = (retired[k] ?? 0) + t.retired;
    fans[k] = (fans[k] ?? 0) + (t.one_to_many ?? 0) + (t.many_to_one ?? 0);
    changed[k] = (changed[k] ?? 0) + t.version_changes + t.id_changes + t.retired;
  }
  const active = history.releases.map((r) => r.genes_active);
  // The first release's ids are where the graph begins, not ids created there.
  const created = history.releases.map((r, k) => (k === 0 ? 0 : r.created));
  // The busiest run of any ring, of new ids, retirements or fans, sets the one pitch of all three.
  const busiest = Math.max(1, ...created, ...retired, ...fans.slice(1));
  // About 240 ticks on the busiest ring, at a round number of ids per tick.
  const raw = busiest / 240;
  const unit = [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000].find((u) => u >= raw) ?? Math.ceil(raw);
  return {
    releases,
    assemblies: releases.map((r) => bands.find((b) => r >= b.first && r <= b.last)?.name ?? ""),
    active,
    created,
    retired,
    fans,
    churn: releases.map((_, k) => (changed[k] ?? 0) / Math.max(1, active[k] ?? 1)),
    unit,
    turn: Math.max(1, Math.ceil(busiest / unit - 1e-4)),
    changes: bands
      .slice(1)
      .map((b) => at.get(b.first))
      .filter((k): k is number => k !== undefined),
  };
}

/** The number of ticks a count makes at `unit` ids a tick: whole ticks, and the length of a last shorter one (0–1). */
export function ticksOf(count: number, unit: number): { whole: number; rest: number } {
  const whole = Math.floor(count / unit);
  return { whole, rest: (count - whole * unit) / unit };
}

/** The angle between two ticks: a turn over the busiest run's ticks on a whole disc, half a turn on half a disc. */
export function pitchOf(model: Pick<RingsModel, "turn">, half: boolean): number {
  return ((half ? 1 : 2) * Math.PI) / model.turn;
}

/** The angle (radians) a count's ticks span at the rings' one pitch. */
export function arcOf(count: number, model: Pick<RingsModel, "unit" | "turn">, half = false): number {
  return pitchOf(model, half) * Math.ceil(count / model.unit - 1e-4);
}

/** Where ring `k`'s runs stand once it has turned to `turned` (its phase and its pace times the seconds, radians): the
 *  new ids' ticks and the fans' spokes run clockwise from `start`, the retirements' ticks the other way from `back`,
 *  tick `i` of a run at half a pitch plus `i` pitches from its start (screen angles: 0 to the right, clockwise). On a
 *  whole disc both start at the ring's turn. On half a disc each run lies within the upper half (from -π to 0), the
 *  new ids' and the fans' from its left end, the retirements' from its right end, each swaying across the room its arc
 *  leaves there as the ring turns. The shader draws the same. */
export function runsOf(
  model: Pick<RingsModel, "unit" | "turn" | "created" | "retired" | "fans">,
  k: number,
  half: boolean,
  turned: number,
): { start: number; back: number } {
  if (!half) return { start: turned, back: turned };
  const sway = 0.5 - 0.5 * Math.cos(turned);
  const forth = Math.max(
    arcOf(model.created[k] ?? 0, model, true),
    arcOf(k > 0 ? (model.fans[k] ?? 0) : 0, model, true),
  );
  const back = arcOf(model.retired[k] ?? 0, model, true);
  return { start: -Math.PI + Math.max(0, Math.PI - forth) * sway, back: -Math.max(0, Math.PI - back) * sway };
}

// ---------------------------------------------------------------------------------------------------------------------
// Where the disc stands: clear of every word of the hero, inside the picture's ends.

export interface RingsPlace {
  /** A whole disc (beside the words or under them); half a disc rising from a horizon at the foot, under them. */
  form: "disc" | "rise";
  cx: number;
  cy: number;
  inner: number;
  outer: number;
  /** Below this line (CSS px from the top) nothing is drawn; null: no horizon. */
  horizon: number | null;
}

/** The inner ring's radius, a share of the outer's. */
const INNER = 0.14;

/** The length of a tick (CSS px) for rings `spacing` apart. */
function tickOf(spacing: number): number {
  return Math.max(3.5, Math.min(9, 1.45 * spacing));
}

/** The outer radius of `n` rings whose ticks reach no further than `room` from the centre: the longest tick, every
 *  tenth, is 1.75 ticks, and a tick's length follows the rings' spacing, which follows the radius. */
function outerWithin(room: number, n: number): number {
  let outer = room - 16;
  for (let i = 0; i < 4; i++) outer = room - 1.75 * tickOf(((1 - INNER) * outer) / Math.max(1, n - 1));
  return Math.max(0, outer);
}
/** The band under a horizon for its labels. */
const HORIZON_BAND = 20;
/** The least outer radius of a disc worth drawing (CSS px). */
const LEAST_RADIUS = 44;
/** How far short of the window's right edge a picture may run where the window is wider than the content column. */
const WIDE_MARGIN = 48;

/** The ends of the picture: the content column's left edge, and its right one, or 48 px short of the window's right
 *  edge where the window is wider than the column and 96 px. */
export function pictureEnds(room: HeroRoom): { left: number; right: number } {
  const wide = room.width > room.right - room.left + 2 * WIDE_MARGIN;
  return { left: room.left, right: wide ? Math.max(room.right, room.width - WIDE_MARGIN) : room.right };
}

/** The place of `n` rings in the hero's room, clear of the words (with a margin) and above the caption, inside the
 *  picture's ends, their ticks included. Three compositions: a whole disc right of the words, centred between them and the
 *  picture's right end; a whole disc under the words, centred in the room between them and the caption; half a disc
 *  rising from a horizon above the caption, across the picture's width. A whole disc is drawn wherever its radius is
 *  at least 0.8 of the half disc's (beside the words; at least 90 px) or 0.9 of it (under them), the larger where
 *  both are; else the half disc. Null where none leaves a disc worth drawing. */
export function ringsPlace(room: HeroRoom, n: number): RingsPlace | null {
  const narrow = room.width < 720;
  const pad = narrow ? 12 : 32;
  const gap = narrow ? 24 : 56;
  const ends = pictureEnds(room);
  const bottom = Math.min(room.height, room.captionTop) - (narrow ? 12 : 24);
  const words = room.words;
  const whole = (left: number, right: number, top: number, foot: number): RingsPlace => ({
    form: "disc",
    cx: (left + right) / 2,
    cy: (top + foot) / 2,
    inner: 0,
    outer: outerWithin(Math.min(right - left, foot - top) / 2, n),
    horizon: null,
  });
  const beside = whole(words ? words.right + gap : ends.left, ends.right, pad, bottom);
  const under = whole(ends.left, ends.right, words ? words.bottom + gap / 2 : pad, bottom);
  const horizon = bottom - HORIZON_BAND;
  const rise: RingsPlace = {
    form: "rise",
    cx: (ends.left + ends.right) / 2,
    cy: horizon,
    inner: 0,
    outer: outerWithin(Math.min(horizon - (words ? words.bottom : 0) - gap / 2, (ends.right - ends.left) / 2), n),
    horizon,
  };
  const discs = [
    ...(beside.outer >= 0.8 * rise.outer && beside.outer >= 90 ? [beside] : []),
    ...(under.outer >= 0.9 * rise.outer ? [under] : []),
  ];
  const chosen = discs.reduce((a, b) => (b.outer > a.outer ? b : a), discs[0] ?? rise);
  if (chosen.outer < LEAST_RADIUS) return null;
  return { ...chosen, inner: chosen.outer * INNER };
}

/** The radius of ring `k` of `n`. */
export function radiusOf(place: Pick<RingsPlace, "inner" | "outer">, k: number, n: number): number {
  return place.inner + (n > 1 ? k / (n - 1) : 1) * (place.outer - place.inner);
}

export interface RingLabel {
  k: number;
  /** The ring's release, or empty where its label gives the assembly's name alone. */
  release: string;
  /** The assembly's name, or the busiest ring's count of new ids, or empty. */
  name: string;
  x: number;
  y: number;
  /** Where the text stands from its point: after it, or centred under it. */
  align: "after" | "under";
}

/** The rays labels stand on, by preference: the horizontal and rays stepped 28° from it (screen angles). */
const RAY = (28 * Math.PI) / 180;
const RAYS: readonly (readonly number[])[] = [
  [0, -RAY, RAY, -2 * RAY, 2 * RAY],
  [-RAY, 0, -2 * RAY, RAY, 2 * RAY],
];
/** A label's height (CSS px) and the least gap between two labels. */
const LABEL_HEIGHT = 16;
const LABEL_GAP = 6;

interface LabelBox {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

const clash = (a: LabelBox, b: LabelBox, gap: number) =>
  a.left < b.right + gap && b.left < a.right + gap && a.top < b.bottom + gap && b.top < a.bottom + gap;

interface Wanted {
  k: number;
  /** Its texts, by preference. */
  texts: { release: string; name: string }[];
  /** Never left out. */
  always: boolean;
}

/** The labels wanted, in the order they are placed, one a ring (`wide`: from 641 px, every one; else the first, the
 *  assembly in force and the last). */
function wantedLabels(model: RingsModel, wide: boolean): Wanted[] {
  const n = model.releases.length;
  const release = (k: number) => String(model.releases[k] ?? "");
  const named = (k: number, name: string) =>
    name
      ? [
          { release: release(k), name },
          { release: "", name },
        ]
      : [{ release: release(k), name: "" }];
  const inForce = model.changes.at(-1) ?? 0;
  let busiest = -1;
  for (let k = 1; k < n; k++) if ((model.created[k] ?? 0) > (model.created[busiest] ?? 0)) busiest = k;
  const count = { release: release(busiest), name: `· ${groupedInteger(model.created[busiest] ?? 0)} new` };
  const wanted: Wanted[] = [
    { k: 0, texts: named(0, model.assemblies[0] ?? ""), always: true },
    { k: inForce, texts: named(inForce, model.assemblies[inForce] ?? ""), always: true },
    { k: n - 1, texts: [...(busiest === n - 1 ? [count] : []), ...named(n - 1, "")], always: true },
  ];
  if (wide) {
    for (const k of [...model.changes].reverse())
      wanted.push({ k, texts: named(k, model.assemblies[k] ?? ""), always: false });
    if (busiest > 0 && !model.changes.includes(busiest)) wanted.push({ k: busiest, texts: [count], always: false });
  }
  // One label a ring: the first wanted of it.
  return wanted.filter((w, i) => wanted.findIndex((o) => o.k === w.k) === i);
}

/** The labels, each on its ring where the ring meets a ray from the centre (on a horizon, under one of the ring's two
 *  ends), on a scrap of its own: the first ring with its assembly's name; the first ring of the assembly in force (the
 *  last release's) with its name; the last ring; then each other later assembly's first ring with its name; then the
 *  busiest ring of new ids with their count. Consecutive labels stand on alternate rays, and a label moves to another
 *  ray, then gives up its release number and keeps its name, before it is left out where it would come within 6 px of
 *  another label (the first, the assembly in force and the last are never left out). Every label stays inside the
 *  picture's ends, clear of the words and above the caption. Below 641 px, the first, the assembly in force and the
 *  last only. `charWidth`: a character of the labels' type. */
export function ringLabels(model: RingsModel, place: RingsPlace, room: HeroRoom, charWidth = 7): RingLabel[] {
  const n = model.releases.length;
  if (n === 0 || place.outer <= 0) return [];
  const ends = pictureEnds(room);
  const wanted = wantedLabels(model, room.width >= 641);
  // Each label's turn on the rays: by its ring's order among the labels wanted.
  const order = new Map([...wanted].sort((a, b) => a.k - b.k).map((w, i) => [w.k, i % 2]));
  const anchors = (k: number): Pick<RingLabel, "x" | "y" | "align">[] => {
    const r = radiusOf(place, k, n);
    if (place.horizon !== null) {
      const y = place.horizon + HORIZON_BAND / 2;
      const sides = order.get(k) ? [-1, 1] : [1, -1];
      return sides.map((side) => ({ x: place.cx + side * r, y, align: "under" }));
    }
    return (RAYS[order.get(k) ?? 0] ?? []).map((a) => ({
      x: place.cx + r * Math.cos(a),
      y: place.cy + r * Math.sin(a),
      align: "after",
    }));
  };
  const widthOf = (text: { release: string; name: string }) =>
    (text.release.length + text.name.length + (text.release && text.name ? 1 : 0)) * charWidth + 8;
  // Under a horizon a label stands centred under its ring's end, moved inward where it would pass the picture's end.
  const fit = (a: Pick<RingLabel, "x" | "y" | "align">, w: number) =>
    a.align === "under" ? { ...a, x: Math.max(ends.left + w / 2, Math.min(ends.right - w / 2, a.x)) } : a;
  const boxOf = (a: Pick<RingLabel, "x" | "y" | "align">, w: number): LabelBox => {
    const left = a.align === "under" ? a.x - w / 2 : a.x + 3;
    return { left, top: a.y - LABEL_HEIGHT / 2, right: left + w, bottom: a.y + LABEL_HEIGHT / 2 };
  };
  const words = room.words;
  const inside = (b: LabelBox) =>
    b.left >= ends.left &&
    b.right <= ends.right &&
    b.top >= 0 &&
    b.bottom <= room.captionTop - 4 &&
    !(words && clash(b, words, 4));
  const placed: { label: RingLabel; box: LabelBox }[] = [];
  const free = (b: LabelBox) => placed.every((p) => !clash(b, p.box, LABEL_GAP));
  for (const w of wanted) {
    const tries = w.texts.flatMap((text) =>
      anchors(w.k).map((at) => {
        const a = fit(at, widthOf(text));
        return { text, a, box: boxOf(a, widthOf(text)) };
      }),
    );
    const found =
      tries.find((t) => inside(t.box) && free(t.box)) ?? (w.always ? tries.find((t) => inside(t.box)) : undefined);
    if (found) placed.push({ label: { k: w.k, ...found.text, ...found.a }, box: found.box });
  }
  return placed.map((p) => p.label).sort((a, b) => a.k - b.k);
}

/** The ring under a point (CSS px), or -1. */
export function ringAt(place: RingsPlace, n: number, p: { x: number; y: number }): number {
  if (place.horizon !== null && p.y > place.horizon) return -1;
  const d = Math.hypot(p.x - place.cx, p.y - place.cy);
  const spacing = n > 1 ? (place.outer - place.inner) / (n - 1) : 1;
  const f = (d - place.inner) / Math.max(1e-6, spacing);
  if (f < -0.6 || f > n - 0.4) return -1;
  return Math.max(0, Math.min(n - 1, Math.round(f)));
}

// ---------------------------------------------------------------------------------------------------------------------
// The renderer.

/** Seconds the rings take to grow from the first release to the last, once. */
const GROW_SECONDS = 2.8;
/** The ease of the growth. */
const GROW_EASE = 0.85;
/** The sweep of light: every `SWEEP_PERIOD` seconds it crosses every ring in `SWEEP_SECONDS`, from the first. */
const SWEEP_PERIOD = 24;
const SWEEP_SECONDS = 9;
const SWEEP_FIRST = GROW_SECONDS + 3;
/** The pace of a ring (radians a second): the calmest, and how much more the most churned turns. */
const PACE_CALM = 0.002;
const PACE_CHURN = 0.03;
/** The golden angle: each ring's ticks start a little further round than the ring inside it. */
const GOLDEN = Math.PI * (3 - Math.sqrt(5));

/** The rings grown in at `seconds` (a fraction of rings: ring `k` is drawn once this passes it, fading in over three). */
function growAt(seconds: number, n: number): number {
  return -3 + (n + 7) * Math.min(1, seconds / GROW_SECONDS) ** GROW_EASE;
}

/** How far ring `k` has grown in (0 not yet, 1 drawn) at `grow`, as the shader draws it (its label with it). */
function grownOf(grow: number, k: number): number {
  return Math.max(0, Math.min(1, (grow - k) / 3));
}

function paceOf(model: RingsModel): { pace: number[]; churn: number[] } {
  const most = Math.max(1e-6, ...model.churn);
  const churn = model.churn.map((c) => Math.sqrt(c / most));
  return { pace: churn.map((c) => PACE_CALM + PACE_CHURN * c), churn };
}

/** Where the sweep of light is at `seconds` (in rings), or far away between sweeps. */
function sweepAt(seconds: number, n: number): number {
  const t = seconds - SWEEP_FIRST;
  if (t < 0) return -1000;
  const into = t % SWEEP_PERIOD;
  if (into > SWEEP_SECONDS) return -1000;
  const x = into / SWEEP_SECONDS;
  const eased = x < 0.5 ? 2 * x * x : 1 - (-2 * x + 2) ** 2 / 2;
  return -6 + eased * (n + 12);
}

const VERTEX = `#version 300 es
precision highp float;
uniform vec4 u_rect; // the square drawn, device px: left, top, right, bottom
uniform vec2 u_res;
void main() {
  vec2 corner = vec2(gl_VertexID == 1 || gl_VertexID == 3 ? 1.0 : 0.0, gl_VertexID >= 2 ? 1.0 : 0.0);
  vec2 p = mix(u_rect.xy, u_rect.zw, corner);
  vec2 clip = p / u_res * 2.0 - 1.0;
  gl_Position = vec4(clip.x, -clip.y, 0.0, 1.0);
}`;

const FRAGMENT = `#version 300 es
precision highp float;
uniform vec2 u_res;
uniform vec2 u_centre;    // device px from the top left
uniform float u_inner;
uniform float u_spacing;  // between two rings, device px
uniform int u_n;
uniform float u_dpr;
uniform float u_time;     // seconds the rings have turned
uniform float u_grow;     // rings drawn up to this one (fading in)
uniform float u_sweep;    // the ring the light passes, or far away
uniform float u_focus;    // the ring under the pointer, or -1
uniform vec2 u_pointer;   // device px, or far away
uniform float u_horizon;  // device px from the top; nothing below it
uniform float u_tick;     // a tick's length, device px
uniform float u_pitch;    // the angle between two ticks
uniform float u_half;     // 1 on half a disc: every run on the upper half
uniform vec2 u_thread;    // the radii of the journey's first and last step rings (device px), or negative
uniform float u_dark;
uniform vec3 u_ink;
uniform vec3 u_context;   // the context's ink (the light theme's retirements)
uniform vec3 u_light;     // the neutral light of the glow and the sweep
uniform vec3 u_history;
uniform vec3 u_event;
uniform vec3 u_handoff;
uniform highp sampler2D u_data; // per ring: (weight, created ticks, retired ticks, fans), (churn, phase, pace, flags)
out vec4 colour;

const float TAU = 6.28318530718;
const float PI = 3.14159265359;

vec4 acc;
void over(vec3 rgb, float a) {
  a = clamp(a, 0.0, 1.0);
  acc.rgb += rgb * a * (1.0 - acc.a);
  acc.a += a * (1.0 - acc.a);
}

// The coverage of a run of \`count\` ticks at the one pitch from angle 0 onward, tick i at (i + 0.5) pitches (\`angle\`
// the pixel's angle from the run's start, 0 to TAU), the last tick as long as the rest of the count; \`along\` is how
// far the pixel is from the ring toward the ticks' side (device px), \`d\` its radius, \`ruler\` how much longer every
// tenth tick is.
float ticks(float count, float along, float angle, float d, float len, float ruler) {
  if (count <= 0.0 || along < -0.5) return 0.0;
  float m = ceil(count - 1e-4);
  float a = mod(angle - 0.5 * u_pitch, TAU);
  float i = floor(a / u_pitch + 0.5);
  float turn = TAU / u_pitch;
  if (i > turn - 0.5) i -= turn;
  if (i < 0.0 || i > m - 0.5) return 0.0;
  float arc = abs(a - i * u_pitch) * d;
  arc = min(arc, abs(a - TAU - i * u_pitch) * d);
  float rest = count - floor(count - 1e-4);
  float l = len * (mod(i, 10.0) < 0.5 ? ruler : 1.0) * (i > m - 1.5 ? rest : 1.0);
  float radial = clamp(along + 0.5, 0.0, 1.0) * clamp(l - along + 0.5, 0.0, 1.0);
  return radial * clamp(1.05 - arc, 0.0, 1.0);
}

void main() {
  vec2 p = vec2(gl_FragCoord.x, u_res.y - gl_FragCoord.y);
  vec2 q = p - u_centre;
  float d = length(q);
  float theta = atan(q.y, q.x);
  acc = vec4(0.0);
  float f = (d - u_inner) / u_spacing;
  int k0 = int(floor(f + 0.5));
  float shown = clamp(u_horizon - p.y + 0.5, 0.0, 1.0);
  float spot = exp(-dot(p - u_pointer, p - u_pointer) / pow(150.0 * u_dpr, 2.0));
  for (int j = -4; j <= 4; j++) {
    int k = k0 + j;
    if (k < 0 || k >= u_n) continue;
    float fk = float(k);
    float grown = clamp((u_grow - fk) / 3.0, 0.0, 1.0);
    if (grown <= 0.0) continue;
    vec4 a = texelFetch(u_data, ivec2(k, 0), 0);
    vec4 b = texelFetch(u_data, ivec2(k, 1), 0);
    float r = u_inner + fk * u_spacing;
    float dr = d - r;
    float change = mod(b.w, 2.0);
    float journey = step(1.5, b.w);
    float swept = exp(-pow((fk - u_sweep) / 2.6, 2.0));
    float focused = abs(fk - u_focus) < 0.5 ? 1.0 : 0.0;
    float lift = 1.0 + (u_dark > 0.5 ? 1.3 : 0.7) * swept + 0.5 * spot;
    // Where the ring's runs stand (runsOf): on a whole disc from its turn; on half a disc each within the upper half,
    // swaying across the room its arc leaves there.
    float turned = b.y + b.z * u_time;
    float start = turned;
    float back = turned;
    if (u_half > 0.5) {
      float sway = 0.5 - 0.5 * cos(turned);
      start = -PI + max(0.0, PI - u_pitch * max(ceil(a.y - 1e-4), ceil(a.w - 1e-4))) * sway;
      back = -max(0.0, PI - u_pitch * ceil(a.z - 1e-4)) * sway;
    }
    float angle = mod(theta - start, TAU);
    // Front to back (each mark goes under those before it): the journey's grain (on the ray straight up, 4 px), ticks
    // and spokes, the ring, its glow.
    if (journey > 0.5) {
      float g = clamp(2.0 * u_dpr + 0.5 - length(p - (u_centre + vec2(0.0, -r))), 0.0, 1.0);
      over(u_history, 0.95 * g * grown);
    }
    // Ticks: the ids new at this release outward, the retirements on the way into it inward, the other way round.
    float created = ticks(a.y, dr, angle, d, u_tick, 1.75);
    float retired = ticks(a.z, -dr, mod(back - theta, TAU), d, u_tick * 0.85, 1.75);
    float tickLift = 1.0 + (u_dark > 0.5 ? 0.9 : 0.5) * swept + 0.9 * focused + 0.4 * spot;
    // In the dark the new ids in the history hue and the retirements in the ink; in the light true ink: the new ids in
    // the ink, the retirements in the context's ink (the sweep draws them a step darker, never a glow).
    if (u_dark > 0.5) {
      over(u_history, 0.62 * tickLift * created * grown);
      over(u_ink, 0.3 * tickLift * retired * grown);
    } else {
      over(u_ink, 0.72 * tickLift * created * grown);
      over(u_context, 0.8 * tickLift * retired * grown);
    }
    // Spokes between this ring and the one inside it, at the ticks' pitch and unit from where its new ids' ticks
    // start: the fans of Ensembl's mapping on the way into this release.
    if (k > 0) {
      float spoke = ticks(a.w, -dr, angle, d, u_spacing, 1.0);
      over(u_event, (u_dark > 0.5 ? 0.66 : 0.6) * tickLift * spoke * grown);
    }
    // The ring: a hairline at device pixels, a little heavier with more gene ids; an assembly's first ring a pair of
    // hairlines in the assembly-change hue.
    float w = mix(0.8, 1.1, a.x) + 0.5 * focused;
    float ringLine = change > 0.5
      ? max(clamp(0.5 * w + 0.5 - abs(dr - 1.25 * u_dpr), 0.0, 1.0), clamp(0.5 * w + 0.5 - abs(dr + 1.25 * u_dpr), 0.0, 1.0))
      : clamp(0.5 * w + 0.5 - abs(dr), 0.0, 1.0);
    float ringA = change > 0.5 ? (u_dark > 0.5 ? 0.55 : 0.5) : (u_dark > 0.5 ? 0.1 + 0.3 * a.x : 0.08 + 0.27 * a.x);
    ringA = mix(ringA, 0.9, focused);
    // The light passing lightens a ring toward the neutral light.
    vec3 ringHue = change > 0.5 ? u_handoff : mix(u_ink, u_light, 0.45 * swept);
    over(ringHue, ringA * lift * ringLine * grown);
    // The glow of a churned ring, in the neutral light: soft and only where Ensembl changed much.
    float halo = exp(-pow(dr / (1.6 * u_spacing + 2.0 * u_dpr), 2.0));
    // No glow on the paper: in the light theme the rings are ink alone.
    if (u_dark > 0.5) {
      over(u_light, 0.2 * b.x * b.x * b.x * b.x * halo * grown);
      // The light passing through the releases, and the ring under the pointer, each a soft light of its own.
      over(u_light, 0.07 * swept * halo * grown);
      over(u_ink, 0.09 * focused * halo * grown);
    }
  }
  // The journey's thread: a hairline on the ray straight up from its first step's ring to its last, as far as grown.
  if (u_thread.x >= 0.0) {
    float reach = min(u_thread.y, u_inner + max(0.0, u_grow - 1.0) * u_spacing);
    float up = -q.y;
    float line = clamp(0.5 * u_dpr + 0.5 - abs(q.x), 0.0, 1.0) * clamp(up - u_thread.x + 0.5, 0.0, 1.0) *
      clamp(reach - up + 0.5, 0.0, 1.0);
    over(u_history, 0.7 * line);
  }
  // The air of the disc: a faint light about its centre, under everything.
  float rim = u_inner + u_spacing * float(u_n - 1);
  float air = exp(-pow(d / (u_inner + 0.9 * u_spacing * float(u_n)), 2.0) * 1.6) * smoothstep(rim + 3.0 * u_spacing, rim - 6.0 * u_spacing, d) * clamp((u_grow - f) / 6.0, 0.0, 1.0);
  if (u_dark > 0.5) over(u_light, 0.06 * air * clamp(u_grow / float(u_n), 0.0, 1.0));
  colour = acc * shown;
}`;

/** What the rings are placed by: the disc's place and the labels on it. */
export interface RingsLayout {
  place: RingsPlace;
  labels: RingLabel[];
}

export type RingsView = Picture<RingsLayout>;

/** The radii (CSS px) of the rings of the journey's first and last step, or null where it steps at fewer than two. */
function threadOf(model: RingsModel, journey: ReadonlySet<number>, place: RingsPlace): [number, number] | null {
  const n = model.releases.length;
  const ks = model.releases.flatMap((r, k) => (journey.has(r) ? [k] : []));
  const first = ks[0];
  const last = ks.at(-1);
  return first !== undefined && last !== undefined && last > first
    ? [radiusOf(place, first, n), radiusOf(place, last, n)]
    : null;
}

/** Each ring's values as two rows of texels: (weight, created ticks, retired ticks, fan spokes) and (churn, phase,
 *  pace, flags: 1 an assembly's first ring, 2 a release of the journey this visit follows). */
function texelsOf(model: RingsModel, journey: ReadonlySet<number>, still: boolean): Float32Array {
  const n = model.releases.length;
  const { pace, churn } = paceOf(model);
  const top = Math.max(1, ...model.active);
  const data = new Float32Array(n * 8);
  for (let k = 0; k < n; k++) {
    const flags = (model.changes.includes(k) ? 1 : 0) + (journey.has(model.releases[k] ?? -1) ? 2 : 0);
    data.set(
      [
        (model.active[k] ?? 0) / top,
        (model.created[k] ?? 0) / model.unit,
        (model.retired[k] ?? 0) / model.unit,
        k > 0 ? (model.fans[k] ?? 0) / model.unit : 0,
      ],
      k * 4,
    );
    data.set([churn[k] ?? 0, k * GOLDEN, still ? 0 : (pace[k] ?? 0), flags], (n + k) * 4);
  }
  return data;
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

/** The rings' ink (the theme's; a cool silver in the dark) and their neutral light (ink in the light theme, silver in
 *  the dark): the glow of churn and the sweep, which are no data hue. */
const inkOf = (inks: Inks): Rgb => (inks.dark ? [0.84, 0.88, 0.95] : inks.ink);
const lightOf = (inks: Inks): Rgb => (inks.dark ? [0.86, 0.9, 0.98] : inks.ink);

/** The labels of the rings, on the picture's own clock: each appears as its ring grows in. */
function createLabels(layer: HTMLElement) {
  const box = document.createElement("div");
  box.className = "hero2__ring-labels";
  layer.append(box);
  let spans: { k: number; span: HTMLSpanElement }[] = [];
  return {
    set(labels: readonly RingLabel[]) {
      box.replaceChildren();
      spans = labels.map((l) => {
        const span = document.createElement("span");
        span.className = `hero2__ring-label hero2__ring-label--${l.align}`;
        span.style.left = `${l.x.toFixed(1)}px`;
        span.style.top = `${l.y.toFixed(1)}px`;
        if (l.release) {
          const release = document.createElement("span");
          release.className = "mono";
          release.textContent = l.release;
          span.append(release);
        }
        if (l.name) {
          const name = document.createElement("span");
          name.className = "hero2__ring-name";
          name.textContent = l.name;
          span.append(name);
        }
        box.append(span);
        return { k: l.k, span };
      });
    },
    show(grow: number) {
      for (const { k, span } of spans) span.style.opacity = grownOf(grow, k).toFixed(3);
    },
    remove() {
      box.remove();
    },
  };
}

/** The renderer. `layer` holds the labels; `journey` the releases of the journey this visit follows; `stepped` the
 *  development switch (the moving path in software too, drawing only the moments asked for). */
export function createRings(
  canvas: HTMLCanvasElement,
  layer: HTMLElement,
  model: RingsModel,
  options: {
    reduced: boolean;
    journey: readonly number[];
    stepped: boolean;
    changed?: () => void;
    /** Called once, when the rings' first pixels are on the canvas. */
    painted?: () => void;
  },
): RingsView {
  const journey = new Set(options.journey);
  const labels = createLabels(layer);
  const host = hostPicture<RingsLayout>(
    canvas,
    {
      attributes: {
        alpha: true,
        antialias: false,
        premultipliedAlpha: true,
        powerPreference: "low-power",
        preserveDrawingBuffer: options.stepped,
      },
      start(gl) {
        const program = startProgram(gl, VERTEX, FRAGMENT);
        return {
          done: () => programsDone(gl, [program]),
          build: () =>
            createWebgl(gl, program, model, {
              journey,
              labels,
              reduced: options.reduced,
              stepped: options.stepped,
              painted: options.painted,
            }),
        };
      },
    },
    (target) => createStill(target, model, journey, labels, options.painted),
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
    destroy() {
      host.destroy();
      labels.remove();
    },
  };
}

type Labels = ReturnType<typeof createLabels>;

/** The rings' still alone, on a 2D canvas of `size` (CSS px), without labels (the picture menu's thumbnail); `done` is
 *  called when it is whole. Returns what stops it. */
export function ringsStill(
  canvas: HTMLCanvasElement,
  model: RingsModel,
  place: RingsPlace,
  inks: Inks,
  size: { width: number; height: number },
  done: () => void,
): () => void {
  const none: Labels = { set: () => undefined, show: () => undefined, remove: () => undefined };
  const still = createStill(canvas, model, new Set(), none, undefined, done);
  still.setColours(inks);
  still.resize(size.width, size.height, { place, labels: [] });
  return () => {
    still.destroy();
  };
}

function createWebgl(
  gl: WebGL2RenderingContext,
  program: WebGLProgram,
  model: RingsModel,
  {
    journey,
    labels,
    reduced,
    stepped,
    painted,
  }: {
    journey: ReadonlySet<number>;
    labels: Labels;
    reduced: boolean;
    stepped: boolean;
    painted?: (() => void) | undefined;
  },
): RingsView {
  const n = model.releases.length;
  let dpr = 1;
  let width = 1;
  let height = 1;
  let place: RingsPlace = { form: "disc", cx: 0, cy: 0, inner: 10, outer: 100, horizon: null };
  let inks = LIGHT_INKS;
  let focus = -1;
  let pointer: { x: number; y: number } | null = null;
  let running = false;
  let raf = 0;
  let start = -1;
  let last = 0;
  let drawnAt = 0;
  let ended = false;
  const times = { frames: 0, frameMs: 0, drawMs: 0 };
  /** The moment shown when time is stepped by hand (the development switch), else null: the clock's. */
  let forced: number | null = stepped ? 0 : null;
  let area = 0;
  const vao = gl.createVertexArray();
  const texture = gl.createTexture();
  const u = uniformsOf(gl, program);
  const upload = () => {
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, n, 2, 0, gl.RGBA, gl.FLOAT, texelsOf(model, journey, reduced));
  };
  upload();

  function draw(now: number) {
    if (ended) return;
    const t0 = performance.now();
    if (start < 0) start = now;
    const seconds = forced ?? (now - start) / 1000;
    const calm = reduced && forced === null;
    const grow = calm ? n + 4 : growAt(seconds, n);
    const spacing = n > 1 ? (place.outer - place.inner) / (n - 1) : place.outer;
    const reach = place.outer + 2 * tickOf(spacing) + 3 * spacing + 4;
    gl.viewport(0, 0, width, height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.useProgram(program);
    gl.uniform2f(u("u_res"), width, height);
    const bottom = place.horizon === null ? place.cy + reach : Math.min(place.cy + reach, place.horizon + 1);
    const rect = [
      Math.max(0, place.cx - reach) * dpr,
      Math.max(0, place.cy - reach) * dpr,
      Math.min(width / dpr, place.cx + reach) * dpr,
      Math.min(height / dpr, bottom) * dpr,
    ] as const;
    gl.uniform4f(u("u_rect"), ...rect);
    area = Math.round(Math.max(0, rect[2] - rect[0]) * Math.max(0, rect[3] - rect[1]));
    gl.uniform2f(u("u_centre"), place.cx * dpr, place.cy * dpr);
    gl.uniform1f(u("u_inner"), place.inner * dpr);
    gl.uniform1f(u("u_spacing"), spacing * dpr);
    gl.uniform1i(u("u_n"), n);
    gl.uniform1f(u("u_dpr"), dpr);
    gl.uniform1f(u("u_time"), calm ? 0 : seconds);
    gl.uniform1f(u("u_grow"), grow);
    gl.uniform1f(u("u_sweep"), calm ? -1000 : sweepAt(seconds, n));
    gl.uniform1f(u("u_focus"), focus);
    gl.uniform2f(u("u_pointer"), pointer ? pointer.x * dpr : -1e5, pointer ? pointer.y * dpr : -1e5);
    gl.uniform1f(u("u_horizon"), place.horizon === null ? 1e9 : place.horizon * dpr);
    gl.uniform1f(u("u_tick"), tickOf(spacing) * dpr);
    const half = place.horizon !== null;
    gl.uniform1f(u("u_pitch"), pitchOf(model, half));
    gl.uniform1f(u("u_half"), half ? 1 : 0);
    const thread = threadOf(model, journey, place);
    gl.uniform2f(u("u_thread"), thread ? thread[0] * dpr : -1, thread ? thread[1] * dpr : -1);
    gl.uniform1f(u("u_dark"), inks.dark ? 1 : 0);
    gl.uniform3f(u("u_ink"), ...inkOf(inks));
    gl.uniform3f(u("u_context"), ...inks.context);
    gl.uniform3f(u("u_light"), ...lightOf(inks));
    gl.uniform3f(u("u_history"), ...inks.history);
    gl.uniform3f(u("u_event"), ...inks.event);
    gl.uniform3f(u("u_handoff"), ...inks.handoff);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.uniform1i(u("u_data"), 0);
    gl.bindVertexArray(vao);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.bindVertexArray(null);
    labels.show(grow);
    times.drawMs += performance.now() - t0;
    if (last) times.frameMs += now - last;
    last = now;
    drawnAt = now;
    if (!times.frames) painted?.();
    times.frames++;
  }
  // The rings move slowly: a frame every 32 ms is smooth for them and halves the work of a display at 60 Hz; a frame
  // asked for (a resize, a theme, the pointer) is drawn at the next one.
  let asked = false;
  const loop = (now: number) => {
    raf = 0;
    if (asked || now - drawnAt >= 31) draw(now);
    asked = false;
    if (running && !reduced && forced === null) raf = requestAnimationFrame(loop);
  };
  const request = () => {
    if (ended) return;
    if (forced !== null) {
      draw(performance.now());
      return;
    }
    asked = true;
    if (!raf) raf = requestAnimationFrame(loop);
  };

  return {
    mode: "webgl2",
    element: gl.canvas as HTMLCanvasElement,
    moving: !reduced,
    resize(w, h, laid) {
      const size = devicePixels(w, h);
      dpr = size.dpr;
      width = size.width;
      height = size.height;
      const canvas = gl.canvas as HTMLCanvasElement;
      canvas.width = width;
      canvas.height = height;
      place = laid.place;
      labels.set(laid.labels);
      labels.show(reduced ? n + 4 : forced === null && start < 0 ? -3 : growAt(forced ?? 0, n));
      request();
    },
    setColours(c) {
      inks = c;
      request();
    },
    setPointer(p) {
      const k = p ? ringAt(place, n, p) : -1;
      if (reduced) return k;
      pointer = p;
      if (k !== focus || p) {
        focus = k;
        request();
      }
      return k;
    },
    setRunning(on) {
      running = on;
      if (on) request();
      else if (raf) {
        cancelAnimationFrame(raf);
        raf = 0;
        last = 0;
      }
    },
    stats: () => ({
      frames: times.frames,
      meanFrameMs: times.frames > 1 ? times.frameMs / (times.frames - 1) : 0,
      meanDrawMs: times.frames ? times.drawMs / times.frames : 0,
    }),
    work: () => ({
      drawCalls: 1,
      vertices: 4,
      fragments: area,
      texture: { width: n, height: 2, bytes: n * 2 * 16 },
      place: { ...place },
    }),
    drawAt(seconds) {
      forced = seconds;
      draw(performance.now());
    },
    destroy() {
      ended = true;
      running = false;
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
    },
  };
}

/** The same rings drawn once on a 2D canvas, in slices of a few milliseconds one a frame (they hold still; the
 *  pointer only names its ring). */
function createStill(
  canvas: HTMLCanvasElement,
  model: RingsModel,
  journey: ReadonlySet<number>,
  labels: Labels,
  told?: () => void,
  finished?: () => void,
): RingsView {
  const n = model.releases.length;
  const { churn } = paceOf(model);
  let size = { w: 1, h: 1 };
  let place: RingsPlace = { form: "disc", cx: 0, cy: 0, inner: 10, outer: 100, horizon: null };
  let inks = LIGHT_INKS;
  let job = 0;
  let painted = 0;
  // Whether its first pixels have been told (`told`).
  let first = false;
  const context = stillContext(canvas);
  const paint = () => {
    if (!context) return;
    if (job) cancelAnimationFrame(job);
    const { dpr, width, height } = devicePixels(size.w, size.h);
    canvas.width = width;
    canvas.height = height;
    context.setTransform(dpr, 0, 0, dpr, 0, 0);
    context.clearRect(0, 0, size.w, size.h);
    const css = (rgb: Rgb, a: number) =>
      `rgb(${rgb.map((v) => Math.round(v * 255)).join(" ")} / ${Math.max(0, Math.min(1, a)).toFixed(3)})`;
    const top = Math.max(1, ...model.active);
    const spacing = n > 1 ? (place.outer - place.inner) / (n - 1) : place.outer;
    const tick = tickOf(spacing);
    const hair = 1 / dpr;
    const half = place.horizon !== null;
    const pitch = pitchOf(model, half);
    const ink = inkOf(inks);
    const spoke = (r0: number, r1: number, a: number) => {
      context.moveTo(place.cx + r0 * Math.cos(a), place.cy + r0 * Math.sin(a));
      context.lineTo(place.cx + r1 * Math.cos(a), place.cy + r1 * Math.sin(a));
    };
    // A run of ticks from `from`, `way` round, at the one pitch (tick i at half a pitch plus i), each `length` long
    // from `r` (outward, or inward where negative), every tenth `ruler` times as long, the last as long as the rest of
    // the count.
    const tickRun = (count: number, r: number, length: number, from: number, way: number, ruler: number) => {
      const { whole, rest } = ticksOf(count, model.unit);
      const m = whole + (rest > 0 ? 1 : 0);
      context.beginPath();
      for (let i = 0; i < m; i++) {
        const l = length * (i % 10 === 0 ? ruler : 1) * (i === m - 1 && rest > 0 ? rest : 1);
        spoke(r, r + l, from + way * (i + 0.5) * pitch);
      }
      context.stroke();
    };
    const ring = (k: number) => {
      const r = radiusOf(place, k, n);
      const weight = (model.active[k] ?? 0) / top;
      const change = model.changes.includes(k);
      const c = churn[k] ?? 0;
      // The glow, then the ring, then its ticks and spokes.
      if (inks.dark && c * c > 0.02) {
        context.strokeStyle = css(lightOf(inks), 0.08 * c * c);
        context.lineWidth = 2.5 * spacing;
        context.beginPath();
        context.arc(place.cx, place.cy, r, 0, Math.PI * 2);
        context.stroke();
      }
      context.lineWidth = change ? 1.35 * hair : hair;
      context.strokeStyle = change
        ? css(inks.handoff, 0.85)
        : css(ink, inks.dark ? 0.15 + 0.4 * weight : 0.12 + 0.36 * weight);
      context.beginPath();
      context.arc(place.cx, place.cy, r, 0, Math.PI * 2);
      context.stroke();
      context.lineWidth = hair;
      const { start, back } = runsOf(model, k, half, k * GOLDEN);
      context.strokeStyle = inks.dark ? css(inks.history, 0.72) : css(ink, 0.78);
      tickRun(model.created[k] ?? 0, r, tick, start, 1, 1.75);
      context.strokeStyle = inks.dark ? css(ink, 0.44) : css(inks.context, 0.85);
      tickRun(model.retired[k] ?? 0, r, -tick * 0.85, back, -1, 1.75);
      if (k > 0 && (model.fans[k] ?? 0) > 0) {
        context.strokeStyle = css(inks.event, 0.8);
        tickRun(model.fans[k] ?? 0, r, -spacing, start, 1, 1);
      }
      if (journey.has(model.releases[k] ?? -1)) {
        context.fillStyle = css(inks.history, 0.95);
        context.beginPath();
        context.arc(place.cx, place.cy - r, 2, 0, Math.PI * 2);
        context.fill();
      }
    };
    // The journey's thread, under the rings.
    const thread = threadOf(model, journey, place);
    const drawThread = () => {
      if (!thread) return;
      context.strokeStyle = css(inks.history, 0.7);
      context.lineWidth = 1;
      context.beginPath();
      context.moveTo(place.cx, place.cy - thread[0]);
      context.lineTo(place.cx, place.cy - thread[1]);
      context.stroke();
    };
    let k = 0;
    const step = () => {
      job = 0;
      const began = performance.now();
      context.save();
      if (place.horizon !== null) {
        context.beginPath();
        context.rect(0, 0, size.w, place.horizon);
        context.clip();
      }
      if (k === 0) drawThread();
      while (k < n && performance.now() - began < 6) ring(k++);
      context.restore();
      if (!first && k > 0) {
        first = true;
        told?.();
      }
      if (k < n) job = requestAnimationFrame(step);
      else {
        painted++;
        finished?.();
      }
    };
    job = requestAnimationFrame(step);
  };
  return {
    mode: "canvas2d",
    element: canvas,
    moving: false,
    resize(w, h, laid) {
      size = { w, h };
      place = laid.place;
      labels.set(laid.labels);
      labels.show(n + 4);
      paint();
    },
    setColours(c) {
      inks = c;
      paint();
    },
    setPointer: (p) => (p ? ringAt(place, n, p) : -1),
    setRunning: () => undefined,
    stats: () => ({ frames: painted, meanFrameMs: 0, meanDrawMs: 0 }),
    work: () => null,
    drawAt: () => undefined,
    destroy() {
      if (job) cancelAnimationFrame(job);
    },
  };
}
