// @vitest-environment jsdom
// The column of a table is settled on by its form only where a release has some value of it, or of no other column.
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { api } from "../src/api/client";
import type { DatingRequest, DatingResponse } from "../src/api/types";
import { someOf, readList } from "../src/lib/list/read";
import { useDatedList } from "../src/lib/list/useDatedList";

const PROBES = Array.from({ length: 12 }, (_, i) => `${String(202600 + i)}_at`);
const NAMES = Array.from({ length: 12 }, (_, i) => `GENE${String(i)}`);
const NOTES = Array.from({ length: 12 }, (_, i) => `run${String(i)}`);
// By its title the first is the one of the identifiers.
const text = ["Probe\tLabel\tRun", ...PROBES.map((probe, i) => `${probe}\t${NAMES[i] ?? ""}\t${NOTES[i] ?? ""}`)].join(
  "\n",
);

/** A server that knows these names alone. */
function knows(known: readonly string[]): DatingRequest[] {
  const asked: DatingRequest[] = [];
  vi.spyOn(api, "dating").mockImplementation((_, body) => {
    asked.push(body);
    const each_identifier = body.identifiers.map((id) => ({
      identifiers: [id],
      releases: known.includes(id) ? [[48, 116]] : [],
    }));
    const dating = { datable: false, range: null, releases: [], identifiers: {}, sentence: "" };
    return Promise.resolve({ data: { dating, each_identifier }, requestId: null } as unknown as Awaited<
      ReturnType<typeof api.dating>
    > & { data: DatingResponse });
  });
  return asked;
}

const OPTIONS = { most: 1000, to: null, last: 116, still: 0 };
function Reads({ choice }: { choice: object }) {
  const { read, dating } = useDatedList("homo_sapiens", { text, choice }, OPTIONS, () => true);
  return <output>{JSON.stringify([read.reading.column, read.reading.question, read.total, dating.state])}</output>;
}
const BY_FORM = {};
const BY_HAND = { column: 0 };
const shown = () => JSON.parse(screen.getByRole("status").textContent) as unknown;

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("a column that looks like identifiers", () => {
  it("is not settled on where no release has a value of it and one has some of another", async () => {
    const asked = knows(NAMES);
    render(<Reads choice={BY_FORM} />);
    await waitFor(() => {
      expect(shown()).toEqual([null, { kind: "column", columns: [1], none: 0 }, 0, "none"]);
    });
    expect(asked.map(({ identifiers }) => identifiers[0])).toEqual([PROBES[0], NAMES[0], NOTES[0]]);
  });

  it("is kept where no other column has a value either, where it has one itself, and where it was chosen", async () => {
    knows([]);
    const { unmount } = render(<Reads choice={BY_FORM} />);
    await waitFor(() => {
      expect(shown()).toEqual([0, null, 12, "found"]);
    });
    unmount();
    const asked = knows([PROBES[3] ?? "", ...NAMES]);
    const second = render(<Reads choice={BY_HAND} />);
    await waitFor(() => {
      expect(shown()).toEqual([0, null, 12, "found"]);
    });
    second.unmount();
    expect(asked.length).toBeLessThan(2);
  });

  it("gives some of another column's values, from all of it", () => {
    const reading = readList(text, BY_FORM);
    expect([reading.column, reading.others]).toEqual([0, [1, 2]]);
    expect(someOf(reading, 1, 4)).toEqual(["GENE0", "GENE3", "GENE6", "GENE9"]);
  });
});
