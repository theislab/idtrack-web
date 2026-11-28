// The Method page holds still and says only what is true: nothing moves after its first paint on any of its views (a
// layout shift under 0.05 at a laptop's and a phone's size), the notice that the api's vocabulary could not be read
// never shows while it is being read, the index under the title leads to the sections below the stepper, and on a phone
// the stepper is five dots. Its figures of accuracy say no more than their lines and keep every target accessible.
import { expect, test } from "@playwright/test";
import { expectAccessible } from "./helpers";

const VIEWS = [
  "/method",
  "/method?stage=walk",
  "/method?stage=bridge",
  "/method?stage=rank",
  "/method?stage=answer",
  "/method?accuracy=all",
];

test.describe("the Method page holds still", () => {
  for (const [width, height] of [
    [1440, 900],
    [390, 844],
  ] as const) {
    test(`no layout shift over 0.05 and no false notice, at ${String(width)}×${String(height)}`, async ({
      page,
    }, info) => {
      test.skip(!info.project.name.startsWith("desktop-light"), "the sizes are set here");
      await page.setViewportSize({ width, height });
      await page.addInitScript(() => {
        const w = window as unknown as { __shift: number; __notice: number };
        w.__shift = 0;
        w.__notice = 0;
        new PerformanceObserver((list) => {
          for (const entry of list.getEntries() as (PerformanceEntry & { value: number; hadRecentInput: boolean })[])
            if (!entry.hadRecentInput) w.__shift += entry.value;
        }).observe({ type: "layout-shift", buffered: true });
        new MutationObserver(() => {
          if (document.documentElement.textContent.includes("vocabulary could not be read")) w.__notice += 1;
        }).observe(document.documentElement, { childList: true, subtree: true, characterData: true });
      });
      for (const view of VIEWS) {
        await page.goto(view);
        await expect(page.locator("footer.foot")).toBeVisible();
        await page.waitForLoadState("networkidle");
        await page.waitForTimeout(1500);
        const { shift, notice } = await page.evaluate(() => {
          const w = window as unknown as { __shift: number; __notice: number };
          return { shift: w.__shift, notice: w.__notice };
        });
        expect(shift, `${view}: the layout's shift after the first paint`).toBeLessThan(0.05);
        expect(notice, `${view}: the vocabulary's failure is said only when it failed`).toBe(0);
      }
    });
  }
});

test("the index under the title leads to the two sections below the stepper; on a phone the stages are five dots", async ({
  page,
}, info) => {
  await page.goto("/method");
  const index = page.getByRole("navigation", { name: "On this page" });
  const tabs = page.getByRole("tablist", { name: "The stages of an answer" }).getByRole("tab");
  await expect(tabs).toHaveCount(5);
  if (info.project.name.startsWith("phone")) {
    // The stepper stands under the head: no index; five numbered dots on one line, each named for assistive
    // technology; the stage's name is its panel's title.
    await expect(index).toBeHidden();
    const tops = await tabs.evaluateAll((all) => all.map((t) => Math.round(t.getBoundingClientRect().top)));
    expect(new Set(tops).size).toBe(1);
    const list = page.getByRole("tablist", { name: "The stages of an answer" });
    expect(await list.evaluate((l) => l.scrollWidth <= l.clientWidth + 1)).toBe(true);
    await expect(tabs.nth(1)).toHaveAccessibleName(/Walk/);
  } else {
    await expect(index.getByRole("link")).toHaveCount(2);
    for (const [name, target] of [
      ["How often it is right", "#accuracy"],
      ["Using its answers", "#method-using"],
    ] as const) {
      await index.getByRole("link", { name }).click();
      await expect(page).toHaveURL(new RegExp(`${target}$`));
      await expect(page.locator(target)).toBeInViewport();
    }
  }
  await expectAccessible(page);
});

test("the accuracy's matrix and the server's data are accessible: targets of 24 px, names that begin with their text", async ({
  page,
}) => {
  await page.goto("/method?accuracy=all");
  const rates = page.locator(
    ".accuracy__table--all .accuracy__rate--rounded, .accuracy__table--all .accuracy__judged-button",
  );
  await expect(rates.first()).toBeVisible();
  for (const box of await rates.evaluateAll((all) => all.map((b) => b.getBoundingClientRect().height)))
    expect(box).toBeGreaterThanOrEqual(24);
  await expectAccessible(page);
  await page.goto("/method?about=data");
  const digest = page.locator("button.cell-digest__short").first();
  await expect(digest).toBeVisible();
  const shown = (await digest.innerText()).trim();
  await expect(digest).toHaveAccessibleName(new RegExp(`^${shown}: the content digest of `));
  await expectAccessible(page);
});

test("a family's card says first against which truth, and fits inside itself", async ({ page }) => {
  await page.goto("/method?accuracy=organism&organism=sus_scrofa");
  for (const family of ["A, history travel", "D, real-world inputs"]) {
    await page.getByRole("button", { name: `What ${family} is judged against` }).click();
    const card = page.getByRole("region", { name: `What ${family} is judged against` });
    await expect(card).toContainText(/^Truth: /);
    expect(await card.evaluate((c) => c.scrollWidth <= c.clientWidth + 1)).toBe(true);
    await page.keyboard.press("Escape");
  }
});

test("the weakest part is named by what its own lines ask: pig's handoff 66 to 67, the ids born at 67", async ({
  page,
}) => {
  await page.goto("/method?accuracy=family");
  await expect(page.locator(".bench__hard").first()).toContainText(
    "the handoff 66 to 67 (Sscrofa9 to Sscrofa10.2), ids born at 67",
  );
});

test("other tools: the caution first, then panel g; the comparison's limits as IDTrack's documentation states them", async ({
  page,
}) => {
  await page.goto("/method?accuracy=tools");
  const caution = page.getByRole("note").filter({ hasText: "Not a ranking of the tools." });
  const panel = page.getByRole("heading", { name: "The same lines asked of other tools" });
  await expect(caution).toBeVisible();
  const [a, b] = await Promise.all([caution.boundingBox(), panel.boundingBox()]);
  expect((a?.y ?? 0) < (b?.y ?? 0)).toBe(true);
  for (const row of [
    "The limits of this comparison",
    "When another tool is the better choice",
    "Where IDTrack was wrong on these lines",
  ])
    await expect(page.getByRole("button", { name: new RegExp(`^${row}`) })).toBeVisible();
  await page.getByRole("button", { name: /^Where IDTrack was wrong on these lines/ }).click();
  await expect(page.getByRole("table", { name: /causes/ }).or(page.getByText("1,015").first())).toBeVisible();
  // Beside each tool's reading of its wrong lines stands IDTrack's on the same row, one gesture from the tool's name.
  await page.getByRole("button", { name: "Its lines, read" }).first().click();
  await expect(page.locator(".tools__reading--idtrack").first()).toContainText("IDTrack on these lines");
});
