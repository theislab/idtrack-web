// @vitest-environment jsdom
// What the page says of a list on its way (components/batch/ListProgress.tsx): why it waits and when it goes on, as it is
// planned, and that its answers are kept only once this browser holds them.
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ApiError, UnreachableError, type AnyRequestError } from "../src/api/client";
import type { ErrorBody, LimitsResponse } from "../src/api/types";
import { ListProgress } from "../src/components/batch/ListProgress";
import type { ListRun } from "../src/lib/list/run";
import { planOf } from "../src/lib/recovery";
import { LimitsContext } from "../src/lib/vocabularyContext";

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const run = (over: Partial<ListRun>): ListRun =>
  ({
    state: "running",
    answered: 200,
    different: 2000,
    searched: 0,
    requests: [],
    full: null,
    waiting: null,
    asked: null,
    ...over,
  }) as unknown as ListRun;
const waits = (error: AnyRequestError) => ({ waiting: planOf(error, 0) });
const LIMITS = {
  allowances_enforced: true,
  rate_search_seconds: 15,
  rate_search_burst_seconds: 30,
} as LimitsResponse;
/** The words a person sees (the thousands' narrow space as a comma). */
const seen = () => {
  const said = document.querySelector(".list-progress__words")?.cloneNode(true) as HTMLElement;
  for (const hidden of said.querySelectorAll(".visually-hidden")) hidden.remove();
  return said.textContent.replaceAll("\u202f", ",");
};
const nothing = () => undefined;
const words = (of: ListRun, kept: "browser" | "page" | null = "browser") => {
  cleanup();
  render(
    <LimitsContext.Provider value={LIMITS}>
      <ListProgress run={of} kept={kept} onStop={nothing} onGoOn={nothing} />
    </LimitsContext.Provider>,
  );
  return seen();
};
const offline = waits(new UnreachableError("offline", null, true));

it("says why a list waits and when it goes on, without a second where none is known", () => {
  expect(words(run(offline))).toBe(
    "This browser is offline. 200 of 2,000 are answered and kept; the rest is asked again when the connection returns.",
  );
  expect(screen.queryByRole("button", { name: "Ask now" })).toBeNull();
  expect(words(run(waits(new UnreachableError("gone"))))).toBe(
    "The server does not answer. 200 of 2,000 are answered and kept; the rest is asked again in 5 s, or as soon as the server answers.",
  );
  expect(screen.getByRole("button", { name: "Ask now" })).toBeTruthy();
  expect(words(run({ ...offline, answered: 0 }))).toBe(
    "This browser is offline. The list is asked again when the connection returns.",
  );
});

it("says why a list begins again whose data were renewed on the way", () => {
  expect(words(run({ answered: 0, renewed: true }))).toBe(
    "The site’s data were renewed on the way, so the list begins again. 0 of 2,000 answered",
  );
});

it("says of its answers that they are kept once they are, and for how long", () => {
  expect(words(run(offline), null)).toContain("200 of 2,000 are answered; the rest");
  expect(words(run(offline), "page")).toContain("are answered, and kept while this page is open; the rest");
});

it("tells the visitor's own share of the server, and how long the rest takes at its rate", () => {
  const share = { code: "rate_limited", allowance: "search_seconds" } as unknown as ErrorBody;
  // 200 names took 6.5 s of search, so 1,800 take 58.5 s, of which a visitor has 15 s a minute.
  const requests = [100, 100].map((identifiers) => ({ identifiers, requestId: null, took: 3300 }));
  const full = Date.now() + 125_000;
  expect(words(run({ ...waits(new ApiError(429, share, 5)), searched: 6500, requests, full }))).toBe(
    "Your share of the server’s search time is used up. 200 of 2,000 are answered and kept; the rest goes on in 5 s, about 4 minutes left.",
  );
});

it("counts the time that is left down, from the second part on", () => {
  const part = { identifiers: 100, requestId: null, took: 1000 };
  expect(words(run({ asked: Date.now(), requests: [part] }))).toBe("200 of 2,000 answered");
  // Never drawn again as the same list: a time that was said stands while it is near.
  expect(words(run({ asked: Date.now(), requests: [part, part] }))).toBe(
    "200 of 2,000 answered, about 20 seconds left",
  );
  act(() => {
    vi.advanceTimersByTime(7500);
  });
  expect(seen()).toBe("200 of 2,000 answered, about 10 seconds left");
});

it("says after some seconds that no answer has come yet", () => {
  expect(words(run({ asked: Date.now() }))).toBe("200 of 2,000 answered");
  act(() => {
    vi.advanceTimersByTime(8100);
  });
  expect(seen()).toBe("200 of 2,000 answered. No answer has come yet. If none comes, it is asked again by itself.");
});
