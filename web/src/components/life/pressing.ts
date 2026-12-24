// What the drawings whose marks can be pressed share (LifeDrawing.tsx, ../gene/GeneDrawing.tsx): how a finger presses, and
// how a mark is called to a screen reader.
import { useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import type { Press } from "../../lib/life/open";
import { spoken, type Note } from "../../lib/note";

/** A finger's touch names a mark that has more to give, and the note it opens holds the press; what closes, closes. */
export function useFinger() {
  const finger = useRef(false);
  const [touched, setTouched] = useState(false);
  return {
    touched,
    onDown: (event: ReactPointerEvent) => {
      finger.current = event.pointerType !== "mouse";
      setTouched(finger.current);
    },
    /** Whether a press on a mark takes its step at once. */
    pressed: (by: "key" | "pointer", press: Press | null | undefined): boolean => {
      const at = by === "key" || !finger.current || Boolean(press && "close" in press);
      finger.current = false;
      return at;
    },
  };
}

/** A mark's name for a screen reader: what its note says, and what a press on it gives. */
export function hitName(note: Note, press: Press | null | undefined): string {
  const said = spoken(note);
  return press ? `${said}${said.endsWith(".") ? "" : "."} Press to ${press.words}.` : said;
}
