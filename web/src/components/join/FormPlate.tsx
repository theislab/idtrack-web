// The plate of the form of two lists (DESIGN.md, "Several lists"), which is that of their join before the join: each field
// stands at its end, where its names will stand, under what was read of the list and when it was written; between the two
// the rule goes from the one date to the other, over the example's answer in pencil or what a join by name pairs.
import type { CSSProperties } from "react";
import type { GraphDescription } from "../../api/types";
import { banksAt } from "../../lib/join/bridge";
import { noRuleWords } from "../../lib/join/dates";
import { ROW } from "../../lib/join/layout";
import { SIDES } from "../../lib/join/pairs";
import type { GraphReleases } from "../../lib/writtenAt";
import { LONG_FROM, PAD } from "../batch/measures";
import { BridgeRule } from "./BridgeFrame";
import { Edges } from "./Edges";
import { EqualNames, PencilBridge } from "./FormBridge";
import { RULE, UNDER_RULE, type Pencil } from "./formParts";
import { ListOfForm, type ListTold } from "./ListOfForm";
import type { Given } from "./useJoinLists";
import "../../styles/life.css";
import "../../styles/list-plate.css";
import "../../styles/list.css";
import "../../styles/join.css";

/** The least lines of a field, and those of one whose list has none of its own beside it. */
const LEAST = 12;
const LONG = 16;

/** Both fields are as high as the plate's rows: the lines of the longer list, and at least those of the example, so that
 *  the plate stands still while a list is begun. */
function heightOf(lists: readonly Given[], least: number): number {
  const lines = lists.map(({ source, read, list }) =>
    source.card || read.total > LONG_FROM ? LONG : (list.reading.rows.at(-1)?.line ?? 0) + 1,
  );
  return Math.min(Math.max(LEAST, least, ...lines), 2 * LONG_FROM) * ROW + 2 * PAD;
}

export function FormPlate({
  description,
  graph,
  given,
  pencil,
  least,
  placeholders,
  problems,
  told,
}: {
  description: GraphDescription;
  graph: GraphReleases;
  given: readonly [Given, Given];
  /** The example, while both fields are empty. */
  pencil: Pencil | null;
  /** The least lines of the fields. */
  least: number;
  /** What an empty field shows without the example. */
  placeholders: readonly string[];
  /** What a press of the button found missing. */
  problems: readonly (string | null)[];
  told: ListTold;
}) {
  const [a, b] = given;
  const banks = pencil?.banks ?? banksAt({ a: a.bank.bank, b: b.bank.bank }, description.releases, "a");
  const settled = a.bank.settled && b.bank.settled;
  const height = heightOf([a, b], least);
  return (
    <div
      className="list-plate join-plate"
      data-pencil={pencil ? true : undefined}
      style={{ "--field-top": `${String(RULE + UNDER_RULE)}px` } as CSSProperties}
    >
      {given.map((one, at) => {
        const side = SIDES[at] ?? "a";
        return (
          <ListOfForm
            key={side}
            at={at}
            given={one}
            example={pencil?.heads[side] ?? null}
            organism={description.organism}
            graph={graph}
            placeholder={(pencil?.names[side] ?? placeholders).join("\n")}
            problem={problems[at] ?? null}
            height={height}
            told={told}
          />
        );
      })}
      <div className="join-plate__rule">
        <BridgeRule
          description={description}
          banks={banks}
          why={!pencil && settled && !banks.releases ? noRuleWords(banks) : null}
        >
          {(frame) => (
            <div style={{ minHeight: frame.gutter ? UNDER_RULE + height : 0 }}>
              <svg className="rule__through" width={frame.width} height="100%" aria-hidden="true">
                <Edges banks={banks} frame={frame} height="100%" />
              </svg>
              {pencil ? <PencilBridge pencil={pencil} frame={frame} /> : <EqualNames a={a} b={b} frame={frame} />}
            </div>
          )}
        </BridgeRule>
      </div>
    </div>
  );
}
