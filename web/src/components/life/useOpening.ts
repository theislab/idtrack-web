// A drawing that opens (DESIGN.md, "The opened drawing"): the steps its address holds, what the api says of its genes,
// and what a press does. The address is the only place the steps are kept, so that a link, Back and a reload show the
// same drawing. The figure that holds the drawing asks for it once and hands it to the drawing (LifeDrawing.tsx), to the
// line of its steps (OpenedSteps.tsx) and to its picture.
import { useCallback, useEffect, useMemo, useRef, useSyncExternalStore } from "react";
import { announce } from "../../lib/announce";
import { storeOf, wantKey } from "../../lib/life/known";
import type { LifeGraph, LifeModel } from "../../lib/life/model";
import { openedBy, openedSentences, stepsWithout, type Opened, type Press } from "../../lib/life/open";
import { OPEN, readSteps, withSteps, writeSteps, type Step } from "../../lib/life/steps";
import type { Waiting } from "../../lib/recovery";
import { navigate, useLocation } from "../../lib/router";
import { useNear } from "../../lib/useNear";

export interface Opening {
  opened: Opened | null;
  /** The api could not say what a step adds: ask it again; or why it has not said it yet. */
  retry: (() => void) | null;
  waits: Waiting | null;
  press: (press: Press) => void;
  close: (steps: readonly Step[]) => void;
  closeAll: () => void;
  /** The address of an answer with what is opened, as the page's own drawing keeps it: for a link, and for its picture. */
  at: (address: string) => string;
  /** The drawing's own element: what lies round its genes is asked when it is near the window. */
  near: ReturnType<typeof useNear>["ref"];
}

/** The page's address with the steps of one of its drawings, in a parameter of its own. */
function addressWith(parameter: string, steps: readonly Step[]): string {
  const url = new URL(window.location.href);
  if (steps.length) url.searchParams.set(parameter, writeSteps(steps));
  else url.searchParams.delete(parameter);
  return url.pathname + url.search + url.hash;
}

/** The parameter of the address that holds the steps of a drawing: the page's one drawing, or one of several, by name. */
const parameterOf = (name?: string) => (name === undefined ? OPEN : `${OPEN}-${name}`);

/** What is known of the genes round the drawings of one graph. */
function useKnown(description: LifeGraph) {
  const store = storeOf(description);
  const known = useSyncExternalStore(
    store.subscribe,
    () => store.known,
    () => store.known,
  );
  return { store, known };
}

/** What is opened of each of the drawings of one plate, for what the plate says of them all (its Key). */
export function useOpenedLives(rows: readonly { key: string; life: LifeModel }[], description: LifeGraph) {
  const { search } = useLocation();
  const { known } = useKnown(description);
  return useMemo(
    () =>
      rows.map(({ key, life }) => ({ life, opened: openedBy(life, readSteps(search.get(parameterOf(key))), known) })),
    [rows, search, known],
  );
}

/** The drawing of a life with what its address opened; `name`: which it is, on a page that holds several. */
export function useOpening(life: LifeModel | null, description: LifeGraph, name?: string): Opening {
  const parameter = parameterOf(name);
  const text = useLocation().search.get(parameter);
  const steps = useMemo(() => readSteps(text), [text]);
  const { store, known } = useKnown(description);
  const failures = useSyncExternalStore(
    store.subscribe,
    () => store.failed,
    () => store.failed,
  );
  const waiting = useSyncExternalStore(
    store.subscribe,
    () => store.waits,
    () => store.waits,
  );
  const { near, ref } = useNear(parameter);
  const opened = useMemo(() => (life ? openedBy(life, steps, known) : null), [life, steps, known]);
  const want = opened?.want ?? null;
  const asked = want ? wantKey(want) : null;
  const failed = asked !== null && failures.has(asked);
  // A step has a button that asks again; what lies round a drawing at rest has none.
  const stepped = (opened?.parts.length ?? 0) > 0;
  const wanted = useRef(want);
  useEffect(() => {
    wanted.current = want;
  });
  useEffect(() => {
    if (!near || asked === null || failed || !wanted.current) return;
    return store.ask(wanted.current, stepped ? 0 : 1);
  }, [store, near, asked, failed, stepped]);
  // What a press added is said once it is there.
  const said = useRef<number | null>(null);
  const parts = opened?.parts;
  useEffect(() => {
    const last = parts?.[parts.length - 1];
    if (said.current === null || !opened || !last || parts.length < said.current || last.waiting) return;
    said.current = null;
    announce(openedSentences({ ...opened, parts: [last] }).join(" "));
  }, [opened, parts]);
  const go = useCallback(
    (next: readonly Step[]) => {
      navigate(addressWith(parameter, next), { keep: true });
    },
    [parameter],
  );
  const close = useCallback(
    (closed: readonly Step[]) => {
      if (!opened) return;
      go(stepsWithout(opened, closed));
      announce("Closed.");
    },
    [opened, go],
  );
  const press = useCallback(
    (pressed: Press) => {
      if ("close" in pressed) {
        close(pressed.close);
        return;
      }
      const { add } = pressed;
      const alone = (step: Step) => step.kind === "path" || step.kind === "named";
      const held = (opened?.parts ?? []).map((part) => part.step).filter((step) => !(alone(add) && alone(step)));
      said.current = held.length + 1;
      go([...held, add]);
    },
    [opened, close, go],
  );
  const closeAll = useCallback(() => {
    go([]);
    announce("Closed.");
  }, [go]);
  const again = useCallback(() => {
    if (wanted.current) store.again(wanted.current);
  }, [store]);
  const at = useCallback((address: string) => withSteps(address, text), [text]);
  const retry = failed && stepped ? again : null;
  const waits = asked !== null && stepped ? (waiting.get(asked) ?? null) : null;
  return useMemo(
    () => ({ opened, retry, waits, press, close, closeAll, at, near: ref }),
    [opened, retry, waits, press, close, closeAll, at, ref],
  );
}
