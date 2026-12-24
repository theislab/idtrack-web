// The home's second plate (DESIGN.md, "The home"): the year a gene list was written, turned to on the site's axis of
// releases, and what each of the six ways of working makes of it. Each way is a row: its name and line, its drawing on
// the axis, and what its example says at the release in hand, which leads to that answer. The post of the dial goes
// through all six. Nothing here is asked of the server: the drawings and the readings are of one recorded file
// (lib/ways/), so the plate also stands in the page the build sends, at the release it opens at.
import { Suspense, useEffect, useRef, useState, type RefObject } from "react";
import { lazyPart } from "../../lib/lazyPart";
import { SECTIONS, waysOf, type WayPage } from "../../lib/pages";
import { reducedMotion } from "../../lib/motion";
import { useNear } from "../../lib/useNear";
import { useOrganisms } from "../../lib/organisms";
import { countAt, DRAWN, middleOf, type Way } from "../../lib/ways/drawn";
import { layTwo, leadOf, listLead } from "../../lib/ways/leads";
import { readingAt } from "../../lib/ways/readings";
import { useWays } from "../../lib/ways/useWays";
import { ErrorBoundary } from "../ErrorBoundary";
import { Link } from "../ui";
import { Dial } from "../ways/Dial";
import { WayDrawing } from "../ways/WayDrawing";
import { useFocusHeld } from "./useFocusHeld";
import "../../styles/home.css";

const Yours = lazyPart(() => import("./Yours").then((m) => ({ default: m.Yours })));

const ROWS: readonly WayPage[] = SECTIONS.flatMap(waysOf);

const dateOf = (release: number) => {
  const [year, month] = countAt(DRAWN.dates, release) ?? [];
  return year === undefined || month === undefined ? null : { year, month };
};

/** The address of the list's answer, once it is written. */
function useListLead(): string | null {
  const [lead, setLead] = useState<string | null>(null);
  useEffect(() => {
    let current = true;
    void listLead().then((to) => {
      if (current) setLead(to);
    });
    return () => {
      current = false;
    };
  }, []);
  return lead;
}

/** How far it turns by itself, and how long that takes. */
const SHOWN = { releases: 8, ms: 2600, after: 700 } as const;
let shown = false;

/** Seen whole for the first time it turns by a few releases and back, so that one sees that it turns; not where the
 *  reader wants less motion, and never against a hand. */
function useShown(plate: RefObject<HTMLElement | null>, onTurn: (release: number) => void) {
  const turn = useRef(onTurn);
  useEffect(() => {
    turn.current = onTurn;
  });
  useEffect(() => {
    const element = plate.current;
    const dial = element?.querySelector(".dial");
    if (!element || !dial || shown || reducedMotion() || typeof IntersectionObserver === "undefined") return;
    let wait = 0;
    let frame = 0;
    const observer = new IntersectionObserver(
      (entries) => {
        window.clearTimeout(wait);
        if (!entries.at(-1)?.isIntersecting) return;
        wait = window.setTimeout(() => {
          shown = true;
          observer.disconnect();
          const began = performance.now();
          const step = (now: number) => {
            const t = Math.min(1, (now - began) / SHOWN.ms);
            // Out and back, at rest at both ends and where it turns.
            const out = (1 - Math.cos(2 * Math.PI * t)) / 2;
            turn.current(OPENS_AT + Math.round(out * SHOWN.releases));
            if (t < 1) frame = requestAnimationFrame(step);
            else stop();
          };
          frame = requestAnimationFrame(step);
        }, SHOWN.after);
      },
      // The dial with two rows under it.
      { rootMargin: "0px 0px -260px", threshold: 1 },
    );
    const hands = new AbortController();
    const stop = () => {
      window.clearTimeout(wait);
      cancelAnimationFrame(frame);
      observer.disconnect();
      hands.abort();
    };
    const byHand = () => {
      shown = true;
      stop();
    };
    observer.observe(dial);
    element.addEventListener("pointerdown", byHand, { capture: true, signal: hands.signal });
    element.addEventListener("keydown", byHand, { capture: true, signal: hands.signal });
    return stop;
  }, [plate]);
}

/** The row last touched, by a finger, a pointer or the keyboard. */
function useTouched(plate: RefObject<HTMLElement | null>) {
  const [touched, setTouched] = useState<Way>("one");
  useEffect(() => {
    const element = plate.current;
    const hands = new AbortController();
    const touch = ({ target }: Event) => {
      const row = target instanceof Element ? target.closest<HTMLElement>("[data-way]") : null;
      if (row) setTouched(row.dataset["way"] as Way);
    };
    element?.addEventListener("pointerdown", touch, { signal: hands.signal });
    element?.addEventListener("focusin", touch, { signal: hands.signal });
    return () => {
      hands.abort();
    };
  }, [plate]);
  return [touched, setTouched] as const;
}

function Row({ way, release, list, held }: { way: WayPage; release: number; list: string | null; held: boolean }) {
  const { to } = useWays();
  const { drawing } = way.way;
  const { claim, more } = readingAt(drawing, release);
  return (
    <li className="years__row" data-way={drawing}>
      <div className="years__way">
        <h3 className="years__name">
          <Link to={to(way)}>{way.name}</Link>
        </h3>
        <p className="years__line">{way.way.line}</p>
      </div>
      <div className={`years__drawing years__drawing--${drawing}`} data-turns="">
        <WayDrawing way={drawing} rich at={release} />
      </div>
      <p className="years__reading">
        {held ? (
          <Link
            to={(drawing === "list" ? list : null) ?? leadOf(drawing, release)}
            className="years__claim"
            {...(drawing === "two"
              ? {
                  onFollow: () => {
                    layTwo(release);
                  },
                }
              : {})}
          >
            {claim}
          </Link>
        ) : (
          <span className="years__claim">{claim}</span>
        )}
        <span className="years__more">{more}</span>
      </p>
    </li>
  );
}

/** The release the plate opens at (styles/dial.css has its place). */
export const OPENS_AT = 84;

/** `under`: in the page the server sends, where it waits for the first screen to be drawn (styles/home.css). */
export function Years({ under = false }: { under?: boolean }) {
  const [release, setRelease] = useState<number>(OPENS_AT);
  const plate = useRef<HTMLElement>(null);
  const list = useListLead();
  const [touched, setTouched] = useTouched(plate);
  const { near, ref: come } = useNear("years");
  const { status, organisms } = useOrganisms();
  // The answers are the server's, which may hold no graph of the examples' organism.
  const held = status !== "done" || organisms.some(({ organism }) => organism === DRAWN.organism_name);
  useFocusHeld(plate);
  useShown(plate, setRelease);
  const post = `${String(middleOf(release) * 100)}%`;
  return (
    <>
      <section id="years" className={under ? "years years--under" : "years"} aria-labelledby="years-title" ref={plate}>
        <header className="years__head">
          <h2 id="years-title" className="years__title">
            When was your gene list written?
          </h2>
          <p className="lede">
            Turn to its year. IDTrack reads every name and ID as it was then and follows it to the gene it is today.
          </p>
        </header>
        <div className="years__dial">
          <Dial
            releases={DRAWN.releases}
            dateOf={dateOf}
            assemblies={DRAWN.assemblies}
            value={release}
            label="Release of Ensembl"
            onTurn={setRelease}
            plate={plate}
            aside="Drag it, or any drawing"
          />
        </div>
        <div className="years__rows">
          <svg className="years__post" aria-hidden="true" focusable="false">
            <line x1={post} x2={post} y1="0" y2="100%" />
          </svg>
          <ul>
            {ROWS.map((way) => (
              <Row key={way.page} way={way} release={release} list={list} held={held} />
            ))}
          </ul>
        </div>
      </section>
      {/* What stands under the plate has its room until it comes. */}
      <div className="yours-room" ref={come}>
        {near && !under ? (
          <ErrorBoundary part="The code and the reference" framed>
            <Suspense fallback={null}>
              <Yours way={touched} release={release} held={held} onWay={setTouched} />
            </Suspense>
          </ErrorBoundary>
        ) : null}
      </div>
    </>
  );
}
