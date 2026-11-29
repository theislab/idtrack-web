// @vitest-environment jsdom
// The months of Ensembl's releases as the pages write them (lib/releaseDates.ts), the one source every view reads them
// from (lib/releaseDatesContext.tsx) and the one component that shows them (components/ReleaseDate.tsx). Every date
// here is the api's, read from its recorded answer (`GET /releases`); a release the api does not date is written as
// its number alone, wherever the dates are not read.
import { act, cleanup, fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { api, type Answer } from "../src/api/client";
import type { ReleasesResponse } from "../src/api/types";
import { ReleaseDate } from "../src/components/ReleaseDate";
import {
  datesOf,
  dateOf,
  monthYear,
  NO_DATES,
  releasesOfYear,
  spanOf,
  yearOf,
  yearRow,
  type ReleaseDates,
} from "../src/lib/releaseDates";
import { ReleaseDatesContext, ReleaseDatesProvider, useReleaseDates } from "../src/lib/releaseDatesContext";
import { description, releasesResponse } from "./fixtures";

afterEach(() => {
  cleanup();
});

const answer = releasesResponse();
const dates = datesOf(answer);
/** The pig graph's releases, as its description lists them. */
const pig = description("sus_scrofa").releases;

/** The api's date of a release, read from its answer as sent (not through the code under test). */
function sent(release: number): { year: number; month: number } {
  const found = answer.releases.find((d) => d.release === release);
  if (!found) throw new Error(`the api dates no release ${String(release)}`);
  return found;
}

describe("the dates", () => {
  it("are the api's, every release it lists, by release", () => {
    expect(answer.releases.length).toBeGreaterThan(100);
    expect([...dates.keys()]).toEqual(answer.releases.map((d) => d.release));
    for (const release of [48, 67, 115])
      expect(dateOf(dates, release)).toEqual(answer.releases.find((d) => d.release === release));
    expect(dateOf(dates, 999)).toBeNull();
    expect(yearOf(dates, 67)).toBe(sent(67).year);
    expect(yearOf(NO_DATES, 67)).toBeNull();
  });

  it("are written as a month and a year, as Ensembl's archive pages name the month", () => {
    expect(sent(67)).toMatchObject({ year: 2012, month: 5 });
    expect(monthYear(sent(67))).toBe("May 2012");
    expect(sent(115)).toMatchObject({ year: 2025, month: 9 });
    expect(monthYear(sent(115))).toBe("Sep 2025");
    // Every month of the table has its name; an answer of another form is written as the api sent it.
    expect(new Set(answer.releases.map((d) => monthYear(d).split(" ")[0])).size).toBe(12);
    expect(monthYear({ year: 2012, month: 13 })).toBe("2012-13");
  });

  it("give the releases of a graph published in a year, ascending, and none for a year without one", () => {
    const year = sent(67).year;
    const expected = answer.releases.filter((d) => d.year === year && pig.includes(d.release)).map((d) => d.release);
    expect(expected.length).toBeGreaterThan(1);
    expect(releasesOfYear(dates, [...pig].reverse(), year)).toEqual(expected);
    expect(releasesOfYear(dates, pig, sent(3).year)).toEqual([]);
    expect(releasesOfYear(NO_DATES, pig, year)).toEqual([]);
  });

  it("span a graph from its first release's month to its last one's, or not at all", () => {
    const [first, last] = [Math.min(...pig), Math.max(...pig)];
    expect([sent(first), sent(last)]).toMatchObject([
      { year: 2009, month: 9 },
      { year: 2025, month: 9 },
    ]);
    expect(spanOf(dates, pig)).toBe("Sep 2009 – Sep 2025");
    expect(spanOf(dates, [67])).toBe("May 2012");
    // An end without a date gives no span: it is never begun or ended at another release.
    const withoutFirst: ReleaseDates = new Map([...dates].filter(([release]) => release !== first));
    expect(spanOf(withoutFirst, pig)).toBeNull();
    expect(spanOf(NO_DATES, pig)).toBeNull();
    expect(spanOf(dates, [])).toBeNull();
  });
});

describe("the row of years under an axis", () => {
  it("names each year once, at the first release of the axis published in it", () => {
    const row = yearRow(dates, pig);
    const years = [...new Set(pig.map((r) => sent(r).year))];
    expect(row.map((m) => m.year)).toEqual(years);
    for (const mark of row) expect(mark.release).toBe(pig.find((r) => sent(r).year === mark.year));
  });

  it("leaves no label for a release without a date", () => {
    const year = sent(67).year;
    const firstOfYear = pig.filter((r) => sent(r).year === year);
    // Without the first release of the year, the year is named at the next release of it; without them all, not at all.
    const less: ReleaseDates = new Map([...dates].filter(([release]) => release !== firstOfYear[0]));
    expect(yearRow(less, pig).find((m) => m.year === year)?.release).toBe(firstOfYear[1]);
    const none: ReleaseDates = new Map([...dates].filter(([release]) => !firstOfYear.includes(release)));
    expect(yearRow(none, pig).some((m) => m.year === year)).toBe(false);
    expect(yearRow(NO_DATES, pig)).toEqual([]);
  });
});

function recorded(): Answer<ReleasesResponse> {
  return { data: answer, raw: JSON.stringify(answer), requestId: null, serverTiming: null };
}

const provided = ({ children }: { children: ReactNode }) => <ReleaseDatesProvider>{children}</ReleaseDatesProvider>;

describe("the one source of the dates", () => {
  it("is loading until the api answers, then done with every date", async () => {
    let resolve: (value: Answer<ReleasesResponse>) => void = () => undefined;
    const asked = vi.spyOn(api, "releases").mockReturnValue(new Promise((r) => (resolve = r)));
    const { result } = renderHook(() => useReleaseDates(), { wrapper: provided });
    expect(result.current.state).toBe("loading");
    expect(result.current.dates.size).toBe(0);
    act(() => {
      resolve(recorded());
    });
    await waitFor(() => expect(result.current.state).toBe("done"));
    expect([...result.current.dates.values()]).toEqual(answer.releases);
    expect(asked).toHaveBeenCalledTimes(1);
  });

  it("is failed, with no date, where the api could not be read", async () => {
    vi.spyOn(api, "releases").mockRejectedValue(new TypeError("refused"));
    const { result } = renderHook(() => useReleaseDates(), { wrapper: provided });
    await waitFor(() => expect(result.current.state).toBe("failed"));
    expect(result.current.dates.size).toBe(0);
  });

  it("is asked once for every view of the page", async () => {
    const asked = vi.spyOn(api, "releases").mockResolvedValue(recorded());
    function Two() {
      const a = useReleaseDates();
      const b = useReleaseDates();
      return <span>{`${a.state} ${b.state}`}</span>;
    }
    render(
      <ReleaseDatesProvider>
        <Two />
        <Two />
      </ReleaseDatesProvider>,
    );
    await waitFor(() => expect(screen.getAllByText("done done")).toHaveLength(2));
    expect(asked).toHaveBeenCalledTimes(1);
  });

  it("is loading outside its provider (a page drawn before the app, a test), so a page writes numbers alone", () => {
    const { result } = renderHook(() => useReleaseDates());
    expect(result.current).toEqual({ state: "loading", dates: NO_DATES });
  });
});

function withDates(state: "loading" | "done" | "failed", children: ReactNode, given: ReleaseDates = dates) {
  return render(
    <ReleaseDatesContext value={{ state, dates: state === "done" ? given : NO_DATES }}>{children}</ReleaseDatesContext>,
  );
}

describe("a release with its date", () => {
  it("is the number in a hover card that gives the date, opened by a press and closed by Escape", () => {
    withDates("done", <ReleaseDate release={67} />);
    const trigger = screen.getByRole("button", { name: "67" });
    expect(trigger.textContent).toBe("67");
    fireEvent.click(trigger);
    expect(trigger.getAttribute("aria-expanded")).toBe("true");
    expect(screen.getByText(`Ensembl published release 67 in ${monthYear(sent(67))}.`)).toBeTruthy();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByText(/Ensembl published release 67/)).toBeNull();
  });

  it("writes the date after the number as quiet text where asked", () => {
    const { container } = withDates("done", <ReleaseDate release={67} variant="quiet" />);
    expect(container.textContent).toBe(`67 · ${monthYear(sent(67))}`);
    expect(container.querySelector(".release-date__quiet")?.textContent).toBe(` · ${monthYear(sent(67))}`);
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("is the number alone while the dates load, where they failed and for a release the api does not date", () => {
    for (const [state, release] of [
      ["loading", 67],
      ["failed", 67],
      ["done", 999],
    ] as const) {
      for (const variant of ["card", "quiet"] as const) {
        const { container, unmount } = withDates(state, <ReleaseDate release={release} variant={variant} />);
        expect(container.innerHTML).toBe(`<span class="release-date">${String(release)}</span>`);
        unmount();
      }
    }
  });
});
