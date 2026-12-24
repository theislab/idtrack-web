// The plate of a list (lib/list/plate.ts, lib/list/silhouette.ts): its rows with their releases, the order in which they
// stand, their sum at every release, the way on under another name, and the silhouette of a long list.
import { describe, expect, it } from "vitest";
import type { DatingResponse } from "../src/api/types";
import recorded from "../src/generated/example_answers/homo_sapiens.list.json" with { type: "json" };
import { foundOf, type Run } from "../src/lib/list/date";
import { answeredOf } from "../src/lib/list/outcome";
import { byDate, heightsOf, namesOf, runsWords, sinceOf, standOf, sumOf, type PlateName } from "../src/lib/list/plate";
import { pathOf, silhouetteOf, SHARES } from "../src/lib/list/silhouette";
import { result } from "./listResults";

const SPAN = { first: 48, last: 116 };
const RELEASES = Array.from({ length: 69 }, (_, i) => 48 + i);

const name = (id: string, found: readonly Run[] | null, place = 0): PlateName => ({ id, place, times: 1, found });

describe("the names of a list", () => {
  it("are a line each, however often the list gives them, with the releases they were found at", () => {
    const found = foundOf({
      each_identifier: [
        { identifiers: ["GNB2L1", "gnb2l1"], releases: [[48, 87]] },
        { identifiers: ["NA"], releases: [] },
      ],
    });
    expect(namesOf(["GNB2L1", "NA", "GNB2L1", "gnb2l1", "later"], found)).toEqual([
      { id: "GNB2L1", place: 0, times: 2, found: [[48, 87]] },
      { id: "NA", place: 1, times: 1, found: [] },
      { id: "gnb2l1", place: 3, times: 1, found: [[48, 87]] },
      { id: "later", place: 4, times: 1, found: null },
    ]);
    expect(namesOf(["GNB2L1"], null)[0]?.found).toBeNull();
  });

  it("add up at every release to the counts of the dating", () => {
    const answer = recorded.dating as unknown as DatingResponse;
    const found = foundOf(answer);
    expect(found.size).toBeGreaterThan(0);
    const counts = new Map<number, number>();
    for (const { counts: kind } of Object.values(answer.dating.by_kind))
      for (const [release, n] of kind) counts.set(Number(release), (counts.get(Number(release)) ?? 0) + n);
    expect(sumOf(namesOf([...found.keys()], found), RELEASES)).toEqual(RELEASES.map((r) => counts.get(r) ?? 0));
  });

  it("stand by where they end, then by where they came, and last those that say nothing", () => {
    const names = [
      name("always", [[48, 116]], 0),
      name("unknown", [], 1),
      name("late", [[79, 116]], 2),
      name("early", [[54, 116]], 3),
      name("ended at 112", [[48, 112]], 4),
      name("ended at 87", [[60, 87]], 5),
      name("undated", null, 6),
      name(
        "with a gap",
        [
          [48, 100],
          [103, 116],
        ],
        7,
      ),
      name("ended at 87 too", [[48, 87]], 8),
    ];
    expect(byDate(names, SPAN).map((n) => n.id)).toEqual([
      "ended at 87 too",
      "ended at 87",
      "ended at 112",
      "late",
      "early",
      "with a gap",
      "always",
      "unknown",
      "undated",
    ]);
    expect(names.map((n) => standOf(n, SPAN))).toEqual([
      "always",
      "never",
      "stands",
      "stands",
      "ended",
      "ended",
      "undated",
      "stands",
      "ended",
    ]);
  });

  it("say their releases in words", () => {
    expect(
      runsWords(
        [
          [48, 57],
          [63, 63],
          [70, 92],
        ],
        SPAN,
      ),
    ).toBe("in 48 to 57, 63, 70 to 92");
    expect(runsWords([[48, 116]], SPAN)).toBe("in every release");
    expect(runsWords([], SPAN)).toBe("in no release");
    expect(runsWords(null, SPAN)).toBe("not dated");
  });
});

describe("the way on under another name", () => {
  const gene = answeredOf(result("GNB2L1", [["ENSG00000204628.14", "RACK1"]]));

  it("goes from the name's end to the release asked, on either side of it", () => {
    expect(sinceOf([[48, 87]], gene, 116)).toEqual({ from: 87.5, to: 116 });
    expect(
      sinceOf(
        [
          [48, 57],
          [63, 92],
        ],
        gene,
        100,
      ),
    ).toEqual({ from: 92.5, to: 100 });
    expect(sinceOf([[88, 116]], gene, 60)).toEqual({ from: 87.5, to: 60 });
    // In the gap between two of its runs: from the one before.
    expect(
      sinceOf(
        [
          [48, 57],
          [63, 92],
        ],
        gene,
        60,
      ),
    ).toEqual({ from: 57.5, to: 60 });
  });

  it("is none where the name still stands, where no gene is reached and while no answer has come", () => {
    expect(sinceOf([[48, 116]], gene, 116)).toBeNull();
    expect(sinceOf([[48, 87]], answeredOf(result("X", [])), 116)).toBeNull();
    expect(sinceOf([[48, 87]], null, 116)).toBeNull();
  });

  it("begins where a name that no release has was read", () => {
    expect(sinceOf([], gene, 116)).toEqual({ from: 75, to: 116 });
    expect(sinceOf(null, gene, 60)).toEqual({ from: 74, to: 60 });
    expect(sinceOf([], gene, 75)).toBeNull();
  });
});

describe("the silhouette", () => {
  it("draws a hairline a name, and folds the names that stand at every release", () => {
    const names = [
      name("a", [[48, 87]]),
      name("b", [
        [48, 57],
        [63, 116],
      ]),
      name("c", [[48, 116]]),
      name("d", []),
    ];
    const drawn = silhouetteOf(names, RELEASES);
    expect(drawn).toMatchObject({ drawn: 2, always: 1, never: 1, height: 12 });
    expect(drawn.rects.slice(0, -1).flat()).toEqual([]);
    expect(drawn.rects.at(-1)).toEqual([
      { first: 48, last: 87, y: 0, height: 5 },
      { first: 48, last: 57, y: 6, height: 5 },
      { first: 63, last: 116, y: 6, height: 5 },
    ]);
  });

  it("gives the lines of a list with more names than room the strength of the names found there", () => {
    const names = Array.from({ length: 3600 }, (_, i) =>
      name(
        String(i),
        i % 10 < 5
          ? [[48, 80]]
          : [
              [48, 60],
              [70, 100],
            ],
      ),
    );
    const drawn = silhouetteOf(names, RELEASES);
    expect(drawn).toMatchObject({ drawn: 3600, height: 360 });
    const first = drawn.rects.flatMap((rects, i) =>
      rects.filter(({ y }) => y === 0).map((rect) => [rect.first, rect.last, i + 1]),
    );
    expect(first.sort((a, b) => Number(a[0]) - Number(b[0]))).toEqual([
      [48, 60, SHARES.length],
      [61, 69, 3],
      [70, 80, SHARES.length],
      [81, 100, 3],
    ]);
    // Every line is there, whatever the number of names a line stands for.
    const uneven = silhouetteOf(names.slice(0, 777), RELEASES);
    expect(new Set(uneven.rects.flat().map((rect) => rect.y)).size).toBe(uneven.height);
  });

  it("is a path on the scale of the rule", () => {
    const scale = { x: (release: number) => (release - 48) * 10 + 5, step: 10 };
    expect(pathOf([{ first: 48, last: 49, y: 3, height: 2 }], scale)).toBe("M0.0 3h20.0v2h-20.0z");
  });
});

describe("the height of a silhouette", () => {
  const releases = [48, 49, 50, 51];

  it("is the most names found together and those of the last release", () => {
    expect(heightsOf([2, 5, 5, 3], releases, 6)).toEqual(["5 of 6 at 49", "3 at 51"]);
    expect(heightsOf([2, 6, 5, 3], releases, 6)).toEqual(["all 6 at 49", "3 at 51"]);
  });

  it("is one reading where the last release has the most, and none of names no release has", () => {
    expect(heightsOf([2, 5, 6, 6], releases, 6)).toEqual(["all 6 at 51"]);
    expect(heightsOf([0, 0, 0, 0], releases, 6)).toEqual([]);
  });
});
