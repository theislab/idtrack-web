// What the form and the answer of two lists share (DESIGN.md, "Several lists"), so that nothing moves between them: the head
// of each list over its end of the plate, and the rule of the releases from the one date to the other. Lists between
// which no release lies for certain cross without a rule, and the plate says why.
import { useMemo, type ReactNode } from "react";
import type { GraphDescription } from "../../api/types";
import type { Banks } from "../../lib/join/bridge";
import { EDGE } from "../../lib/join/layout";
import { SHEET, type Held } from "../../lib/printing";
import { NO_DATES } from "../../lib/releaseDates";
import { gutterOf, ruleSpan } from "../figure/gutter";
import { OnSheets, ReleaseRule, type RuleFrame } from "../figure/ReleaseRule";
import { releaseScale } from "../figure/releases";
import { layoutRule } from "../figure/rule";
import { useWidth } from "../../lib/useWidth";
import { Edges } from "./Edges";
import { RULE } from "./formParts";
import "../../styles/join.css";

/** What the rule takes from over its axis, where the washes of the lists begin, to its foot. */
function fromOver({ scale }: RuleFrame): number {
  const { height, over } = layoutRule({ scale, bands: [], dates: NO_DATES, over: EDGE });
  return height - over.top;
}

/** A list over its end of the plate: its letter and what it holds, its date in the face of the titles, and under that
 *  where it is read. */
export function BankHead({
  letter,
  size,
  date,
  field,
  children,
}: {
  /** The letter of the list. */
  letter: string;
  size?: ReactNode;
  date: string;
  /** The id of the field whose label it is (the form's). */
  field?: string | undefined;
  children?: ReactNode;
}) {
  const name = `List ${letter}`;
  return (
    <div className="bridge-head">
      <div className="bridge-head__list">
        {field === undefined ? <strong>{name}</strong> : <label htmlFor={field}>{name}</label>} {size}
      </div>
      <p className="bridge-head__date">{date}</p>
      {children}
    </div>
  );
}

/** The rule from date to date: the later list's names stand in as much room as the earlier's. `why`: what is said where the rule is not (null: nothing yet, while the lists are dated). */
export function BridgeRule({
  description,
  banks,
  why,
  children,
}: {
  description: GraphDescription;
  banks: Banks;
  why: string | null;
  /** The rows, once the frame is measured. */
  children: (frame: RuleFrame) => ReactNode;
}) {
  const rows = (frame: RuleFrame) => (frame.width > 0 ? children(frame) : null);
  if (!banks.releases)
    return (
      <>
        <p className="bridge__why" style={{ minHeight: RULE }}>
          {why}
        </p>
        <OnSheets draw={(held) => <Unruled held={held}>{rows}</Unruled>} />
      </>
    );
  return (
    <ReleaseRule
      graph={description}
      releases={banks.releases}
      right={gutterOf}
      over={{ height: EDGE, draw: (frame) => <Edges banks={banks} frame={frame} height={fromOver(frame)} /> }}
    >
      {rows}
    </ReleaseRule>
  );
}

/** The frame of lists that cross without a rule: the names stand where they would beside one. */
function Unruled({ held, children }: { held: Held; children: (frame: RuleFrame) => ReactNode }) {
  const { ref, width } = useWidth<HTMLDivElement>(0, SHEET[held]);
  const frame = useMemo((): RuleFrame => {
    const { gutter, x0, x1 } = ruleSpan(width, 0, { beside: gutterOf(width) });
    return { width, gutter, scale: releaseScale([], x0, x1) };
  }, [width]);
  return (
    <div className={`sheet-${held}`} ref={ref}>
      {children(frame)}
    </div>
  );
}
