// The picture of the home's rings as a reader takes it away (DESIGN.md, "The life line", Picture), from the
// documentation: the whole disc at the pictures' one width, with its Key, its source and its address.
import type { GraphDescription } from "../../api/types";
import { discDrawing, discKeyOf } from "../../lib/explore/disc";
import type { History } from "../../lib/hero/histories";
import type { RingsModel } from "../../lib/hero/rings";
import { pictureSentences } from "../../lib/hero/words";
import { pictureOf } from "../../lib/life/picture";
import { organismName } from "../../lib/organismNames";
import { dateOf, type ReleaseDates } from "../../lib/releaseDates";
import type { PictureSource } from "../life/pictureActions";
import { PICTURE_WIDTH, sourceOf, spanOf } from "../life/pictureOfLife";

/** The side of the disc in its picture (px): the picture is then a little wider than high, as a slide and a sheet held
 *  across are. */
const SIDE = 880;

export function pictureOfRings(
  model: RingsModel,
  history: History | null,
  description: GraphDescription,
  { dates, address, idtrack }: { dates: ReleaseDates; address: string; idtrack: () => Promise<string | null> },
): PictureSource {
  const name = organismName(description.organism);
  const [first = 0, last = 0] = [model.rings[0]?.release, model.rings.at(-1)?.release];
  const words = pictureSentences(model, dates, history, false);
  return {
    name: `idtrack_${description.organism}_ensembl${String(last)}_rings`,
    caption: async () => {
      const version = await idtrack();
      return `The gene IDs of ${name}, from IDTrack${version === null ? "" : ` ${version}`}. ${words}`;
    },
    draw: async (faces) => {
      const version = await idtrack();
      const year = (release: number) => dateOf(dates, release)?.year ?? null;
      const drawing = discDrawing(model, history, SIDE, year, PICTURE_WIDTH);
      return pictureOf(
        drawing,
        null,
        {
          title: `Every Ensembl release of ${name}, one ring each`,
          italic: name,
          key: discKeyOf(model, drawing.marks),
          description: words,
          source: [sourceOf(description, spanOf(dates, [first, last]), version), address],
        },
        faces,
      );
    },
  };
}
