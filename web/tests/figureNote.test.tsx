// @vitest-environment jsdom
// The note of a figure's mark: whole in the window (src/components/figure/inWindow.ts), and one at a time on a page
// (src/components/figure/roving.ts).
import { fireEvent, render, screen } from "@testing-library/react";
import { useRef } from "react";
import { describe, expect, it } from "vitest";
import { FigureNote } from "../src/components/figure/FigureNote";
import { noteTop } from "../src/components/figure/inWindow";
import { useRoving } from "../src/components/figure/roving";

describe("where a note stands", () => {
  const mark = { over: 480, under: 520, height: 100 };
  it("is under its mark, or over it, as the window has room", () => {
    const window = { from: 72, to: 700 };
    expect(noteTop({ ...mark, above: false }, window)).toBe(520);
    expect(noteTop({ ...mark, above: true }, window)).toBe(380);
    expect(noteTop({ ...mark, above: false }, { ...window, to: 600 })).toBe(380);
    expect(noteTop({ ...mark, above: true }, { ...window, from: 400 })).toBe(520);
  });

  it("stays in the window where neither side has room for it", () => {
    expect(noteTop({ ...mark, above: false }, { from: 440, to: 600 })).toBe(500);
    expect(noteTop({ ...mark, above: true }, { from: 390, to: 560 })).toBe(390);
    // The point of a long line can lie under the window's foot, or over its head.
    expect(noteTop({ ...mark, above: true }, { from: 0, to: 300 })).toBe(200);
    expect(noteTop({ ...mark, above: false }, { from: 700, to: 1000 })).toBe(700);
  });
});

function Figure({ name }: { name: string }) {
  const box = useRef<HTMLDivElement>(null);
  const roving = useRoving(2, () => box.current);
  return (
    <div ref={box}>
      {[0, 1].map((i) => (
        <button key={i} {...roving.bind(i)}>
          {name} {i}
        </button>
      ))}
      {roving.shown === null ? null : (
        <FigureNote
          x={0}
          over={0}
          under={0}
          width={400}
          note={{ title: `${name} ${String(roving.shown)}`, lines: [] }}
        />
      )}
    </div>
  );
}

describe("the notes of a page", () => {
  it("are one at a time: a touch in one figure takes away the note of another", () => {
    render(
      <>
        <Figure name="first" />
        <Figure name="second" />
      </>,
    );
    const notes = () => screen.queryAllByRole("tooltip").map((note) => note.textContent);
    fireEvent.focus(screen.getByRole("button", { name: "first 0" }));
    expect(notes()).toEqual(["first 0"]);
    fireEvent.pointerEnter(screen.getByRole("button", { name: "second 1" }), { pointerType: "touch" });
    expect(notes()).toEqual(["second 1"]);
    fireEvent.pointerEnter(screen.getByRole("button", { name: "first 1" }), { pointerType: "touch" });
    expect(notes()).toEqual(["first 1"]);
  });
});
