// The masthead (DESIGN.md, "The masthead and the footer"): the mark and IDTrack; the site's five sections, in words,
// from the column's third axis, of which Convert and Explore open their three keys under the masthead and go nowhere
// (components/ways/WaysPanel.tsx); at the right the tools, words and glyphs without boxes, in one order on every page: the
// organism in view (a menu, on every page that works in one graph), the search (⌘K / Ctrl K) and the theme. "Server
// busy" stands before them only while a search would wait. Its lower hairline is where the site answers a press: while
// the page waits (lib/pending.ts) the pen travels it across the content column. Under 768 px the ways, the other
// sections and the theme are in one sheet under a button; where the screen cannot spare its height the masthead leaves with the page
// and slides back in when the page is scrolled up. Every link carries the organism in view.
import {
  Suspense,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  type ReactNode,
} from "react";
import { api } from "../../api/client";
import { announce } from "../../lib/announce";
import { organismNamed } from "../../lib/explore/organismAddress";
import { whenIdle } from "../../lib/idle";
import { lazyPart } from "../../lib/lazyPart";
import { PEN_PACE, WET_PX } from "../../lib/motion";
import { useWaiting } from "../../lib/pending";
import { chipName, comingOrganisms, commonName, organismName } from "../../lib/organismNames";
import { useOrganisms } from "../../lib/organisms";
import { useRecentConversions } from "../../lib/recent";
import { routeOf } from "../../lib/routes";
import { pageNamed, sectionOf, SECTIONS, waysOf, type Section } from "../../lib/pages";
import { pressing } from "../../lib/pointer";
import { href, useLocation } from "../../lib/router";
import { useNarrow } from "../../lib/useRange";
import { inHand, type InHand } from "../../lib/ways/inHand";
import { useRequest } from "../../lib/useRequest";
import { MASTHEAD_STAYS, windowList } from "../../lib/media";
import { ErrorBoundary } from "../ErrorBoundary";
import { LogoMark } from "../Logo";
import { onPaletteAsked, PALETTE_KEYS } from "../../lib/paletteOpen";
import { ServerBusy } from "../ServerLoad";
import { ThemeIcon, ThemeSwitch } from "../ThemeSwitch";
import { isTheme, nextTheme, requestTheme, themeName, themeOffered, type Theme } from "../../lib/theme";
import { Link } from "../ui";
import { Caret, Menu } from "../v2/Menu";
import { PartFailure } from "../v2/PartFailure";
import { EXIT_MS, exitMoves } from "../v2/useExit";
import "../../styles/masthead.css";

const WaysPanel = lazyPart(() => import("../ways/WaysPanel").then((m) => ({ default: m.WaysPanel })));
const CommandPalette = lazyPart(() => import("../v2/CommandPalette").then((m) => ({ default: m.CommandPalette })));

const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** The organisms, a row each: the common name, then the binomial; the one in view marked. Then, under "Coming soon", those
 *  IDTrack supports and this server does not hold (`comingOrganisms`): names to read, no choices. */
function OrganismOptions({ onChoose, current }: { onChoose: (organism: string) => void; current: string }) {
  const { organisms } = useOrganisms();
  const coming = comingOrganisms(organisms);
  const comingId = useId();
  return (
    <>
      <ul className="organisms__list" aria-label="Organisms">
        {organisms.map((o) => (
          <li key={o.organism}>
            <button
              type="button"
              className="organisms__option"
              aria-current={o.organism === current ? "true" : undefined}
              onClick={() => {
                onChoose(o.organism);
              }}
            >
              {commonName(o.organism) ? <span>{capital(commonName(o.organism) ?? "")}</span> : null}
              <span className="organisms__binomial">{organismName(o.organism)}</span>
            </button>
          </li>
        ))}
      </ul>
      {coming.length ? (
        <>
          <p className="organisms__soon-head" id={comingId}>
            Coming soon
          </p>
          <ul className="organisms__list" aria-labelledby={comingId}>
            {coming.map((o) => (
              <li key={o.organism} className="organisms__coming">
                <span>{capital(commonName(o.organism) ?? "")}</span>
                <span className="organisms__binomial">{organismName(o.organism)}</span>
              </li>
            ))}
          </ul>
        </>
      ) : null}
    </>
  );
}

/** The organism in view: a word that opens the list of the organisms. It stands in its short form where the row is
 *  narrow ("M. mulatta"), so that every name stands whole. */
function OrganismInView() {
  const { organisms, current, choose, status } = useOrganisms();
  const narrow = useNarrow();
  // While the organisms come, the word's room is held, so nothing beside it moves.
  if (status === "loading") return <span className="mast__organism mast__organism--waiting" aria-hidden="true" />;
  if (!current || organisms.length === 0) return null;
  const short = chipName(current.organism, narrow);
  // The label begins with the words shown ("M. mulatta" too), so that a name spoken to the control is its name; a
  // common name the short form gives way to follows them.
  const common = commonName(current.organism);
  const full = capital(common ?? organismName(current.organism));
  const lead = short === full ? full : common ? `${short}, ${common}` : short;
  return (
    <Menu
      className="organisms"
      rootClassName="mast__organism"
      triggerClassName="mast__word"
      title="Organism in view"
      label={`${lead}: the organism in view (${organismName(current.organism)}); all organisms`}
      trigger={short}
    >
      {(close) => (
        <OrganismOptions
          current={current.organism}
          onChoose={(organism) => {
            close();
            choose(organism);
            const named = commonName(organism);
            announce(`Organism: ${named ? `${capital(named)} (${organismName(organism)})` : organismName(organism)}.`);
          }}
        />
      )}
    </Menu>
  );
}

/** Where the masthead scrolls with the page (a phone, a short window), it slides back in when the reader scrolls the
 *  page up (a finger or a wheel), and away again when it goes down or the focus moves into the page: a scroll the page
 *  makes itself (bringing a focused element into view) never brings it back over what it shows. */
function useHeadroom(): boolean {
  const [away, setAway] = useState(false);
  const last = useRef(0);
  const touched = useRef(0);
  useEffect(() => {
    const fixed = windowList(MASTHEAD_STAYS);
    last.current = window.scrollY;
    const byReader = () => {
      touched.current = Date.now();
    };
    const onScroll = () => {
      const y = window.scrollY;
      const step = y - last.current;
      if (fixed?.matches || y < 64) setAway(false);
      else if (step > 4) setAway(true);
      else if (step < -4 && Date.now() - touched.current < 800) setAway(false);
      if (Math.abs(step) > 4) last.current = y;
    };
    const onFocus = (event: FocusEvent) => {
      const target = event.target;
      if (window.scrollY >= 64 && target instanceof Element && !target.closest(".mast") && !fixed?.matches)
        setAway(true);
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("wheel", byReader, { passive: true });
    window.addEventListener("touchmove", byReader, { passive: true });
    document.addEventListener("focusin", onFocus);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("wheel", byReader);
      window.removeEventListener("touchmove", byReader);
      document.removeEventListener("focusin", onFocus);
    };
  }, []);
  return away;
}

/** ⌘K on a Mac, Ctrl K elsewhere, and a page's own way to the search (lib/paletteOpen.ts). */
function usePaletteKey(open: () => void) {
  useEffect(() => onPaletteAsked(open), [open]);
  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        open();
      }
    };
    window.addEventListener("keydown", key);
    return () => {
      window.removeEventListener("keydown", key);
    };
  }, [open]);
}

/** How far a pass runs beyond the column's width (px), so that the pen enters whole from its left edge and leaves whole
 *  at its right: the light's radius and halo before it (7 px), the wet ink behind it (masthead.css, `mast-wait-pass`). */
const WAIT_REACH = 7 + WET_PX;

/** The masthead's wait (lib/pending.ts): while the page waits for what a visitor started (shown once it is 150 ms old),
 *  the pen travels the lower hairline across the content column at its pace (900 px a second), again for as long as
 *  the wait lasts, and fades with the answer (160 ms). Under reduced motion the hairline is drawn in ink instead (in
 *  forced colours in the highlight colour), still, for as long as the wait lasts. Nothing of it is in the page's
 *  reading: the page that answers says what it answers. */
export function MastWait() {
  const waiting = useWaiting();
  // "leaving": the answer came; the pen goes on while it fades, then is taken away.
  const [shown, setShown] = useState<"off" | "on" | "leaving">("off");
  const [run, setRun] = useState<number | null>(null);
  const track = useRef<HTMLSpanElement>(null);
  if (waiting && shown !== "on") setShown("on");
  if (!waiting && shown === "on") setShown("leaving");
  useEffect(() => {
    if (shown !== "leaving") return;
    const timer = window.setTimeout(() => {
      setShown("off");
    }, EXIT_MS);
    return () => {
      window.clearTimeout(timer);
    };
  }, [shown]);
  // The pass is timed from the column's width on the screen, measured before the pen is first drawn.
  useLayoutEffect(() => {
    if (shown !== "on" || !track.current) return;
    setRun(Math.round(((track.current.clientWidth + WAIT_REACH) / PEN_PACE) * 1000));
  }, [shown]);
  return (
    <span className="mast__wait" data-wait={shown} aria-hidden="true">
      <span className="mast__wait-track" ref={track}>
        {shown !== "off" && run !== null ? (
          <span className="mast__wait-pen" style={{ animationDuration: `${String(run)}ms` }}>
            <span className="mast__wait-wet" />
            <span className="mast__wait-light" />
          </span>
        ) : null}
      </span>
    </span>
  );
}

/** The theme in force, as the root states it (set by the theme button, ThemeSwitch.tsx). */
function themeInForce(): Theme {
  const set = document.documentElement.getAttribute("data-theme");
  return isTheme(set) ? set : "light";
}

/** The theme among the last words of a phone's sheet, where the masthead's own glyph has no room: the word is the theme a
 *  press gives (the glyph stays on the page, unseen, and makes the change). */
function ThemeWord() {
  const [theme, setTheme] = useState(themeInForce);
  const next = nextTheme(theme);
  return (
    <button
      type="button"
      className="mast__row"
      aria-label={themeOffered(theme)}
      onClick={() => {
        requestTheme(next);
        setTheme(next);
      }}
    >
      <ThemeIcon theme={next} />
      {themeName(next)}
    </button>
  );
}

/** Whether the masthead shows the organism in view at `path`: on every page that works in one (lib/pages.ts), but not on a
 *  graph's own address that names no graph of the server (its page lists the graphs). */
function useOrganismShown(path: string): boolean {
  const route = routeOf(path);
  const listed = useRequest("organisms", (signal, fresh) => api.organisms({ signal, fresh }));
  if (!pageNamed(route.page)?.graph) return false;
  return !(
    (route.page === "organism" || route.page === "gene") &&
    listed.state === "done" &&
    organismNamed(route.organism, listed.answer.data) === null
  );
}

/** What the masthead has open under it: the keys of one section, or on a phone all six and the rest. */
interface Opened {
  what: string;
  /** The address it was opened at: at another it is gone. */
  at: string;
  keyed: boolean;
  hand: InHand | null;
  still: boolean;
  closing: boolean;
  /** Which opening it is: each is a panel of its own. */
  turn: number;
}

/** The name of a phone's sheet, beside the paths of the sections. */
const MENU = "menu";

/** The word or the glyph whose panel is open. */
const OPENER = ":is(.mast__section, .mast__menu) > [aria-expanded='true']";

/** One panel at a time, opened by a press only. A press outside, Escape, a key pressed, a page that turns and the focus
 *  gone on by Tab close it; Escape gives the focus back to its word. */
function useOpened(at: string) {
  const [state, setState] = useState<Opened | null>(null);
  const opened = state?.at === at ? state : null;
  const close = useCallback(() => {
    setState((s) => (s && exitMoves() ? { ...s, closing: true } : null));
  }, []);
  const closing = opened?.closing ?? false;
  useEffect(() => {
    if (!closing) return;
    const timer = window.setTimeout(() => {
      setState(null);
    }, EXIT_MS);
    return () => {
      window.clearTimeout(timer);
    };
  }, [closing]);
  const isOpen = opened !== null && !closing;
  useEffect(() => {
    if (!isOpen) return;
    const outside = (event: PointerEvent) => {
      if (event.target instanceof Element && event.target.closest(".mast__section, .mast__menu")) return;
      close();
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      event.preventDefault();
      document.querySelector<HTMLElement>(OPENER)?.focus();
      close();
    };
    // The focus gone on by Tab, out of the word and its panel.
    const gone = (event: FocusEvent) => {
      const own = document.querySelector(OPENER)?.parentElement;
      if (!pressing() && event.target instanceof Node && own && !own.contains(event.target)) close();
    };
    document.addEventListener("focusin", gone);
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("focusin", gone);
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", escape);
    };
  }, [isOpen, close]);
  /** A press on a word: opens its keys, in the place of the other's where these are open, or closes them. */
  const press = (what: string, how: { keyed: boolean; hand: InHand | null; stays?: boolean }) => {
    if (isOpen && opened.what === what && !how.stays) {
      close();
      return;
    }
    setState({
      what,
      at,
      keyed: how.keyed,
      hand: how.hand,
      still: opened !== null,
      closing: false,
      turn: (state?.turn ?? 0) + 1,
    });
  };
  return { opened, press, close };
}

export function Masthead() {
  const id = useId();
  const { current } = useOrganisms();
  const location = useLocation();
  const shown = useOrganismShown(location.path);
  const [palette, setPalette] = useState(false);
  const away = useHeadroom();
  useRecentConversions(current?.organism ?? null);
  const openPalette = useCallback(() => {
    setPalette(true);
  }, []);
  usePaletteKey(openPalette);
  // What a press will open is fetched once the page is idle, and again on pointing or focus: the first press answers
  // at once.
  useEffect(() => {
    return whenIdle(() => {
      void CommandPalette.preload();
      void WaysPanel.preload();
    });
  }, []);
  const keep = current ? { organism: current.organism } : {};
  const page = pageNamed(routeOf(location.path).page);
  const section = page && sectionOf(page);
  const { opened, press, close } = useOpened(location.path + location.search.toString());
  const panel = (what: string, sections: readonly Section[], children?: ReactNode) =>
    opened?.what === what ? (
      <ErrorBoundary part="The ways of working">
        <Suspense fallback={null}>
          <WaysPanel
            key={opened.turn}
            id={`${id}-panel`}
            sections={sections}
            page={page?.page}
            hand={opened.hand}
            keyed={opened.keyed}
            still={opened.still}
            closing={opened.closing}
            onDone={close}
          >
            {children}
          </WaysPanel>
        </Suspense>
      </ErrorBoundary>
    ) : null;
  /** What a word or a glyph that opens a panel carries. */
  const opens = (what: string) => ({
    "aria-expanded": opened?.what === what && !opened.closing,
    "aria-controls": opened?.what === what ? `${id}-panel` : undefined,
    onPointerEnter: () => {
      void WaysPanel.preload();
    },
    onFocus: () => {
      void WaysPanel.preload();
    },
    onClick: (event: ReactMouseEvent<HTMLElement>) => {
      if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey) return;
      event.preventDefault();
      press(what, { keyed: event.detail === 0, hand: inHand(location) });
    },
    onKeyDown: (event: ReactKeyboardEvent<HTMLElement>) => {
      // Enter too: the click that Firefox makes of it on a link does not say that it came from a key.
      const down = event.key === "ArrowDown";
      if (!(down || event.key === " " || event.key === "Enter")) return;
      if (event.metaKey || event.ctrlKey || event.shiftKey) return;
      event.preventDefault();
      press(what, { keyed: true, hand: inHand(location), stays: down });
    },
  });
  return (
    <header lang="en" className={`mast${away && !opened ? " mast--away" : ""}`}>
      <div className="mast__inner">
        <Link to={href("/", keep)} className="mast__brand" label="IDTrack, home">
          <LogoMark className="mast__mark" />
          <span className="mast__name" aria-hidden="true">
            IDTrack
          </span>
        </Link>
        <nav className="mast__nav" aria-label="Main">
          {SECTIONS.map((s) =>
            waysOf(s).length ? (
              <div key={s.path} className="mast__section">
                {/* A link to the section's first page, for a new tab and where no script runs; a press opens its keys,
                    because a word that led to one way would hide the others. */}
                <a
                  href={href(s.path, keep)}
                  role="button"
                  className="mast__link"
                  aria-current={section === s ? "true" : undefined}
                  {...opens(s.path)}
                >
                  {s.label}
                  <Caret />
                </a>
                {panel(s.path, [s])}
              </div>
            ) : (
              <Link key={s.path} to={href(s.path, keep)} className="mast__link" current={section === s}>
                {s.label}
              </Link>
            ),
          )}
        </nav>
        <div className="mast__tools">
          {/* First, so that it comes and goes in the row's free room and moves no other tool. */}
          <ServerBusy className="mast__word" />
          {shown ? <OrganismInView /> : null}
          <button
            type="button"
            className="mast__glyph mast__palette"
            onClick={openPalette}
            onPointerEnter={() => {
              void CommandPalette.preload();
            }}
            onFocus={() => {
              void CommandPalette.preload();
            }}
            aria-label={`Search, ${PALETTE_KEYS}`}
          >
            <svg viewBox="0 0 16 16" aria-hidden="true" focusable="false">
              <circle cx="7" cy="7" r="4.8" fill="none" stroke="currentColor" strokeWidth="1.5" />
              <path d="M10.6 10.6L14 14" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
            </svg>
            <kbd className="mast__kbd" aria-hidden="true">
              {PALETTE_KEYS}
            </kbd>
          </button>
          <ThemeSwitch />
          <div className="mast__menu">
            <button type="button" className="mast__glyph" aria-label="Menu" {...opens(MENU)}>
              <svg viewBox="0 0 16 16" aria-hidden="true" focusable="false">
                <path d="M2 5.25h12M2 10.75h12" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
              </svg>
            </button>
            {panel(
              MENU,
              SECTIONS.filter((s) => waysOf(s).length),
              <div className="ways-panel__rest">
                <ServerBusy className="mast__row" />
                {SECTIONS.filter((s) => !waysOf(s).length).map((s) => (
                  <Link key={s.path} to={href(s.path, keep)} className="mast__row" current={section === s}>
                    {s.label}
                  </Link>
                ))}
                <ThemeWord />
              </div>,
            )}
          </div>
        </div>
      </div>
      <MastWait />
      {palette ? (
        <ErrorBoundary
          part="The command palette"
          statement={(statement) => (
            <PartFailure
              {...statement}
              onClose={() => {
                setPalette(false);
              }}
            />
          )}
        >
          <Suspense fallback={null}>
            <CommandPalette
              onClose={() => {
                setPalette(false);
              }}
            />
          </Suspense>
        </ErrorBoundary>
      ) : null}
    </header>
  );
}
