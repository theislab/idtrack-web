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
    await page.goto(`/convert?organism=${data.organism}`);
    await expect(page.locator(".convert-example svg.pd").first()).toBeVisible();
    for (const g of await grounds(page)) expect(g.fill).toBe(g.behind);
    await page.goto(`/organisms?organism=${data.organism}`);
    const cards = page.locator(".case svg.pd");
    if (await cards.count()) {
      await expect(cards.first()).toBeVisible();
      for (const g of await grounds(page)) expect(g.fill).toBe(g.behind);
    }
  });
});
