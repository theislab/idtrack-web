// Which of several drawings a page shows this time: a draw at random once a page load (the browser's
// `crypto.getRandomValues`), then the next one each time the page is drawn again in that page load. Nothing is kept in
// the browser: a drawing is chosen, not counted.

let start: number | null = null;
let drawn = 0;

/** A number at random, drawn once a page load. */
function draw(): number {
  if (start !== null) return start;
  const value = new Uint32Array(1);
  try {
    crypto.getRandomValues(value);
  } catch {
    value[0] = Math.floor(Math.random() * 2 ** 32);
  }
  start = value[0] ?? 0;
  return start;
}

/** The number of this drawing of a page (each call the next): the page load's draw, then one more each time. */
export function nextVisit(): number {
  const n = draw() + drawn;
  drawn++;
  return n;
}

/** The one of `count` a drawing shows (0 to count − 1). */
export function visitIndex(visit: number, count: number): number {
  return count > 0 ? visit % count : 0;
}
