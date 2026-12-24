// What Ensembl's history does to a gene ID, on the page *How IDs change* (DESIGN.md, "Explore"): a row for each kind of
// it, its words in the plates' gutter and beside them the life of a real identifier, drawn as every life is and on one
// rule for all. A row's name leads to its whole answer, and a press on its drawing opens more of it in place.
import { useId, useMemo, useRef, type ReactNode } from "react";
import type { GraphDescription } from "../../api/types";
import { usePrinting } from "../../lib/printing";
import { useDrawAlong } from "../../lib/drawAlong";
import type { LifeModel } from "../../lib/life/model";
import { Plate } from "../figure/Plate";
import { ReleaseRule, type RuleFrame } from "../figure/ReleaseRule";
import { legendOfLives } from "../life/legendOf";
import { LifeDrawing } from "../life/LifeDrawing";
import { OpenedSteps, OpeningHint } from "../life/OpenedSteps";
import { useOpenedLives, useOpening } from "../life/useOpening";
import { Line } from "../Line";
import { Link } from "../ui";
import "../../styles/life.css";
import "../../styles/explore.css";

export interface Fate {
  key: string;
  life: LifeModel;
  /** The address of its answer. */
  href: string;
  name: ReactNode;
  text: string;
}

/** A life among the rows of one rule: it says its question itself, and the row's words stand in its gutter. */
const AMONG_ROWS = { words: true, gutterTaken: true } as const;

export const FATES_CLAIM = "Each row one kind of change, on a real identifier";

export function Fates({ fates, description }: { fates: readonly Fate[]; description: GraphDescription }) {
  const list = useRef<HTMLOListElement>(null);
  useDrawAlong(list, fates.length ? `explore|${description.organism}` : null, 600);
  const lives = useOpenedLives(fates, description);
  const live = !usePrinting();
  const legend = useMemo(() => legendOfLives(lives, description, { ...AMONG_ROWS, live }), [lives, description, live]);
  return (
    <Plate className="life-plate" claim={FATES_CLAIM} legend={legend} controls={<OpeningHint lives={lives} />}>
      <ReleaseRule graph={description} through={false}>
        {(frame) => (
          <ol className={`fates${frame.gutter ? "" : " is-narrow"}`} ref={list}>
            {fates.map((fate) => (
              <FateRow key={fate.key} fate={fate} frame={frame} description={description} />
            ))}
          </ol>
        )}
      </ReleaseRule>
    </Plate>
  );
}

function FateRow({ fate, frame, description }: { fate: Fate; frame: RuleFrame; description: GraphDescription }) {
  const id = useId();
  const { gutter, width } = frame;
  const opening = useOpening(fate.life, description, fate.key);
  return (
    <li className="fate" data-row={fate.key}>
      <div className="fate__words" style={gutter ? { width: gutter } : undefined}>
        <p className="fate__name">
          <Link to={opening.at(fate.href)} describedBy={id}>
            {fate.name}
          </Link>
        </p>
        <p id={id}>
          <Line text={fate.text} />
        </p>
        <OpenedSteps opening={opening} organism={description.organism} hint={false} />
      </div>
      <LifeDrawing life={fate.life} description={description} width={width} opening={opening} {...AMONG_ROWS} />
    </li>
  );
}
