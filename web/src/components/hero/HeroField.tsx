// The home's picture: the releases of the graph in view as rings, the first innermost
// (`GET /organisms/{organism}/history`, components/hero/rings.ts). Each drawing of the home follows one of the
// showcase's most convoluted journeys (`GET /organisms/{organism}/showcase`; drawn at random once a page load, then the
// next each time the home is drawn again, lib/hero/visit.ts): the rings mark the releases of its steps and the caption
// names it. The picture reads its data through the page's one request state (lib/useRequest.ts: the one recovery rule
// of every read, asked again by itself where waiting is the remedy), and the caption line says, in words, that the
// picture is on its way or what failed. It is drawn only in the room the words and the caption leave; where none is
// left it is not drawn and its caption says nothing of it. It is hidden from the accessibility tree and never focused
// or pressed; its caption says what is drawn and where it comes from, and a sentence for screen readers gives the
// counts. The pointer only lights it.
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { api, type AnyRequestError } from "../../api/client";
import { failureWords } from "../../lib/hero/failure";
import { useHeroRetry } from "../../lib/hero/retry";
import type { ConversionResult, GraphDescription, ShowcaseResponse } from "../../api/types";
import { convolutedAnswers, journeyReleases, JOURNEYS } from "../../lib/hero/journey";
import { grownSince, seenBefore } from "../../lib/hero/seen";
import { holdVisitJourney, visitIndex } from "../../lib/hero/visit";
import {
  grownParts,
  ringLifted,
  ringsSentence,
  visitWords,
  type GrownWords,
  type Lifted,
  type VisitWords,
} from "../../lib/hero/words";
import { groupedInteger } from "../../lib/numbers";
import { organismName } from "../../lib/organismNames";
import { useShowcase } from "../../lib/showcase";
import { yearRow, type ReleaseDates } from "../../lib/releaseDates";
import { useReleaseDates } from "../../lib/releaseDatesContext";
import { useRequest, type NextAsk, type RequestState } from "../../lib/useRequest";
import { assemblyBands } from "../figure/releases";
import {
  exposeClock,
  reachOf,
  readInks,
  reducedMotion,
  STEPPED,
  watchTheme,
  watchVisible,
  type HeroRoom,
  type Picture,
  type Point,
} from "../figure/canvas";
import {
  createRings,
  ringLabels,
  ringsOf,
  ringsPlace,
  threadOf,
  threadSaid,
  threadSpan,
  type RingsLayout,
  type RingsModel,
} from "./rings";

/** How long a picture may be on its way before the caption says so. */
const SAY_WAITING_MS = 1000;
/** One part of a picture's data: the endpoint it is read from, as the caption names it, the request's state, and how
 *  it is asked again. */
interface Part<T> {
  endpoint: string;
  state: RequestState<T>;
  retry: () => void;
}

/** The state of a picture read from several parts: drawn when every part is there; failed where one failed (the first
 *  that did, with its endpoint); else on its way. */
type PictureState =
  { state: "loading" } | { state: "failed"; endpoint: string; error: AnyRequestError } | { state: "done" };

function pictureState(parts: readonly Part<unknown>[]): PictureState {
  for (const p of parts)
    if (p.state.state === "failed") return { state: "failed", endpoint: p.endpoint, error: p.state.error };
  return parts.every((p) => p.state.state === "done") ? { state: "done" } : { state: "loading" };
}

const answerOf = <T,>(state: RequestState<T>): T | null => (state.state === "done" ? state.answer.data : null);

/** True once a picture has been on its way for `SAY_WAITING_MS`. */
function useLate(waiting: boolean): boolean {
  const [late, setLate] = useState(false);
  useEffect(() => {
    if (!waiting) return;
    const timer = window.setTimeout(() => {
      setLate(true);
    }, SAY_WAITING_MS);
    return () => {
      window.clearTimeout(timer);
    };
  }, [waiting]);
  return waiting && late;
}

/** A box in CSS px of the field. */
interface Rect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** The room of the hero in `element`'s pixels: the box of its words (each block as inked, a line of text as long as it
 *  runs, the actions as their buttons with 16 px about them), the content column's edges and the caption's top. */
function measureRoom(element: Element): HeroRoom {
  const hero = element.closest(".hero2");
  const origin = element.getBoundingClientRect();
  const within = (r: DOMRect, grow = 0): Rect => ({
    left: r.left - origin.left - grow,
    top: r.top - origin.top - grow,
    right: r.right - origin.left + grow,
    bottom: r.bottom - origin.top + grow,
  });
  const blocks: Rect[] = [];
  const words = hero?.querySelector(".hero2__words");
  const range = document.createRange();
  for (const child of words?.children ?? []) {
    if (child.classList.contains("hero2__actions")) {
      for (const action of child.children) {
        const box = action.getBoundingClientRect();
        if (box.width && box.height) blocks.push(within(box, 16));
      }
      continue;
    }
    range.selectNodeContents(child);
    const box = range.getBoundingClientRect();
    if (box.width && box.height) blocks.push(within(box));
  }
  const union = blocks.length
    ? {
        left: Math.min(...blocks.map((b) => b.left)),
        top: Math.min(...blocks.map((b) => b.top)),
        right: Math.max(...blocks.map((b) => b.right)),
        bottom: Math.max(...blocks.map((b) => b.bottom)),
      }
    : null;
  const captionBox = hero?.querySelector(".hero2__caption")?.getBoundingClientRect();
  // The content column: the words' box within its padding.
  let left = 16;
  let right = origin.width - 16;
  if (words) {
    const box = words.getBoundingClientRect();
    const style = getComputedStyle(words);
    left = box.left - origin.left + parseFloat(style.paddingLeft);
    right = box.right - origin.left - parseFloat(style.paddingRight);
  }
  return {
    width: origin.width,
    height: origin.height,
    words: union,
    captionTop: captionBox ? captionBox.top - origin.top : origin.height,
    left,
    right,
    reach: reachOf(origin.width, right),
    blocks,
  };
}

/** The pointer over the whole hero (its words too), in CSS px of `element`, a frame at most; touch is ignored. */
function watchPointer(element: Element, move: (p: Point | null) => void): () => void {
  const hero = element.closest(".hero2") ?? element;
  let pending = 0;
  let last: PointerEvent | null = null;
  const point = () => {
    pending = 0;
    if (!last) return;
    const rect = element.getBoundingClientRect();
    move({ x: last.clientX - rect.left, y: last.clientY - rect.top });
  };
  const onMove = (event: Event) => {
    if (!(event instanceof PointerEvent) || event.pointerType === "touch") return;
    last = event;
    if (!pending) pending = requestAnimationFrame(point);
  };
  const onLeave = () => {
    last = null;
    move(null);
  };
  hero.addEventListener("pointermove", onMove, { passive: true });
  hero.addEventListener("pointerleave", onLeave);
  return () => {
    hero.removeEventListener("pointermove", onMove);
    hero.removeEventListener("pointerleave", onLeave);
    if (pending) cancelAnimationFrame(pending);
  };
}

/** A value of the field's own (`data-*`), read by the checks: its mode, its frames (undefined: none). */
function mark(element: HTMLElement, name: string, value: string | undefined): void {
  if (value === undefined) element.removeAttribute(`data-${name}`);
  else element.dataset[name] = value;
}

/** From 1,366 px the caption is one line: where its words would wrap, the key goes first, then the journey's kind,
 *  then its entry (each is said in the sentence for screen readers), measured again whenever the caption or the window
 *  changes. The request is the picture's signature: it is never let go. */
const ONE_LINE = "(min-width: 1366px)";
/** What the caption lets go, in order, where its one line would wrap (`data-fit` names the last let go). */
const FIT_STEPS = ["key", "kind", "visit"] as const;
function useOneLine(caption: React.RefObject<HTMLElement | null>): void {
  useLayoutEffect(() => {
    const element = caption.current;
    if (!element || typeof window.matchMedia !== "function") return;
    const fit = () => {
      mark(element, "fit", undefined);
      if (!window.matchMedia(ONE_LINE).matches) return;
      const line = parseFloat(getComputedStyle(element).lineHeight) || 18;
      for (const step of FIT_STEPS) {
        if (element.getBoundingClientRect().height <= line * 1.5) return;
        mark(element, "fit", step);
      }
    };
    fit();
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(fit);
    for (const child of element.children) observer?.observe(child);
    window.addEventListener("resize", fit);
    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", fit);
    };
  });
}

/** How a picture is made: on its canvas, with the layer of words over it; it says when its mode changes (`changed`)
 *  and when its first pixels are on the canvas (`painted`). */
type Make<P> = (
  canvas: HTMLCanvasElement,
  layer: HTMLDivElement,
  changed: () => void,
  painted: () => void,
) => Picture<P>;

/** A picture's life on the page: its canvas made and placed in the room left to it, inked, run while seen, lit by the
 *  pointer, handed the development clock, redrawn on a change of theme; `drawn` says whether the room leaves it any,
 *  `painted` whether its first pixels are on the canvas (the words set over it and its caption's key wait for them).
 *  Its room is first measured once the fonts are there (the words' boxes are then final), and it is placed again only
 *  when the measured room or its place changes (also where what the place is made from besides the room, `fresh`,
 *  changes: the dates of the releases), so that it is laid out once for a size. While a WebGL context is lost the words set over it are
 *  hidden (`hero2__field--lost`), until the picture is made again (its context given back, or its still). The field
 *  says `data-frames` (the frames drawn, or the stills finished) once it is drawn whole, a frame after the drawing ends:
 *  no timer runs for it; the development switch reads the renderer's measures on demand (`window.__heroStats`). */
function usePicture<P>({
  box,
  make,
  placeIn,
  lift,
  setLifted,
  fresh,
}: {
  box: React.RefObject<HTMLDivElement | null>;
  make: Make<P> | null;
  placeIn: (room: HeroRoom) => P | null;
  /** The words beside the pointer at `p`, placed in `room` (the room last measured). */
  lift: (picture: Picture<P>, p: Point, room: HeroRoom) => Lifted | null;
  setLifted: (lifted: Lifted | null) => void;
  /** What the place is made from besides the room: where it changes, the picture is placed again. */
  fresh: unknown;
}): { drawn: boolean | null; moving: boolean; painted: boolean } {
  const again = useRef<(() => void) | null>(null);
  useEffect(() => {
    again.current?.();
  }, [fresh]);
  const [drawn, setDrawn] = useState<boolean | null>(null);
  const [moving, setMoving] = useState(false);
  const [painted, setPainted] = useState(false);
  const latest = useRef({ placeIn, lift });
  useLayoutEffect(() => {
    latest.current = { placeIn, lift };
  });
  useEffect(() => {
    const element = box.current;
    if (!make || !element) return;
    const canvas = document.createElement("canvas");
    canvas.className = "hero2__canvas";
    element.prepend(canvas);
    // Measured and told only while the picture lives (the fonts' promise, the observer and the renderer may answer
    // after it has gone).
    let live = true;
    // Whether it is drawn whole: the field says so a frame after the renderer counts a frame or a finished still.
    let whole = 0;
    const watchWhole = () => {
      if (!live || whole) return;
      const check = () => {
        whole = 0;
        if (!live) return;
        const frames = made?.stats().frames ?? 0;
        if (frames > 0) mark(element, "frames", String(frames));
        else whole = requestAnimationFrame(check);
      };
      whole = requestAnimationFrame(check);
    };
    // The renderer says when its mode changes, also while it is being made (its still at once, without a GPU).
    let made: Picture<P> | null = null;
    const changed = () => {
      if (!made) return;
      element.classList.remove("hero2__field--lost");
      mark(element, "mode", made.mode);
      setMoving(made.moving);
    };
    const picture = make(canvas, element, changed, () => {
      if (!live) return;
      setPainted(true);
      watchWhole();
    });
    made = picture;
    changed();
    // A context taken away: the words over the picture wait for it to be drawn again.
    const lost = () => {
      element.classList.add("hero2__field--lost");
    };
    canvas.addEventListener("webglcontextlost", lost);
    picture.setColours(readInks(element));
    let placed = "";
    let measured: HeroRoom | null = null;
    const measure = () => {
      if (!live) return;
      const room = measureRoom(element);
      measured = room;
      const place = latest.current.placeIn(room);
      setDrawn(place !== null);
      picture.element.style.visibility = place === null ? "hidden" : "";
      const key = JSON.stringify([room, place]);
      if (place === null || key === placed) return;
      placed = key;
      picture.resize(room.width, room.height, place);
    };
    const hero = element.closest(".hero2");
    const resize = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(measure);
    // The words change their boxes as their fonts arrive: the first measure waits for them.
    void document.fonts.ready.then(() => {
      if (!live) return;
      measure();
      again.current = measure;
      resize?.observe(element);
      for (const watched of [hero?.querySelector(".hero2__words"), hero?.querySelector(".hero2__caption")])
        if (watched) resize?.observe(watched);
    });
    const stopClock = exposeClock(
      (seconds) => {
        picture.drawAt(seconds);
      },
      () => picture.work(),
    );
    if (STEPPED) window.__heroStats = () => picture.stats();
    const stopVisible = watchVisible(element, (on) => {
      picture.setRunning(on);
    });
    const stopPointer = watchPointer(element, (p) => {
      if (p && !reducedMotion() && measured) {
        setLifted(latest.current.lift(picture, p, measured));
        return;
      }
      picture.setPointer(null, -1);
      setLifted(null);
    });
    const stopTheme = watchTheme(() => {
      picture.setColours(readInks(element));
    });
    return () => {
      live = false;
      again.current = null;
      if (whole) cancelAnimationFrame(whole);
      canvas.removeEventListener("webglcontextlost", lost);
      element.classList.remove("hero2__field--lost");
      stopTheme();
      stopPointer();
      stopVisible();
      stopClock();
      if (STEPPED) delete window.__heroStats;
      resize?.disconnect();
      picture.destroy();
      picture.element.remove();
      mark(element, "mode", undefined);
      mark(element, "frames", undefined);
      setLifted(null);
      setPainted(false);
    };
  }, [box, make, setLifted]);
  return { drawn, moving, painted };
}

/** The journey this drawing of the home follows: of the showcase's most convoluted answers that `usable` keeps (the
 *  picture can draw them), the one `visit` picks (`lib/hero/visit.ts`), so that each is as likely and the next drawing
 *  follows the next. `index`: its place among all the answers. */
function visitJourney(answers: readonly ConversionResult[], visit: number, usable: (r: ConversionResult) => boolean) {
  const kept = answers.flatMap((result, index) => (usable(result) ? [{ index, result }] : []));
  return kept[visitIndex(visit, kept.length)] ?? null;
}

/** The journey of this drawing in words, its kind the showcase's where it is one of its cases. */
function visitOf(result: ConversionResult | null, showcase: ShowcaseResponse | null): VisitWords | null {
  if (!result) return null;
  return visitWords(result, showcase?.cases.find((c) => c.result?.query_id === result.query_id)?.kind);
}

/** The rings' picture: the releases as rings in the room the words leave, the releases of the visit's journey marked,
 *  the ring under the pointer named. */
function useRings({
  rings,
  journey,
  box,
  setLifted,
}: {
  rings: RingsModel | null;
  journey: { result: ConversionResult } | null;
  box: React.RefObject<HTMLDivElement | null>;
  setLifted: (lifted: Lifted | null) => void;
}) {
  const { dates } = useReleaseDates();
  const make = useMemo(() => {
    if (!rings) return null;
    return (canvas: HTMLCanvasElement, layer: HTMLDivElement, changed: () => void, painted: () => void) =>
      createRings(canvas, layer, rings, {
        reduced: reducedMotion() && !STEPPED,
        journey: journey?.result ?? null,
        stepped: STEPPED,
        changed,
        painted,
      });
  }, [rings, journey]);
  const state = usePicture<RingsLayout>({
    box,
    make,
    placeIn: (m) => {
      if (!rings) return null;
      const place = ringsPlace(m, rings.releases.length);
      return place ? { place, labels: ringLabels(rings, place, m, yearRow(dates, rings.releases)) } : null;
    },
    lift: (picture, p, room) => {
      if (!rings) return null;
      const k = picture.setPointer(p, -1);
      return k >= 0 ? cardClear(ringLifted(rings, k, p, dates), room) : null;
    },
    setLifted,
    fresh: dates,
  });
  return state;
}

/** The first and the last year of a graph's releases the api dates (null where it dates none). */
function yearsOf(rings: RingsModel, dates: ReleaseDates): { first: number; last: number } | null {
  const row = yearRow(dates, rings.releases);
  const first = row[0];
  const last = row.at(-1);
  return first && last && last.year > first.year ? { first: first.year, last: last.year } : null;
}

/** What the caption's status says: the address's own note first, then a failure (and what happens next, `plan`) or
 *  the picture on its way. */
function statusOf(
  note: string | null,
  state: PictureState,
  plan: (error: AnyRequestError) => NextAsk,
  late: boolean,
  organism: string,
): ReactNode {
  const first = note ? `${note} ` : "";
  if (state.state === "failed")
    return `${first}The picture could not be drawn: ${failureWords(state.endpoint, state.error, plan(state.error))}`;
  if (state.state === "loading" && late)
    return `${first}Drawing the releases of the ${organismName(organism)} graph as rings…`;
  return note;
}

/** The data of a drawing of the home: the history (the rings, and a graph grown since it was last seen) and the
 *  showcase (the journey of the visit); their one state, and the plan of each failure (the hero asks once more where
 *  the read would leave it to the person, lib/hero/retry.ts). */
function useHeroData(organism: string) {
  const history = useRequest(`history|${organism}`, (signal, fresh) => api.history(organism, { signal, fresh }));
  const showcase = useShowcase(organism);
  const parts: Part<unknown>[] = [
    { endpoint: `GET /api/v1/organisms/${organism}/history`, state: history, retry: history.retry },
    { endpoint: `GET /api/v1/organisms/${organism}/showcase`, state: showcase, retry: showcase.retry },
  ];
  const plan = useHeroRetry(parts);
  return { state: pictureState(parts), plan, history: answerOf(history), showcase: answerOf(showcase) };
}

export function HeroField({
  description,
  note,
  visit,
}: {
  description: GraphDescription;
  /** A statement of the address's own (an organism it names that the server does not hold), said first. */
  note: string | null;
  /** Which drawing of the home this is (`lib/hero/visit.ts`): the journey it follows. */
  visit: number;
}) {
  const organism = description.organism;
  const bands = useMemo(() => assemblyBands(description), [description]);
  // The releases the graph has grown by since this browser last saw it (said once, beside the visit's journey).
  const grown = useMemo(
    () => grownSince(seenBefore(organism, description.releases), description.releases),
    [organism, description],
  );
  const { state, plan, history: historyBody, showcase: showcaseBody } = useHeroData(organism);
  const late = useLate(state.state === "loading");
  const answers = useMemo(() => (showcaseBody ? convolutedAnswers(showcaseBody, JOURNEYS) : []), [showcaseBody]);
  const ready = state.state === "done";
  const rings = useMemo(() => (historyBody && ready ? ringsOf(historyBody, bands) : null), [historyBody, bands, ready]);
  // The journey a visit follows crosses at least a third of the rings where the showcase holds such journeys (a
  // shorter one is a speck on the disc); else any journey with a step.
  const journey = useMemo(() => {
    if (!ready || !rings) return null;
    return (
      visitJourney(answers, visit, (r) => threadSpan(r, rings) >= 1 / 3) ??
      visitJourney(answers, visit, (r) => journeyReleases(r).length > 0)
    );
  }, [ready, rings, answers, visit]);
  const visitSaid = useMemo(() => visitOf(journey?.result ?? null, showcaseBody), [journey, showcaseBody]);
  const thread = useMemo(() => (journey && rings ? threadOf(journey.result, rings) : null), [journey, rings]);
  // The visit's journey is met again beyond the home, for this page load (lib/hero/visit.ts).
  useEffect(() => {
    if (journey) holdVisitJourney(organism, journey.result);
  }, [journey, organism]);
  const { dates } = useReleaseDates();
  const grownSaid = grown.length && historyBody ? grownParts(grown, historyBody) : null;
  const box = useRef<HTMLDivElement>(null);
  const [lifted, setLifted] = useState<Lifted | null>(null);
  const { drawn, moving, painted } = useRings({ rings, journey, box, setLifted });
  const status = statusOf(note, state, plan, late, organism);
  const ids = { claim: `${organism}-rings-claim`, counts: `${organism}-rings-counts` };
  const request = `GET /api/v1/organisms/${organism}/history`;
  const captionRef = useRef<HTMLElement>(null);
  useOneLine(captionRef);
  // A picture not drawn (no room) is not described: its caption says only why.
  const described = ready && rings !== null && drawn !== false;
  const shown = drawn === true && painted;
  return (
    <figure
      className="hero2__figure"
      aria-labelledby={described ? ids.claim : undefined}
      aria-describedby={described ? ids.counts : undefined}
    >
      <div className="hero2__field" ref={box} aria-hidden="true">
        {lifted ? <LiftCard lifted={lifted} /> : null}
      </div>
      <figcaption className="hero2__caption" ref={captionRef}>
        <span className="hero2__state" role="status">
          {status}
        </span>
        {described ? (
          // Laid out as soon as the data are there (hidden until the picture's first pixels are on its canvas), so
          // that the caption's height, and with it the picture's foot, never move when the picture arrives, and its
          // key never stands over bare paper.
          <span className={`hero2__said${shown ? "" : " hero2__said--pending"}`}>
            <Caption
              description={description}
              rings={rings}
              visit={visitSaid}
              grown={grownSaid}
              request={request}
              claimId={ids.claim}
            />
          </span>
        ) : null}
      </figcaption>
      {described ? (
        <p className="visually-hidden" id={ids.counts}>
          {ringsSentence(rings, {
            moving,
            thread: thread ? threadSaid(thread, rings) : null,
            years: yearsOf(rings, dates),
            journey: visitSaid
              ? `The journey this visit follows is the answer to ${visitSaid.id}, ${visitSaid.answer}, ${visitSaid.kind}, ${visitSaid.steps}`
              : "",
            request,
          })}
          {grownSaid ? ` The graph is ${grownSaid.releases}, ${grownSaid.created}.` : ""}
        </p>
      ) : null}
    </figure>
  );
}

/** The card's size as its words make it (CSS px): about 8 px a character of the title, 7.2 of the line, two lines. */
function cardSize(lifted: Pick<Lifted, "title" | "line">): { width: number; height: number } {
  return { width: Math.max(lifted.title.length * 8, lifted.line.length * 7.2) + 26, height: 52 };
}

/** The words beside the pointer placed clear of the hero's words: their card's top left, 16 px beside the point (to
 *  its right, else its left), above it, else below it; the first of these that covers no block of the words and stays
 *  inside the field. Where none does, beside the point to its right, above it. */
function cardClear(lifted: Lifted, room: HeroRoom): Lifted {
  const { width, height } = cardSize(lifted);
  const blocks = room.blocks ?? (room.words ? [room.words] : []);
  const tries = [
    { x: lifted.x + 16, y: lifted.y - height - 8 },
    { x: lifted.x - 16 - width, y: lifted.y - height - 8 },
    { x: lifted.x + 16, y: lifted.y + 16 },
    { x: lifted.x - 16 - width, y: lifted.y + 16 },
  ];
  const clear = (t: { x: number; y: number }) =>
    t.x >= 0 &&
    t.y >= 0 &&
    t.x + width <= room.width &&
    t.y + height <= room.captionTop &&
    blocks.every((b) => t.x >= b.right || t.x + width <= b.left || t.y >= b.bottom || t.y + height <= b.top);
  const at = tries.find(clear) ?? tries[0] ?? { x: lifted.x, y: lifted.y };
  return { ...lifted, ...at };
}

/** The words beside the pointer, on an opaque card, at the place `cardClear` found for it. */
function LiftCard({ lifted }: { lifted: Lifted }) {
  return (
    <div className="hero2__lift" style={{ left: lifted.x, top: lifted.y }}>
      <span className="hero2__lift-id mono">{lifted.title}</span>
      <span className="hero2__lift-line">{lifted.line}</span>
    </div>
  );
}

/** The journey this drawing of the home follows, in the caption: the id asked for and its kind, beside a short line of
 *  its thread (on a visit after the graph has grown, the id alone, beside what is new; on a phone none). Said whole for a
 *  screen reader (with its answer and its steps) in the figure's description, so hidden here from assistive
 *  technology. */
function VisitEntry({ words, short }: { words: VisitWords; short: boolean }) {
  return (
    <span className="hero2__visit" aria-hidden="true">
      <span className="hero2__key-journey" />
      <span>
        <span className="mono">{words.id}</span>
        {short ? null : <span className="hero2__visit-kind">, {words.kind}</span>}
      </span>
    </span>
  );
}

/** What the picture draws and where it comes from, in one quiet line: its claim (the figure's name; on a phone without
 *  the organism, which the masthead's chip names), its key (on a phone the ids' unit once, the fans' own), the journey
 *  of this visit (and, once after the graph has grown, what is new; on a phone neither), and the request it is drawn
 *  from (on a phone its path). The key's words
 *  are hidden from assistive technology: the sentence for screen readers says them, with every count. */
function Caption({
  description,
  rings,
  visit,
  grown,
  request,
  claimId,
}: {
  description: GraphDescription;
  rings: RingsModel;
  visit: VisitWords | null;
  /** What is new since this browser last saw the graph, said once beside the journey (null: nothing). */
  grown: GrownWords | null;
  request: string;
  claimId: string;
}) {
  const unit = groupedInteger(rings.unit);
  return (
    <>
      <span className="hero2__claim" id={claimId}>
        <span className="mono">{rings.releases.length}</span> releases
        <span className="hero2__desk">
          {" "}
          of <em>{organismName(description.organism)}</em>
        </span>
      </span>
      <span className="hero2__key" aria-hidden="true">
        <span className="hero2__key-tick hero2__key-tick--out" /> {unit} new
      </span>
      <span className="hero2__key" aria-hidden="true">
        <span className="hero2__key-tick" />
        <span className="hero2__desk">{unit}</span> retired
      </span>
      <span className="hero2__key" aria-hidden="true">
        <span className="hero2__key-tick hero2__key-tick--event" /> {groupedInteger(rings.fanUnit)}{" "}
        {rings.fanUnit === 1 ? "split or merge" : "splits or merges"}
      </span>
      {visit ? <VisitEntry words={visit} short={grown !== null} /> : null}
      {grown ? (
        <span className="hero2__grown">
          {grown.releases}
          <span className="hero2__desk">, {grown.created}</span>
        </span>
      ) : null}
      <span className="hero2__source mono">
        <span className="hero2__desk">GET </span>
        {request.replace(/^GET /, "")}
      </span>
    </>
  );
}
