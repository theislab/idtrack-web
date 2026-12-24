// What the pointer does now, told once for every part that must know it.
//
// Whether it moved: a page that scrolls, or is laid out anew, under a pointer at rest is told of a move as well (Safari
// sends the figure under it a `pointermove` at the place it already had), and such a move chooses nothing: what the
// keyboard chose stays. Told by the pointer's place in the window, which a page moving under it leaves.
//
// Whether it presses, whether with a finger, and what it pressed last: a press need not give the focus to what is pressed (Safari on a Mac
// gives a button and a link none: it goes to the page round them), so a focus that leaves during a press is not a reader
// gone on by Tab, and what a press opened gives the focus back to the button pressed, not to what held it.

let place = { x: Number.NaN, y: Number.NaN };
let moved = false;
let down = false;
let finger = false;
let pressed: HTMLElement | null = null;

if (typeof window !== "undefined") {
  // Before every handler of the page, which reads it.
  const first = { capture: true, passive: true };
  window.addEventListener(
    "pointermove",
    ({ clientX: x, clientY: y }) => {
      moved = x !== place.x || y !== place.y;
      place = { x, y };
    },
    first,
  );
  window.addEventListener(
    "pointerdown",
    ({ target, pointerType }) => {
      down = true;
      finger = pointerType === "touch";
      pressed = target instanceof Element ? target.closest<HTMLElement>("button, a[href]") : null;
    },
    first,
  );
  const up = () => {
    down = false;
  };
  window.addEventListener("pointerup", up, first);
  window.addEventListener("pointercancel", up, first);
  window.addEventListener(
    "keydown",
    () => {
      up();
      finger = false;
      pressed = null;
    },
    first,
  );
}

/** Whether the pointer itself moved in the `pointermove` being handled. */
export const pointerMoved = (): boolean => moved;

/** Whether a press is under way: from the pointer's going down to its coming up. */
export const pressing = (): boolean => down;

/** Whether the last press was a finger's: a field that took the focus then would bring up the keyboard over what the press
 *  opened. */
export const byFinger = (): boolean => finger;

/** What opened a part that opens now, to give the focus back to: the control that holds the focus, else the one pressed. */
export function openerNow(): Element | null {
  const held = document.activeElement;
  if (held?.matches("a[href], button, input, select, textarea, summary, [tabindex='0']")) return held;
  return pressed?.isConnected ? pressed : held;
}
