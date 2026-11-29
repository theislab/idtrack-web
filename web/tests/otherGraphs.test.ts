// An identifier not found here, asked of the server's other graphs: one graph at a time, a refusal for concurrent
// searches asked again once after its wait, and a graph that could not be asked never read as one that lacks it.
import { describe, expect, it } from "vitest";
import { ApiError } from "../src/api/client";
import { askOtherGraphs } from "../src/lib/otherGraphs";

const refusal = (allowance: string) =>
  new ApiError(
    429,
    { code: "rate_limited", message: "Too many searches at once.", allowance } as unknown as ConstructorParameters<
      typeof ApiError
    >[1],
    1,
  );

describe("the other graphs of an identifier not found", () => {
  it("asks one graph at a time", async () => {
    let running = 0;
    let most = 0;
    const answer = await askOtherGraphs(
      ["mus_musculus", "sus_scrofa", "macaca_mulatta"],
      async (organism) => {
        running += 1;
        most = Math.max(most, running);
        await new Promise((r) => setTimeout(r, 5));
        running -= 1;
        return organism === "mus_musculus";
      },
      new AbortController().signal,
    );
    expect(most).toBe(1);
    expect(answer).toEqual({ holding: ["mus_musculus"], unasked: [] });
  });

  it("asks a graph again once after a refusal for concurrent searches, after the wait the server names", async () => {
    const asked: string[] = [];
    const waits: number[] = [];
    const answer = await askOtherGraphs(
      ["mus_musculus", "sus_scrofa"],
      (organism) => {
        asked.push(organism);
        if (organism === "mus_musculus" && asked.filter((o) => o === organism).length === 1)
          return Promise.reject(refusal("concurrent_searches"));
        return Promise.resolve(organism === "mus_musculus");
      },
      new AbortController().signal,
      (seconds) => {
        waits.push(seconds);
        return Promise.resolve();
      },
    );
    expect(waits).toEqual([1]);
    expect(asked).toEqual(["mus_musculus", "mus_musculus", "sus_scrofa"]);
    expect(answer.holding).toEqual(["mus_musculus"]);
  });

  it("says a graph refused twice, or refused for another allowance, is unasked, never that it lacks the identifier", async () => {
    const waits: number[] = [];
    const answer = await askOtherGraphs(
      ["mus_musculus", "sus_scrofa", "macaca_mulatta"],
      (organism) =>
        organism === "mus_musculus"
          ? Promise.reject(refusal("concurrent_searches"))
          : organism === "sus_scrofa"
            ? Promise.reject(refusal("searches"))
            : Promise.resolve(false),
      new AbortController().signal,
      (seconds) => {
        waits.push(seconds);
        return Promise.resolve();
      },
    );
    // The per-minute allowance is not asked again (its wait is not a moment); concurrent searches once.
    expect(waits).toEqual([1]);
    expect(answer).toEqual({ holding: [], unasked: ["mus_musculus", "sus_scrofa"] });
  });

  it("stops when the answer is left", async () => {
    const controller = new AbortController();
    const asked: string[] = [];
    const answer = await askOtherGraphs(
      ["mus_musculus", "sus_scrofa"],
      (organism) => {
        asked.push(organism);
        controller.abort();
        return Promise.resolve(false);
      },
      controller.signal,
    );
    expect(asked).toEqual(["mus_musculus"]);
    expect(answer.unasked).toEqual([]);
  });
});
