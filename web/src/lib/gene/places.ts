// The place of a gene on each assembly, set under the assembly's name on the rule (DESIGN.md, "A gene's page"): the
// region with the strand, the first base and the last, one under the other, so that the numbers of two assemblies stand
// side by side and compare digit by digit. Pure.
import { FLAG } from "../../components/figure/assemblyNames";
import type { ReleaseScale } from "../../components/figure/releases";
import { widthOf } from "../../components/figure/rule";
import type { LifeMark } from "../life/marks";
import { groupedInteger } from "../numbers";
import type { AssemblyPlace } from "./model";

/** The rows' pitch, and the room they take on the rule: three rows, and the axis clear of the last. */
const ROW = 14;
export const PLACES_HEIGHT = 3 * ROW;

/** What each row says, in the gutter. */
const ROWS = ["Region and strand", "First base", "Last base"] as const;

/** The strand in its two forms, the longer first. */
const strands = (strand: number): [string, string] => (strand < 0 ? [" reverse", " −"] : [" forward", " +"]);

/** The places as marks, `PLACES_HEIGHT` high: each from the line at which its assembly begins, as its name is; a place
 *  whose words do not fit before the next assembly's line is left to the table. */
export function placeMarks(places: readonly AssemblyPlace[], scale: ReleaseScale, gutter: number): LifeMark[] {
  const width = (text: string) => widthOf(text, "place");
  const fitting = places.flatMap(({ band, place }) => {
    const begins = band.first <= scale.first;
    const x = Math.max(scale.x0, scale.x(band.first - 0.5)) + (begins ? 0 : FLAG);
    const ends = scale.x(band.last + 0.5);
    const room = (ends >= scale.x1 ? scale.x1 : ends - 2) - x;
    const [long, short] = strands(place.strand).map((strand) => place.region + strand) as [string, string];
    const bases = [groupedInteger(place.start), groupedInteger(place.end)] as const;
    return Math.max(...[short, ...bases].map(width)) <= room ? [{ x, room, long, short, bases }] : [];
  });
  // One form for all of them: a reader compares like with like.
  const whole = fitting.every(({ room, long }) => width(long) <= room);
  const marks: LifeMark[] = [];
  const say = (role: "place" | "place-label", text: string, x: number, row: number) =>
    marks.push({ type: "text", role, x, y: (row + 1) * ROW - 10, text, anchor: "start", entry: ["assembly"] });
  for (const { x, long, short, bases } of fitting)
    [whole ? long : short, ...bases].forEach((text, row) => {
      say("place", text, x, row);
    });
  if (gutter && fitting.length)
    ROWS.forEach((text, row) => {
      say("place-label", text, 0, row);
    });
  return marks;
}
