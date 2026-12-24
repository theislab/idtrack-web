// Lists joined through identifier history: the form, and at an address of its own the answer once it has come, so that
// Back leads from the answer to the lists. The join itself is made outside the page (lib/join/run.ts, lib/join/more.ts):
// it goes on while another page is shown, and lives as long as the page is open.
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { GraphDescription } from "../../api/types";
import { useFocusMove } from "../../lib/focus";
import { readAtRange, type AskedJoin } from "../../lib/join/form";
import { letterOf } from "../../lib/join/many";
import {
  addedOf,
  goOnWithAll,
  leaveAll,
  pendingOf,
  removeList,
  stageOf,
  stopAll,
  type GivenList,
} from "../../lib/join/more";
import { SIDES } from "../../lib/join/pairs";
import {
  forgetJoin,
  joinOf,
  startJoin,
  useJoinRun,
  type AddedList,
  type JoinBounds,
  type JoinRun,
} from "../../lib/join/run";
import { holdsJoin, packJoin, unpackJoin } from "../../lib/join/share";
import { rangeArgument } from "../../lib/list/date";
import { dropFragment, useFragment } from "../../lib/list/share";
import { nextAskOf } from "../../lib/recovery";
import { href, navigate, useLocation } from "../../lib/router";
import { useLimits } from "../../lib/vocabularyContext";
import { ErrorPanel } from "../ErrorPanel";
import { focusOfList } from "./formParts";
import { JoinForm } from "./JoinForm";
import { JoinFormWaiting } from "./JoinFormWaiting";
import { JoinProgress } from "./JoinProgress";
import { JoinResult } from "./JoinResult";
import { ManyResult } from "./ManyResult";
import { heldForm, isEmptyAt, layForm, saidAt, withPlace, without } from "./useJoinLists";

/** The bounds of a server that has not said its own yet: a small one's. */
const BOUND = 100;

const formOf = (organism: string) => href("/join", { organism });
const answerOf = (organism: string, id: number) => href("/join", { organism, join: id });

/** What the form held when the join of an organism was made of it. */
const made = new Map<string, string>();
const written = (organism: string) => {
  const { sources, settings } = heldForm(organism);
  return JSON.stringify([settings, sources.map(({ text, choice }) => [text, choice])]);
};
const madeOf = (organism: string) => made.set(organism, written(organism));
const isAsMade = (organism: string) => made.get(organism) === written(organism);

/** A join is shown on a page that was left and come back to: one on its way when it comes, and one that is done unless the
 *  form holds other lists by now. `id`: of the join, where the address names none. */
function useReturn(organism: string, id: number | null, state: JoinRun["state"] | null) {
  const arrived = useRef(false);
  useEffect(() => {
    if (arrived.current) return;
    arrived.current = true;
    if (id !== null && (state === "running" || (state === "done" && isAsMade(organism))))
      navigate(answerOf(organism, id), { replace: true, keep: true });
  }, [organism, id, state]);
}

/** An address that holds a join: the form is filled with its lists and pressed once. The address of the answer then takes
 *  its place. `ready`: the server has said what it takes. */
function useOpenedJoin(organism: string, ready: boolean) {
  const fragment = useFragment();
  const [cut, setCut] = useState(false);
  const [opened, setOpened] = useState({ n: 0, press: false });
  useEffect(() => {
    if (!holdsJoin(fragment) || !ready) return;
    let current = true;
    void unpackJoin(fragment).then((shared) => {
      if (!current) return;
      setCut(shared?.organism !== organism);
      if (shared?.organism !== organism) return;
      forgetJoin(organism);
      layForm(organism, shared);
      setOpened(({ n }) => ({ n: n + 1, press: true }));
      dropFragment();
      navigate(formOf(organism), { replace: true });
    });
    return () => {
      current = false;
    };
  }, [fragment, ready, organism]);
  return { opening: holdsJoin(fragment) && !cut, cut, setCut, opened, setOpened };
}

/** Why an address does not show its join: it came without its end, or the join went with its page. */
function JoinNotice({ cut, gone }: { cut: boolean; gone: boolean }) {
  if (!cut && !gone) return null;
  return (
    <p className="notice" role="status">
      {cut
        ? "That address is incomplete: it may have been cut on its way. Ask for the files of the lists instead."
        : "A join is kept only while its page is open. Join the lists again to have it back."}
    </p>
  );
}

export function JoinView({
  description,
  head,
  over,
}: {
  description: GraphDescription;
  /** The page's own head, over the form; an answer has its own. */
  head: ReactNode;
  /** What stands over an answer. */
  over: ReactNode;
}) {
  const { organism, releases, synonyms_until, content_digest: digest } = description;
  const run = useJoinRun(organism);
  const stage = useMemo(() => (run ? stageOf(run) : null), [run]);
  const limits = useLimits();
  const bounds = useMemo(
    (): JoinBounds => ({
      join: limits?.join_max ?? BOUND,
      batch: limits?.batch_max ?? BOUND,
      readings: limits?.join_readings_max ?? BOUND,
      releases,
      synonyms_until,
      digest,
    }),
    [limits, releases, synonyms_until, digest],
  );
  /** The join whose answer the address names. */
  const named = useLocation().search.get("join");
  const shown = run !== null && named === String(run.id);
  const answered = shown && stage?.state === "done" && run.answer !== null && run.at !== null;
  const area = useRef<HTMLDivElement>(null);
  const moveFocus = useFocusMove();
  const { opening, cut, setCut, opened, setOpened } = useOpenedJoin(organism, limits !== null);

  useReturn(organism, run && named === null && !opening ? run.id : null, stage?.state ?? null);

  /** The join pressed for in this view: its failure takes the focus once, its answer whenever it comes. */
  const followed = useRef<"no" | "pressed" | "waited for">("no");
  /** The answer asked for in this view: its lines grow over once, and not again when it is come back to. */
  const [fresh, setFresh] = useState(false);
  const state = stage?.state ?? null;
  const error = stage?.error ?? null;
  useEffect(() => {
    if (followed.current === "no" || (state !== "done" && state !== "failed")) return;
    if (state === "failed" && followed.current === "waited for") return;
    followed.current = error && nextAskOf(error) ? "waited for" : "no";
    // Asked again from its own notice, and failed again: the reader is there already.
    if (state === "failed" && area.current?.querySelector('[role="alert"]')?.contains(document.activeElement)) return;
    // The answer takes the form's place, and is read from its title on.
    if (state === "done") window.scrollTo({ top: 0 });
    moveFocus(() => area.current, '#join-summary, [role="alert"] .notice__title');
  }, [state, error, moveFocus]);
  const follow = () => {
    setFresh(true);
    followed.current = "pressed";
  };
  /** A list was left out of the answer: its button is gone, and the reader goes on from the title. */
  const left = useRef(false);
  const further = run?.more.length;
  useEffect(() => {
    if (!left.current) return;
    left.current = false;
    moveFocus(() => area.current, "#join-summary");
  }, [further, moveFocus]);
  const start = (
    asked: AskedJoin,
    more: readonly AddedList[],
    { anew = false, replace = false }: { anew?: boolean; replace?: boolean } = {},
  ) => {
    follow();
    setCut(false);
    setOpened((was) => ({ ...was, press: false }));
    startJoin(organism, asked, bounds, { more, anew });
    madeOf(organism);
    const begun = joinOf(organism);
    if (begun) navigate(answerOf(organism, begun.id), { replace, keep: true });
  };
  const again = () => {
    if (!run) return;
    const more = run.more.map(({ own, run: { list, ask, date, chosen } }) =>
      addedOf(organism, run.asked.request, { own, list, from: ask.from, date, chosen }),
    );
    start(run.asked, more, { anew: true, replace: true });
  };
  const goOn = () => {
    follow();
    goOnWithAll(organism, bounds);
  };
  /** The form, with the focus on one of its lists. */
  const toForm = (at: number) => {
    setFresh(false);
    navigate(formOf(organism), { top: true });
    window.scrollTo({ top: 0 });
    moveFocus(() => area.current, focusOfList(at));
  };
  const toAnswer = (id: number) => {
    navigate(answerOf(organism, id), { top: true });
    window.scrollTo({ top: 0 });
    moveFocus(() => area.current, "#join-summary");
  };
  const add = () => {
    const form = heldForm(organism);
    const last = form.settings.lists.length - 1;
    const wider = isEmptyAt(form, last) ? form : withPlace(form);
    layForm(organism, wider);
    toForm(wider.settings.lists.length - 1);
  };
  if (opening)
    return (
      <div ref={area} className="join">
        {head}
        <JoinFormWaiting />
      </div>
    );
  const { answer, at } = run ?? { answer: null, at: null };
  const pending = run && pendingOf(run.more);
  const toEdit = () => {
    toForm(0);
  };
  return (
    <div ref={area} className="join">
      {answered && answer && at !== null ? (
        <>
          {over}
          {run.more.length ? (
            <ManyResult
              join={run}
              answer={answer}
              at={at}
              description={description}
              link={() => packJoin(run)}
              onAdd={add}
              onAgain={again}
              onRemove={(id) => {
                const place = run.more.findIndex((one) => one.run.id === id);
                left.current = true;
                removeList(organism, id, bounds);
                layForm(organism, without(heldForm(organism), place + SIDES.length));
                madeOf(organism);
              }}
              onEdit={toEdit}
            />
          ) : (
            <JoinResult
              key={run.id}
              description={description}
              asked={run.asked}
              answer={answer}
              at={at}
              arriving={fresh}
              link={() => packJoin(run)}
              onAdd={add}
              onAgain={again}
              onReadAt={(side, range) => {
                const written = String(rangeArgument(range));
                layForm(organism, saidAt(heldForm(organism), SIDES.indexOf(side), { written }));
                start(readAtRange(run.asked, side, range), [], { replace: true });
              }}
              onEdit={toEdit}
            />
          )}
        </>
      ) : (
        <>
          {head}
          <JoinNotice cut={cut} gone={named !== null && !shown} />
          <JoinForm
            key={opened.n}
            description={description}
            press={opened.press}
            joining={state === "running"}
            progress={
              run ? (
                <JoinProgress
                  join={run}
                  onStop={() => {
                    stopAll(organism);
                  }}
                  onGoOn={goOn}
                />
              ) : null
            }
            onJoin={(asked, more: GivenList[]) => {
              start(
                asked,
                more.map((one) => addedOf(organism, asked.request, one)),
                { replace: opened.press },
              );
            }}
            onChange={() => {
              leaveAll(organism);
              setCut(false);
              // The address of a join that is no longer made names nothing.
              if (named !== null) navigate(formOf(organism), { replace: true, keep: true });
            }}
            onBack={
              run && state === "done"
                ? () => {
                    toAnswer(run.id);
                  }
                : null
            }
          />
          {error ? (
            <div className="join-fault">
              <ErrorPanel
                error={error}
                context={pending ? `List ${letterOf(pending.at + SIDES.length)}` : "The join"}
                onRetry={goOn}
              />
            </div>
          ) : null}
        </>
      )}
    </div>
  );
}
