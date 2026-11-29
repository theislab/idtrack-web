// @vitest-environment jsdom
// The answer's one drawing frame (components/PathFrame.tsx): from the skeleton's first commit through the wait to the
// drawing it is one element carrying the view transition's `path`, only its children replaced.
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { PathFrame, PathFrameHolder } from "../src/components/PathFrame";

afterEach(cleanup);

function Page({ phase }: { phase: "waiting" | "measuring" | "drawn" }) {
  return (
    <PathFrameHolder>
      {phase === "waiting" ? (
        <section>
          <PathFrame className="pv-frame pv-frame--skeleton">
            <div data-testid="axis" />
          </PathFrame>
        </section>
      ) : (
        <div>
          <p>The answer</p>
          <PathFrame className="pv-frame">
            {phase === "measuring" ? <div data-testid="room" /> : <svg data-testid="drawing" />}
          </PathFrame>
        </div>
      )}
    </PathFrameHolder>
  );
}

describe("the answer's drawing frame", () => {
  it("is one element named `path` from the skeleton to the drawing, only its children replaced", () => {
    const { rerender } = render(<Page phase="waiting" />);
    const frame = screen.getByTestId("axis").parentElement;
    expect(frame?.style.getPropertyValue("view-transition-name")).toBe("path");
    expect(frame?.className).toBe("pv-frame pv-frame--skeleton");
    rerender(<Page phase="measuring" />);
    expect(screen.queryByTestId("axis")).toBeNull();
    expect(screen.getByTestId("room").parentElement).toBe(frame);
    rerender(<Page phase="drawn" />);
    expect(screen.getByTestId("drawing").parentElement).toBe(frame);
    expect(frame?.isConnected).toBe(true);
    expect(frame?.className).toBe("pv-frame");
    expect(frame?.style.getPropertyValue("view-transition-name")).toBe("path");
    // One element holds the name.
    const named = [...document.querySelectorAll<HTMLElement>("*")].filter(
      (e) => e.style.getPropertyValue("view-transition-name") === "path",
    );
    expect(named).toEqual([frame]);
  });

  it("is a frame of its own where no holder keeps one", () => {
    render(
      <PathFrame className="pv-frame">
        <span data-testid="alone" />
      </PathFrame>,
    );
    expect(screen.getByTestId("alone").parentElement?.style.getPropertyValue("view-transition-name")).toBe("path");
  });
});
