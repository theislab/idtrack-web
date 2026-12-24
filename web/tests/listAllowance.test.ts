// How long a list still takes: by the time its names took, and by what the visitor's share of the server gives.
import { describe, expect, it } from "vitest";
import type { LimitsResponse } from "../src/api/types";
import { endOf, fullAgain, onItsStep, timeWords, type Counted } from "../src/lib/list/allowance";

const limits = (more: Partial<LimitsResponse> = {}) =>
  ({ allowances_enforced: true, rate_search_seconds: 15, rate_search_burst_seconds: 30, ...more }) as LimitsResponse;
const NOW = 1_800_000_000_000;
const took = (identifiers: number, ms: number) => ({ identifiers, requestId: null, took: ms });
/** 600 of 9 000 names answered in two parts, 5 ms a name on the way and 4 ms of search. */
const run = (more: Partial<Counted> = {}): Counted => ({
  state: "running",
  answered: 600,
  different: 9000,
  waiting: null,
  asked: NOW,
  searched: 2400,
  requests: [took(200, 1000), took(400, 2000)],
  full: null,
  ...more,
});
const share = (seconds: number): Counted["waiting"] => ({
  why: "share",
  said: "Used up.",
  seconds,
  until: NOW + seconds * 1000,
  again: false,
});
/** The seconds from now to the end. */
const left = (of: Counted, by: LimitsResponse | null = limits()) => {
  const end = endOf(of, by);
  return end === null ? null : (end - NOW) / 1000;
};

describe("the time a list still takes", () => {
  it("is told from its second part on, by the time its names took", () => {
    expect(left(run({ requests: [took(200, 1000)], answered: 200 }))).toBeNull();
    expect(left(run())).toBeCloseTo(42);
    // A server that sets no share has nothing to pause for, whatever the header says.
    expect(left(run({ full: NOW + 120_000 }), limits({ allowances_enforced: false }))).toBeCloseTo(42);
    expect(left(run({ full: NOW + 120_000 }), null)).toBeCloseTo(42);
  });

  it("holds the pauses for the visitor's share, by the balance of the last answer", () => {
    // 8 400 names need 33.6 s of search, 1.6 s of them in the last part, which does not wait for its own.
    expect(left(run({ full: NOW }))).toBeCloseTo(42);
    // 20 s are used, so 10 are there: 22 more come back at 15 a minute, and then the last part takes its 2 s.
    expect(left(run({ full: NOW + 80_000 }))).toBeCloseTo(90);
    // A balance of 120 s needs no pause.
    expect(left(run({ full: NOW + 80_000 }), limits({ rate_search_burst_seconds: 120 }))).toBeCloseTo(42);
    // While it pauses, what is left of the pause and all that follows.
    expect(left(run({ asked: null, waiting: share(5), full: NOW + 125_000 }))).toBeCloseTo(135);
  });

  it("is short for the last names, and long for none of them", () => {
    const last = run({ answered: 8991, searched: 35_964, asked: null, waiting: share(10), full: NOW + 130_000 });
    expect(left(last)).toBeCloseTo(10, 0);
    expect(left(run({ answered: 9000 }))).toBeNull();
  });

  it("is not told where nobody can know it: while a server is away or busy, and of a list that stopped", () => {
    expect(left(run({ state: "stopped", asked: null }))).toBeNull();
    for (const why of ["gone", "busy", "offline"] as const)
      expect(left(run({ asked: null, waiting: { ...share(5), why } as Counted["waiting"] }))).toBeNull();
  });

  it("does not count the parts of a list kept before their time was noted", () => {
    const old = { identifiers: 5000, requestId: null };
    expect(left(run({ requests: [old, old] }))).toBeNull();
    expect(left(run({ requests: [old, took(200, 1000), took(400, 2000)] }))).toBeCloseTo(42);
  });
});

describe("the balance of an answer's header", () => {
  it("is read as when it is full again", () => {
    const now = Date.now();
    const full = fullAgain('"searches";r=29;t=1, "search_seconds";r=20;t=40');
    expect(Math.round(((full ?? 0) - now) / 1000)).toBe(40);
    expect(fullAgain('"reads";r=119;t=1')).toBeNull();
    expect(fullAgain(null)).toBeNull();
  });
});

describe("a time as it is said", () => {
  it("is coarse, and in seconds below a minute", () => {
    const said = (seconds: number) => timeWords(onItsStep(seconds, null));
    expect([2, 9, 42, 58, 88, 100, 290, 700, 1500].map(said)).toEqual([
      "a few seconds",
      "about 10 seconds",
      "about 40 seconds",
      "about 1 minute",
      "about 1½ minutes",
      "about 1½ minutes",
      "about 5 minutes",
      "about 12 minutes",
      "about 25 minutes",
    ]);
  });

  it("stands while the time is near it, and says one that grew", () => {
    let said: number | null = null;
    const seen = [118, 131, 108, 124, 99, 96, 110, 150].map((seconds) => (said = onItsStep(seconds, said)));
    expect(seen).toEqual([120, 120, 120, 120, 120, 90, 90, 150]);
  });
});
