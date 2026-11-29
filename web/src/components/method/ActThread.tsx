// The five acts of Method's play as five knots on one thread (a tab list: the act in hand filled, the acts played in
// ink, those ahead in the context's ink; the thread between two knots in ink once the later is played). A press, the
// arrow keys, Home and End choose an act, which stands finished. Each knot is named by its number and its act for
// assistive technology; the act's name stands under its knot from 640 px, the act in hand's alone on a phone.
import { useRef, type KeyboardEvent } from "react";
import { ACTS } from "../../lib/method/play";
import type { Stage } from "../../lib/method/cases";

/** The words of each act's knot (its tab). */
export const ACT_NAMES: Record<Stage, string> = {
  read: "Read",
  walk: "Walk",
  bridge: "Bridge",
  rank: "Rank",
  answer: "Answer",
};

export function ActThread({
  act,
  onChoose,
  panelId,
}: {
  act: Stage;
  onChoose: (act: Stage) => void;
  /** The act's panel, which the knots control. */
  panelId: string;
}) {
  const list = useRef<HTMLDivElement>(null);
  const at = ACTS.indexOf(act);
  const go = (i: number) => {
    const next = ACTS[Math.max(0, Math.min(ACTS.length - 1, i))];
    if (!next) return;
    onChoose(next);
    list.current?.querySelectorAll<HTMLButtonElement>('[role="tab"]')[ACTS.indexOf(next)]?.focus();
  };
  const onKey = (event: KeyboardEvent) => {
    const keys: Record<string, number> = { ArrowRight: at + 1, ArrowLeft: at - 1, Home: 0, End: ACTS.length - 1 };
    const to = keys[event.key];
    if (to === undefined) return;
    event.preventDefault();
    go(to);
  };
  return (
    <div className="acts" role="tablist" aria-label="The acts of the play" ref={list} onKeyDown={onKey}>
      {ACTS.map((a, i) => {
        const state = i === at ? "now" : i < at ? "played" : "ahead";
        return (
          <button
            key={a}
            type="button"
            role="tab"
            id={`act-${a}`}
            aria-selected={i === at}
            aria-controls={panelId}
            tabIndex={i === at ? 0 : -1}
            className={`acts__knot acts__knot--${state}`}
            onClick={() => {
              onChoose(a);
            }}
          >
            <span className="acts__thread" aria-hidden="true" />
            <span className="acts__mark" aria-hidden="true" />
            <span className="acts__name">
              <span className="visually-hidden">{i + 1}. </span>
              {ACT_NAMES[a]}
            </span>
          </button>
        );
      })}
    </div>
  );
}
