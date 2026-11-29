// The masthead (DESIGN.md, "Focus, the masthead and the page's edges"): the mark and IDTrack; four sections and the
// documentation; at the right one cluster of tools, in one order on every page: the home's picture (on the home only,
// first, so that what follows keeps its place between pages), the organism in view (its common name and a chevron,
// opening the organisms, whole from 641 px; on every page that works in one graph), the server's state (a dot, with
// its readings at rest on a wide screen and its word whenever it is not ok; the load panel on a press), the command
// palette (⌘K / Ctrl K) and the theme. Glass over the page. Its lower hairline is where the site answers a press: while
// the page waits (lib/pending.ts) the pen travels it across the content column. Where the row cannot hold the sections
// beside the whole tools, and on a phone, a menu button opens the sections in a drawer (with the home's pictures as a
// row of its thumbnails below 360 px); on a phone the organisms open as a sheet from the bottom, and the masthead slides back
// in when the page is scrolled up. Every link carries the organism in view.
import { Suspense, useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { announce } from "../../lib/announce";
import type { GraphDescription } from "../../api/types";
import { chooseHero, HERO_CHOICES, useHeroChoice } from "../../lib/hero/choice";
import { useThumbnails } from "../../lib/hero/thumbnails";
import { whenIdle } from "../../lib/idle";
import { lazyPart } from "../../lib/lazyPart";
import { PEN_PACE, WET_PX } from "../../lib/motion";
import { useWaiting } from "../../lib/pending";
import { preloadRoute } from "../../lib/pageParts";
import { docsPage } from "../../lib/links";
import { commonName, organismName } from "../../lib/organismNames";
import { useOrganisms } from "../../lib/organisms";
import { useRecentConversions } from "../../lib/recent";
import { routeOf } from "../../lib/routes";
import { href, useLocation } from "../../lib/router";
import { usePhone } from "../../lib/usePhone";
import { ErrorBoundary } from "../ErrorBoundary";
import { LoadMonitor } from "../LoadMonitor";
import { LogoMark } from "../Logo";
import { ThemeSwitch } from "../ThemeSwitch";
import { Link } from "../ui";
import { Drawer } from "../v2/Drawer";
import { PaletteFailure } from "../v2/PaletteFailure";
import { HoverCard } from "../v2/HoverCard";
import { EXIT_MS } from "../v2/useExit";
import { IN_ONE_GRAPH } from "./graphPages";
import { HeroMenu, Sketch } from "./HeroMenu";
import "../../styles/masthead.css";

const CommandPalette = lazyPart(() => import("../v2/CommandPalette").then((m) => ({ default: m.CommandPalette })));

/** The sections of the site; Convert holds one identifier, a list and names (their own tabs under the masthead). */
const SECTIONS: { path: string; label: string; holds: string[] }[] = [
  { path: "/convert", label: "Convert", holds: ["/convert", "/batch", "/names"] },
  { path: "/organisms", label: "Explore", holds: ["/organisms"] },
  { path: "/method", label: "Method", holds: ["/method"] },
  { path: "/developers", label: "API", holds: ["/developers"] },
];

const inSection = (holds: string[], path: string) =>
  routeOf(path).page !== "none" && holds.some((h) => path === h || path.startsWith(`${h}/`));

const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** The organisms, each its binomial and common name; the one in view marked. */
function OrganismOptions({ onChoose, current }: { onChoose: (organism: string) => void; current: string }) {
  const { organisms } = useOrganisms();
  return (
    <ul className="org-chip__list" aria-label="Organisms">
      {organisms.map((o) => (
        <li key={o.organism}>
          <button
            type="button"
            className="org-chip__option"
            aria-current={o.organism === current ? "true" : undefined}
            onClick={() => {
              onChoose(o.organism);
            }}
          >
            <span className="org-chip__binomial">{organismName(o.organism)}</span>
            {commonName(o.organism) ? (
              <span className="org-chip__common">{capital(commonName(o.organism) ?? "")}</span>
            ) : null}
          </button>
        </li>
      ))}
    </ul>
  );
}

function OrganismChip() {
  const { organisms, current, choose, status } = useOrganisms();
  const phone = usePhone();
  const [sheet, setSheet] = useState(false);
  // While the organisms come, the chip's room is held, so nothing beside it moves.
  if (status === "loading") return <span className="org-chip org-chip--waiting" aria-hidden="true" />;
  if (!current || organisms.length === 0) return null;
  const short = capital(commonName(current.organism) ?? organismName(current.organism));
  const name = `${short}: the organism in view (${organismName(current.organism)}); choose another`;
  const pick = (organism: string) => {
    choose(organism);
    const common = commonName(organism);
    announce(`Organism: ${common ? `${capital(common)} (${organismName(organism)})` : organismName(organism)}.`);
  };
  const face = (
    <>
      <span className="org-chip__name">{short}</span>
      <svg viewBox="0 0 12 12" width="10" height="10" aria-hidden="true" focusable="false">
        <path d="M3 4.5l3 3 3-3" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
      </svg>
    </>
  );
  // On a phone the organisms open as a sheet from the bottom, a finger's row each.
  if (phone)
    return (
      <span className="org-chip">
        <button
          type="button"
          className="org-chip__button"
          aria-haspopup="dialog"
          aria-expanded={sheet}
          aria-label={name}
          onClick={() => {
            setSheet(true);
          }}
        >
          {face}
        </button>
        <Drawer
          open={sheet}
          onClose={() => {
            setSheet(false);
          }}
          title="Organism in view"
          className="drawer--organisms"
          closeLabel="Close the organisms"
        >
          <OrganismOptions
            current={current.organism}
            onChoose={(organism) => {
              setSheet(false);
              pick(organism);
            }}
          />
        </Drawer>
      </span>
    );
  return (
    <HoverCard hover={false} className="org-chip" triggerClassName="org-chip__button" label={name} trigger={face}>
      {(close) => (
        <OrganismOptions
          current={current.organism}
          onChoose={(organism) => {
            close();
            pick(organism);
          }}
        />
      )}
    </HoverCard>
  );
}

/** How long the drawer stays open after a picture is chosen in it, so that the press is seen before the picture. */
const PICTURE_CLOSE_MS = 200;

/** The home's picture in the phone's drawer (below 360 px, where the masthead has no room for its button): one row of
 *  the menu's thumbnails, each a button named by its picture and pressed for the picture shown; a press shows its
 *  picture and closes the drawer soon after, so that the new picture is seen drawing. */
function PictureChoice({
  onChosen,
  description,
  open,
}: {
  onChosen: () => void;
  description: GraphDescription | null;
  open: boolean;
}) {
  const choice = useHeroChoice();
  // The stills of the graph in view, as the menu's, drawn once the drawer is first opened.
  const stills = useThumbnails(description, open);
  const id = useId();
  const timer = useRef(0);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  return (
    <div className="mast__pictures" role="group" aria-labelledby={`${id}-title`}>
      <p className="mast__pictures-title" id={`${id}-title`}>
        Home page picture
      </p>
      <div className="mast__picture-row">
        {HERO_CHOICES.map((c) => (
          <button
            key={c.value}
            type="button"
            className="mast__picture"
            aria-pressed={c.value === choice}
            onClick={() => {
              chooseHero(c.value);
              window.clearTimeout(timer.current);
              timer.current = window.setTimeout(onChosen, PICTURE_CLOSE_MS);
            }}
          >
            <Sketch picture={c.value} still={stills[c.value]} />
            <span className="visually-hidden">{c.label}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

/** A page's code is asked for when a link to it is pointed at or focused, so that its press draws it at once. */
function preloadPointed(event: Event): void {
  const link = event.target instanceof Element ? event.target.closest("a[href]") : null;
  const to = link?.getAttribute("href");
  if (to?.startsWith("/")) void preloadRoute(new URL(to, window.location.href).pathname);
}

/** Where the masthead scrolls with the page (a phone, a short window), it slides back in when the reader scrolls the
 *  page up (a finger or a wheel), and away again when it goes down or the focus moves into the page: a scroll the page
 *  makes itself (bringing a focused element into view) never brings it back over what it shows. */
function useHeadroom(): boolean {
  const [away, setAway] = useState(false);
  const last = useRef(0);
  const touched = useRef(0);
  useEffect(() => {
    const matchMedia = (window as { matchMedia?: Window["matchMedia"] }).matchMedia;
    const fixed =
      typeof matchMedia === "function" ? matchMedia.call(window, "(min-width: 641px) and (min-height: 600px)") : null;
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

/** ⌘K on a Mac, Ctrl K elsewhere. */
function usePaletteKey(open: () => void) {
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

const MAC = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.userAgent);

export function Masthead() {
  const { current } = useOrganisms();
  const location = useLocation();
  const [palette, setPalette] = useState(false);
  const [menu, setMenu] = useState(false);
  const away = useHeadroom();
  // A page's code is asked for when its link is pointed at or focused.
  const nav = useRef<HTMLElement>(null);
  useEffect(() => {
    const element = nav.current;
    if (!element) return;
    element.addEventListener("pointerover", preloadPointed);
    element.addEventListener("focusin", preloadPointed);
    return () => {
      element.removeEventListener("pointerover", preloadPointed);
      element.removeEventListener("focusin", preloadPointed);
    };
  }, []);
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
    });
  }, []);
  // A new page closes the phone's menu.
  const [shownPath, setShownPath] = useState(location.path);
  if (shownPath !== location.path) {
    setShownPath(location.path);
    if (menu) setMenu(false);
  }
  const page = routeOf(location.path).page;
  const keep = current ? { organism: current.organism } : {};
  const links = (
    <>
      {SECTIONS.map((s) => (
        <Link key={s.path} to={href(s.path, keep)} className="mast__link" current={inSection(s.holds, location.path)}>
          {s.label}
        </Link>
      ))}
      <a href={docsPage()} className="mast__link mast__link--out">
        Docs
        <span className="mast__out" aria-hidden="true">
          ↗
        </span>
        <span className="visually-hidden"> (IDTrack&apos;s documentation, another site)</span>
      </a>
    </>
  );
  return (
    <header lang="en" className={`mast${away ? " mast--away" : ""}`}>
      <div className="mast__inner">
        <Link to={href("/", keep)} className="mast__brand" label="IDTrack, home">
          <LogoMark className="mast__mark" />
          <span className="mast__name" aria-hidden="true">
            IDTrack
          </span>
        </Link>
        <nav className="mast__nav" aria-label="Main" ref={nav}>
          {links}
        </nav>
        <div className="mast__tools">
          {page === "home" ? <HeroMenu description={current} /> : null}
          {IN_ONE_GRAPH.has(page) ? <OrganismChip /> : null}
          <ErrorBoundary part="The load monitor" size="inline">
            <LoadMonitor />
          </ErrorBoundary>
          <button
            type="button"
            className="mast__palette"
            onClick={openPalette}
            onPointerEnter={() => {
              void CommandPalette.preload();
            }}
            onFocus={() => {
              void CommandPalette.preload();
            }}
            aria-label={`Search, ${MAC ? "⌘" : "Ctrl"} K`}
            title="Search: pages, organisms, the showcase's cases, or what to convert"
          >
            <svg viewBox="0 0 16 16" width="15" height="15" aria-hidden="true" focusable="false">
              <circle cx="7" cy="7" r="4.8" fill="none" stroke="currentColor" strokeWidth="1.5" />
              <path d="M10.6 10.6L14 14" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
            </svg>
            <kbd className="mast__kbd" aria-hidden="true">
              {MAC ? "⌘" : "Ctrl"} K
            </kbd>
          </button>
          <ThemeSwitch />
          <button
            type="button"
            className="mast__menu"
            aria-expanded={menu}
            aria-label="Sections"
            onClick={() => {
              setMenu(true);
            }}
          >
            <svg viewBox="0 0 16 16" width="18" height="18" aria-hidden="true" focusable="false">
              <path d="M2.5 5h11M2.5 11h11" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
            </svg>
          </button>
        </div>
      </div>
      <MastWait />
      <Drawer
        open={menu}
        onClose={() => {
          setMenu(false);
        }}
        title="IDTrack"
        className="drawer--menu"
      >
        <nav className="mast__drawer-nav" aria-label="Sections">
          {links}
        </nav>
        {page === "home" ? (
          <PictureChoice
            description={current}
            open={menu}
            onChosen={() => {
              setMenu(false);
            }}
          />
        ) : null}
      </Drawer>
      {palette ? (
        <ErrorBoundary
          part="The command palette"
          statement={(statement) => (
            <PaletteFailure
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

/** Convert's own tabs: one identifier, a list, names (each its page and address). */
export function ConvertSections() {
  const { current } = useOrganisms();
  const location = useLocation();
  const keep = current ? { organism: current.organism } : {};
  const tabs: [string, string][] = [
    ["/convert", "One identifier"],
    ["/batch", "A list"],
    ["/names", "Names"],
  ];
  if (!tabs.some(([p]) => p === location.path)) return null;
  return (
    <nav className="sections" aria-label="Convert">
      <div className="sections__inner">
        {tabs.map(([path, label]) => (
          <Link key={path} to={href(path, keep)} className="sections__link" current={location.path === path}>
            {label}
          </Link>
        ))}
      </div>
    </nav>
  );
}
