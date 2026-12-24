// Files of a list opened in the browser itself: its streams read gzip otherwise than Node's, which the unit tests run on.
import { randomBytes } from "node:crypto";
import { gzipSync } from "node:zlib";
import { expect, test } from "@playwright/test";
import { bgzip } from "../tests/gzipFiles";
import { groupedInteger } from "../src/lib/numbers";
import { appDrawn, data, listField } from "./helpers";

const first = data.batch.slice(0, 3).join("\n") + "\n";
const second = data.batch.slice(3, 6).join("\n") + "\n";
/** Lines that do not pack, so that a member is longer than one piece of what the page feeds its stream. */
const long = Array.from({ length: 9000 }, () => `X${randomBytes(12).toString("hex").toUpperCase()}`).join("\n") + "\n";

for (const [name, buffer, text] of [
  ["one member", gzipSync(first), first],
  ["two members, as cat a.gz b.gz writes them", Buffer.concat([gzipSync(first), gzipSync(second)]), first + second],
  ["two long members", Buffer.concat([gzipSync(long), gzipSync(long + second)]), long + long + second],
  ["the blocks of bgzip", bgzip(first, second), first + second],
  [
    "bytes after its last member",
    Buffer.concat([gzipSync(first), gzipSync(second), Buffer.alloc(700, 7)]),
    first + second,
  ],
] as const) {
  test(`a gzip file: ${name}`, async ({ page }) => {
    await page.goto(`/batch?organism=${data.organism}`);
    await page.locator("#batch-file").setInputFiles({ name: "list.txt.gz", mimeType: "application/gzip", buffer });
    // The file stands as a card with its first names, and every name of every member is read.
    const names = text.trim().split("\n");
    await expect(page.locator(".list-card__name")).toHaveText("list.txt.gz", { timeout: 20_000 });
    await expect(page.locator(".list-card__first")).toContainText(names.slice(0, 3).join(", "));
    await expect(page.locator(".list-read")).toContainText(groupedInteger(names.length));
  });
}

test("a gzip file that is damaged is refused, and the list that stands there stays", async ({ page }) => {
  await page.goto(`/batch?organism=${data.organism}`);
  await appDrawn(page);
  await listField(page).fill(first);
  const whole = Buffer.concat([gzipSync(first), gzipSync(long)]);
  for (const buffer of [whole.subarray(0, whole.length - 200), Buffer.from(gzipSync(long)).fill(0, 400, 600)]) {
    await page.locator("#batch-file").setInputFiles({ name: "list.txt.gz", mimeType: "application/gzip", buffer });
    await expect(page.getByText("list.txt.gz is damaged")).toBeVisible();
    await expect(listField(page)).toHaveValue(first);
    await page.reload();
  }
});
