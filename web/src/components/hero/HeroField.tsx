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
import type { ConversionResult, GraphDescription, ShowcaseResponse } from "../../api/types";
import { convolutedAnswers, journeyReleases, JOURNEYS } from "../../lib/hero/journey";
import { grownSince, seenBefore } from "../../lib/hero/seen";
import { visitIndex } from "../../lib/hero/visit";
import { grownWords, ringLifted, visitWords, type Lifted, type VisitWords } from "../../lib/hero/words";
import { groupedInteger } from "../../lib/numbers";
import { organismName } from "../../lib/organismNames";
import { useShowcase } from "../../lib/showcase";
import { useReleaseDates } from "../../lib/releaseDatesContext";
import { useRequest, type RequestState } from "../../lib/useRequest";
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
import { createRings, ringLabels, ringsOf, ringsPlace, type RingsLayout, type RingsModel } from "./rings";

/** How long a picture may be on its way before the caption says so. */
const SAY_WAITING_MS = 1000;
/** One part of a picture's data: the endpoint it is read from, as the caption names it, and the request's state. */
interface Part<T> {
  endpoint: string;
  state: RequestState<T>;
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

/** From 1,366 px the caption is one line: where its words would wrap, the journey's steps go first, then the endpoint
 *  (both are said in the sentence for screen readers), measured again whenever the caption or the window changes. */
const ONE_LINE = "(min-width: 1366px)";
/** What the caption lets go, in order, where its one line would wrap (`data-fit` names the last let go). */
const FIT_STEPS = ["steps", "kind", "visit"] as const;
function useOneLine(caption: React.RefObject<HTMLElement | null>): void {
  useLayoutEffect(() => {
    const element = caption.current;
    if (!element || typeof window.matchMedia !== "function") return;
    const fit = () => {
      mark(element, "fit", undefined);
      if (!window.matchMedia(ONE_LINE).matches) return;
      const line = parseFloat(getComputedStyle(element).lineHeight) || 18;
      // The request is the picture's signature and never goes: the journey's steps go first, then its kind, then the
      // journey's entry itself (all three are in the sentence for screen readers).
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
 *  `painted` whether its first pixels are on the canvas (the words set over it, its axis and its caption's key, wait
 *  for them; a picture that does not say so, `waits` false, counts as painted at once). */
function usePicture<P>(
  box: React.RefObject<HTMLDivElement | null>,
  make: Make<P> | null,
  placeIn: (room: HeroRoom) => P | null,
  lift: (picture: Picture<P>, p: Point) => Lifted | null,
  setLifted: (lifted: Lifted | null) => void,
  waits = true,
): { drawn: boolean | null; moving: boolean; painted: boolean } {
  const [drawn, setDrawn] = useState<boolean | null>(null);
  const [moving, setMoving] = useState(false);
  const [painted, setPainted] = useState(!waits);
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
    // The renderer says when its mode changes, also while it is being made (its still at once, without a GPU).
    let made: Picture<P> | null = null;
    const changed = () => {
      if (!made) return;
      mark(element, "mode", made.mode);
      setMoving(made.moving);
    };
    const picture = make(canvas, element, changed, () => {
      if (live) setPainted(true);
    });
    made = picture;
    changed();
    picture.setColours(readInks(element));
    const measure = () => {
      if (!live) return;
      const measured = measureRoom(element);
      const place = latest.current.placeIn(measured);
      setDrawn(place !== null);
      picture.element.style.visibility = place === null ? "hidden" : "";
      if (place !== null) picture.resize(measured.width, measured.height, place);
    };
    measure();
    const hero = element.closest(".hero2");
    const resize = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(measure);
    resize?.observe(element);
    // The words change their boxes as their fonts arrive, and the caption its height.
    for (const watched of [hero?.querySelector(".hero2__words"), hero?.querySelector(".hero2__caption")])
      if (watched) resize?.observe(watched);
    void document.fonts.ready.then(measure);
    const stopClock = exposeClock(
      (seconds) => {
        picture.drawAt(seconds);
      },
      () => picture.work(),
    );
    const stopVisible = watchVisible(element, (on) => {
      picture.setRunning(on);
    });
    // The renderer's own measure of its frames, on the element (read by the performance checks).
    const timer = window.setInterval(() => {
      const t = picture.stats();
      mark(element, "frames", String(t.frames));
      mark(element, "frameMs", t.meanFrameMs.toFixed(2));
      mark(element, "drawMs", t.meanDrawMs.toFixed(2));
    }, 1000);
    const stopPointer = watchPointer(element, (p) => {
      if (p && !reducedMotion()) {
        setLifted(latest.current.lift(picture, p));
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
      stopTheme();
      window.clearInterval(timer);
      stopPointer();
      stopVisible();
      stopClock();
      resize?.disconnect();
      picture.destroy();
      picture.element.remove();
      mark(element, "mode", undefined);
      mark(element, "frames", undefined);
      setLifted(null);
      setPainted(!waits);
    };
  }, [box, make, setLifted, waits]);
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
  const [half, setHalf] = useState(false);
  const { dates } = useReleaseDates();
  const make = useMemo(() => {
    if (!rings) return null;
    const releases = journey ? journeyReleases(journey.result) : [];
    return (canvas: HTMLCanvasElement, layer: HTMLDivElement, changed: () => void, painted: () => void) =>
      createRings(canvas, layer, rings, {
        reduced: reducedMotion() && !STEPPED,
        journey: releases,
        stepped: STEPPED,
        changed,
        painted,
      });
  }, [rings, journey]);
  const state = usePicture<RingsLayout>(
    box,
    make,
    (m) => {
      if (!rings) return null;
      const place = ringsPlace(m, rings.releases.length);
      if (!place) return null;
      setHalf(place.form === "rise");
      return { place, labels: ringLabels(rings, place, m) };
    },
    (picture, p) => {
      if (!rings) return null;
      const k = picture.setPointer(p, -1);
      return k >= 0 ? ringLifted(rings, k, p, dates) : null;
    },
    setLifted,
  );
  return { state, half };
}

/** What the caption's status says: the address's own note first, then a failure or the picture on its way. */
function statusOf(note: string | null, state: PictureState, late: boolean, organism: string): ReactNode {
  const first = note ? `${note} ` : "";
  if (state.state === "failed")
    return `${first}The picture could not be drawn: ${failureWords(state.endpoint, state.error)}`;
  if (state.state === "loading" && late)
    return `${first}Drawing the releases of the ${organismName(organism)} graph as rings…`;
  return note;
}

/** The data of a drawing of the home: the history (the rings, and a graph grown since it was last seen) and the
 *  showcase (the journey of the visit); their one state. */
function useHeroData(organism: string) {
  const history = useRequest(`history|${organism}`, (signal, fresh) => api.history(organism, { signal, fresh }));
  const showcase = useShowcase(organism);
  const parts: Part<unknown>[] = [
    { endpoint: `GET /api/v1/organisms/${organism}/history`, state: history },
    { endpoint: `GET /api/v1/organisms/${organism}/showcase`, state: showcase },
  ];
  return { state: pictureState(parts), history: answerOf(history), showcase: answerOf(showcase) };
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
  // The releases the graph has grown by since this browser last saw it (said once, in the journey's place).
  const grown = useMemo(
    () => grownSince(seenBefore(organism, description.releases.at(-1) ?? 0), description.releases),
    [organism, description],
  );
  const { state, history: historyBody, showcase: showcaseBody } = useHeroData(organism);
  const late = useLate(state.state === "loading");
  const answers = useMemo(() => (showcaseBody ? convolutedAnswers(showcaseBody, JOURNEYS) : []), [showcaseBody]);
  const ready = state.state === "done";
  const journey = useMemo(
    () => (ready ? visitJourney(answers, visit, (r) => journeyReleases(r).length > 0) : null),
    [ready, answers, visit],
  );
  const visitSaid = useMemo(() => visitOf(journey?.result ?? null, showcaseBody), [journey, showcaseBody]);
  const grownSaid = grown.length && historyBody ? grownWords(grown, historyBody) : null;
  const box = useRef<HTMLDivElement>(null);
  const [lifted, setLifted] = useState<Lifted | null>(null);
  const rings = useMemo(() => (historyBody && ready ? ringsOf(historyBody, bands) : null), [historyBody, bands, ready]);
  const ringsPicture = useRings({ rings, journey, box, setLifted });
  const { drawn, moving, painted } = ringsPicture.state;
  const status = statusOf(note, state, late, organism);
  const ids = { claim: `${organism}-rings-claim`, counts: `${organism}-rings-counts` };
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
              ringsHalf={ringsPicture.half}
              moving={moving}
              visit={visitSaid}
              grown={grownSaid}
              claimId={ids.claim}
            />
          </span>
        ) : null}
      </figcaption>
      {described ? (
        <p className="visually-hidden" id={ids.counts}>
          <Counts
            description={description}
            rings={rings}
            ringsHalf={ringsPicture.half}
            visit={visitSaid}
            grown={grownSaid}
          />
        </p>
      ) : null}
    </figure>
  );
}

/** The words beside the pointer, on an opaque card (on the left of the point in the right third of the window). */
function LiftCard({ lifted }: { lifted: Lifted }) {
  const side = lifted.x > window.innerWidth * 0.66 ? " hero2__lift--left" : "";
  return (
    <div className={`hero2__lift${side}`} style={{ left: lifted.x, top: lifted.y }}>
      <span className="hero2__lift-id mono">{lifted.title}</span>
      <span className="hero2__lift-line">{lifted.line}</span>
    </div>
  );
}

/** The journey this drawing of the home follows, in the caption: the id asked for, its kind and its steps, beside the
 *  picture's strongest stroke (on a phone the id and its kind; on a small phone left out). Said whole for a screen reader
 *  (with its answer) in the figure's description, so hidden here from assistive technology. */
function VisitEntry({ words }: { words: VisitWords }) {
  return (
    <span className="hero2__visit" aria-hidden="true">
      <span className="hero2__key-journey" />
      <span>
        this visit: <span className="mono">{words.id}</span>
        <span className="hero2__visit-kind">, {words.kind}</span>
        <span className="hero2__wide">, {words.steps}</span>
      </span>
    </span>
  );
}

/** What the picture draws and where it comes from, in one quiet line: its claim (the figure's name), its key, the
 *  journey of this visit and its endpoint (on a phone the claim, the key and the journey; the endpoint and the counts
 *  are said in the sentence for screen readers, which also says the key, hidden here from assistive technology). */
function Caption({
  description,
  rings,
  ringsHalf,
  moving,
  visit,
  grown,
  claimId,
}: {
  description: GraphDescription;
  rings: RingsModel;
  /** The rings drawn as half a disc: every run on its upper half. */
  ringsHalf: boolean;
  moving: boolean;
  visit: VisitWords | null;
  /** What is new since this browser last saw the graph, said once in the journey's place (null: nothing). */
  grown: string | null;
  claimId: string;
}) {
  const name = organismName(description.organism);
  const tail = (path: string) => (
    <>
      {grown ? <span className="hero2__grown">{grown}</span> : visit ? <VisitEntry words={visit} /> : null}
      <span className="hero2__source mono">
        GET /api/v1/organisms/{description.organism}/{path}
      </span>
    </>
  );
  const unit = groupedInteger(rings.unit);
  return (
    <>
      <span className="hero2__claim" id={claimId}>
        The <span className="mono">{rings.releases.length}</span> releases of the <em>{name}</em> graph
        {moving ? ", each turning at the pace of its changes" : ""}
      </span>
      <span className="hero2__key" aria-hidden="true">
        <span className="hero2__key-tick hero2__key-tick--out" /> {unit} new
      </span>
      <span className="hero2__key" aria-hidden="true">
        <span className="hero2__key-tick" /> {unit} retired
      </span>
      <span className="hero2__key" aria-hidden="true">
        <span className="hero2__key-tick hero2__key-tick--event" /> {unit} {rings.unit === 1 ? "fan" : "fans"}
      </span>
      {ringsHalf ? (
        <span className="hero2__key" aria-hidden="true">
          the busiest ring: half a turn
        </span>
      ) : null}
      {tail("history")}
    </>
  );
}

/** The sentence for screen readers: what is drawn, counted, and the journey this visit follows. */
function Counts({
  description,
  rings,
  ringsHalf,
  visit,
  grown,
}: {
  description: GraphDescription;
  rings: RingsModel;
  ringsHalf: boolean;
  visit: VisitWords | null;
  grown: string | null;
}) {
  const endpoint = (path: string) => `GET /api/v1/organisms/${description.organism}/${path}`;
  const journeyWords = visit
    ? ` The journey this visit follows is the answer to ${visit.id}, ${visit.answer}, ${visit.kind}, ${visit.steps}`
    : "";
  const news = grown ? ` The graph is ${grown}.` : "";
  const unit = groupedInteger(rings.unit);
  const many = rings.unit !== 1;
  const busiest = rings.created.reduce((best, c, k) => (c > (rings.created[best] ?? 0) ? k : best), 0);
  return (
    <>
      Each ring is one release, from {rings.releases[0]} at the centre to {rings.releases.at(-1)} at the rim, its line
      the brighter the more gene ids are active there; outside it a tick for every {unit}{" "}
      {many ? "gene ids" : "gene id"} whose first release it is, inside it a tick for every {unit}{" "}
      {many ? "retirements" : "retirement"} of a gene id on the way into it, the other way round, and between it and the
      ring inside it an orange spoke for every {unit} {many ? "gene versions" : "gene version"} whose history edges fan
      out to two or more versions or in from two or more ({groupedInteger(rings.fans.reduce((a, b) => a + b, 0))} in
      all), from where its new ids&apos; ticks start. Every ring&apos;s ticks and spokes stand at one pitch, the busiest
      ring&apos;s making {ringsHalf ? "half a turn, every run on the upper half of the disc" : "one turn"}; a count that
      is not a whole number of ticks ends in a shorter tick as long as the rest, and every tenth tick is longer. The
      first ring of each later assembly is in its own colour (
      {rings.changes.map((k) => `${rings.assemblies[k] ?? ""} at ${String(rings.releases[k] ?? "")}`).join(", ")})
      {busiest > 0
        ? `; the release with the most new gene ids, ${String(rings.releases[busiest] ?? "")} (${groupedInteger(rings.created[busiest] ?? 0)}), is named`
        : ""}
      .
      {journeyWords
        ? `${journeyWords}: a blue grain on the ray straight up marks each release at which it takes a step, the grains joined by a hairline.`
        : ""}{" "}
      From {endpoint("history")}.{news}
    </>
  );
}
