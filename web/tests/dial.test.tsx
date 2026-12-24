// The dial of releases (components/ways/Dial.tsx, lib/ways/dial.ts): one column for every release, names under the axis
// that never stand in each other's room, and the page the build sends with its words at their place.
import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Dial } from "../src/components/ways/Dial";
import { APART, indexAt, namedOn, placeOf } from "../src/lib/ways/dial";
import { DRAWN, middleOf } from "../src/lib/ways/drawn";

const { releases, dates, assemblies } = DRAWN;
const dateOf = (release: number) => {
  const [year, month] = dates[releases.indexOf(release)] ?? [];
  return year === undefined || month === undefined ? null : { year, month };
};
const drawn = (value: number | null) =>
  renderToStaticMarkup(
    <Dial
      releases={releases}
      dateOf={dateOf}
      assemblies={assemblies}
      value={value}
      rest={84}
      idle="Turn to its year"
      label="Release"
      onTurn={() => undefined}
    />,
  );

describe("the dial of releases", () => {
  it("has a column for every release, on the scale of the drawings under it", () => {
    releases.forEach((release, i) => {
      expect(placeOf(i, releases.length)).toBeCloseTo(middleOf(release), 10);
      for (const within of [0.01, 0.5, 0.99]) expect(indexAt((i + within) / releases.length, releases.length)).toBe(i);
    });
    expect([indexAt(-3, 69), indexAt(1, 69), indexAt(7, 69)]).toEqual([0, 68, 68]);
  });

  it("names releases that have room beside each other, for the graphs of any span", () => {
    for (const held of [releases, releases.slice(7), releases.slice(28, 60), [100, 101, 102], [116]]) {
      const named = namedOn(held);
      expect(named[0]?.release).toBe(held[0]);
      expect(named.at(-1)?.release).toBe(held.at(-1));
      for (const [some, apart] of [
        [named, APART.wide],
        [named.filter(({ narrow }) => narrow), APART.narrow],
      ] as const)
        some.slice(1).forEach(({ index }, i) => {
          if (held.length > apart) expect(index - (some[i]?.index ?? 0)).toBeGreaterThanOrEqual(apart);
        });
    }
  });

  it("says its date and its release, and that nothing is chosen where nothing is", () => {
    expect(drawn(84)).toContain('aria-valuetext="release 84, March 2016"');
    expect(drawn(84)).toContain("March 2016");
    expect(drawn(null)).toContain('aria-valuetext="not chosen"');
    expect(drawn(null)).toContain("Turn to its year");
    expect(drawn(null)).toContain("data-idle");
  });

  it("stands in the page the build sends without a style of its own, its words at the release it opens at", () => {
    expect(drawn(84)).not.toContain("style=");
    const sheet = readFileSync(new URL("../src/styles/dial.css", import.meta.url), "utf8");
    expect(Number(/--dial-at: ([\d.]+);/.exec(sheet)?.[1])).toBeCloseTo(middleOf(84), 4);
  });
});
