// The answer end to end on the convoluted cases of the graph's showcase (splits, merges, ties, links through a shared
// identifier, steps across assemblies, read from the server: nothing is named here): the verdict stands on the first screen with each caution on
// its line; each caution's triangle opens what it rests on; every tab opens its panel within the window's width; the
// path's toolbar is one row (the switch to the words, "View"); More, and Cite's drawer, open and give the focus back.
import { expect, test, type Page } from "@playwright/test";
import type { ShowcaseResponse } from "../src/api/types";
import { isCaseKind } from "../src/lib/home/caseKinds";
import { caseHref, caseQueryOf } from "../src/lib/home/links";
import { data, expectAccessible, isPhone, waitForResult } from "./helpers";

async function casesOf(page: Page): Promise<{ kind: string; href: string; identifier: string; place: string }[]> {
  const showcase = (await (
    await page.request.get(`/api/v1/organisms/${data.organism}/showcase`)
  ).json()) as ShowcaseResponse;
  // Every case's place in the one sequence of the showcase (the strip above its answer, the gallery, the palette).
  const known = showcase.cases.filter((c) => isCaseKind(c.kind));
  return known
    .filter((c) => c.result?.candidates.some((x) => x.best) === true)
    .map((c) => ({
      kind: c.kind,
      href: caseHref(caseQueryOf(data.organism, c.query)),
      identifier: c.query.identifier,
      place: `Case ${known.indexOf(c) + 1} of ${known.length}`,
    }));
}

/** Nothing of the page is wider than the window. */
async function fitsTheWindow(page: Page): Promise<boolean> {
  return page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1);
}

test("every convoluted case: the verdict, its cautions, the tabs, the toolbar and the actions", async ({
  page,
}, info) => {
  test.setTimeout(600_000);
  const cases = await casesOf(page);
  test.skip(cases.length === 0, "the server's showcase holds no answered cases for this graph");
  for (const [k, item] of cases.entries()) {
    const where = `${item.kind} ${item.identifier}`;
    await page.goto(item.href);
    await waitForResult(page);
    // Its answer says its place among the showcase's cases.
    await expect(page.locator(".case-tour"), where).toContainText(item.place);
    // The verdict's answer is on the first screen.
    const answer = page.locator(".answer__flow");
    const box = await answer.boundingBox();
    expect(box && box.y < (page.viewportSize()?.height ?? 0), where).toBe(true);
    expect(await fitsTheWindow(page), where).toBe(true);
    // Each caution on its line, a sentence and its way on: nothing on the line opens a card.
    await expect(page.getByRole("list", { name: "Cautions to weigh" }).locator("[aria-expanded]")).toHaveCount(0);
    // The path's toolbar is one row: the switch to the words and View.
    const view = page.getByRole("button", { name: /^View/ });
    if (!isPhone(info) && (await view.count())) {
      const tops = await page
        .locator(".pv-toolbar")
        .first()
        .evaluate((bar) => [...bar.querySelectorAll("button")].map((b) => Math.round(b.getBoundingClientRect().top)));
      expect(new Set(tops).size, `${where}: the toolbar is one row`).toBe(1);
    }
    // Every tab opens its panel, and the page stays within the window.
    const tabs = page.getByRole("tablist", { name: "The answer in detail" }).getByRole("tab");
    for (let t = 0; t < (await tabs.count()); t++) {
      await tabs.nth(t).click();
      await expect(tabs.nth(t)).toHaveAttribute("aria-selected", "true");
      await expect(page.getByRole("tabpanel")).toBeVisible();
      expect(await fitsTheWindow(page), `${where}, tab ${t + 1}`).toBe(true);
    }
    // "This answer" (on a phone "⋯") opens its menu; the citation is the Record tab's fold, flat when opened.
    const menu = page.getByRole("button", { name: /^This answer: / });
    await menu.click();
    // Its items include the API's answer as sent (the page's own fold of it is apart).
    await expect(page.getByRole("button", { name: /^The API's answer as sent/ })).toBeVisible();
    await expect(page.locator(".answer__more-list").getByRole("button", { name: /^Cite this conversion/ })).toHaveCount(
      0,
    );
    await page.keyboard.press("Escape");
    await expect(menu).toBeFocused();
    await page.getByRole("tab", { name: /^Record/ }).click();
    await page.getByRole("button", { name: /^Cite this conversion/ }).click();
    const cite = page.getByRole("region", { name: "How to cite this conversion" });
    await expect(cite.getByRole("region", { name: "Citation in text" })).toContainText("[Software]");
    await expect(page.getByRole("dialog")).toHaveCount(0);
    if (k < 2) await expectAccessible(page);
  }
});
