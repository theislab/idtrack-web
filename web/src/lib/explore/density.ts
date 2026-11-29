// The density of a drawing of hairlines, added up in floats on the CPU and written once as pixels: the 2D still of the
// lineage field (components/explore/field.ts) draws through it what the WebGL field draws into its texture of half floats,
// and maps it as the shader does (1 − e^−density, the same two-stop ramp and bloom), so that a page without a GPU sees
// the same engraving, its dense core made of lines, never burnt to white. Pure, so that each rule is tested as it is.

/** Premultiplied colour and density per pixel, added up (`r`, `g`, `b` the colour times the density, `a` the density),
 *  over a box of the canvas: `left`, `top` its corner in device px, `width` × `height` its size. */
export interface Density {
  left: number;
  top: number;
  width: number;
  height: number;
  r: Float32Array;
  g: Float32Array;
  b: Float32Array;
  a: Float32Array;
}

export type Rgb = readonly [number, number, number];

/** An empty density over a box of device px. */
export function density(left: number, top: number, width: number, height: number): Density {
  const w = Math.max(1, Math.ceil(width));
  const h = Math.max(1, Math.ceil(height));
  const size = w * h;
  return {
    left: Math.floor(left),
    top: Math.floor(top),
    width: w,
    height: h,
    r: new Float32Array(size),
    g: new Float32Array(size),
    b: new Float32Array(size),
    a: new Float32Array(size),
  };
}

/** A point in device px. */
export interface Point {
  x: number;
  y: number;
}

/** One pixel of a line: `weight` of density (with its colour), or (`erase`) the density there kept at 1 − weight. */
function touch(d: Density, x: number, y: number, rgb: Rgb, weight: number, erase: boolean): void {
  const px = x - d.left;
  const py = y - d.top;
  if (px < 0 || py < 0 || px >= d.width || py >= d.height || weight <= 0) return;
  const k = py * d.width + px;
  if (erase) {
    const keep = Math.max(0, 1 - weight);
    d.r[k] = (d.r[k] ?? 0) * keep;
    d.g[k] = (d.g[k] ?? 0) * keep;
    d.b[k] = (d.b[k] ?? 0) * keep;
    d.a[k] = (d.a[k] ?? 0) * keep;
    return;
  }
  d.r[k] = (d.r[k] ?? 0) + rgb[0] * weight;
  d.g[k] = (d.g[k] ?? 0) + rgb[1] * weight;
  d.b[k] = (d.b[k] ?? 0) + rgb[2] * weight;
  d.a[k] = (d.a[k] ?? 0) + weight;
}

/** A hairline of one device pixel from `from` to `to` (device px), antialiased across it: each pixel column it crosses
 *  (each row, where it is steep) takes `alpha` of density per pixel of its length for the part of the line that lies
 *  in that column, shared by the two pixels across it by how near each is to the line there; so that a polyline adds
 *  the same ink to every column, its joints included (never a doubled column where its segments meet), and a slanted
 *  line as much as a level one per pixel of its length. `erase`: the line keeps the density under it at 1 − alpha
 *  instead, each pixel once. */
export function line(d: Density, from: Point, to: Point, rgb: Rgb, alpha: number, erase = false): void {
  const steep = Math.abs(to.y - from.y) > Math.abs(to.x - from.x);
  // Along the major axis (a) and across it (b).
  const [a0, a1, b0, b1] = steep ? [from.y, to.y, from.x, to.x] : [from.x, to.x, from.y, to.y];
  const lo = Math.min(a0, a1);
  const hi = Math.max(a0, a1);
  if (hi - lo <= 0) return;
  const perUnit = Math.hypot(to.x - from.x, to.y - from.y) / (hi - lo);
  for (let c = Math.floor(lo); c < hi; c++) {
    const start = Math.max(lo, c);
    const end = Math.min(hi, c + 1);
    if (end <= start) continue;
    const t = ((start + end) / 2 - a0) / (a1 - a0);
    const across = b0 + (b1 - b0) * t - 0.5;
    const row = Math.floor(across);
    const f = across - row;
    const weight = erase ? Math.min(1, alpha) : (end - start) * perUnit * alpha;
    if (steep) {
      touch(d, row, c, rgb, weight * (1 - f), erase);
      touch(d, row + 1, c, rgb, weight * f, erase);
    } else {
      touch(d, c, row, rgb, weight * (1 - f), erase);
      touch(d, c, row + 1, rgb, weight * f, erase);
    }
  }
}

/** A square grain of `size` device px centred on `at`. */
export function grain(d: Density, at: Point, size: number, rgb: Rgb, alpha: number): void {
  const x0 = Math.round(at.x - size / 2);
  const y0 = Math.round(at.y - size / 2);
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) touch(d, x0 + i, y0 + j, rgb, alpha, false);
}

/** The density's mean over cells of `cell` × `cell` px (the glow, read wide as the shader reads the texture's
 *  mipmaps): `add` sums rows `[from, to)` into it (so that the work is sliced), `at` samples it at a pixel of the box
 *  with bilinear weights. */
export function blurred(
  d: Density,
  cell: number,
): { add: (from: number, to: number) => void; at: (x: number, y: number) => number } {
  const w = Math.max(1, Math.ceil(d.width / cell));
  const h = Math.max(1, Math.ceil(d.height / cell));
  const sums = new Float32Array(w * h);
  const area = cell * cell;
  const cellAt = (p: number, q: number) => sums[Math.min(h - 1, q) * w + Math.min(w - 1, p)] ?? 0;
  return {
    add(from, to) {
      for (let y = from; y < Math.min(to, d.height); y++) {
        const row = Math.floor(y / cell) * w;
        for (let x = 0; x < d.width; x++) {
          const v = d.a[y * d.width + x] ?? 0;
          if (v) sums[row + Math.floor(x / cell)] = (sums[row + Math.floor(x / cell)] ?? 0) + v;
        }
      }
    },
    at(x, y) {
      const u = Math.min(w - 1, Math.max(0, (x + 0.5) / cell - 0.5));
      const v = Math.min(h - 1, Math.max(0, (y + 0.5) / cell - 0.5));
      const i = Math.floor(u);
      const j = Math.floor(v);
      const fu = u - i;
      const fv = v - j;
      const top = cellAt(i, j) * (1 - fu) + cellAt(i + 1, j) * fu;
      const bottom = cellAt(i, j + 1) * (1 - fu) + cellAt(i + 1, j + 1) * fu;
      return (top * (1 - fv) + bottom * fv) / area;
    },
  };
}

/** How density becomes ink or light, as the WebGL composite maps it: `gain` of 1 − e^−gain·density; in the dark a
 *  two-stop ramp from `deep` (sparse) to the lines' own colour (dense) with a bloom of `glow` read from the blurred
 *  density (`bloom` its strength); in the light ink on the paper, at most `cap` of it, or, where a `ramp` is given (the
 *  ink of the faintest line and the density at which a line reaches it), from that ink to `cap` as the density grows. */
export interface ToneMap {
  dark: boolean;
  gain: number;
  cap: number;
  deep: Rgb;
  glow: Rgb;
  bloom: number;
  ramp?: readonly [number, number];
}

const smoothstep = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** One pixel of the density mapped (premultiplied colour and alpha), as the composite maps it. */
export function mapped(
  map: ToneMap,
  [r, g, b, a]: readonly [number, number, number, number],
  near: number,
  wide: number,
): [number, number, number, number] {
  const glowing = map.bloom && (near || wide) ? 1 - Math.exp(-map.bloom * (0.6 * near + 0.4 * wide)) : 0;
  if (a <= 0 && !glowing) return [0, 0, 0, 0];
  const k = a > 1e-5 ? 1 / a : 0;
  let ink = 1 - Math.exp(-map.gain * a);
  const halo = glowing * (1 - ink * 0.6);
  if (map.dark) {
    const t = smoothstep(0.05, 0.85, ink);
    const mix = (deep: number, hue: number) => (deep + (hue - deep) * t) * ink;
    return [
      mix(map.deep[0], r * k) + map.glow[0] * halo,
      mix(map.deep[1], g * k) + map.glow[1] * halo,
      mix(map.deep[2], b * k) + map.glow[2] * halo,
      Math.min(1, Math.max(ink, halo)),
    ];
  }
  ink = map.ramp
    ? smoothstep(0, map.ramp[1], a) * (map.ramp[0] + (map.cap - map.ramp[0]) * ink)
    : Math.min(ink, map.cap);
  return [
    r * k * ink + map.glow[0] * halo,
    g * k * ink + map.glow[1] * halo,
    b * k * ink + map.glow[2] * halo,
    Math.min(1, ink + halo * (1 - ink)),
  ];
}

/** Rows `[from, to)` of the density written into `image` (the box's pixels, RGBA, not premultiplied, as a canvas's
 *  ImageData holds them), with `over` (another density, mapped by `overMap`) laid over it: the fans drawn after the
 *  field, so that they keep their hue where the field is dense. */
export function writeRows(
  d: Density,
  map: ToneMap,
  image: Uint8ClampedArray,
  [from, to]: readonly [number, number],
  glow: { near: ReturnType<typeof blurred>; wide: ReturnType<typeof blurred> },
  over?: { density: Density; map: ToneMap },
): void {
  for (let y = from; y < Math.min(to, d.height); y++)
    for (let x = 0; x < d.width; x++) {
      const k = y * d.width + x;
      // Bare paper (no density, no bloom, nothing laid over it) stays clear: most of a field drawn a pitch apart.
      if (!map.bloom && !(d.a[k] ?? 0) && !(over?.density.a[k] ?? 0)) {
        image[4 * k + 3] = 0;
        continue;
      }
      let [r, g, b, a] = mapped(
        map,
        [d.r[k] ?? 0, d.g[k] ?? 0, d.b[k] ?? 0, d.a[k] ?? 0],
        map.bloom ? glow.near.at(x, y) : 0,
        map.bloom ? glow.wide.at(x, y) : 0,
      );
      if (over) {
        const o = over.density;
        const [fr, fg, fb, fa] = mapped(over.map, [o.r[k] ?? 0, o.g[k] ?? 0, o.b[k] ?? 0, o.a[k] ?? 0], 0, 0);
        r = fr + r * (1 - fa);
        g = fg + g * (1 - fa);
        b = fb + b * (1 - fa);
        a = fa + a * (1 - fa);
      }
      const o = 4 * k;
      if (a <= 1 / 512) {
        image[o + 3] = 0;
        continue;
      }
      image[o] = Math.round((r / a) * 255);
      image[o + 1] = Math.round((g / a) * 255);
      image[o + 2] = Math.round((b / a) * 255);
      image[o + 3] = Math.round(a * 255);
    }
}
