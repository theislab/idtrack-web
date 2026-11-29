// The home's picture, one of three (chosen in the masthead, lib/hero/choice.ts), each drawn from the graph in view:
// - the lineages: the gene ids of whole families of the graph (`GET /organisms/{organism}/lineages`), each a line over
//   the releases at which a version of it is active, as growth rings about the centre line, on a field seen in
//   perspective that opens from the first release, far and low under the words, to the last, near and tall at the
//   right; over the release axis, its assembly changes (`GET /organisms/{organism}`) and the release at which most
//   gene ids were new after the first (`GET /organisms/{organism}/history`);
// - the rings: the releases as rings, the first innermost (`GET /organisms/{organism}/history`);
// - the cords: the showcase's most convoluted journeys as knotted cords hanging from one line, time running down
//   (`GET /organisms/{organism}/showcase`).
// Each drawing of the home follows one of the showcase's journeys (drawn at random once a page load, then the next each
// time the home is drawn again, lib/hero/visit.ts): it is the lineages' strongest thread and carries their first light,
// the rings mark the releases of its steps, its cord is drawn at full ink and carries the cords' light, and the caption
// names it. The three pictures read their data through one request state (lib/useRequest.ts: the one recovery rule of
// every read, asked again by itself where waiting is the remedy), and the caption line says, in words, that a picture
// is on its way or what failed. A picture is drawn only in the room the words and the caption leave; where none is left
// it is not drawn and its caption says nothing of it. Each is hidden from the accessibility tree and never
// focused or pressed; its caption says what is drawn and where it comes from, and a sentence for screen readers gives
// the counts. The pointer only lights it.
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { api, type AnyRequestError } from "../../api/client";
import { failureWords } from "../../lib/hero/failure";
import type { ConversionResult, GraphDescription, HistoryResponse, ShowcaseResponse } from "../../api/types";
import type { HeroChoice } from "../../lib/hero/choice";
import type { LineageLayout } from "../../lib/hero/lineageLayout";
import { loadLineageLayout } from "../../lib/hero/lineageLoad";
import {
  cardPlace,
  cordsClaim,
  cordsOf,
  cordsSentence,
  cordWords,
  cordsRoom,
  convolutedAnswers,
  pathGenes,
  type Cords,
  type Rect,
} from "../../lib/hero/cordsModel";
import { journeyReleases } from "../../lib/hero/journey";
import { grownSince, seenBefore } from "../../lib/hero/seen";
import { readRecent } from "../../lib/recent";
import { visitIndex } from "../../lib/hero/visit";
import {
  followedOf,
  gapLifted,
  grownWords,
  lateStep,
  liftedOf,
  ringLifted,
  sampledWords,
  visitWords,
  type Followed,
  type Lifted,
  type SampledGap,
  type VisitWords,
} from "../../lib/hero/words";
import { groupedInteger } from "../../lib/numbers";
import { organismName } from "../../lib/organismNames";
import { useShowcase } from "../../lib/showcase";
import { useReleaseDates } from "../../lib/releaseDatesContext";
import { useRequest, type RequestState } from "../../lib/useRequest";
import { assemblyBands } from "../figure/releases";
import {
  exposeClock,
  pageGraphics,
  reachOf,
  readInks,
  reducedMotion,
  STEPPED,
  watchTheme,
  watchVisible,
  type HeroRoom,
  type Picture,
  type Point,
} from "./canvas";
import { createCords, type CordsDrawn, type CordsPlace, type CordsView } from "./cords";
import {
  AXIS_ROOM,
  AXIS_ROOM_NARROW,
  createField,
  fanSampling,
  fieldAt,
  frameOf,
  pickAt,
  placer,
  sampledGaps,
  type FieldFrame,
} from "./field";
import { createRings, ringLabels, ringsOf, ringsPlace, type RingsLayout, type RingsModel } from "./rings";

/** The ids a desktop and a phone (or a short window, whose field is low) ask for. */
const WIDE_LIMIT = 4_000;
const NARROW_LIMIT = 1_500;
const SMALL = "(max-width: 719px), (max-height: 559px)";
/** The journeys the cords draw. */
const JOURNEYS = 18;
/** How long a picture may be on its way before the caption says so. */
const SAY_WAITING_MS = 1000;
/** A phone's width: the caption says its claim and its key only. */
const NARROW = "(max-width: 719px)";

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

/** The boxes of the hero's words in `element`'s pixels: each block as inked (a line of text as long as it runs, the
 *  actions as their buttons, 16 px about them), the content column's edges and the caption's top. */
function measureRoom(element: Element): { room: HeroRoom; blocks: Rect[]; caption: Rect | null } {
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
  const caption = captionBox ? within(captionBox) : null;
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
    room: {
      width: origin.width,
      height: origin.height,
      words: union,
      captionTop: caption?.top ?? origin.height,
      left,
      right,
      reach: reachOf(origin.width, right),
    },
    blocks,
    caption,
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

/** A picture whose data hold nothing to draw says so on its field (`data-mode="none"`), where a drawn one names its
 *  renderer (`webgl2`, `canvas2d`); its caption says it in words. */
function useNothingToDraw(box: React.RefObject<HTMLDivElement | null>, nothing: boolean): void {
  useEffect(() => {
    const element = box.current;
    if (!nothing || !element) return;
    mark(element, "mode", "none");
    return () => {
      mark(element, "mode", undefined);
    };
  }, [box, nothing]);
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
  placeIn: (measured: ReturnType<typeof measureRoom>) => P | null,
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
      if (place !== null) picture.resize(measured.room.width, measured.room.height, place);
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

/** The cords' picture: the showcase's most convoluted answers as cords (`on`: chosen and its data there), drawn in the
 *  room the words leave, the cord nearest the pointer named on a card clear of every label and word. */
function useCords({
  choice,
  ready,
  showcase,
  description,
  journey,
  box,
  setLifted,
}: {
  choice: HeroChoice;
  ready: boolean;
  showcase: ShowcaseResponse | null;
  description: GraphDescription;
  journey: { index: number } | null;
  box: React.RefObject<HTMLDivElement | null>;
  setLifted: (lifted: Lifted | null) => void;
}) {
  const on = choice === "cords" && ready;
  const visit = journey?.index ?? 0;
  const cords = useMemo(
    () =>
      on && showcase
        ? cordsOf(showcase, JOURNEYS, {
            first: description.releases[0] ?? 0,
            last: description.releases[description.releases.length - 1] ?? 0,
            changes: assemblyBands(description)
              .slice(1)
              .map((b) => b.first),
          })
        : null,
    [on, showcase, description],
  );
  const view = useRef<CordsView | null>(null);
  const blocks = useRef<Rect[]>([]);
  // The cords drawn (all where the room gives each 18 px, else the most convoluted that fit) and the lay's pitch.
  const [drawn, setDrawn] = useState<CordsDrawn | null>(null);
  const make = useMemo(() => {
    if (!cords?.cords.length) return null;
    const names = new Map(assemblyBands(description).map((b) => [b.first, b.name]));
    return (canvas: HTMLCanvasElement, layer: HTMLDivElement, changed: () => void) => {
      view.current = createCords(canvas, layer, cords, {
        reduced: reducedMotion() && !STEPPED,
        visit,
        names,
        stepped: STEPPED,
        changed,
        drawn: setDrawn,
      });
      return view.current;
    };
  }, [cords, visit, description]);
  const state = usePicture<CordsPlace>(
    box,
    make,
    // Drawn where the cords have a room (the renderer lays them out there); where they have none, not drawn.
    (m) => {
      blocks.current = m.blocks;
      const column = { left: m.room.left, right: m.room.right };
      return cordsRoom(m.room.width, m.room.height, m.blocks, m.caption, column)
        ? { words: m.blocks, caption: m.caption, column }
        : null;
    },
    (picture, p) => {
      const j = picture.setPointer(p, -1);
      const cord = cords?.cords[j];
      const layout = view.current?.layout();
      if (!cord || !view.current || !layout) return null;
      const words = cordWords(cord);
      // The card: about 8 px a character of the id, 6.2 of the line, 56 px tall; clear of every label and word.
      const card = { width: Math.max(words.title.length * 8.2, words.line.length * 6.2) + 30, height: 56 };
      const at = cardPlace(layout, j, p, card, [...view.current.labels(), ...blocks.current]);
      return { x: at.x, y: at.y, ...words, side: "at" };
    },
    setLifted,
    false,
  );
  return { cords, drawn, state };
}

/** The identifiers this browser converted last in the graph in view (`idtrack-recent`, at most five), read once. */
function useFollowed(organism: string): string[] {
  return useMemo(
    () => [...new Set(readRecent().flatMap((r) => (r.organism === organism ? [r.identifier] : [])))],
    [organism],
  );
}

/** The lineages' picture: the layout drawn as the field in the room the words leave, the journey of the visit, the
 *  showcase's strong threads and the threads this browser followed with their families; the id under the pointer
 *  named, over a sampled gap with its sampling. */
function useLineages({
  on,
  layout,
  journey,
  onJourney,
  followedNames,
  narrow,
  box,
  setLifted,
}: {
  on: boolean;
  layout: LineageLayout | null;
  journey: { result: ConversionResult } | null;
  onJourney: ReadonlySet<string>;
  followedNames: readonly string[];
  narrow: boolean;
  box: React.RefObject<HTMLDivElement | null>;
  setLifted: (lifted: Lifted | null) => void;
}) {
  const [frame, setFrame] = useState<FieldFrame | null>(null);
  const [captionTop, setCaptionTop] = useState(0);
  // The gaps whose fans' inner curves are sampled at this size (said on the pointer's card and to a screen reader).
  const sampled = useMemo(
    () =>
      layout && frame ? sampledGaps(layout, fanSampling(layout, frame, Math.min(2, window.devicePixelRatio || 1))) : [],
    [layout, frame],
  );
  const followed = useMemo(() => (layout ? followedOf(layout, followedNames) : null), [layout, followedNames]);
  const make = useMemo(() => {
    if (!on || !layout) return null;
    const index = new Map(layout.ids.map((id, i) => [id, i]));
    const focus = journey ? [...pathGenes(journey.result)].flatMap((g) => index.get(g) ?? []) : [];
    // The strong threads: the ids the showcase's journeys pass (their families' other ids are lines of the field).
    const threads = [...onJourney].flatMap((g) => index.get(g) ?? []);
    const yours = [...(followed?.family ?? [])];
    return (canvas: HTMLCanvasElement, layer: HTMLDivElement, changed: () => void, painted: () => void) =>
      createField(canvas, layout, {
        reduced: reducedMotion() && !STEPPED,
        focus,
        threads,
        ...(yours.length ? { followed: yours } : {}),
        stepped: STEPPED,
        layer,
        changed,
        painted,
      });
  }, [on, layout, journey, onJourney, followed]);
  const state = usePicture<FieldFrame>(
    box,
    make,
    (m) => {
      const f = layout ? frameOf(m.room, layout.top, narrow ? AXIS_ROOM_NARROW : AXIS_ROOM) : null;
      setFrame(f);
      setCaptionTop(m.room.captionTop);
      return f;
    },
    (picture, p) => {
      if (!layout || !frame) return null;
      const at = fieldAt(frame, p.x, p.y);
      const inside = at.x >= 0 && at.x <= 1 && Math.abs(at.y) <= 0.5;
      const id = pickAt(layout, frame, p);
      picture.setPointer(p, id);
      // Over a gap whose fans are sampled, the card says so (with the id under the pointer, if any).
      const n = layout.releases.length;
      const release = layout.releases[Math.floor(at.x * (n - 1))];
      const gap = inside ? sampled.find((g) => g.from === release) : undefined;
      if (id < 0) return gap ? gapLifted(gap, p) : null;
      const words = liftedOf(layout, id, p, onJourney, followed ?? undefined);
      return gap ? { ...words, line: `${words.line} · ${sampledWords(gap)}` } : words;
    },
    setLifted,
  );
  return { state, frame, captionTop, sampled, followed };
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
      const place = ringsPlace(m.room, rings.releases.length);
      if (!place) return null;
      setHalf(place.form === "rise");
      return { place, labels: ringLabels(rings, place, m.room) };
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

/** What the caption's status says: the address's own note first, then a failure, a picture on its way or nothing to
 *  draw. */
function statusOf(
  note: string | null,
  state: PictureState,
  late: boolean,
  nothing: boolean,
  choice: HeroChoice,
  organism: string,
): ReactNode {
  const first = note ? `${note} ` : "";
  if (state.state === "failed")
    return `${first}The picture could not be drawn: ${failureWords(state.endpoint, state.error)}`;
  if (state.state === "loading" && late) return `${first}${waitingWords(choice, organismName(organism))}`;
  if (nothing)
    return `${first}The showcase of the ${organismName(organism)} graph (GET /api/v1/organisms/${organism}/showcase) holds no answer with a path to draw.`;
  return note;
}

/** The data of a drawing of the home: the lineages (with the families this browser followed), the history (for the
 *  rings, the lineages' axis, and a graph grown since it was last seen), the showcase; their one state. */
function useHeroData(description: GraphDescription, choice: HeroChoice, grown: readonly number[]) {
  const organism = description.organism;
  const media = (query: string) => typeof window.matchMedia === "function" && window.matchMedia(query).matches;
  const limit = media(SMALL) ? NARROW_LIMIT : WIDE_LIMIT;
  const eras = useMemo(
    () =>
      assemblyBands(description)
        .slice(1)
        .map((b) => b.first),
    [description],
  );
  const followedNames = useFollowed(organism);
  const lineal = choice === "lineages";
  // With no thread followed, the request is the one every drawing of this graph shares.
  const more = followedNames.length ? `|${followedNames.join(",")}` : "";
  const lineages = useRequest(
    lineal ? `hero-lineages|${organism}|${String(limit)}|${eras.join(",")}${more}` : null,
    (signal, fresh) => loadLineageLayout(organism, limit, eras, signal, fresh, followedNames),
  );
  const history = useRequest(choice === "cords" && !grown.length ? null : `history|${organism}`, (signal, fresh) =>
    api.history(organism, { signal, fresh }),
  );
  const showcase = useShowcase(organism);
  const parts: Part<unknown>[] = [{ endpoint: `GET /api/v1/organisms/${organism}/showcase`, state: showcase }];
  if (choice !== "cords" || grown.length)
    parts.unshift({ endpoint: `GET /api/v1/organisms/${organism}/history`, state: history });
  if (lineal) parts.unshift({ endpoint: `GET /api/v1/organisms/${organism}/lineages`, state: lineages });
  return {
    state: pictureState(parts),
    layout: lineal ? answerOf(lineages) : null,
    history: answerOf(history),
    showcase: answerOf(showcase),
    followedNames,
  };
}

export function HeroField({
  description,
  choice,
  note,
  visit,
}: {
  description: GraphDescription;
  choice: HeroChoice;
  /** A statement of the address's own (an organism it names that the server does not hold), said first. */
  note: string | null;
  /** Which drawing of the home this is (`lib/hero/visit.ts`): the journey it follows. */
  visit: number;
}) {
  const organism = description.organism;
  const narrow = typeof window.matchMedia === "function" && window.matchMedia(NARROW).matches;
  const bands = useMemo(() => assemblyBands(description), [description]);
  const lineal = choice === "lineages";
  // The releases the graph has grown by since this browser last saw it (said once, in the journey's place).
  const grown = useMemo(
    () => grownSince(seenBefore(organism, description.releases.at(-1) ?? 0), description.releases),
    [organism, description],
  );
  const data = useHeroData(description, choice, grown);
  const { state, layout, history: historyBody, showcase: showcaseBody } = data;
  const late = useLate(state.state === "loading");
  const answers = useMemo(() => (showcaseBody ? convolutedAnswers(showcaseBody, JOURNEYS) : []), [showcaseBody]);
  const ready = state.state === "done";
  const journey = useMemo(() => {
    if (!ready) return null;
    if (!layout) return visitJourney(answers, visit, (r) => journeyReleases(r).length > 0);
    const index = new Map(layout.ids.map((id, i) => [id, i]));
    return visitJourney(answers, visit, (r) => [...pathGenes(r)].some((g) => index.has(g)));
  }, [ready, layout, answers, visit]);

  const onJourney = useMemo(() => new Set(answers.flatMap((r) => [...pathGenes(r)])), [answers]);
  const visitSaid = useMemo(() => visitOf(journey?.result ?? null, showcaseBody), [journey, showcaseBody]);
  const grownSaid = grown.length && historyBody ? grownWords(grown, historyBody) : null;
  const box = useRef<HTMLDivElement>(null);
  const [lifted, setLifted] = useState<Lifted | null>(null);

  const lines = useLineages({
    on: lineal && ready,
    layout,
    journey,
    onJourney,
    followedNames: data.followedNames,
    narrow,
    box,
    setLifted,
  });
  const rings = useMemo(
    () => (choice === "rings" && historyBody && ready ? ringsOf(historyBody, bands) : null),
    [choice, historyBody, bands, ready],
  );
  const ringsPicture = useRings({ rings, journey, box, setLifted });
  const {
    cords,
    drawn: cordsDrawn,
    state: cordsState,
  } = useCords({
    choice,
    ready,
    showcase: showcaseBody,
    description,
    journey,
    box,
    setLifted,
  });

  const { drawn, moving, painted } = lineal ? lines.state : choice === "rings" ? ringsPicture.state : cordsState;
  const nothing = cords?.cords.length === 0;
  useNothingToDraw(box, nothing);
  const status = statusOf(note, state, late, nothing, choice, organism);
  const followedCount = lines.followed?.ids.size ?? 0;
  const ids = { claim: `${organism}-${choice}-claim`, counts: `${organism}-${choice}-counts` };
  const captionRef = useRef<HTMLElement>(null);
  useOneLine(captionRef);
  // A picture not drawn (no room, or nothing to draw) is not described: its caption says only why.
  const described = ready && drawn !== false && !nothing;
  const shown = drawn === true && painted;
  return (
    <figure
      className="hero2__figure"
      aria-labelledby={described ? ids.claim : undefined}
      aria-describedby={described ? ids.counts : undefined}
    >
      <div className="hero2__field" ref={box} aria-hidden="true" data-picture={choice}>
        {lineal && layout && lines.frame && shown ? (
          <Axis
            description={description}
            layout={layout}
            frame={lines.frame}
            history={historyBody}
            captionTop={lines.captionTop}
            narrow={narrow}
            timed={picturesMove()}
          />
        ) : null}
        {lifted ? <LiftCard lifted={lifted} /> : null}
      </div>
      <figcaption className="hero2__caption" ref={captionRef}>
        <span className="hero2__state" role="status">
          {status}
        </span>
        {described ? (
          // Laid out as soon as the data are there (hidden until the picture's first pixels are on its canvas), so
          // that the caption's height, and with it the picture's foot and its axis, never move when the picture
          // arrives, and its key never stands over bare paper.
          <span className={`hero2__said${shown ? "" : " hero2__said--pending"}`}>
            <Caption
              description={description}
              choice={choice}
              layout={layout}
              rings={rings}
              ringsHalf={ringsPicture.half}
              cords={cords}
              cordsDrawn={cordsDrawn}
              moving={moving}
              visit={visitSaid}
              grown={grownSaid}
              followed={followedCount}
              claimId={ids.claim}
            />
          </span>
        ) : null}
      </figcaption>
      {described ? (
        <p className="visually-hidden" id={ids.counts}>
          <Counts
            description={description}
            choice={choice}
            layout={layout}
            rings={rings}
            ringsHalf={ringsPicture.half}
            cords={cords}
            cordsDrawn={cordsDrawn}
            visit={visitSaid}
            journeyIndex={journey?.index ?? null}
            sampled={lines.sampled}
            grown={grownSaid}
            followed={lines.followed}
          />
        </p>
      ) : null}
    </figure>
  );
}

/** The words beside the pointer, on an opaque card (on the left of the point in the right third of the window). */
function LiftCard({ lifted }: { lifted: Lifted }) {
  const side = lifted.side
    ? ` hero2__lift--${lifted.side}`
    : lifted.x > window.innerWidth * 0.66
      ? " hero2__lift--left"
      : "";
  return (
    <div className={`hero2__lift${side}`} style={{ left: lifted.x, top: lifted.y }}>
      <span className="hero2__lift-id mono">{lifted.title}</span>
      <span className="hero2__lift-line">{lifted.line}</span>
    </div>
  );
}

/** The threads this browser followed, for a screen reader: how many of its recent conversions the lineages draw, with
 *  how many ids of their families (nothing where there is none). */
function followedSentence(followed: Followed | null): string {
  const n = followed?.ids.size ?? 0;
  if (!followed || !n) return "";
  const family = followed.family.size;
  return ` ${String(n)} ${n === 1 ? "id" : "ids"} this browser converted last ${n === 1 ? "is" : "are"} drawn as the threads you followed, with ${n === 1 ? "its family" : "their families"} (${groupedInteger(family)} ${family === 1 ? "id" : "ids"} in all), in full ink.`;
}

/** Whether the picture will move: drawn by WebGL2 on a GPU (or on the development clock), and no reduced motion. */
function picturesMove(): boolean {
  const graphics = pageGraphics();
  return graphics.webgl2 && (!graphics.software || STEPPED) && (STEPPED || !reducedMotion());
}

/** What the caption says while a picture is on its way. */
function waitingWords(choice: HeroChoice, name: string): string {
  if (choice === "lineages") return `Drawing the lineages of the ${name} graph…`;
  if (choice === "rings") return `Drawing the releases of the ${name} graph as rings…`;
  return `Drawing the most convoluted journeys of the ${name} graph…`;
}

/** The release axis under the lineages: the first release of each assembly with its name, the release at which most
 *  gene ids were new after the first (from `/history`, with their number), and the last release, at the field's foot;
 *  the assembly changes as hairlines up through the field to its outermost line there. Toward the far end the releases
 *  lie close: a name with no room beside its neighbour moves to a second row, or is left out, then a release; every
 *  name is left out where its row would come within 8 px of the caption. Where the field moves (`timed`), each tick
 *  and hairline appears as the field's reveal along time passes its release, on the field's own clock (`data-reveal`,
 *  field.ts); where it holds still, all at once. */
function Axis({
  description,
  layout,
  frame,
  history,
  captionTop,
  narrow,
  timed,
}: {
  description: GraphDescription;
  layout: LineageLayout;
  frame: FieldFrame;
  history: HistoryResponse | null;
  captionTop: number;
  narrow: boolean;
  timed: boolean;
}) {
  const bands = assemblyBands(description);
  const last = description.releases[description.releases.length - 1];
  const n = layout.releases.length;
  const place = placer(frame);
  const kOf = (release: number) => layout.releases.indexOf(release);
  const uOf = (release: number) => (n > 1 ? kOf(release) / (n - 1) : 0.5);
  const xOf = (release: number) => place(uOf(release), 0.5).x;
  const late = lateStep(
    history,
    bands.map((b) => b.first),
  );
  const top = frame.near.bottom + 10;
  // Rows: the releases, then the names, then a second row of names; each 14 px.
  const rows = narrow ? 1 : top + 3 * 14 + 8 <= captionTop ? 3 : top + 2 * 14 + 8 <= captionTop ? 2 : 1;
  interface Tick {
    key: string;
    release: number;
    name: string;
    kind: string;
    x: number;
    show: boolean;
    row: number;
  }
  const ticks: Tick[] = [
    ...bands.map((band, i) => ({
      key: String(band.assembly),
      release: band.first,
      name: band.name,
      kind: i === 0 ? "first" : "",
    })),
    ...(late
      ? [{ key: "late", release: late.release, name: `${groupedInteger(late.created)} new`, kind: "late" }]
      : []),
    ...(last !== undefined ? [{ key: "last", release: last, name: "", kind: "last" }] : []),
  ]
    .sort((a, b) => a.release - b.release || (a.kind === "last" ? 1 : -1))
    .filter((t, i, all) => all.findIndex((o) => o.release === t.release) === i)
    .map((t) => ({ ...t, x: xOf(t.release), show: true, row: rows > 1 && t.name ? 1 : 0 }));
  const width = (text: string) => text.length * 6.5;
  const extent = (t: Tick, text: string): [number, number] => {
    const w = width(text);
    return t.kind === "first" ? [t.x, t.x + w] : t.kind === "last" ? [t.x - w, t.x] : [t.x - w / 2, t.x + w / 2];
  };
  const clash = (a: [number, number], b: [number, number]) => a[0] < b[1] + 10 && b[0] < a[1] + 10;
  // The releases: the first and the last always; another where it has room.
  const shown: Tick[] = [];
  for (const t of ticks) {
    const keep =
      t.kind === "first" ||
      t.kind === "last" ||
      shown.every((s) => !clash(extent(s, String(s.release)), extent(t, String(t.release))));
    if (!keep) {
      t.show = false;
      continue;
    }
    // A release that crowds the last gives way to it.
    shown.push(t);
  }
  const lastTick = shown[shown.length - 1];
  for (const t of shown.slice(0, -1))
    if (
      lastTick &&
      t.kind !== "first" &&
      clash(extent(t, String(t.release)), extent(lastTick, String(lastTick.release)))
    )
      t.show = false;
  // The names: on the first row of names where they have room, else on the second, else left out.
  const placed: { row: number; span: [number, number] }[] = [];
  for (const t of shown) {
    if (!t.show || !t.name || rows < 2) {
      t.row = 0;
      continue;
    }
    const span = extent(t, t.name);
    const free = (row: number) => placed.every((p) => p.row !== row || !clash(p.span, span));
    t.row = free(1) ? 1 : rows > 2 && free(2) ? 2 : 0;
    if (t.row) placed.push({ row: t.row, span });
  }
  return (
    <>
      <div className={`hero2__axis${timed ? " hero2__axis--timed" : ""}`} style={{ top }}>
        {shown
          .filter((t) => t.show)
          .map((t) => (
            <span
              key={t.key}
              className={`hero2__tick${t.kind ? ` hero2__tick--${t.kind}` : ""}`}
              style={{ left: t.x }}
              data-reveal={uOf(t.release)}
            >
              <span className="hero2__tick-release mono">{t.release}</span>
              {t.row ? (
                <span className="hero2__tick-name" style={{ top: t.row * 14 }}>
                  {t.name}
                </span>
              ) : null}
            </span>
          ))}
      </div>
      {[...bands.slice(1).map((b) => b.first), ...(late ? [late.release] : [])].map((release) => {
        const k = kOf(release);
        if (k < 0) return null;
        const at = place(uOf(release), layout.top[k] ?? -0.5);
        return (
          <span
            key={release}
            className={`hero2__change${late?.release === release ? " hero2__change--late" : ""}${timed ? " hero2__change--timed" : ""}`}
            style={{ left: at.x, top: at.y, height: frame.near.bottom - at.y }}
            data-reveal={uOf(release)}
          />
        );
      })}
    </>
  );
}

/** The journey this drawing of the home follows, in the caption: the id asked for, its kind and its steps, beside the
 *  picture's strongest stroke (on a phone the id and its kind; on a small phone left out). Said whole for a screen reader
 *  (with its answer) in the figure's description, so hidden here from assistive technology. */
function VisitEntry({ words, choice }: { words: VisitWords; choice: HeroChoice }) {
  return (
    <span className="hero2__visit" aria-hidden="true">
      <span className={`hero2__key-journey hero2__key-journey--${choice}`} />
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
  choice,
  layout,
  rings,
  ringsHalf,
  cords,
  cordsDrawn,
  moving,
  visit,
  grown,
  followed,
  claimId,
}: {
  description: GraphDescription;
  choice: HeroChoice;
  layout: LineageLayout | null;
  rings: RingsModel | null;
  /** The rings drawn as half a disc: every run on its upper half. */
  ringsHalf: boolean;
  cords: Cords | null;
  cordsDrawn: CordsDrawn | null;
  moving: boolean;
  visit: VisitWords | null;
  /** What is new since this browser last saw the graph, said once in the journey's place (null: nothing). */
  grown: string | null;
  /** How many ids this browser followed the lineages draw (their key's entry only where there is one). */
  followed: number;
  claimId: string;
}) {
  const name = organismName(description.organism);
  const tail = (path: string) => (
    <>
      {grown ? (
        <span className="hero2__grown">{grown}</span>
      ) : visit ? (
        <VisitEntry words={visit} choice={choice} />
      ) : null}
      <span className="hero2__source mono">
        GET /api/v1/organisms/{description.organism}/{path}
      </span>
    </>
  );
  if (choice === "lineages" && layout)
    return (
      <>
        <span className="hero2__claim" id={claimId}>
          <span className="mono">{groupedInteger(layout.shown)}</span> of{" "}
          <span className="mono">{groupedInteger(layout.genes)}</span> gene ids of <em>{name}</em>
        </span>
        <span className="hero2__key" aria-hidden="true">
          <span className="hero2__key-dot" /> a new version
        </span>
        <span className="hero2__key" aria-hidden="true">
          <span className="hero2__key-curve hero2__key-curve--event" /> a fan
        </span>
        <span className="hero2__key" aria-hidden="true">
          <span className="hero2__key-curve" /> one id continued by another
        </span>
        {followed ? (
          <span className="hero2__key" aria-hidden="true">
            <span className="hero2__key-followed" /> a thread you followed
          </span>
        ) : null}
        {tail("lineages")}
      </>
    );
  if (choice === "rings" && rings) {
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
  if (choice === "cords" && cords)
    return (
      <>
        <span className="hero2__claim" id={claimId}>
          {cordsClaim(cordsDrawn?.chosen ?? cords.cords.map((_, j) => j))} of the <em>{name}</em> showcase
        </span>
        <span className="hero2__key" aria-hidden="true">
          <span className="hero2__key-knot" /> a split or merge
        </span>
        <span className="hero2__key" aria-hidden="true">
          <span className="hero2__key-dot" /> a new version
        </span>
        <span className="hero2__key" aria-hidden="true">
          <span className="hero2__key-sleeve" /> another database
        </span>
        {tail("showcase")}
      </>
    );
  return null;
}

/** The sentence for screen readers: what is drawn, counted, and the journey this visit follows. */
function Counts({
  description,
  choice,
  layout,
  rings,
  ringsHalf,
  cords,
  cordsDrawn,
  visit,
  journeyIndex,
  sampled,
  grown,
  followed,
}: {
  description: GraphDescription;
  choice: HeroChoice;
  layout: LineageLayout | null;
  rings: RingsModel | null;
  ringsHalf: boolean;
  cords: Cords | null;
  cordsDrawn: CordsDrawn | null;
  visit: VisitWords | null;
  /** The journey this visit follows: its place among the cords. */
  journeyIndex: number | null;
  sampled: readonly SampledGap[];
  grown: string | null;
  followed: Followed | null;
}) {
  const first = description.releases[0];
  const last = description.releases[description.releases.length - 1];
  const span = first !== undefined && last !== undefined ? `${String(first)}–${String(last)}` : "";
  const endpoint = (path: string) => `GET /api/v1/organisms/${description.organism}/${path}`;
  const journeyWords = visit
    ? ` The journey this visit follows is the answer to ${visit.id}, ${visit.answer}, ${visit.kind}, ${visit.steps}`
    : "";
  const news = grown ? ` The graph is ${grown}.` : "";
  const yours = followedSentence(followed);
  if (choice === "lineages" && layout)
    return (
      <>
        Each line is one gene id over the releases at which a version of it is active, Ensembl {span}, the ids of the
        first assembly in deep ink and those that began in a later one in a lighter neutral ink; the ids that begin
        together at one release open from the field&apos;s edge over their first releases. The{" "}
        {groupedInteger(layout.counts.versions)} grains are new versions Ensembl gave them (blue), and the{" "}
        {groupedInteger(layout.counts.edges)} curves are history edges from one id to another,{" "}
        {groupedInteger(layout.counts.fans)} of them where Ensembl&apos;s mapping fans out to two or more ids or in from
        two or more (orange), the others one id continued by another (blue).
        {sampled.length
          ? ` Where a gap holds more fan curves than the field has pixels there, each fan's two outer curves are drawn and one in so many of the others: ${sampled.map(sampledWords).join("; ")}.`
          : ""}{" "}
        The ids are {groupedInteger(layout.counts.families)} whole families of ids joined by such edges (
        {groupedInteger(layout.counts.singles)} of them a single id): first those of the showcase&apos;s journeys, then
        others in a fixed order; the ids the showcase&apos;s journeys pass are drawn as strong threads.
        {journeyWords ? `${journeyWords}: its lines are drawn strongest, in blue, and carry the first light.` : ""}
        {yours} From {endpoint("lineages")}.{news}
      </>
    );
  if (choice === "rings" && rings) {
    const unit = groupedInteger(rings.unit);
    const many = rings.unit !== 1;
    const busiest = rings.created.reduce((best, c, k) => (c > (rings.created[best] ?? 0) ? k : best), 0);
    return (
      <>
        Each ring is one release, from {rings.releases[0]} at the centre to {rings.releases.at(-1)} at the rim, its line
        the brighter the more gene ids are active there; outside it a tick for every {unit}{" "}
        {many ? "gene ids" : "gene id"} whose first release it is, inside it a tick for every {unit}{" "}
        {many ? "retirements" : "retirement"} of a gene id on the way into it, the other way round, and between it and
        the ring inside it an orange spoke for every {unit} {many ? "gene versions" : "gene version"} whose history
        edges fan out to two or more versions or in from two or more (
        {groupedInteger(rings.fans.reduce((a, b) => a + b, 0))} in all), from where its new ids&apos; ticks start. Every
        ring&apos;s ticks and spokes stand at one pitch, the busiest ring&apos;s making{" "}
        {ringsHalf ? "half a turn, every run on the upper half of the disc" : "one turn"}; a count that is not a whole
        number of ticks ends in a shorter tick as long as the rest, and every tenth tick is longer. The first ring of
        each later assembly is in its own colour (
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
  if (choice === "cords" && cords)
    return (
      <>
        {cordsSentence(cords, {
          name: organismName(description.organism),
          assemblies: new Map(assemblyBands(description).map((b) => [b.first, b.name])),
          endpoint: endpoint("showcase"),
          visit: journeyIndex,
          chosen: cordsDrawn?.chosen,
          turn: cordsDrawn?.turn,
        })}
        {news}
      </>
    );
  return null;
}
