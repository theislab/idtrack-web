// The lives of the names in the form of a list: each beside its own line of the field, in the field's order, as soon as
// the list is dated; on a phone, where the field stands apart, each under its name. The example has its answers too.
import { stretchesIn, type Answered } from "../../lib/list/outcome";
import { sinceOf, type PlateName } from "../../lib/list/plate";
import { nowOf } from "../../lib/list/words";
import type { RuleFrame } from "../figure/ReleaseRule";
import { Lane } from "./Lane";
import { columnsOf, LANE, LANE_UNDER, PAD, ROW } from "./measures";
import { isNews } from "./rowShape";

/** A row's height where the names stand over their lanes. */
const UNDER = 40;

export interface FormRow {
  name: PlateName;
  /** Its line in the field, from 0. */
  line: number;
  /** The recorded answer of an example. */
  answer?: Answered;
}

/** An example is asked for Ensembl's genes, and nothing in it is chosen. */
const EXAMPLE = {
  chosen: {},
  to: null,
  ask: { from: null, to: null, database: null, source: null, inference: true },
};

export function FormRows({
  rows,
  lines,
  to,
  frame: { width, gutter, scale },
}: {
  rows: readonly FormRow[];
  /** The lines of the field. */
  lines: number;
  to: number;
  frame: RuleFrame;
}) {
  const columns = columnsOf({ width, gutter });
  const height = gutter ? lines * ROW + 2 * PAD : rows.length * UNDER;
  return (
    <div className="list-rows" style={{ height }} aria-hidden="true">
      <svg width={width} height={height}>
        {rows.map(({ name, line, answer = null }, i) => {
          const stretches = stretchesIn(name.found, answer, EXAMPLE.chosen);
          return (
            <Lane
              key={name.place}
              stretches={stretches}
              since={sinceOf(stretches.own, answer, to)}
              scale={scale}
              y={gutter ? PAD + (line + 0.5) * ROW : i * UNDER + 28}
              height={gutter ? LANE : LANE_UNDER}
            />
          );
        })}
      </svg>
      {rows.map(({ name, line, answer }, i) => {
        const now = answer ? nowOf(answer, EXAMPLE) : null;
        const one = now && "gene" in now ? now : null;
        const changed = isNews(answer ?? null) || undefined;
        return gutter ? (
          one ? (
            <p key={name.place} className="list-rows__now" style={{ top: PAD + line * ROW, left: scale.x1 }}>
              <span className="list-row__name" data-changed={changed} style={{ width: columns.name }}>
                {one.gene.name}
              </span>
              {columns.id ? <span className="list-row__id mono">{one.id}</span> : null}
            </p>
          ) : null
        ) : (
          <p key={name.place} className="list-rows__under" style={{ top: i * UNDER }}>
            <bdi className="mono">{name.id}</bdi>
            <span className="list-row__name" data-changed={changed}>
              {one?.gene.name}
            </span>
          </p>
        );
      })}
    </div>
  );
}
