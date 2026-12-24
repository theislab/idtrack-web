// A menu of actions (a figure's picture to take away, an answer to take along): each a line that says what it does, what
// of, and for a moment that it is done; the menu closes behind it.
import { useEffect, useRef, useState } from "react";
import { browserOffline } from "../../api/client";
import { Menu } from "./Menu";
import "../../styles/actions.css";

export interface MenuAction {
  key: string;
  label: string;
  /** What it gives ("PNG"), at the line's end. */
  note?: string;
  /** What it says once done ("Copied", "Saved"). */
  done: string;
  run: () => Promise<void> | void;
}

type Said = { action: string; state: "working" | "done" | "failed" | "offline" } | null;

export function ActionMenu({
  trigger,
  label,
  groups,
}: {
  trigger: string;
  label: string;
  /** The actions, those of one kind together. */
  groups: readonly (readonly MenuAction[])[];
}) {
  const [said, setSaid] = useState<Said>(null);
  const timer = useRef(0);
  useEffect(
    () => () => {
      window.clearTimeout(timer.current);
    },
    [],
  );
  return (
    <Menu
      trigger={trigger}
      label={label}
      className="actions"
      onOpenChange={() => {
        // Closed before its time, it is not closed again once it is open anew.
        window.clearTimeout(timer.current);
        setSaid(null);
      }}
    >
      {(close) =>
        groups
          .filter((actions) => actions.length)
          .map((actions) => (
            <ul className="actions__list" key={actions[0]?.key}>
              {actions.map(({ key, label: words, note = "", done, run }) => {
                const state = said?.action === key ? said.state : null;
                return (
                  <li key={key}>
                    <button
                      type="button"
                      className="actions__one"
                      disabled={said?.state === "working"}
                      onClick={() => {
                        // The menu closes a moment after the last press, never under this one for the sake of the one
                        // before.
                        window.clearTimeout(timer.current);
                        setSaid({ action: key, state: "working" });
                        // Within the press itself, as the clipboard asks.
                        new Promise<void>((resolve) => {
                          resolve(run());
                        }).then(
                          () => {
                            setSaid({ action: key, state: "done" });
                            timer.current = window.setTimeout(close, 900);
                          },
                          () => {
                            setSaid({ action: key, state: browserOffline() ? "offline" : "failed" });
                          },
                        );
                      }}
                    >
                      <span>{words}</span>
                      <span className="actions__state" role="status">
                        {state === "done"
                          ? done
                          : state === "failed"
                            ? "Did not work"
                            : state === "offline"
                              ? "Offline: try again later"
                              : state === "working"
                                ? "…"
                                : note}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          ))
      }
    </Menu>
  );
}
