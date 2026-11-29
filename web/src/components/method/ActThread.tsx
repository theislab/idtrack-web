// The five acts of Method's play as five knots on one thread: the act in hand filled, the acts played in ink, those
// ahead in the context's ink, the thread to a knot in ink once that knot is played. It is one control, a slider over
// the acts ("Act 2 of 5: Walk"): the arrow keys, Home and End choose an act, a press on a knot chooses it, and the act
// chosen stands finished. The act's name stands under its knot from 640 px, the act in hand's alone on a phone.
import type { KeyboardEvent } from "react";
import { ACT_NAMES, ACTS } from "../../lib/method/play";
import type { Stage } from "../../lib/method/cases";

export function ActThread({
  act,
  onChoose,
  panelId,
}: {
  act: Stage;
  onChoose: (act: Stage) => void;
  /** The act's panel, which the thread controls. */
  panelId: string;
}) {
  const at = ACTS.indexOf(act);
  const go = (i: number) => {
    const next = ACTS[Math.max(0, Math.min(ACTS.length - 1, i))];
    if (next && next !== act) onChoose(next);
  };
  const onKey = (event: KeyboardEvent) => {
    const keys: Record<string, number> = {
      ArrowRight: at + 1,
      ArrowUp: at + 1,
      ArrowLeft: at - 1,
      ArrowDown: at - 1,
      Home: 0,
      End: ACTS.length - 1,
    };
    const to = keys[event.key];
    if (to === undefined) return;
    event.preventDefault();
    go(to);
  };
  return (
    <div
      className="acts"
      role="slider"
      tabIndex={0}
      aria-label="The act of the play"
      aria-valuemin={1}
      aria-valuemax={ACTS.length}
      aria-valuenow={at + 1}
      aria-valuetext={`Act ${String(at + 1)} of ${String(ACTS.length)}: ${ACT_NAMES[act]}`}
      aria-controls={panelId}
      onKeyDown={onKey}
    >
      {ACTS.map((a, i) => {
        const state = i === at ? "now" : i < at ? "played" : "ahead";
        return (
          // A knot answers a press; the slider is the one control the keyboard and assistive technology use.
          // eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions -- the slider holds the keys
          <span
            key={a}
            className={`acts__knot acts__knot--${state}`}
            data-act={a}
            onClick={() => {
              go(i);
            }}
          >
            <span className="acts__thread" aria-hidden="true" />
            <span className="acts__mark" aria-hidden="true" />
            <span className="acts__name" aria-hidden="true">
              {ACT_NAMES[a]}
            </span>
          </span>
        );
      })}
    </div>
  );
}
