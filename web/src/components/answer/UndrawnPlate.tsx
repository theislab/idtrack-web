// The plate of an answer whose history could not be told: the release rule, where the drawing would stand, and in the
// answer's column what is returned, each to be copied. Nothing is drawn, since a line made of
// the path alone would say that a gene lived only over the releases it was followed.
import type { ConversionResult, GraphDescription } from "../../api/types";
import type { Returned } from "../../lib/answer/returned";
import { copiesBeside } from "../../lib/answer/why";
import type { ConvertParameters } from "../../lib/convertParameters";
import { databaseLabel } from "../../lib/databases";
import { postsAsked } from "../../lib/life/layout";
import { withoutId } from "../../lib/noTarget";
import { Plate } from "../figure/Plate";
import { COLUMN_GAP, ReleaseRule } from "../figure/ReleaseRule";
import { AnswerEnd } from "./AnswerEnd";
import { answerColumn } from "./column";

export function UndrawnPlate({
  returned,
  result,
  description,
  parameters,
}: {
  /** What stands in the plate: the genes of the answer, or the first of many. */
  returned: readonly Returned[];
  result: ConversionResult;
  description: GraphDescription;
  parameters: ConvertParameters;
}) {
  const database = withoutId(result) ? null : parameters.finalDatabase;
  const only = result.answer_genes.length === 1;
  return (
    <Plate className="answer-plate" claim="What the identifier leads to, without its history">
      <ReleaseRule
        graph={description}
        posts={postsAsked(result.read_at?.last ?? null, result.to_release)}
        right={answerColumn}
        aside={databaseLabel(database ?? "ensembl_gene")}
      >
        {({ width, gutter }) => {
          const column = answerColumn(width);
          return (
            <div
              className="life-frame answer-plate__undrawn"
              style={{ marginLeft: column ? width - column + COLUMN_GAP : gutter }}
            >
              {returned.length ? null : (
                <div className="answer-end answer-end--only">
                  <p className="answer-end__id">No gene</p>
                </div>
              )}
              {returned.map((one) => (
                <div key={one.gene} className={`answer-end${only ? " answer-end--only" : ""}`}>
                  <AnswerEnd
                    returned={one}
                    organism={description.organism}
                    copies={only && !one.none && !one.ids.length ? copiesBeside(result) : null}
                    words
                    reason={[]}
                    {...{ result, database, only }}
                  />
                </div>
              ))}
            </div>
          );
        }}
      </ReleaseRule>
    </Plate>
  );
}
