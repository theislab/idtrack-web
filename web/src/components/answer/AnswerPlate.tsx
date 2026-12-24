// The plate of an answer (DESIGN.md, "The answer"): the life of its genes under the release rule, and at the end of each
// gene's line, in a column of its own after the rule, what is returned. The names on the lines are words as large as the
// plate's one height lets them be (lib/life/layout.ts): one gene's story fills it, a tie shares it, and many genes stand
// row under row. A narrow frame has no column: each answer then stands under the end of its line.
import { useCallback, useMemo } from "react";
import type { ConversionResult, GraphDescription } from "../../api/types";
import type { Taken } from "../../lib/answer/take";
import { assemblyBands } from "../../lib/assemblyBands";
import { answerHref, type ConvertParameters } from "../../lib/convertParameters";
import { databaseLabel } from "../../lib/databases";
import { idtrackVersion } from "../../lib/idtrackVersion";
import { lifeKeyOf } from "../../lib/life/key";
import { layoutLife, marksOf, postsOf, type LifeLayout } from "../../lib/life/layout";
import type { LifeModel } from "../../lib/life/model";
import { PALE_WORDS, withOpened } from "../../lib/life/opened";
import { lifeTitle } from "../../lib/life/words";
import { withoutId } from "../../lib/noTarget";
import { usePrinting } from "../../lib/printing";
import { COLUMN_GAP, ReleaseRule, type RuleFrame } from "../figure/ReleaseRule";
import { Plate } from "../figure/Plate";
import { legendOf } from "../life/legendOf";
import { LifeDrawing } from "../life/LifeDrawing";
import { OpenedSteps } from "../life/OpenedSteps";
import { useOpening, type Opening } from "../life/useOpening";
import { PictureMenu } from "../life/PictureMenu";
import { PICTURE_WIDTH, pictureOfLife } from "../life/pictureOfLife";
import { InfoPanel } from "../v2/InfoPanel";
import { AnswerEnd } from "./AnswerEnd";
import { answerColumn } from "./column";
import { endMarks, endsOf, type End } from "./ends";

export function AnswerPlate({
  life,
  result,
  description,
  parameters,
  taken,
  drawAlong,
}: {
  life: LifeModel;
  result: ConversionResult;
  description: GraphDescription;
  parameters: ConvertParameters;
  taken: Taken;
  drawAlong: string;
}) {
  const opening = useOpening(life, description);
  const posts = useMemo(() => postsOf(life), [life]);
  const database = withoutId(result) ? null : parameters.finalDatabase;
  const { ends, room, only, rows } = useMemo(() => endsOf(life, result, database), [life, result, database]);
  const bands = useMemo(() => assemblyBands(description), [description]);
  const { releases } = description;
  const paper = usePrinting();
  const columnAt = useCallback((width: number) => answerColumn(width, rows), [rows]);
  const layoutAt = useCallback(
    (width: number): LifeLayout =>
      layoutLife(life, { width, releases, bands, answer: { column: columnAt(width), room, paper } }),
    [life, releases, bands, columnAt, room, paper],
  );
  // The Key names what the drawing holds, whatever its width.
  const { opened, at } = opening;
  const legend = useMemo(
    () => legendOf(lifeKeyOf(marksOf(withOpened(layoutAt(PICTURE_WIDTH), opened, { releases, bands, live: !paper })))),
    [layoutAt, opened, releases, bands, paper],
  );
  const { dates } = taken;
  const address = answerHref(parameters, description);
  const head = databaseLabel(database ?? "ensembl_gene");
  const picture = useMemo(() => {
    const column = answerColumn(PICTURE_WIDTH);
    return pictureOfLife(life, description, {
      dates: dates ?? new Map(),
      address: new URL(at(address), window.location.href).href,
      idtrack: idtrackVersion,
      opened,
      plate: {
        answer: { column, room },
        ends: (layout) => endMarks(layout, ends, { result, database, only, column }),
        head: {
          type: "text",
          role: "words",
          text: head,
          x: PICTURE_WIDTH - column + COLUMN_GAP,
          y: 30,
          anchor: "start",
        },
      },
    });
  }, [life, description, dates, address, at, opened, ends, room, only, result, database, head]);
  return (
    <Plate
      className="life-plate answer-plate"
      claim={lifeTitle(life)}
      legend={legend}
      info={<InfoPanel about="path" name="The path" />}
      controls={<OpenedSteps opening={opening} organism={description.organism} />}
      tools={<PictureMenu source={picture} />}
    >
      <ReleaseRule graph={description} posts={posts} through={false} right={columnAt} aside={head}>
        {(frame) => (
          <div className="life-frame">
            <Drawn
              {...{ life, description, frame, columnAt, layoutAt, drawAlong, opening, ends, only, result, database }}
            />
          </div>
        )}
      </ReleaseRule>
    </Plate>
  );
}

/** The drawing at the frame's width, once it is measured with the answers at the ends of its lines. */
function Drawn({
  life,
  description,
  frame,
  columnAt,
  layoutAt,
  drawAlong,
  opening,
  ...answers
}: {
  life: LifeModel;
  description: GraphDescription;
  frame: RuleFrame;
  columnAt: (width: number) => number;
  layoutAt: (width: number) => LifeLayout;
  drawAlong: string;
  opening: Opening;
  ends: End[];
  only: boolean;
  result: ConversionResult;
  database: string | null;
}) {
  const { width } = frame;
  const layout = useMemo(() => (width > 0 ? layoutAt(width) : undefined), [layoutAt, width]);
  const column = columnAt(width);
  return (
    <div className={`answer-plate__drawing${column ? "" : " answer-plate__drawing--under"}`}>
      <LifeDrawing {...{ life, description, width, layout, drawAlong, opening }} />
      {layout ? (
        <Ends {...{ layout, frame, column, organism: description.organism, pale: opening.opened?.pale, ...answers }} />
      ) : null}
    </div>
  );
}

/** The answers over the drawing, each at its line: text and buttons of the page, which the drawing's marks are not. */
function Ends({
  layout,
  frame,
  column,
  ends,
  only,
  result,
  organism,
  database,
  pale,
}: {
  layout: LifeLayout;
  frame: RuleFrame;
  /** The width of the answers' column at the rule's right; 0: each stands under its line. */
  column: number;
  ends: End[];
  only: boolean;
  result: ConversionResult;
  organism: string;
  database: string | null;
  /** The genes that a part of the drawing set apart leaves pale. */
  pale: ReadonlySet<string> | undefined;
}) {
  const words = layout.words !== null;
  const kind = `answer-end${only ? " answer-end--only" : ""}${words ? "" : " answer-end--row"}`;
  return ends.map(({ lane, returned, reason, copies }, i) => {
    const top = layout.ends[i];
    // Where no gene is returned, that stands where the answer would.
    const none = i === 0 && ends.every((end) => !end.lane.ends.length);
    if (top === undefined || !(none || lane.aside || (lane.ends.length && returned))) return null;
    return (
      <div
        key={lane.gene}
        className={`${kind}${lane.aside ? " answer-end--aside" : ""}`}
        style={{
          top,
          ...(column ? { left: frame.width - column + COLUMN_GAP } : { right: 0 }),
          ...(pale?.has(lane.gene) ? { opacity: PALE_WORDS } : {}),
        }}
      >
        {none ? (
          <p className="answer-end__id">No gene</p>
        ) : lane.aside ? (
          <p>
            not taken: rank {lane.aside.rank}, {lane.aside.evidence}
          </p>
        ) : returned ? (
          <AnswerEnd {...{ returned, result, organism, database, only, words, reason, copies }} />
        ) : null}
      </div>
    );
  });
}
