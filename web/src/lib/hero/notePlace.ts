// Where the note of the path in hand stands (components/hero/Rings.tsx): beside its point, within the disc, and where it
// hides least of the path. Every measure is in CSS px from the disc's middle.
import type { Place } from "./course";

/** How far the note stands from its point, and from what it must not hide. */
const OFF = 18;
const CLEAR = 4;
/** What it costs to hide a name. */
const NAME = 1000;
/** The places tried along each side of the point. */
const STEPS = 18;

/** The left upper corner of a note of a size, for a point of a path on a disc. A mark hidden weighs as four points of
 *  the line; the disc's middle, where the identifier stands, and a corner past the disc's edge, where the names of the
 *  answers do, more than the whole path. Null where every place would hide such a name, as on a small disc. */
export function notePlace(
  at: { x: number; y: number },
  note: { width: number; height: number },
  { hub, outer }: { hub: number; outer: number },
  places: readonly Place[],
): { x: number; y: number } | null {
  const { width, height } = note;
  const tried: { x: number; y: number; cost: number }[] = [];
  const weigh = (x: number, y: number, off: number) => {
    const past = [x, x + width].flatMap((a) =>
      [y, y + height].map((b) => Math.max(0, Math.hypot(a, b) - outer + CLEAR)),
    );
    const hidden = places
      .filter((p) => p.x > x - CLEAR && p.x < x + width + CLEAR && p.y > y - CLEAR && p.y < y + height + CLEAR)
      .reduce((sum, p) => sum + (p.mark ? 4 : 1), 0);
    const middle = Math.hypot(Math.max(x, 0, -x - width), Math.max(y, 0, -y - height)) < hub ? NAME : 0;
    // Of two alike the nearer one, and at the left, where the disc is quieter.
    const far = off / height + (x > at.x ? 0.1 : 0);
    tried.push({ x, y, cost: past.reduce((sum, d) => sum + (d ? NAME + d : 0), 0) + middle + hidden + far });
  };
  for (let i = -STEPS; i <= STEPS; i++) {
    const [down, along] = [(i / STEPS) * height * 1.8, (i / STEPS) * width * 0.6];
    for (const x of [at.x - OFF - width, at.x + OFF]) weigh(x, at.y - height / 2 + down, Math.abs(down));
    for (const y of [at.y - OFF - height, at.y + OFF]) weigh(at.x - width / 2 + along, y, height + Math.abs(along));
  }
  const best = tried.reduce((least, one) => (one.cost < least.cost ? one : least));
  return best.cost < NAME ? best : null;
}
