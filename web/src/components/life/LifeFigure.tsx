// A gene's life as a figure of a page (DESIGN.md, "The life line"): the drawing under its release rule, which says the
// releases of the question, and under it the signature line with the Key, the picture to take away, and what is drawn in one sentence.
import { useMemo, type ReactNode } from "react";
import { idtrackVersion } from "../../lib/idtrackVersion";
import { postsOf } from "../../lib/life/layout";
import type { LifeMark } from "../../lib/life/marks";
import { usePrinting } from "../../lib/printing";
import type { LifeGraph, LifeModel } from "../../lib/life/model";
import { lifeTitle } from "../../lib/life/words";
import { useReleaseDates } from "../../lib/releaseDatesContext";
import { Plate } from "../figure/Plate";
import { ReleaseRule, RuleLines, type RuleFrame } from "../figure/ReleaseRule";
import { LifeDrawing } from "./LifeDrawing";
import { OpenedSteps } from "./OpenedSteps";
import { useOpening } from "./useOpening";
import { legendOfLives } from "./legendOf";
import { PictureMenu } from "./PictureMenu";
import { pictureOfLife } from "./pictureOfLife";

export interface LifeFigureProps {
  life: LifeModel;
  description: LifeGraph;
  /** The address of the request it was drawn from, from the site's root, where its page says it nowhere else (an answer
   *  has "As an API call"): an entry of its Picture menu. */
  request?: string | undefined;
  /** The page's address that shows it again, from the site's root: the picture carries it. */
  address: string;
  /** What is drawn, where the life's own headline does not say it. */
  claim?: ReactNode;
  /** The (i) after the claim (Plate.tsx). */
  info?: ReactNode;
  /** Draw it along time once in a visit, under this name; none: it stands finished. */
  drawAlong?: string;
  className?: string;
  /** What holds the drawing's room until its width is known. */
  waiting?: ReactNode;
  /** It stands in the frame of an answer's drawing, whose room is held while the answer is on its way. */
  framed?: boolean;
  /** Which drawing it is, on a page that holds several: the address keeps what is opened of each. */
  name?: string;
  /** What stands over the drawing (a page's own control). */
  controls?: ReactNode;
  /** What stands under the lives on the same rule (rows of databases), and its marks, for the Key. */
  under?: { marks: readonly LifeMark[]; draw: (frame: RuleFrame) => ReactNode };
}

export function LifeFigure({
  life,
  description,
  request,
  address,
  claim,
  info,
  drawAlong,
  className = "",
  waiting,
  framed = false,
  name,
  controls,
  under,
}: LifeFigureProps) {
  const { dates } = useReleaseDates();
  const opening = useOpening(life, description, name);
  const { opened, at } = opening;
  const live = !usePrinting();
  const beside = under?.marks;
  const legend = useMemo(
    () => legendOfLives([{ life, opened }], description, { more: beside, live }),
    [life, opened, description, beside, live],
  );
  const picture = useMemo(
    () =>
      pictureOfLife(life, description, {
        dates,
        address: typeof window === "undefined" ? address : new URL(at(address), window.location.href).href,
        idtrack: idtrackVersion,
        opened,
      }),
    [life, description, dates, address, at, opened],
  );
  const posts = useMemo(() => postsOf(life), [life]);
  return (
    <Plate
      className={`life-plate ${className}`}
      claim={claim ?? lifeTitle(life)}
      legend={legend}
      info={info}
      tools={<PictureMenu source={picture} request={request} />}
      controls={
        <>
          {controls}
          <OpenedSteps opening={opening} organism={description.organism} />
        </>
      }
    >
      <ReleaseRule graph={description} posts={posts} through={false}>
        {(frame) => {
          const drawing = (
            <LifeDrawing
              life={life}
              description={description}
              width={frame.width}
              drawAlong={drawAlong ?? null}
              waiting={waiting}
              opening={opening}
            />
          );
          return (
            <>
              {framed ? <div className="life-frame">{drawing}</div> : drawing}
              {under ? (
                <RuleLines graph={description} frame={frame}>
                  {under.draw(frame)}
                </RuleLines>
              ) : null}
            </>
          );
        }}
      </ReleaseRule>
    </Plate>
  );
}
