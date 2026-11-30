// The kinds of history step as Method lists them (components/method/HistoryKinds.tsx): each drawn by the path
// drawing's marks with what tells it apart, so that no two kinds are one picture.
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { stepFigure } from "../src/components/path/key";

describe("a kind of history step", () => {
  it("is told apart by its shape: a tick on a level thread or across a parting curve, a fan after, before or both", () => {
    const codes = ["new_version", "replaced", "split", "merge", "split_and_merge", "self_loop"];
    const drawn = codes.map((c) => renderToStaticMarkup(<>{stepFigure(c)}</>));
    expect(new Set(drawn).size).toBe(codes.length);
    // A split's other ids part after its disc, a merge's meet before it.
    expect(drawn[2]).toContain("pd-loose");
    expect(drawn[3]).toContain("pd-loose");
    expect((drawn[4]?.match(/pd-loose/g) ?? []).length).toBe(2);
    // A replacement's tick stands across a curve, a new version's on a level thread.
    expect(drawn[1]).toMatch(/C/);
    expect(drawn[0]).not.toMatch(/d="M[^"]*C/);
  });
});
