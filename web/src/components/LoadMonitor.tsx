// The server's load, shown quietly in the masthead (built on `GET /api/v1/status`): a state dot, its shape and colour
// the state; from 1280 px its subject, "Server", and the two readings at rest beside it in the quiet ink (CPU against
// the workers' capacity, "full" from 100 %, and the server's memory; a dash at their widths until the first answer),
// with no box, line or motion; from 641 px the state's word whenever it is not ok. The trigger is as wide as what it
// shows, no room held for another state; a value changes in place, in a figure of fixed width; it is the first of the
// masthead's tools, so that its word, coming or going, moves no other tool. It is a button: pointing shows nothing
// more, and a press opens the panel "Server load" (loaded on first open, fetched beforehand once the page is idle),
// which holds the readings at every width. A reading that is not current (the request of /status is late, refused, unreadable or unanswered) is
// drawn in the quiet ink and says since when it is old.
import { Suspense, useCallback, useEffect, useId, useRef, useState } from "react";
import { whenIdle } from "../lib/idle";
import { lazyPart } from "../lib/lazyPart";
import { capacityShare, clock, gib, isStale, monitorState, percent, STATE_WORDS, type LoadState } from "../lib/load";
import { loadStore, useLoad, type LoadSnapshot } from "../lib/loadStore";
import type { StatusResponse } from "../api/types";
import { useLocation } from "../lib/router";
import { ErrorBoundary } from "./ErrorBoundary";
import { useExit } from "./v2/useExit";
import "../styles/load.css";

const LoadPanel = lazyPart(() => import("./LoadPanel"));

/** The readings in words: in the masthead (from 100 % of the workers' capacity CPU reads "full": the master's and the
 *  workers' other threads can take the share past 100 % for a moment) and in the button's name (the exact share). */
function readingWords(status: StatusResponse | null) {
  const cpu = status ? capacityShare(status) : null;
  const pss = status?.memory.pss_bytes ?? null;
  const limit = status?.memory.limit_bytes ?? null;
  const share = cpu === null ? "–" : percent(cpu).text;
  const full = cpu !== null && cpu >= 1;
  const pssText = pss === null ? "–" : gib(pss).text;
  const of = limit !== null && pss !== null ? ` of ${gib(limit).text}` : "";
  return {
    cpuText: full ? "full" : share,
    pssText,
    readings: `CPU ${full ? `full (${share})` : share} of the workers' capacity, memory ${pssText}${of}`,
  };
}

/** The state's word in the masthead: the panel's word for it. No figure counts in it (a late reading says since when
 *  in the button's name and the panel). */
function stateWord(state: LoadState): string {
  return STATE_WORDS[state].toLowerCase();
}

/** The button's name and title: the state and both readings at every width (the visible text, whatever of it a width
 *  shows, is part of the name), and how old a reading that is not current is. */
function monitorWords(state: LoadState, { latest, failure, late }: LoadSnapshot) {
  const said = stateWord(state);
  const { readings } = readingWords(latest?.status ?? null);
  const name = !latest
    ? `Server load: ${said}.`
    : isStale(state)
      ? `Server load: ${state === "late" && late ? `late, no answer from /status since ${clock(late.since)}` : said}; the last reading, at ${clock(latest.receivedAt)}: ${readings}.`
      : `Server load: ${said}. ${readings}.`;
  const title =
    state === "unreachable" || state === "unreadable" || state === "refused"
      ? `Server load: ${failure?.message ?? said}`
      : state === "late"
        ? `Server load: /status has not answered since ${late ? clock(late.since) : ""}; the values are the last answer, received at ${latest ? clock(latest.receivedAt) : ""}.`
        : "Server load, as measured by the server (GET /api/v1/status). Open for every process and how it is measured.";
  return { name, title };
}

export function LoadMonitor() {
  const snapshot = useLoad();
  // The panel is open on the page where it was asked for: going to another page closes it, so a panel whose code
  // arrives late (it could not be fetched offline) never opens by itself over a page the person moved on to.
  const { path } = useLocation();
  const [openOn, setOpenOn] = useState<string | null>(null);
  const open = openOn === path;
  const setOpen = useCallback(
    (next: boolean) => {
      setOpenOn(next ? path : null);
    },
    [path],
  );
  const [opened, setOpened] = useState(false);
  // The panel's place stays shown while the drawer leaves (160 ms), so that its exit runs: a closing under a hidden
  // ancestor would not move.
  const { shown: placed } = useExit(open);
  const trigger = useRef<HTMLButtonElement>(null);
  const root = useRef<HTMLDivElement>(null);
  const panelId = useId();
  const { latest, failure, late } = snapshot;
  const state = monitorState(latest, failure?.kind ?? null, late !== null);
  const status = latest?.status ?? null;

  useEffect(() => {
    loadStore.setOpen(open);
  }, [open]);
  // The panel's code comes once the page is idle, so that the first press opens it at once.
  useEffect(() => {
    return whenIdle(() => {
      void LoadPanel.preload();
    });
  }, []);

  const close = useCallback(() => {
    setOpenOn(null);
    trigger.current?.focus();
  }, []);

  // While the panel is asked for but not shown (its code is on its way, or could not be fetched and its statement
  // stands under the reading), Escape and a press outside dismiss the statement and the wish to open it; the shown
  // panel, a modal dialog, handles both itself.
  useEffect(() => {
    if (!open) return;
    const shown = () => Boolean(root.current?.querySelector("dialog[open]"));
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key === "Escape" && !shown()) setOpenOn(null);
    };
    const onPointer = (event: globalThis.PointerEvent) => {
      if (!shown() && root.current && !root.current.contains(event.target as Node)) setOpenOn(null);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onPointer);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onPointer);
    };
  }, [open]);

  const { cpuText, pssText } = readingWords(status);
  const { name, title } = monitorWords(state, snapshot);
  const stale = isStale(state);
  const word = stateWord(state);

  return (
    <div className="load-monitor" ref={root}>
      <button
        ref={trigger}
        type="button"
        className={`load-monitor__trigger load-monitor__trigger--${state}${stale ? " load-monitor__trigger--stale" : ""}`}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={opened ? panelId : undefined}
        title={title}
        onClick={() => {
          setOpened(true);
          setOpen(!open);
        }}
      >
        <span className="visually-hidden">{name}</span>
        {/* At rest: the subject and the readings (from 1280 px; a dash until the first answer, at their widths), the
            state's word where it is not ok (from 641 px), then the dot. */}
        <span className="load-monitor__rest" aria-hidden="true">
          <span className="load-monitor__subject load-monitor__wide">Server</span>
          {state !== "ok" ? <span className="load-monitor__word">{word}</span> : null}
          <span className="load-monitor__readings load-monitor__wide">
            <span className="load-monitor__label">CPU</span>
            <span className="load-monitor__value load-monitor__value--cpu">{cpuText}</span>
            <span className="load-monitor__label">Memory</span>
            <span className="load-monitor__value load-monitor__value--mem">{pssText}</span>
          </span>
        </span>
        <span className={`load-dot load-dot--${state}`} aria-hidden="true" />
      </button>
      {opened ? (
        // The panel's own boundary: if its code cannot be fetched, the reading above stays and the statement stands
        // under it, over the page, without moving the masthead; while the panel is not asked for, nothing of it shows.
        <div className="load-monitor__slot" hidden={!placed}>
          <ErrorBoundary part="The load panel" size="inline">
            <Suspense fallback={null}>
              <LoadPanel
                id={panelId}
                open={open}
                onClose={close}
                snapshot={snapshot}
                state={state}
              />
            </Suspense>
          </ErrorBoundary>
        </div>
      ) : null}
    </div>
  );
}
