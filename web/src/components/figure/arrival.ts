// From a plate that waits to what comes in its place (DESIGN.md, "The rule", Waiting). The plate of the answer takes the
// waiting one's place in one commit: where the words over it are taller than the room held for them, it comes down to its
// own place from where the rule stood, instead of jumping there. Where no plate comes (a refusal, nothing found), the
// rule fades where it stood, over what is said. Under reduced motion both are at once.
import { useLayoutEffect, type RefObject } from "react";
import { reducedMotion } from "../../lib/motion";
import { EXIT_MS } from "../v2/useExit";

/** How long a plate takes to its place (tokens.css, `--dur-2`). */
const COMES_MS = 200;

/** Where a plate stands on the page, px: its box, and its rule in it (none yet: where its drawing begins). */
interface Place {
  top: number;
  left: number;
  width: number;
  rule: number;
}

/** The plate that waited and goes in the commit in hand, until another takes its place or none does. */
let waited: { plate: HTMLElement; place: Place } | null = null;

/** A plate in its place: it takes the place of the one that waited, and while it waits itself it gives its own to what
 *  comes. */
export function usePlace(plate: RefObject<HTMLElement | null>, waits: boolean): void {
  useLayoutEffect(() => {
    if (plate.current) arrive(plate.current);
  }, [plate]);
  useLayoutEffect(() => {
    const element = plate.current;
    if (!waits || !element) return;
    // Kept while it waits: in the commit that takes it away, what stood over it may have gone before it.
    let place = placeOf(element);
    const observer = new ResizeObserver(() => {
      place = placeOf(element);
    });
    observer.observe(document.body);
    return () => {
      observer.disconnect();
      leave(element, place);
    };
  }, [plate, waits]);
}

/** Where a plate stands, also while it is on its way there. */
function placeOf(plate: HTMLElement): Place {
  const { top, left, width } = plate.getBoundingClientRect();
  const down = window.scrollY - onItsWay(plate);
  // The rule's drawing (the head of a plate that stays in view has a paper of its own round it), or the room it comes to.
  const rule = plate.querySelector(".rule__svg") ?? plate.querySelector(".plate__drawing") ?? plate;
  return {
    top: top + down,
    left: left + window.scrollX,
    width,
    rule: rule.getBoundingClientRect().top + down,
  };
}

/** How far a plate that comes down still is from its place, px. */
function onItsWay(plate: HTMLElement): number {
  const { transform } = getComputedStyle(plate);
  return transform.startsWith("matrix(") ? Number(transform.slice(7, -1).split(",")[5]) : 0;
}

/** A waiting plate goes, or waits no more. */
function leave(plate: HTMLElement, place: Place): void {
  const left = { plate, place };
  waited = left;
  // The layout effects of the same commit run before this does.
  queueMicrotask(() => {
    if (waited !== left) return;
    waited = null;
    if (!plate.isConnected) fade(left);
  });
}

/** A plate comes: it takes the place of the one that waited, where one goes in the same commit. */
function arrive(plate: HTMLElement): void {
  const before = waited;
  waited = null;
  if (!before || still(plate)) return;
  // Measured once its parts stand where they stay (its signature line at its head, where it is tall).
  queueMicrotask(() => {
    const by = before.place.rule - placeOf(plate).rule;
    if (!plate.isConnected || Math.abs(by) < 1) return;
    plate.animate([{ transform: `translateY(${String(by)}px)` }, { transform: "none" }], {
      duration: COMES_MS,
      easing: "ease-out",
    });
  });
}

/** Whether nothing may move: reduced motion, or a browser that cannot. */
const still = (element: HTMLElement) =>
  reducedMotion() || typeof (element as { animate?: unknown }).animate !== "function";

/** The plate's last picture, fading where it stood. */
function fade({ plate, place }: { plate: HTMLElement; place: Place }): void {
  if (still(plate)) return;
  const picture = plate.cloneNode(true) as HTMLElement;
  picture.setAttribute("aria-hidden", "true");
  picture.inert = true;
  Object.assign(picture.style, {
    position: "fixed",
    top: `${String(place.top - window.scrollY)}px`,
    left: `${String(place.left - window.scrollX)}px`,
    width: `${String(place.width)}px`,
    margin: "0",
    pointerEvents: "none",
  });
  document.body.append(picture);
  const gone = () => {
    picture.remove();
  };
  picture.animate([{ opacity: 1 }, { opacity: 0 }], { duration: EXIT_MS, fill: "forwards" }).finished.then(gone, gone);
}
