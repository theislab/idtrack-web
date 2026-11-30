// @vitest-environment jsdom
// The assemblies' names of a plate of rows (Convert's examples, Explore's journeys): one row of names over the rows,
// each at the head of the hairline the rows draw, by the figures' one rule of names.
import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { ruleSpan } from "../src/components/figure/gutter";
import { assemblyBands } from "../src/components/figure/releases";
import { PathNames } from "../src/components/path/PathDrawing";
import { lineageOf } from "../src/lib/path/lineage";
import { layoutPath, plateRule } from "../src/lib/path/layout";
import { description, showcaseOf } from "./fixtures";

afterEach(cleanup);

describe("a plate of rows", () => {
  it("names each assembly once over its rows, at the head of the hairline its rows draw", () => {
    for (const width of [1232, 358]) {
      const results = showcaseOf("homo_sapiens").journeys.flatMap((j) => (j.result ? [j.result] : []));
      const lineages = results.flatMap((r) => lineageOf(r) ?? []);
      const bands = assemblyBands(description("homo_sapiens"));
      const span = ruleSpan(width);
      const rule = plateRule(lineages, "row", span.x0, span.x1, bands);
      if (!rule) throw new Error("no rule");
      const { container } = render(<PathNames rule={rule} bands={bands} width={width} />);
      const names = [...container.querySelectorAll(".fig-band__name")].map((t) => t.lastChild?.textContent);
      expect(names, String(width)).toContain("GRCh38");
      // Each name once; the hairlines under them where the rows draw theirs.
      expect(new Set(names).size).toBe(names.length);
      const edges = [...container.querySelectorAll(".fig-band__edge")].map((l) => Number(l.getAttribute("x1")));
      const rows = lineages.flatMap((l) =>
        layoutPath(l, { scale: "row", width, shared: rule, rule: false, bands }).assemblies.map((a) => a.x),
      );
      for (const x of new Set(rows))
        expect(
          edges.some((e) => Math.abs(e - x) < 0.01),
          `${String(width)}: ${String(x)}`,
        ).toBe(true);
      cleanup();
    }
  });
});
