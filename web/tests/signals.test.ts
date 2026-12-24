import { describe, expect, it } from "vitest";
import { firstOf } from "../src/lib/signals";

describe("one signal of several", () => {
  it("is aborted with the first of them that is, and by it alone", () => {
    const [one, two] = [new AbortController(), new AbortController()];
    const either = firstOf(one.signal, two.signal);
    let times = 0;
    either.addEventListener("abort", () => {
      times += 1;
    });
    expect(either.aborted).toBe(false);
    two.abort("two");
    one.abort("one");
    expect([either.aborted, either.reason, times]).toEqual([true, "two", 1]);
  });

  it("is aborted from the start where one of them is", () => {
    const over = new AbortController();
    over.abort("before");
    const either = firstOf(new AbortController().signal, over.signal);
    expect([either.aborted, either.reason]).toEqual([true, "before"]);
  });
});
