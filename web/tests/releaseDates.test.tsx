// @vitest-environment jsdom
// The months of Ensembl's releases as the pages write them (lib/releaseDates.ts) and the one source every view reads
// them from (lib/releaseDatesContext.tsx). Every date here is the api's, read from its recorded answer
// (`GET /releases`).
import { act, cleanup, fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { api, type Answer } from "../src/api/client";
import type { GraphVersion, ReleasesResponse } from "../src/api/types";
import { GraphDownload } from "../src/components/GraphDownload";
import { datesOf, dateOf, monthYear, NO_DATES, releasesOfYear, typedYear } from "../src/lib/releaseDates";
import { ReleaseDatesProvider, useReleaseDates } from "../src/lib/releaseDatesContext";
import { description, fixture, releasesResponse } from "./fixtures";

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

describe("a year typed where a release is meant", () => {
  const year = sent(67).year;
  const ofYear = answer.releases.filter((d) => d.year === year && pig.includes(d.release)).map((d) => d.release);
  /** The pig graph's first release and the releases Ensembl published in its year, of which the graph holds some. */
  const pigFirst = Math.min(...pig);
  const firstYear = sent(pigFirst).year;
  const ofFirstYear = answer.releases.filter((d) => d.year === firstYear).map((d) => d.release);

  it("is a year only where the table dates releases in it and the graph holds no such release", () => {
    expect(typedYear(dates, pig, ` ${String(year)} `)).toEqual({
      year,
      published: ofYear,
      held: ofYear,
      first: pigFirst,
    });
    expect(typedYear(dates, pig, "67")).toBeNull();
    expect(typedYear(dates, pig, "1999")).toBeNull();
    expect(typedYear(dates, pig, "20120")).toBeNull();
    expect(typedYear(NO_DATES, pig, String(year))).toBeNull();
    // Ensembl published more in the graph's first year than the graph holds: the year names them all.
    expect(ofFirstYear.length).toBeGreaterThan(1);
    expect(typedYear(dates, pig, String(firstYear))).toEqual({
      year: firstYear,
      published: ofFirstYear,
      held: ofFirstYear.filter((r) => pig.includes(r)),
      first: pigFirst,
    });
  });
});

describe("the graph file to download", () => {
  const version = JSON.parse(fixture("sus_scrofa", "version").raw) as { graphs: GraphVersion[] };
  const graph = version.graphs.find((g) => g.organism === "sus_scrofa");

  it("is offered only where the server names its address", () => {
    if (!graph) throw new Error("no pig graph in the recorded versions");
    expect(graph.download ?? null).toBeNull();
    const { container, unmount } = render(<GraphDownload file={graph} />);
    expect(container.innerHTML).toBe("");
    unmount();
    const download = "https://example.org/graphs/v0/graph_sus_scrofa_assembly111_min56_max115.npz";
    render(<GraphDownload file={{ ...graph, download }} />);
    fireEvent.click(screen.getByRole("button", { name: /Download the graph file/ }));
    const link = screen.getByRole("link", { name: "graph_sus_scrofa_assembly111_min56_max115.npz" });
    expect(link.getAttribute("href")).toBe(download);
    expect(screen.getByLabelText("The commands that check the file").textContent).toBe(
      "sha256sum graph_sus_scrofa_assembly111_min56_max115.npz\nidtrack verify graph_sus_scrofa_assembly111_min56_max115.npz",
    );
    expect(screen.getByText(graph.file.sha256)).toBeTruthy();
  });
});
