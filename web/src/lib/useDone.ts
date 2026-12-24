// A press that does something at once and says so for a moment: a copy, a saved file, or why it did not happen.
import { useEffect, useRef, useState } from "react";

/** How long "Copied" or "Saved" stands. */
const SAID_MS = 1600;

export type Done = "idle" | "done" | "failed";

export function useDone(): { state: Done; run: (act: () => Promise<void> | void) => void } {
  const [state, setState] = useState<Done>("idle");
  const timer = useRef(0);
  useEffect(
    () => () => {
      window.clearTimeout(timer.current);
    },
    [],
  );
  const say = (next: Done) => {
    setState(next);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      setState("idle");
    }, SAID_MS);
  };
  const run = (act: () => Promise<void> | void) => {
    // A press on an insecure page finds no clipboard and throws at once: that is a failure like any other.
    void Promise.resolve()
      .then(act)
      .then(
        () => {
          say("done");
        },
        () => {
          say("failed");
        },
      );
  };
  return { state, run };
}
