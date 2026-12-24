// The plate of a list (DESIGN.md, "The list"), in its form and in its answer: the rule of releases with the list's date
// over its band, and on the rule the line of how many of the names are found at each release, which is the sum of the
// rows under it. A long list has its silhouette under the rule in place of that line. What stands in the gutter at the
// plate's head (the words of the form's field, the choice of the date in the answer) is given to it.
import { useMemo, type CSSProperties, type ReactNode } from "react";
import type { GraphDescription } from "../../api/types";
import { datedOf, heightsOf, sumOf, sumWords, type PlateName } from "../../lib/list/plate";
import { ALONE, OVER_ROWS, silhouetteOf } from "../../lib/list/silhouette";
import type { Noun, Said } from "../../lib/list/date";
import { TO_SLIM, useWindowIs } from "../../lib/media";
import { usePrinting } from "../../lib/printing";
import { gutterOf } from "../figure/gutter";
import { ReleaseRule, type RuleFrame } from "../figure/ReleaseRule";
import { ruleHeight } from "../figure/rule";
import { LifeMarks } from "../life/LifeMarks";
import { BRACKET, CURVE, headMarks, OVER, type Heads } from "./headMarks";
import { columnsOf, LONG_FROM, SHEET_GUTTER, silhouetteHeight } from "./measures";
import { Silhouette } from "./Silhouette";

const sheetGutter = () => SHEET_GUTTER;
const none = () => 0;
const rightOf = (before: (width: number) => number) => (width: number) => {
  const { name, id } = columnsOf({ width, gutter: before(width) });
  return name + id;
};
const besideSheet = rightOf(sheetGutter);
const besideScreen = rightOf(gutterOf);

/** The room before the rule and after it (`left`, `right` of ReleaseRule), with columns or without. The stylesheet sets
 *  the rows and the form by the window, and the frame would have its gutter by its own width, which with the page's
 *  edges comes to it some pixels before the window does: so the window decides here too. */
function useRoom(columns: boolean) {
  const printing = usePrinting();
  const slim = useWindowIs(TO_SLIM);
  if (printing) return columns ? { left: sheetGutter, right: besideSheet } : {};
  if (slim) return { left: none };
  return columns ? { right: besideScreen } : {};
}

export function ListPlate({
  description,
  names,
  noun,
  band = null,
  fits = null,
  heads = null,
  corner,
  field,
  pencil = false,
  arriving = false,
  long = names.length > LONG_FROM,
  silhouetteWords = true,
  still = false,
  least = 0,
  children,
}: {
  description: GraphDescription;
  /** The list's names in the order drawn. */
  names: readonly PlateName[];
  noun: Noun;
  /** The releases the list is read at, with their words. */
  band?: Said | null;
  /** The releases it fits, where that is no date: a bracket with its words, without the band. */
  fits?: Said | null;
  /** The heads of the columns, on the line of the rule's numbers; null: a plate without columns. */
  heads?: Heads | null;
  /** What stands in the gutter at the plate's head, and under it (the form's field); on a phone over the plate. */
  corner?: ReactNode;
  field?: ReactNode;
  /** An example, greyer than an answer. */
  pencil?: boolean;
  /** Its answers are coming: the ways to the names now are drawn once. */
  arriving?: boolean;
  /** Its silhouette stands for the line of the sum. */
  long?: boolean;
  silhouetteWords?: boolean;
  /** Keep the room of what is not there yet, so that the plate stands still while the list is dated. */
  still?: boolean;
  /** The least height of its rows, px: that of the field, where it stands beside them. */
  least?: number;
  /** The rows. */
  children?: (frame: RuleFrame) => ReactNode;
}) {
  const { releases } = description;
  const room = useRoom(heads !== null);
  const silhouette = useMemo(
    () => (long ? silhouetteOf(names, releases, silhouetteWords ? OVER_ROWS : ALONE) : null),
    [long, names, releases, silhouetteWords],
  );
  const dated = useMemo(() => datedOf(names), [names]);
  const sum = useMemo(() => sumOf(names, releases), [names, releases]);
  const drawn = !long && dated > 1;
  const heights = useMemo(() => (long ? heightsOf(sum, releases, dated) : []), [long, sum, releases, dated]);
  const height = (!band && (fits || still) ? BRACKET : 0) + (drawn || (still && !long) ? OVER + CURVE : OVER);
  const over = {
    height,
    draw: (frame: RuleFrame) => (
      <g className="list-head">
        <LifeMarks
          marks={headMarks(frame, { height, fits, curve: drawn ? { sum, of: dated } : null, heights, heads, releases })}
        />
      </g>
    ),
  };
  const head = ruleHeight({ band: band ?? undefined, over: height });
  return (
    <div
      className="list-plate"
      data-pencil={pencil || undefined}
      data-bare={names.length === 0 || undefined}
      data-arriving={arriving || undefined}
      style={corner || field ? ({ "--list-head": `${String(head)}px` } as CSSProperties) : undefined}
    >
      {corner ? <div className="list-plate__corner">{corner}</div> : null}
      {field ? <div className="list-plate__field">{field}</div> : null}
      <div className="list-plate__rule">
        <ReleaseRule graph={description} {...room} band={band ?? undefined} over={over}>
          {(frame) =>
            frame.width > 0 ? (
              <div style={{ minHeight: frame.gutter ? least : 0 }}>
                {silhouette ? (
                  <Silhouette
                    drawn={silhouette}
                    frame={frame}
                    noun={noun}
                    words={silhouetteWords}
                    dates={band !== null}
                    heights={heads && columnsOf(frame).name ? null : heights}
                  />
                ) : null}
                {children?.(frame)}
              </div>
            ) : silhouette ? (
              // Its room, before the width is known (the page as the server sends it, which holds no inline style).
              <svg
                className="list-plate__room"
                width="1"
                height={silhouetteHeight(silhouette, !heads)}
                aria-hidden="true"
              />
            ) : null
          }
        </ReleaseRule>
        {drawn ? (
          <p className="visually-hidden">
            {exampleOf(pencil)}
            {sumWords(sum, releases, dated, noun)}
          </p>
        ) : null}
      </div>
    </div>
  );
}

/** What tells a reader who does not see the pencil that this is no answer. */
const exampleOf = (pencil: boolean) => (pencil ? "Example: " : null);
