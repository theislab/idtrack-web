// A list and Names by the interaction rule: a menu looks the same on a page visited first (its styles are the entry's,
// not another page's), an action inside a line of words is a box (never a bare underlined word), no browser tooltip
// stands in for the site's hint, and what a fold opens holds no menu.
import { expect, test, type Page } from "@playwright/test";
import { data, expectAccessible, isPhone } from "./helpers";

async function convertList(page: Page): Promise<void> {
  await page.goto(`/batch?organism=${data.organism}`);
  await page.getByLabel("Identifiers", { exact: true }).fill(data.batch.join("\n"));
  await page.getByRole("button", { name: /^Convert/ }).click();
  await expect(page.locator("#batch-summary")).toBeVisible();
}

test("a list's menu, on a page visited first, draws its items in the menu's own style", async ({ page }) => {
  await convertList(page);
  await page.getByRole("button", { name: /^The list/ }).click();
  const item = page.getByRole("button", { name: /^Download and cite/ });
  await expect(item).toBeVisible();
  const style = await item.evaluate((e) => {
    const s = getComputedStyle(e);
    const note = e.querySelector(".answer__more-note");
    return {
      display: s.display,
      border: s.borderTopWidth,
      minHeight: s.minHeight,
      align: s.textAlign,
      noteBlock: note ? getComputedStyle(note).display : "",
    };
  });
  // The item is a row of the menu (the answer's menu's rule): no browser box, its name then its note on one line.
  expect(style).toMatchObject({ display: "flex", border: "0px", minHeight: "44px", align: "left" });
  await expectAccessible(page);
});

test("a list's answer gives no browser tooltip: a status says its meaning in words, not on pointing", async ({
  page,
}) => {
  await convertList(page);
  const table = page.locator("table.table--batch");
  await expect(table).toBeVisible();
  expect(await table.locator("[title]").count()).toBe(0);
  expect(await page.locator(".batch-results [title]").count()).toBe(0);
});

test("an action inside a line of words is a box: the folded list's Change while the list is converted", async ({
  page,
}) => {
  let release: () => void = () => undefined;
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route("**/convert/batch?format=json", async (route) => {
    await held;
    await route.continue();
  });
  await page.goto(`/batch?organism=${data.organism}`);
  await page.getByLabel("Identifiers", { exact: true }).fill(data.batch.join("\n"));
  await page.getByRole("button", { name: /^Convert/ }).click();
  const change = page.locator(".batch-folded").getByRole("button", { name: "Change the list or the setting" });
  await expect(change).toBeVisible();
  const look = await change.evaluate((e) => {
    const s = getComputedStyle(e);
    return { border: s.borderTopWidth, line: s.textDecorationLine };
  });
  expect(look).toEqual({ border: "1px", line: "none" });
  release();
  await expect(page.locator("#batch-summary")).toBeVisible();
});

test("Names on a phone: what the fold 'What this answers' opens holds no menu, the examples flat as buttons", async ({
  page,
}, info) => {
  test.skip(!isPhone(info), "the phone's branch: the examples inside the fold");
  await page.goto(`/names?organism=${data.organism}`);
  const fold = page.locator(".names-about").first();
  await fold.getByRole("button", { name: /What this answers/ }).click();
  const opened = page.locator(".names-about").first();
  await expect(opened.locator(".names-try--flat")).toBeVisible();
  expect(await opened.locator("[aria-haspopup]").count()).toBe(0);
  const examples = opened.locator(".names-try__button");
  await expect(examples.first()).toBeVisible();
  const name = (await examples.first().innerText()).trim();
  await examples.first().click();
  await expect(page).toHaveURL(new RegExp(`name=${encodeURIComponent(name)}`));
});

test("the Convert section's three forms draw their main action at one height and one step of type", async ({
  page,
}) => {
  const look = async (path: string) => {
    await page.goto(path);
    const button = page.locator("form button.button--primary[type=submit]").first();
    await expect(button).toBeVisible();
    return button.evaluate((e) => {
      const s = getComputedStyle(e);
      return { height: Math.round(e.getBoundingClientRect().height), size: s.fontSize, weight: s.fontWeight };
    });
  };
  const names = await look(`/names?organism=${data.organism}`);
  expect(await look(`/batch?organism=${data.organism}`)).toEqual(names);
  expect(await look(`/convert?organism=${data.organism}`)).toEqual(names);
  expect(names.height).toBe(56);
});

test("a list's row lit by the pointer is tinted, never underlined as a link", async ({ page }, info) => {
  test.skip(isPhone(info), "pointing with a mouse");
  await convertList(page);
  const row = page.locator("table.table--batch > tbody").first();
  await row.locator("td").nth(1).hover();
  await expect(row).toHaveAttribute("data-lit", /.*/);
  const decoration = await row.evaluate((e) => getComputedStyle(e).textDecorationLine);
  expect(decoration).toBe("none");
  // No text of the lit row but a link (solid) or a hint (dotted) draws an underline.
  const underlined = await row.evaluate(
    (e) =>
      [...e.querySelectorAll("td *")].filter(
        (n) =>
          getComputedStyle(n).textDecorationLine.includes("underline") &&
          getComputedStyle(n).textDecorationStyle !== "dotted" &&
          !n.closest("a"),
      ).length,
  );
  expect(underlined).toBe(0);
});

test("a switch in the address that is neither true nor false is said, and nothing is asked of the API", async ({
  page,
}) => {
  const asked: string[] = [];
  page.on("request", (r) => {
    if (/\/api\/v1\/organisms\/[^/]+\/convert/.test(r.url())) asked.push(r.url());
  });
  for (const key of ["inference", "explain"]) {
    await page.goto(`/convert?organism=${data.organism}&id=${data.symbol.identifier}&${key}=maybe`);
    await expect(page.getByText(`Not a value of ${key}: maybe`)).toBeVisible();
    await expect(page.getByText("Nothing was asked of the API.")).toBeVisible();
  }
  expect(asked).toEqual([]);
});

test("Convert and Names follow a resize of a loaded page: never wider than the window", async ({ page }, info) => {
  test.skip(isPhone(info), "a window narrowed on a desktop");
  for (const path of [`/convert?organism=${data.organism}`, `/names?organism=${data.organism}&name=${data.name}`]) {
    await page.setViewportSize({ width: 1279, height: 900 });
    await page.goto(path);
    await expect(page.locator("h1")).toBeVisible();
    for (const width of [1100, 860, 390]) {
      await page.setViewportSize({ width, height: 900 });
      await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
      const right = await page.evaluate(() =>
        Math.max(0, ...[...document.querySelectorAll("figure.plate")].map((f) => f.getBoundingClientRect().right)),
      );
      expect(right).toBeLessThanOrEqual(width);
    }
  }
});
