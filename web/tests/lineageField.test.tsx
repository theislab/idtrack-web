// @vitest-environment jsdom
// An organism's lineage field is built once per answer: re-rendering the page around it (a change of the address the
// field does not read, a theme, the tab chosen again) neither lays its lineages out again nor makes a new renderer.
// The request's state is the same object from one render to the next until it changes (lib/useRequest.ts).
import { act, cleanup, render, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { LineagesResponse } from "../src/api/types";
import { layoutLineages, stableName } from "../src/lib/explore/lineageLayout";
import type * as FieldModule from "../src/components/explore/field";
import type * as LineageView from "../src/lib/explore/lineageView";
import { description } from "./fixtures";
import {
  familyDrawing,
  familyFrame,
  idsStarting,
  linePath,
  releasesInView,
  viewFrame,
} from "../src/lib/explore/lineageView";

const linePathOf = (layout: Parameters<typeof linePath>[0], id: number, frame: Parameters<typeof linePath>[2]) =>
  linePath(layout, { id, k: 0 }, frame).d;

const lineages: LineagesResponse = {
  organism: "sus_scrofa",
  content_digest: "0".repeat(64),
  releases: [10, 11, 12, 13],
  genes: 5,
  families: 3,
  focus_families: 1,
  ids: ["A", "B", "C", "D"],
  family_starts: [0, 2, 3],
  active: [[[10, 11]], [[12, 13]], [[10, 13]], [[11, 13]]],
  versions: [[11], [], [12, 13], []],
  edges: [[0, 1, 11, 12, 0.9]],
};

const made = vi.hoisted(() => ({ fields: 0, layouts: 0, figures: 0, pointed: 0 }));

// The figure's own render, counted by a call it makes once a render (the search's suggestions).
vi.mock("../src/lib/explore/lineageView", async (importOriginal) => {
  const actual = await importOriginal<typeof LineageView>();
  return {
    ...actual,
    idsStarting: (...args: Parameters<typeof actual.idsStarting>) => {
      made.figures += 1;
      return actual.idsStarting(...args);
    },
  };
});

vi.mock("../src/lib/explore/lineageLoad", () => ({
  loadLineageLayout: () => {
    made.layouts += 1;
    return Promise.resolve({ data: layoutLineages(lineages), raw: "", requestId: null, serverTiming: null });
  },
}));

vi.mock("../src/components/explore/field", async (importOriginal) => {
  const actual = await importOriginal<typeof FieldModule>();
  return {
    ...actual,
    createField: (canvas: HTMLCanvasElement) => {
      made.fields += 1;
      return {
        element: canvas,
        mode: "test",
        setColours: () => undefined,
        setRunning: () => undefined,
        resize: () => undefined,
        setPointer: () => {
          made.pointed += 1;
        },
        destroy: () => undefined,
      };
    },
  };
});

const { LineageField } = await import("../src/components/explore/LineageField");

afterEach(cleanup);

function Page() {
  const [n, setN] = useState(0);
  return (
    <>
      <button
        type="button"
        onClick={() => {
          setN(n + 1);
        }}
      >
        render again {n}
      </button>
      <LineageField description={description("sus_scrofa")} />
    </>
  );
}

describe("an organism's lineage field", () => {
  it("is laid out and drawn once per answer, however often the page around it renders", async () => {
    render(<Page />);
    await act(async () => {
      await Promise.resolve();
    });
    await screen.findByRole("application");
    expect(made.layouts).toBe(1);
    expect(made.fields).toBe(1);
    for (let k = 0; k < 5; k++)
      act(() => {
        screen.getByRole("button", { name: /^render again/ }).click();
      });
    expect(made.layouts).toBe(1);
    expect(made.fields).toBe(1);
  });
});

describe("the id lifted", () => {
  it("moves the canvas's lift and the readout, never the whole figure", async () => {
    render(<LineageField description={description("sus_scrofa")} />);
    const field = await screen.findByRole("application");
    act(() => {
      field.focus();
    });
    const figures = made.figures;
    const pointed = made.pointed;
    const readout = () => document.querySelector(".lineage-field__readout")?.textContent ?? "";
    const before = readout();
    for (const key of ["ArrowDown", "ArrowRight", "ArrowUp"])
      act(() => {
        field.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true }));
      });
    expect(readout()).not.toBe(before);
    expect(made.pointed).toBeGreaterThan(pointed);
    expect(made.figures).toBe(figures);
  });
});

describe("the keyboard's lift", () => {
  it("is let go when focus leaves the field, the address naming no id", async () => {
    render(<LineageField description={description("sus_scrofa")} />);
    const field = await screen.findByRole("application");
    const readout = () => document.querySelector(".lineage-field__readout")?.textContent ?? "";
    const resting = readout();
    act(() => {
      field.focus();
    });
    act(() => {
      field.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true }));
    });
    expect(readout()).not.toBe(resting);
    act(() => {
      field.blur();
    });
    expect(readout()).toBe(resting);
  });
});

describe("the lift of a family and the field's search", () => {
  const layout = layoutLineages(lineages);
  const frame = viewFrame(400, 300, [0, 1]);

  it("draws the lifted id's family (its other lines and its edges, each with its kind), nothing of another family", () => {
    const a = layout.ids.indexOf("A");
    const drawn = familyDrawing(layout, a, frame);
    // A's family is A and B, joined by one edge; C and D are families of their own.
    expect(drawn.lines).toHaveLength(1);
    expect(drawn.edges).toHaveLength(1);
    expect(drawn.edges[0]?.fan).toBe(false);
    expect(familyDrawing(layout, layout.ids.indexOf("C"), frame)).toEqual({ lines: [], edges: [], knots: [] });
  });

  it("suggests drawn ids by what is typed", () => {
    expect(idsStarting(layout, "a")).toEqual([]);
    expect(idsStarting({ ...layout, ids: ["ENSG1", "ENSG2", "ENSX3"] }, "ensg")).toEqual(["ENSG1", "ENSG2"]);
    expect(stableName(" ensg00000141510.17 ")).toBe("ENSG00000141510");
  });
});

describe("a family the field does not draw", () => {
  it("stands inside its own band: no line, edge or knot cut at the band's top or foot", () => {
    const layout = layoutLineages(lineages);
    for (const height of [56, 90, 140])
      for (let id = 0; id < layout.ids.length; id++) {
        const frame = familyFrame(800, height, [0, 1]);
        const drawn = familyDrawing(layout, id, frame);
        const own = linePathOf(layout, id, frame);
        const ys = [...drawn.lines, ...drawn.edges.map((e) => e.d), own].flatMap((d) =>
          [...d.matchAll(/-?\d+(?:\.\d+)?,(-?\d+(?:\.\d+)?)/g)].map((m) => Number(m[1])),
        );
        for (const k of drawn.knots) ys.push(k.y);
        expect(ys.length).toBeGreaterThan(0);
        for (const y of ys) {
          expect(y, `${String(height)} ${String(id)}`).toBeGreaterThanOrEqual(0);
          expect(y, `${String(height)} ${String(id)}`).toBeLessThanOrEqual(height);
        }
      }
  });
});

describe("the releases in view", () => {
  it("are those whose place is inside the field, for its words and its rule alike, zoomed or not", () => {
    const layout = layoutLineages(lineages);
    expect(releasesInView(layout, viewFrame(800, 300, [0, 1]), 800)).toEqual([10, 11, 12, 13]);
    const zoomed = releasesInView(layout, viewFrame(800, 300, [0.5, 1]), 800);
    expect(zoomed[zoomed.length - 1]).toBe(13);
    expect(zoomed).not.toContain(10);
  });
});
