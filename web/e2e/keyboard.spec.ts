// The keyboard alone leads from the start of a page to an answer.
import { expect, test } from "@playwright/test";
import { appDrawn, data, waitForResult } from "./helpers";

test("keyboard alone: from the page's start to an answer", async ({ page }) => {
  await page.goto(`/convert?organism=${data.organism}`);
  await appDrawn(page);
  await page.keyboard.press("Tab");
  await expect(page.getByText("Skip to the content")).toBeFocused();
  let found = false;
  for (let i = 0; i < 30 && !found; i++) {
    await page.keyboard.press("Tab");
    found = await page.getByLabel("Identifier", { exact: true }).evaluate((input) => input === document.activeElement);
  }
  expect(found).toBe(true);
  await page.keyboard.type(data.symbol.identifier);
  await page.keyboard.press("Enter");
  await waitForResult(page);
});
