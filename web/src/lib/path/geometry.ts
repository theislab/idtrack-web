// Lines on whole device pixels, for the figures that draw hairlines.

/** A level or upright line's centre placed so that both its edges fall on device pixels: a width of an odd number of
 *  device pixels on a half pixel, an even one on a whole pixel. */
export function snap(v: number, width: number, dpr: number): number {
  const device = Math.max(1, Math.round(width * dpr));
  return device % 2 === 1 ? (Math.floor(v * dpr) + 0.5) / dpr : Math.round(v * dpr) / dpr;
}

/** The screen's pixel ratio now (a figure is drawn again when its width changes); 1 where there is no screen. */
export function pixelRatio(): number {
  return typeof window === "undefined" ? 1 : window.devicePixelRatio || 1;
}

/** A 1 px hairline's place on whole device pixels (both its edges on the device grid), so it is drawn crisp. */
export function hairline(v: number): number {
  return snap(v, 1, pixelRatio());
}
