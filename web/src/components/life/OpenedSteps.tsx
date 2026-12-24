// The steps by which a drawing was opened, in one line over it (DESIGN.md, "The opened drawing"): each closes at a press,
// and one press closes them all. Before the first, the first drawing of a visit says there that its marks can be pressed.
import { useEffect, useId, useSyncExternalStore, type MouseEvent } from "react";
import { leadsOn, type Opened } from "../../lib/life/open";
import { stepText } from "../../lib/life/steps";
import { href } from "../../lib/router";
import { Button, Link } from "../ui";
import { AskedAgain } from "../Waits";
import type { Opening } from "./useOpening";

/** Which drawing tells the reader that its marks can be pressed, by its id: the first of a visit whose marks can, until
 *  one was pressed. */
const telling = {
  by: null as string | null,
  views: new Set<() => void>(),
  subscribe: (view: () => void) => {
    telling.views.add(view);
    return () => {
      telling.views.delete(view);
    };
  },
  say(by: string) {
    telling.by = by;
    for (const view of [...telling.views]) view();
  },
};
const DONE = "";

function useTells(ready: boolean): boolean {
  const id = useId();
  useEffect(() => {
    if (ready && telling.by === null) telling.say(id);
  }, [ready, id]);
  return useSyncExternalStore(
    telling.subscribe,
    () => telling.by === id,
    () => false,
  );
}

const CloseGlyph = () => (
  <svg className="close-glyph" viewBox="0 0 8 8" width="8" height="8" aria-hidden="true" focusable="false">
    <path d="M1 1L7 7M7 1L1 7" />
  </svg>
);

/** What the first drawing of a visit in which a mark leads on says of its marks, once they can be pressed, in the room it
 *  keeps; over several drawings of one plate, for all of them. */
export function OpeningHint({
  lives,
  more = false,
}: {
  lives: readonly { opened: Opened | null }[];
  /** The plate has marks beside its lives that lead on. */
  more?: boolean | undefined;
}) {
  const known = lives.filter(({ opened }) => opened !== null && opened.want === null);
  const tells = useTells(known.length > 0 && (more || known.some(({ opened }) => opened && leadsOn(opened))));
  return <p className="plate__steps life-steps">{tells ? "Press a mark with a plus to see more." : null}</p>;
}

/** A step closed by the keyboard hands the focus on: to the step beside it, else to the drawing's mark in turn. */
function handOn({ currentTarget: button, detail }: MouseEvent<HTMLButtonElement>, all = false): void {
  if (detail > 0) return;
  const item = button.closest("li");
  const beside = all ? null : (item?.nextElementSibling ?? item?.previousElementSibling)?.querySelector("button");
  const mark = button.closest(".fate, .life-row, .plate")?.querySelector<SVGElement>('.life__hit[tabindex="0"]');
  (beside ?? mark)?.focus();
}

/** The steps of a drawing; before the first, `hint` keeps their room and says once what a press does (none for a drawing
 *  among several on one plate, which says it for all of them). */
export function OpenedSteps({
  opening,
  organism,
  hint = true,
  more,
}: {
  opening: Opening;
  organism: string;
  hint?: boolean;
  more?: boolean | undefined;
}) {
  const { opened, retry, waits, close, closeAll } = opening;
  const parts = opened?.parts ?? [];
  const opens = parts.length > 0;
  useEffect(() => {
    if (opens && telling.by !== DONE) telling.say(DONE);
  }, [opens]);
  if (!opens) return hint ? <OpeningHint lives={[opening]} more={more} /> : null;
  return (
    <div className="plate__steps life-steps" role="group" aria-label="What is opened in the drawing">
      <ul className="life-steps__list">
        {parts.map(({ step, words, waiting }, i) => (
          <li key={`${stepText(step)} ${String(i)}`} aria-busy={waiting || undefined}>
            <button
              type="button"
              className="life-steps__step"
              aria-label={`Close: ${words}`}
              onClick={(event) => {
                handOn(event);
                close([step]);
              }}
            >
              {words}
              <CloseGlyph />
            </button>
            {step.kind === "named" ? (
              <Link to={href("/names", { organism, name: step.name })}>{step.name}, release by release</Link>
            ) : null}
          </li>
        ))}
      </ul>
      {parts.length > 1 ? (
        <button
          type="button"
          className="life-steps__step life-steps__step--all"
          onClick={(event) => {
            handOn(event, true);
            closeAll();
          }}
        >
          Close all
          <CloseGlyph />
        </button>
      ) : null}
      {retry ? (
        <span className="life-steps__failed" role="alert">
          The server could not answer. <Button onClick={retry}>Ask again</Button>
        </span>
      ) : parts.some(({ waiting }) => waiting) ? (
        <span key={waits?.said} className="life-steps__asking" role="status">
          {waits ? (
            <>
              {waits.said} It is <AskedAgain waiting={waits} />.
            </>
          ) : (
            "Asking the API…"
          )}
        </span>
      ) : null}
    </div>
  );
}
