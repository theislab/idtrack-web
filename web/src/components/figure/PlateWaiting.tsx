// A plate whose marks are on their way (DESIGN.md, "The rule", Waiting): its rule stands in its final place at once, with
// the words of the question where they are known, and the page's foot stays under the window until the marks come (the
// lines through the plate with them, as long as what they pass). It asks for nothing: what is known of the organism is
// enough to draw it.
import { useRef, type ReactNode } from "react";
import { Button } from "../ui";
import { Caret } from "../v2/Menu";
import { usePlace } from "./arrival";
import { KeyGlyph } from "./KeyGlyph";
import { ReleaseRule, type ReleaseRuleProps } from "./ReleaseRule";

export function PlateWaiting({
  graph,
  posts,
  over,
  right,
  claim,
  picture = false,
  view,
  opens = false,
  className = "",
  children,
}: Pick<ReleaseRuleProps, "posts" | "right"> & {
  /** The organism's data (null: not known yet; the plate's room alone is held). */
  graph: ReleaseRuleProps["graph"] | null;
  /** The height of what will stand on the axis itself (`over` of the rule), whose room is held. */
  over?: number;
  /** What is drawn, where it is known and what comes has its signature line at its head (Plate.tsx,
   *  `headed`): the line is there from the first moment. */
  claim?: string | undefined;
  /** The plate that comes has a Picture menu: its room is held on that line, so that the claim stands still. */
  picture?: boolean;
  /** The words of the button that turns its view, whose room is held there too. */
  view?: string;
  /** The drawing that comes can be opened at its marks: the line of its steps (OpenedSteps.tsx) has its room from the
   *  first moment. */
  opens?: boolean;
  className?: string;
  /** What stands in the drawing's place already. */
  children?: ReactNode;
}) {
  const plate = useRef<HTMLElement>(null);
  usePlace(plate, true);
  const held = over === undefined ? undefined : { height: over, draw: () => null };
  const room = <div className="plate__room">{children}</div>;
  return (
    <figure className={`plate plate--waiting ${className}`} ref={plate} aria-busy="true">
      {claim === undefined ? null : (
        <figcaption className="plate__sign">
          <span className="plate__key plate__key--held" aria-hidden="true">
            <KeyGlyph />
            Key
          </span>
          {picture ? (
            <span className="menu__trigger plate__key--held" aria-hidden="true">
              Picture
              <Caret />
            </span>
          ) : null}
          {view ? (
            <Button className="plate__key--held" aria-hidden="true" disabled>
              {view}
            </Button>
          ) : null}
          <span className="plate__say">
            <span className="plate__claim">{claim}</span>
          </span>
        </figcaption>
      )}
      {opens ? (
        <div className="plate__controls">
          <div className="plate__steps" />
        </div>
      ) : null}
      <div className="plate__drawing">
        {graph ? (
          <ReleaseRule graph={graph} posts={posts} over={held} right={right} through={false}>
            {() => room}
          </ReleaseRule>
        ) : (
          room
        )}
      </div>
    </figure>
  );
}
