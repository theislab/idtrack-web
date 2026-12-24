// A list of lives on one release rule (DESIGN.md, "The life line"): each row says what became of an identifier, a link
// to its answer, and under the words stands its life, drawn like every other. One rule stands over them all, so that the
// lives are compared on one axis, and each says the releases of its own question. A press on a drawing opens more of it
// in place; the row's words open its answer.
import { useMemo, useRef, type ReactNode } from "react";
import { useDrawAlong } from "../../lib/drawAlong";
import { usePrinting } from "../../lib/printing";
import type { LifeGraph, LifeModel } from "../../lib/life/model";
import { Plate } from "../figure/Plate";
import { ReleaseRule } from "../figure/ReleaseRule";
import { Link } from "../ui";
import { LifeDrawing } from "./LifeDrawing";
import { legendOfLives } from "./legendOf";
import { OpenedSteps, OpeningHint } from "./OpenedSteps";
import { useOpenedLives, useOpening } from "./useOpening";

export interface LifeRow {
  key: string;
  life: LifeModel;
  /** The address of its answer. */
  href: string;
  /** What it is, in a few words, and what became of it. */
  name: ReactNode;
  text: ReactNode;
}

export function LifeRows({
  rows,
  description,
  claim,
  drawAlong,
  className = "",
}: {
  rows: readonly LifeRow[];
  description: LifeGraph;
  claim: ReactNode;
  /** Uncover the rows along time once in a visit, under this name. */
  drawAlong: string;
  className?: string;
}) {
  const list = useRef<HTMLOListElement>(null);
  useDrawAlong(list, rows.length ? drawAlong : null, 900);
  const lives = useOpenedLives(rows, description);
  const live = !usePrinting();
  const legend = useMemo(() => legendOfLives(lives, description, { words: true, live }), [lives, description, live]);
  return (
    <Plate className={`life-plate ${className}`} claim={claim} legend={legend} controls={<OpeningHint lives={lives} />}>
      <ReleaseRule graph={description} through={false}>
        {({ width }) => (
          <ol className="life-rows" ref={list}>
            {rows.map((row) => (
              <li key={row.key} className="life-row" data-row={row.key}>
                <Link className="life-row__link" to={row.href}>
                  <span className="life-row__name">{row.name}</span> <span className="life-row__text">{row.text}</span>
                </Link>
                <RowDrawing row={row} description={description} width={width} />
              </li>
            ))}
          </ol>
        )}
      </ReleaseRule>
    </Plate>
  );
}

function RowDrawing({ row, description, width }: { row: LifeRow; description: LifeGraph; width: number }) {
  const opening = useOpening(row.life, description, row.key);
  return (
    <>
      <OpenedSteps opening={opening} organism={description.organism} hint={false} />
      <LifeDrawing life={row.life} description={description} width={width} words opening={opening} />
    </>
  );
}
