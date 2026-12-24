// The server's load, out of the way while the server is well (DESIGN.md, "The server's load"). "Server busy" stands in the
// masthead only while a search would wait. It and the footer's "Server load" open one card under them: how the server
// does, in a sentence, and how long an answer takes now. Everything else `/status` measures is in its answer, one link
// away, and README.md ("The server's load") says what each number means.
import { useEffect, useId, useState, type ReactNode } from "react";
import { answerTimes, clock, isStale, monitorState, OPEN_INTERVAL_MS, STATE_WORDS, stateSentence } from "../lib/load";
import { loadStore, useLoad, type LoadSnapshot } from "../lib/loadStore";
import { CloseButton, Surface } from "./v2/Surface";

/** A press that opens the card "Server load". */
export function ServerLoadButton({
  className,
  rootClassName = "",
  label,
  onOpenChange,
  children,
}: {
  className: string;
  /** The class of what holds the button and the card, where the page places it. */
  rootClassName?: string;
  label?: string;
  onOpenChange?: (open: boolean) => void;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <Surface
      className="info-panel"
      rootClassName={rootClassName}
      labelledBy={`${id}-title`}
      describedBy={`${id}-text`}
      onOpenChange={onOpenChange}
      button={(props) => (
        <button type="button" {...props} className={className} aria-haspopup="dialog" aria-label={label}>
          {children}
        </button>
      )}
    >
      {({ close }) => <LoadCard id={id} close={close} />}
    </Surface>
  );
}

/** "Server busy", while a search would wait: two answers of `/status` in a row that find no worker free, so that a
 *  moment's work never makes the word blink; gone with the first answer that finds one, or once the card it opened is
 *  closed. In a masthead without the room for the words its warning's triangle stands for them (masthead.css). */
export function ServerBusy({ className }: { className: string }) {
  const { busy } = useLoad();
  const [open, setOpen] = useState(false);
  if (!busy && !open) return null;
  return (
    <ServerLoadButton
      className={className}
      rootClassName="mast__busy"
      label="Server busy: a search may wait; open the server’s load"
      onOpenChange={setOpen}
    >
      <svg className="mast__busy-sign" viewBox="0 0 10 10" width="12" height="12" aria-hidden="true">
        <path d="M5 0.8 L9.4 9 L0.6 9 Z" fill="currentColor" />
      </svg>
      <span className="mast__busy-words">Server busy</span>
    </ServerLoadButton>
  );
}

/** What the card says. While it stands the page asks `/status` more often (lib/loadStore.ts). */
function LoadCard({ id, close }: { id: string; close: () => void }) {
  const snapshot = useLoad();
  const { latest, failure, late } = snapshot;
  const state = monitorState(latest, failure?.kind ?? null, late !== null);
  useEffect(() => {
    loadStore.setOpen(true);
    return () => {
      loadStore.setOpen(false);
    };
  }, []);
  return (
    <>
      <div className="info-panel__head">
        <h2 className="info-panel__title" id={`${id}-title`}>
          Server load
        </h2>
        <CloseButton onClick={close} />
      </div>
      <div className="info-panel__text" id={`${id}-text`}>
        <p className={`load-state load-state--${state}`}>
          <strong>{STATE_WORDS[state]}.</strong> {stateSentence(state, latest?.status ?? null)}
        </p>
        {/* A reading that is not current shows no number: the line under it says when the last answer came. */}
        {latest && !isStale(state) ? <p>{answerTimes(latest.status)}</p> : null}
        <Asked snapshot={snapshot} />
      </div>
      <p className="info-panel__more">
        <a href="/api/v1/status">All measurements, as JSON</a>
      </p>
    </>
  );
}

/** Of a reading that is not current: when `/status` was asked, the server's words where they add to the state's (a
 *  refusal's, an answer this page cannot read), when the last answer came, and when the page asks again. */
function Asked({ snapshot: { latest, failure, late } }: { snapshot: LoadSnapshot }) {
  const since = failure?.at ?? late?.since;
  if (since === undefined) return null;
  const parts = [
    `Asked at ${clock(since)}`,
    failure && failure.kind !== "unreachable" ? failure.message : null,
    latest ? `the last answer at ${clock(latest.receivedAt)}` : null,
    failure ? `asks again at ${clock(failure.retryAt ?? failure.at + OPEN_INTERVAL_MS)}` : null,
  ];
  return <p role="status">{parts.filter(Boolean).join(" · ")}</p>;
}
