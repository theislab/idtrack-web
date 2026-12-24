// Back brings a reader to where they were: the same place of the page, looked through in the same way, with the focus
// on the link that led away (lib/place.ts); with motion, where the page turns in a view transition, and without.
import { expect, test, type Locator, type Page } from "@playwright/test";
import { appDrawn, convertButton, convertUrl, data, listField, settled } from "./helpers";

/** Where an element stands in the window, in pixels. */
const top = async (at: Locator) => Math.round((await at.boundingBox())?.y ?? Number.NaN);

/** Bring a link to the middle of the window, follow it, and come back: the page stands as it stood. */
async function followAndReturn(page: Page, link: Locator): Promise<void> {
  const height = page.viewportSize()?.height ?? 0;
  await link.evaluate((e) => {
    e.scrollIntoView({ block: "center", behavior: "instant" });
  });
  await settled(page);
  const from = page.url();
  const [stood, title] = [await top(link), await page.locator("main h1").innerText()];
  const scrolled = await page.evaluate(() => window.scrollY);
  expect(scrolled, "the link is far enough down for a place to be lost").toBeGreaterThan(height / 4);
  await link.click();
  await expect(page).not.toHaveURL(from);
  await expect(page.locator("main h1")).not.toHaveText(title);
  if (!new URL(page.url()).hash)
    expect(await page.evaluate(() => window.scrollY), "another page begins at its top").toBe(0);
  await settled(page);
  await page.goBack();
  await expect(page).toHaveURL(from);
  await expect(link).toBeInViewport();
  await expect.poll(() => top(link)).toBeGreaterThan(stood - 3);
  await expect.poll(() => top(link)).toBeLessThan(stood + 3);
  // It stays there once everything has come and nothing moves.
  await settled(page);
  await page.waitForLoadState("networkidle");
  expect(Math.abs((await top(link)) - stood)).toBeLessThan(3);
  await expect(link).toBeFocused();
}

/** The last link of the page at `path` that leads to another page of the site. */
const lastLink = (page: Page, path: string) =>
  page.locator(`main a[href^="/"]:not([href^="${path}?"], [href^="${path}#"], [href="${path}"]):visible`).last();

for (const reducedMotion of ["no-preference", "reduce"] as const)
  test.describe(reducedMotion === "reduce" ? "without motion" : "with motion", () => {
    test.beforeEach(({ page }) => page.emulateMedia({ reducedMotion }));

    test("Back returns to the place in Explore, an organism, an answer and the documentation", async ({ page }) => {
      // In a low window, so that a short page too has a place to lose.
      await page.setViewportSize({ width: page.viewportSize()?.width ?? 1280, height: 520 });
      const pages = [
        `/organisms?organism=${data.organism}`,
        `/organisms/${data.organism}`,
        convertUrl(data.symbol),
        "/docs",
      ];
      for (const address of pages) {
        await test.step(address, async () => {
          await page.goto(address);
          await expect(page.locator("main h1")).toBeVisible();
          await page.waitForLoadState("networkidle");
          const link = lastLink(page, address.replace(/\?.*/, ""));
          // Explore of a server with one small graph is its head alone, with no place in it to lose.
          const short = address.startsWith("/organisms?") && (await top(link)) < 260;
          if (short) return;
          await followAndReturn(page, link);
          // A reload is a return too.
          const stood = await top(link);
          await page.reload();
          await expect(link).toBeInViewport();
          await expect.poll(async () => Math.abs((await top(link)) - stood)).toBeLessThan(3);
        });
      }
    });

    test("Back returns to a list as it was looked through: its rows, their order, what is sought, the row open", async ({
      page,
    }) => {
      // Long enough that only the rows near the window are drawn: gene IDs of the organism that no release has.
      const prefix = data.unknownVersion.identifier.replace(/\d.*$/, "");
      const names = [...data.batch, ...Array.from({ length: 200 }, (_, i) => `${prefix}0000999${String(1000 + i)}`)];
      await page.goto(`/batch?organism=${data.organism}`);
      await appDrawn(page);
      await listField(page).fill(names.join("\n"));
      await convertButton(page).click();
      await expect(page.locator(".list-progress")).toBeHidden({ timeout: 60_000 });
      await page.getByRole("button", { name: /^Order of the rows: / }).click();
      await page.getByRole("button", { name: "In your order", exact: true }).click();
      await page.locator('[data-view="lost"]').click();
      await page.getByLabel("Find", { exact: true }).fill("0000");
      const row = page.locator(".list-row", { has: page.locator('[aria-expanded="true"]') });
      await expect(row).toHaveCount(0);
      // By its name, since a row under it may be drawn on the way to the press.
      const name = await page.locator(".list-row__open").last().innerText();
      const opened = page.locator(".list-row__open", { hasText: name });
      await opened.click();
      const whole = row.getByRole("link", { name: /^The whole answer/ });
      await expect(whole).toBeVisible();
      await followAndReturn(page, whole);
      await expect(page.locator('[data-view="lost"]')).toHaveAttribute("aria-pressed", "true");
      await expect(page.getByLabel("Find", { exact: true })).toHaveValue("0000");
      await expect(page.getByRole("button", { name: "Order of the rows: In your order" })).toBeVisible();
      await expect(row).toHaveCount(1);
      await expect(row).toContainText(name);
      // A reload is a return too.
      const stood = await top(whole);
      await page.reload();
      await expect(whole).toBeInViewport();
      await expect.poll(async () => Math.abs((await top(whole)) - stood)).toBeLessThan(3);
    });
  });
