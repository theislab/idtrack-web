// The note of a figure's element: its exact values, over the figure, without moving anything around it. The pointer
// can move onto it without it vanishing (the figure passes the note's pointer props); Escape hides it. It is whole in
// the window: on the other side of its element where the window ends before it does.
import { useLayoutEffect, useRef } from "react";
import type { Note } from "../../lib/note";
import { NOTE_EDGE, noteTop, roomOver } from "./inWindow";

/** What a press on the element gives, in words that complete "Press to …"; `onPress`: the note holds the press itself, as
 *  a button (a finger that touched the element to read it). */
export interface NotePress {
  words: string;
  onPress?: (() => void) | undefined;
}

const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** The note of an element at `x` inside a positioned container, kept within its width: it begins at `under`, or ends at
 *  `over` (rather there where `above`), as the window has room. */
export function FigureNote({
  x,
  over,
  under,
  width,
  above = false,
  note: { title, lines },
  pointer,
  press,
}: {
  x: number;
  over: number;
  under: number;
  width: number;
  above?: boolean;
  note: Note;
  pointer?: { onPointerEnter: () => void; onPointerLeave: () => void };
  press?: NotePress | null;
}) {
  const box = useRef<HTMLDivElement>(null);
  // What the note says can change while it is shown, so it is placed anew with every drawing of it.
  useLayoutEffect(() => {
    const [note, container] = [box.current, box.current?.parentElement];
    if (!note || !container) return;
    const { top } = container.getBoundingClientRect();
    const from = roomOver(container) + NOTE_EDGE - top;
    const to = document.documentElement.clientHeight - NOTE_EDGE - top;
    note.style.top = `${String(noteTop({ over, under, above, height: note.offsetHeight }, { from, to }))}px`;
  });
  const noteWidth = Math.min(320, width - 8);
  const left = Math.max(4, Math.min(width - noteWidth - 4, x - noteWidth / 2));
  return (
    <div
      ref={box}
      className="fig-note"
      role={press?.onPress ? "group" : "tooltip"}
      aria-label={press?.onPress ? title : undefined}
      style={{ left, width: noteWidth }}
      {...pointer}
    >
      <span className="fig-note__title">{title}</span>
      {lines.map((line) => (
        <span key={line} className="fig-note__quiet">
          {line}
        </span>
      ))}
      {press?.onPress ? (
        <button type="button" className="fig-note__press button button--secondary" onClick={press.onPress}>
          {capital(press.words)}
        </button>
      ) : press ? (
        <span className="fig-note__press">Press to {press.words}</span>
      ) : null}
    </div>
  );
}
