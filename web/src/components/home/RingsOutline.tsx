// The disc before its data: its last ring and its first, still, at the size and the place the picture then has. It is
// in the page's frame (src/prerender.tsx), so the first paint holds the disc's place and nothing moves when the rings
// arrive over it.

/** The first ring's radius in the outline's box, whose last ring's is 100 (`HUB` of lib/hero/rings.ts, held equal by
 *  tests/rings.test.ts). */
export const OUTLINE_HUB = 15;

export function RingsOutline() {
  return (
    <svg className="rings__outline" viewBox="-100 -100 200 200" aria-hidden="true" focusable="false">
      <circle r="100" />
      <circle r={OUTLINE_HUB} />
    </svg>
  );
}
