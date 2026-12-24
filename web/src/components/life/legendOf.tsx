// The lines of a plate's Key (lib/life/key.ts and its like) as the entries of its legend on the page.
import { assemblyBands } from "../../lib/assemblyBands";
import { ASSEMBLY_LINE, lifeKeyOf } from "../../lib/life/key";
import { layoutLife, marksOf, type LifeOptions } from "../../lib/life/layout";
import type { LifeMark } from "../../lib/life/marks";
import type { LifeGraph, LifeModel } from "../../lib/life/model";
import type { Opened } from "../../lib/life/open";
import { withOpened } from "../../lib/life/opened";
import type { KeyLine } from "../../lib/life/swatches";
import type { LegendEntry } from "../figure/legendEntries";
import { Swatch } from "./KeySwatches";
import { PICTURE_WIDTH } from "./pictureOfLife";

/** A Key's lines as the entries of a figure's legend. */
export const legendOf = (lines: readonly KeyLine[]): LegendEntry[] =>
  lines.map(({ key, lights, marks, text }) => ({ key, lights, swatch: <Swatch marks={marks} />, text }));

/** The legend of lives on one plate, each with what is opened of it: what the drawings hold, whatever their width; and
 *  `more`, what the plate draws besides; `live`: the drawings show what a press opens, as they do not on paper. */
export function legendOfLives(
  lives: readonly { life: LifeModel; opened: Opened | null }[],
  description: LifeGraph,
  { more = [], live, ...options }: Partial<LifeOptions> & { more?: readonly LifeMark[] | undefined; live: boolean },
): LegendEntry[] {
  const frame = { releases: description.releases, bands: assemblyBands(description) };
  return legendOf(
    lifeKeyOf([
      ...lives.flatMap(({ life, opened }) =>
        marksOf(
          withOpened(layoutLife(life, { width: PICTURE_WIDTH, ...frame, ...options }), opened, { ...frame, live }),
        ),
      ),
      ...more,
    ]),
  );
}

/** The entry of the assemblies' names and hairlines, on a figure that draws no life. */
export const ASSEMBLY_KEY: LegendEntry[] = legendOf([ASSEMBLY_LINE]);
