// The path drawing on the site's pages (components/path/PathDrawing.tsx): wherever a drawing of one identifier's
// lineage stands, its open marks and halos take the colour of the surface behind it, in light and dark; its lines stand
// on whole device pixels; nothing of it leaves its box.
import { expect, test, type Page } from "@playwright/test";
import { convertUrl, data, waitForResult } from "./helpers";

/** For each path drawing of the page: the fill of its open marks, and the opaque background behind it. */
async function grounds(page: Page): Promise<{ fill: string; behind: string }[]> {
  return page.evaluate(() => {
    const behindOf = (el: Element): string => {
      for (let e = el.parentElement; e; e = e.parentElement) {
        const c = getComputedStyle(e).backgroundColor;
        const alpha = /rgba?\(([^)]+)\)/
          .exec(c)?.[1]
          ?.split(/[\s,/]+/)
          .filter(Boolean)[3];
        if (c !== "transparent" && (alpha === undefined || Number(alpha) >= 1)) return c;
      }
      return "";
    };
    return [...document.querySelectorAll("svg.pd")].flatMap((svg) =>
      [...svg.querySelectorAll(".pd-glyph__ring, .pd-glyph__open")].map((mark) => ({
        fill: getComputedStyle(mark).fill,
        behind: behindOf(svg),
      })),
    );
  });
}

test.describe("a path drawing's ground", () => {
  test("is the surface it stands on: the answer's miniature and drawing, Convert's examples, a case card", async ({
    page,
  }) => {
    await page.goto(convertUrl(data.long));
    await waitForResult(page);
    await expect(page.locator("svg.pd--full")).toBeVisible();
    const answer = await grounds(page);
    expect(answer.length).toBeGreaterThan(0);
    for (const g of answer) expect(g.fill).toBe(g.behind);
    // Convert's examples, where the graph's showcase gives some.
    await page.goto(`/convert?organism=${data.organism}`);
    await page.waitForLoadState("networkidle");
    for (const g of await grounds(page)) expect(g.fill).toBe(g.behind);
    await page.goto(`/organisms?organism=${data.organism}`);
    await page.waitForLoadState("networkidle");
    for (const g of await grounds(page)) expect(g.fill).toBe(g.behind);
  });
});

/** The rows of device pixels a 1 CSS px wide column of the page paints between `y0` and `y1` (CSS px) at `x`: each
 *  row's colour, read from a screenshot decoded in the page. */
async function paintedRows(page: Page, x: number, y0: number, y1: number): Promise<number[][]> {
  const png = await page.screenshot({ clip: { x, y: y0, width: 1, height: y1 - y0 }, animations: "disabled" });
  return page.evaluate(async (data) => {
    const image = new Image();
    image.src = `data:image/png;base64,${data}`;
    await image.decode();
    const canvas = document.createElement("canvas");
    canvas.width = image.width;
    canvas.height = image.height;
    const context = canvas.getContext("2d");
    if (!context) return [];
    context.drawImage(image, 0, 0);
    const pixels = context.getImageData(0, 0, image.width, image.height).data;
    const rows: number[][] = [];
    for (let r = 0; r < image.height; r++) {
      const i = r * image.width * 4;
      rows.push([pixels[i] ?? 0, pixels[i + 1] ?? 0, pixels[i + 2] ?? 0]);
    }
    return rows;
  }, png.toString("base64"));
}

/** Whether every row is the paper or the line's own ink (none between: the line stands on whole device pixels), and
 *  how many rows of ink there are. */
function crispness(rows: number[][]): { soft: number; ink: number } {
  const lum = rows.map(([r = 0, g = 0, b = 0]) => 0.2126 * r + 0.7152 * g + 0.0722 * b);
  const paper = Math.max(...lum);
  const ink = Math.min(...lum);
  const near = (v: number, to: number) => Math.abs(v - to) <= Math.max(10, (paper - ink) * 0.08);
  return {
    soft: lum.filter((v) => !near(v, paper) && !near(v, ink)).length,
    ink: lum.filter((v) => near(v, ink)).length,
  };
}

test.describe("a path drawing's lines", () => {
  for (const dpr of [1, 2, 3]) {
    test(`stand on whole device pixels at a pixel ratio of ${String(dpr)}: the rule and the path's level thread, read from painted pixels`, async ({
      browser,
    }, info) => {
      test.skip(!info.project.name.startsWith("desktop-light"), "one wide window, light, at three ratios");
      const context = await browser.newContext({
        viewport: { width: 1440, height: 900 },
        deviceScaleFactor: dpr,
        reducedMotion: "reduce",
      });
      const page = await context.newPage();
      await page.goto(convertUrl(data.long));
      await waitForResult(page);
      const svg = page.locator("svg.pd--full").first();
      await expect(svg).toBeVisible();
      await svg.scrollIntoViewIfNeeded();
      // The rule's hairline, between two of its ticks; a level stretch of the path, away from its marks.
      const places = await svg.evaluate((root) => {
        const out: { x: number; y: number; what: string }[] = [];
        const line = root.querySelector<SVGLineElement>(".pd-rule .fig-axis__line");
        const ticks = [...root.querySelectorAll<SVGLineElement>(".pd-rule .fig-axis__tick")].map(
          (t) => t.getBoundingClientRect().left,
        );
        if (line) {
          const box = line.getBoundingClientRect();
          const gaps = ticks
            .slice(1)
            .map((t, i) => [ticks[i] ?? 0, t] as const)
            .filter(([a, b]) => b - a > 12 && a > box.left && b < box.right)
            .sort((p, q) => q[1] - q[0] - (p[1] - p[0]));
          const gap = gaps[0];
          if (gap) out.push({ x: Math.floor((gap[0] + gap[1]) / 2), y: box.top + box.height / 2, what: "rule" });
        }
        const marks = [...root.querySelectorAll(".pd-knot, .pd-loose, .pd-fold")].map((m) => m.getBoundingClientRect());
        for (const piece of root.querySelectorAll<SVGPathElement>(".pd-thread--strong")) {
          const length = piece.getTotalLength();
          const ctm = piece.getScreenCTM();
          if (!ctm) continue;
          for (let at = 10; at < length - 10; at += 7) {
            const a = piece.getPointAtLength(at - 6).matrixTransform(ctm);
            const b = piece.getPointAtLength(at + 6).matrixTransform(ctm);
            const p = piece.getPointAtLength(at).matrixTransform(ctm);
            const clear = marks.every((m) => p.x < m.left - 8 || p.x > m.right + 8);
            if (Math.abs(a.y - b.y) < 0.01 && Math.abs(b.x - a.x) > 11 && clear) {
              out.push({ x: Math.floor(p.x), y: p.y, what: "thread" });
              return out;
            }
          }
        }
        return out;
      });
      expect(places.map((p) => p.what)).toEqual(["rule", "thread"]);
      for (const p of places) {
        const rows = await paintedRows(page, p.x, Math.floor(p.y) - 4, Math.floor(p.y) + 5);
        const { soft, ink } = crispness(rows);
        expect(soft, `${p.what}: rows between paper and ink`).toBe(0);
        expect(ink, `${p.what}: rows of ink`).toBeGreaterThan(0);
      }
      await context.close();
    });
  }
});
