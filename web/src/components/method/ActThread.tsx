// The five acts of Method's play as one row of tabs, in the tab row's look (a line under the act in view): a press on
// an act shows it finished, the arrow keys move between the acts and choose (automatic activation), Home and End go to
// the ends. A play moves the line along the acts as it plays them; the act in view is the one the address names.
import { useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import { ACT_NAMES, ACTS } from "../../lib/method/play";
import type { Stage } from "../../lib/method/cases";

export function ActThread({
  act,
  onChoose,
  panelId,
}: {
  act: Stage;
  onChoose: (act: Stage) => void;
  /** The act's panel, which the tabs control. */
  panelId: string;
}) {
  const at = ACTS.indexOf(act);
  const list = useRef<HTMLDivElement>(null);
  const [bar, setBar] = useState<{ left: number; width: number } | null>(null);
  useLayoutEffect(() => {
    const element = list.current?.querySelector<HTMLElement>(`[data-act="${act}"]`);
    if (!element) return;
    const measure = () => {
      setBar({ left: element.offsetLeft, width: element.offsetWidth });
    };
    measure();
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(measure);
    observer?.observe(element);
    return () => {
      observer?.disconnect();
    };
  }, [act]);
  const go = (i: number) => {
    const next = ACTS[(i + ACTS.length) % ACTS.length];
    if (!next) return;
    if (next !== act) onChoose(next);
    list.current?.querySelector<HTMLElement>(`[data-act="${next}"]`)?.focus();
  };
  const onKey = (event: KeyboardEvent) => {
    const keys: Record<string, number> = { ArrowRight: at + 1, ArrowLeft: at - 1, Home: 0, End: ACTS.length - 1 };
    const to = keys[event.key];
    if (to === undefined) return;
    event.preventDefault();
    go(to);
  };
  return (
    <div className="tabs acts">
      <div className="tabs__list" role="tablist" aria-label="The acts of the play" ref={list}>
        {ACTS.map((a) => {
          const selected = a === act;
          return (
            <button
              key={a}
              type="button"
              role="tab"
              className="tabs__tab"
              data-act={a}
              aria-selected={selected}
              aria-controls={panelId}
              tabIndex={selected ? 0 : -1}
              onClick={() => {
                if (a !== act) onChoose(a);
              }}
              onKeyDown={onKey}
            >
              <span className="tabs__label">{ACT_NAMES[a]}</span>
            </button>
          );
        })}
        {bar ? <span className="tabs__bar" aria-hidden="true" style={{ left: bar.left, width: bar.width }} /> : null}
      </div>
    </div>
  );
}
