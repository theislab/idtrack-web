// The two drawings of an organism's plate with their words, laid out on a rule (DESIGN.md, "Explore"): for the page
// (components/explore/OrganismPlate.tsx) and for the picture a reader takes away (pictureOfOrganism.ts) alike. Pure.
import { textWidth } from "../../components/figure/labels";
import type { ReleaseScale } from "../../components/figure/releases";
import type { Ring, RingsModel } from "../hero/rings";
import type { ReleaseDates } from "../releaseDates";
import { largestOf, layoutFlat, placeLabels, type FlatLabel, type FlatLayout } from "./flat";
import { layoutSection, placeWords, type LayerWords, type Section, type SectionLayout } from "./section";
import { changeOf, layerForms, releaseTitle } from "./sectionWords";

/** The height of what a release lists at most, in a frame with a gutter and in one without (CSS px); all else is drawn at
 *  its scale. */
const LISTED = 306;
const LISTED_NARROW = 210;
/** The height of the whole section on a sheet held across, where it stands under the page's head and its Key: of what is
 *  listed and of what is retired together, because of some organisms as much is. */
const WHOLE_LOW = 276;
/** The room over the highest edge, and over the flat rings. */
const HEAD = 8;
/** From one tick of the flat rings to the next, and the height of them all at most on a sheet held across and on one held
 *  upright, where those of an organism with a very large release are drawn smaller: paper shows them. */
const PITCH = 2;
const FLAT_LOW = 540;
const FLAT_SHEET = 760;
/** The size of the words in the drawings (`--text-sm`), and the height of a line of the labels. */
const TEXT = 13.5;
export const LINE = 19;
/** The weight of a label's first line (`--weight-strong`). */
const STRONG = 640;

interface Frame {
  gutter: number;
  scale: ReleaseScale;
  /** A sheet held across; and any sheet. */
  low?: boolean;
  paper?: boolean;
}

/** The section and the words on its layers. `lines`: where the assembly changes; `crisp`: puts an edge on the screen's
 *  whole pixels. */
export function layersOn(
  section: Section,
  { gutter, scale, low = false }: Frame,
  { dates, lines, crisp }: { dates: ReleaseDates; lines: readonly number[]; crisp?: (y: number) => number },
): { layout: SectionLayout; words: LayerWords[] } {
  const [listed, gone] = [Math.max(1, ...section.listed), Math.max(0, ...section.gone)];
  const perId = low ? WHOLE_LOW / (listed + gone) : (gutter ? LISTED : LISTED_NARROW) / listed;
  const layout = layoutSection(section, { scale, perId, head: HEAD, ...(crisp ? { crisp } : {}) });
  const measure = (text: string) => textWidth(text, TEXT, "sans");
  return { layout, words: placeWords(section, layout, layerForms(dates), lines, measure) };
}

/** The rings laid flat, the releases that changed the most, the lines that name each of them, and where these have a
 *  place in the drawing (none without a gutter: there they stand under it). */
export function flatOn(
  model: RingsModel,
  { gutter, scale, low = false, paper = false }: Frame,
  { dates, lines, crisp }: { dates: ReleaseDates; lines: readonly number[]; crisp?: (x: number) => number },
): { layout: FlatLayout; largest: Ring[]; texts: Map<number, string[]>; placed: FlatLabel[] } {
  const layout = layoutFlat(model, {
    scale,
    pitch: PITCH,
    head: HEAD,
    most: low ? FLAT_LOW : paper ? FLAT_SHEET : Infinity,
    ...(crisp ? { crisp } : {}),
  });
  const largest = largestOf(model);
  const texts = new Map(
    largest.map((ring) => {
      const { counts, assembly } = changeOf(model, ring);
      return [ring.release, [releaseTitle(ring.release, dates), counts, ...(assembly ? [assembly] : [])]];
    }),
  );
  const sizeOf = (release: number) => {
    const [title = "", ...rest] = texts.get(release) ?? [];
    const widths = [textWidth(title, TEXT, "sans", STRONG), ...rest.map((line) => textWidth(line, TEXT, "sans"))];
    return { width: Math.max(...widths), height: LINE * (rest.length + 1) };
  };
  return { layout, largest, texts, placed: gutter ? placeLabels(layout, [...texts.keys()], sizeOf, lines) : [] };
}
