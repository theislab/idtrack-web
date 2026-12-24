// The home's rings in the documentation (DESIGN.md, "The home"): the disc as a plate, with its Key and with its Picture
// menu, which the home leaves away. It is asked of the server that answers, as at home; where that holds no such organism
// or does not answer, the text stands alone.
import { useMemo, type ReactNode } from "react";
import { api, API_BASE } from "../../api/client";
import type { GeneLife, GraphDescription, HistoryResponse } from "../../api/types";
import { followedIn } from "../../lib/examples";
import { discDrawing, discKeyOf } from "../../lib/explore/disc";
import type { DocBlock } from "../../lib/docs/types";
import { historyOfGene } from "../../lib/hero/histories";
import { ringsOf } from "../../lib/hero/rings";
import { pictureSentences } from "../../lib/hero/words";
import { idtrackVersion } from "../../lib/idtrackVersion";
import { useOrganisms } from "../../lib/organisms";
import { SHEET, usePrinting } from "../../lib/printing";
import { dateOf } from "../../lib/releaseDates";
import { useReleaseDates } from "../../lib/releaseDatesContext";
import { href } from "../../lib/router";
import { useRequest } from "../../lib/useRequest";
import { Plate } from "../figure/Plate";
import { useWidth } from "../../lib/useWidth";
import { legendOf } from "../life/legendOf";
import { LifeMarks } from "../life/LifeMarks";
import { PictureMenu } from "../life/PictureMenu";
import { pictureOfRings } from "./pictureOfRings";
import { Run } from "./Text";

/** The widest the disc stands (CSS px): with its words it is then seen whole in a window of common height, and on a sheet
 *  held across with its Key under it. */
const WIDEST = 640;
const WIDEST_PRINTED = 500;

export function RingsPlate({ block }: { block: Extract<DocBlock, { kind: "rings" }> }) {
  const { organism } = block;
  const { organisms, status } = useOrganisms();
  const description = organisms.find((o) => o.organism === organism);
  const follow = followedIn(organism);
  const history = useRequest(description ? `history:${organism}` : null, (signal, fresh) =>
    api.history(organism, { signal, fresh }),
  );
  const life = useRequest(description && follow ? `gene:${organism}:${follow.gene}` : null, (signal, fresh) =>
    api.genePage(organism, follow?.gene ?? "", { signal, fresh }),
  );
  const claim = <Run content={block.caption} />;
  if (history.state === "failed" || (status === "done" && !description)) return null;
  return (
    <div className="docs-example docs-rings">
      {description && history.state === "done" && life.state !== "loading" ? (
        <Drawn
          description={description}
          history={history.answer.data}
          life={life.state === "done" ? life.answer.data : null}
          claim={claim}
        />
      ) : (
        <Plate claim={claim} waiting>
          <div className="docs-rings__room" />
        </Plate>
      )}
    </div>
  );
}

function Drawn({
  description,
  history,
  life,
  claim,
}: {
  description: GraphDescription;
  history: HistoryResponse;
  life: GeneLife | null;
  claim: ReactNode;
}) {
  const { dates } = useReleaseDates();
  const { organism } = description;
  const { model, followed } = useMemo(() => {
    const model = ringsOf(history, description);
    const releases = model.rings.map((r) => r.release);
    return { model, followed: life ? historyOfGene(life, followedIn(organism)?.databases ?? [], releases) : null };
  }, [history, description, life, organism]);
  const { ref, width } = useWidth<HTMLDivElement>(WIDEST, SHEET.upright);
  const side = Math.min(usePrinting() ? WIDEST_PRINTED : WIDEST, width);
  const { marks, left, top, ...size } = useMemo(
    () => discDrawing(model, followed, side, (release) => dateOf(dates, release)?.year ?? null),
    [model, followed, side, dates],
  );
  const legend = useMemo(() => legendOf(discKeyOf(model, marks)), [model, marks]);
  const picture = useMemo(
    () =>
      pictureOfRings(model, followed, description, {
        dates,
        address: new URL(href("/docs/graph#rings"), window.location.href).href,
        idtrack: idtrackVersion,
      }),
    [model, followed, description, dates],
  );
  return (
    <Plate
      claim={claim}
      legend={legend}
      tools={<PictureMenu source={picture} request={`${API_BASE}/organisms/${organism}/history`} />}
    >
      <div className="life docs-rings__disc" ref={ref}>
        <svg
          className="life__svg"
          {...size}
          viewBox={[-left, -top, size.width, size.height].join(" ")}
          role="img"
          aria-label={pictureSentences(model, dates, followed, false)}
        >
          <LifeMarks marks={marks} />
        </svg>
      </div>
    </Plate>
  );
}
