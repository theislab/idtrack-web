// @vitest-environment jsdom
// The shared grammar of the figures (DESIGN.md, "The figure grammar"): an assembly is a dashed hairline with its name
// and never a filled band; its names follow one rule at every width; a row of years writes its first and its last
// year; every inner plate's release rule stands at one place in the column.
import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { assemblyNames } from "../src/components/figure/assemblyNames";
import { Bands, ReleaseTicks } from "../src/components/figure/axis";
import { placeYears, textWidth } from "../src/components/figure/labels";
import { releaseScale, type Band } from "../src/components/figure/releases";
import { ruleSpan } from "../src/components/figure/gutter";

afterEach(cleanup);

const human: Band[] = [
  { assembly: 36, name: "NCBI36", first: 48, last: 54 },
  { assembly: 37, name: "GRCh37", first: 55, last: 75 },
  { assembly: 38, name: "GRCh38", first: 76, last: 115 },
];
const releases = Array.from({ length: 68 }, (_, i) => 48 + i);

describe("an assembly", () => {
  it("is a dashed hairline at its first release with its name over it: no band is filled", () => {
    const scale = releaseScale(releases, 313, 1336);
    const { container } = render(
      <svg>
        <Bands bands={human} scale={scale} top={0} bottom={120} labelY={13} ranges={false} />
      </svg>,
    );
    expect(container.querySelectorAll("rect")).toHaveLength(0);
    const edges = [...container.querySelectorAll("line.fig-band__edge")];
    expect(edges).toHaveLength(2);
    // At the first release of each (on the device grid: within half a pixel of the scale's place).
    const at = edges.map((e) => Number(e.getAttribute("x1")));
    [scale.x(54.5), scale.x(75.5)].forEach((x, i) => {
      expect(Math.abs((at[i] ?? 0) - x)).toBeLessThanOrEqual(0.5);
    });
    // The hairlines begin under the names' row: no line crosses a name.
    for (const e of edges) expect(Number(e.getAttribute("y1"))).toBeGreaterThan(13);
    const shown = (t: Element) =>
      [...t.childNodes]
        .filter((n) => n.nodeName !== "title")
        .map((n) => n.textContent)
        .join("");
    expect([...container.querySelectorAll("text.fig-band__name")].map(shown)).toEqual(["NCBI36", "GRCh37", "GRCh38"]);
  });

  it("is named by one rule at every width: no name crosses another assembly's hairline; the current always stands", () => {
    for (const [x0, x1] of [
      [16, 374],
      [16, 304],
      [313.3, 1336],
      [104, 1336],
    ] as const) {
      const scale = releaseScale(releases, x0, x1);
      const named = assemblyNames(human, scale, [x0, x1], false);
      // The current always stands.
      expect(named.has("38-76"), `${x0}-${x1}`).toBe(true);
      const placed = [...named.values()].sort((a, b) => a.t0 - b.t0);
      // One row; no two names touch.
      placed.forEach((p, i) => {
        const before = placed[i - 1];
        if (before) expect(p.t0).toBeGreaterThan(before.t1);
      });
      // A name other than the current's ends before the next assembly's hairline (the first's too).
      for (const band of human.slice(0, -1)) {
        const name = named.get(`${band.assembly}-${band.first}`);
        if (name) expect(name.t1, `${x0}-${x1} ${band.name}`).toBeLessThanOrEqual(scale.x(band.last + 0.5) - 4);
      }
    }
    // On a phone NCBI36 has no room before GRCh37's hairline: it goes, and GRCh37 is named at its hairline.
    const phone = releaseScale(releases, 16, 374);
    expect(textWidth("NCBI36")).toBeGreaterThan(phone.x(54.5) - 16);
    const named = assemblyNames(human, phone, [16, 374], false);
    expect(named.has("36-48")).toBe(false);
    expect(named.has("37-55")).toBe(true);
    // On a wide rule the first is named too.
    const wide = releaseScale(releases, 313.3, 1336);
    expect(assemblyNames(human, wide, [313.3, 1336], false).has("36-48")).toBe(true);
  });
});

describe("a release rule", () => {
  it("stands on whole device pixels at ratios 1, 2 and 3: its row, its ticks and the assemblies' hairlines crisp", () => {
    const before = window.devicePixelRatio;
    try {
      for (const dpr of [1, 2, 3]) {
        Object.defineProperty(window, "devicePixelRatio", { value: dpr, configurable: true });
        const scale = releaseScale(releases, 313.3, 1336);
        const { container, unmount } = render(
          <svg>
            <ReleaseTicks scale={scale} y={17} releases={releases} />
            <Bands bands={human} scale={scale} top={0} bottom={40} />
          </svg>,
        );
        // A 1 px line's edges (its centre less half a pixel) on the device grid.
        const crisp = (v: string | null) => {
          const edge = (Number(v) - 0.5) * dpr;
          return Math.abs(edge - Math.round(edge)) < 1e-6;
        };
        const rule = container.querySelector(".fig-axis__line");
        expect(crisp(rule?.getAttribute("y1") ?? null), `rule at ${String(dpr)}`).toBe(true);
        const ticks = [...container.querySelectorAll(".fig-axis__tick")];
        expect(ticks.length).toBeGreaterThan(10);
        for (const tick of ticks) expect(crisp(tick.getAttribute("x1")), `tick at ${String(dpr)}`).toBe(true);
        const edges = [...container.querySelectorAll(".fig-band__edge")];
        expect(edges.length).toBeGreaterThan(0);
        for (const e of edges) expect(crisp(e.getAttribute("x1")), `hairline at ${String(dpr)}`).toBe(true);
        unmount();
      }
    } finally {
      Object.defineProperty(window, "devicePixelRatio", { value: before, configurable: true });
    }
  });
});

describe("a row of years", () => {
  // Human's dates: 48 Dec 2007; a year at the first release published in it; 111 Jan 2024, 114 May 2025.
  const row = [
    { release: 48, year: 2007 },
    ...Array.from({ length: 16 }, (_, i) => ({ release: 52 + i * 4, year: 2009 + i })),
    { release: 111, year: 2024 },
    { release: 114, year: 2025 },
  ];

  it("writes its first and its last year on every rule, an inner year dropped where two would touch", () => {
    for (const [x0, x1] of [
      [313.3, 1336],
      [104, 1336],
      [16, 374],
      [16, 304],
    ] as const) {
      const scale = releaseScale(releases, x0, x1);
      const placed = placeYears(row, scale.x, [x0 - scale.step / 2, x1 + scale.step / 2]);
      expect(placed.has("2007"), `${x0}-${x1}`).toBe(true);
      expect(placed.has("2025"), `${x0}-${x1}`).toBe(true);
      // The last ends at the rule's end where it would run past it.
      expect(placed.get("2025")?.t1).toBeLessThanOrEqual(x1 + scale.step / 2 + 0.5);
    }
  });
});

describe("the release rule of an inner plate", () => {
  it("stands at one place in the column: from column 3 to the column's end at 1440, edge to edge on a phone", () => {
    // The plate's frame is the column: 1232 px at 1440 (x 104 to 1336 on the page), 358 px on a phone of 390.
    expect(ruleSpan(1232)).toEqual({
      gutter: expect.closeTo(209.3, 1) as number,
      x0: expect.closeTo(209.3, 1) as number,
      x1: 1232,
    });
    expect(104 + ruleSpan(1232).x0).toBeCloseTo(313.3, 1);
    expect(ruleSpan(358)).toEqual({ gutter: 0, x0: 0, x1: 358 });
    // The gutter is two of the twelve columns and their gap at every width the grid has twelve columns.
    expect(ruleSpan(960).x0).toBeCloseTo(2 * ((960 - 11 * 24) / 12 + 24), 5);
  });
});
