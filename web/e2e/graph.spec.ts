// Flows that need what only some graphs hold: genes on alternative loci, and a very large answer (the human graph).
import { expect, test } from "@playwright/test";
import { apiConvertUrl, convertUrl, data, expectAccessible, shot, waitForResult } from "./helpers";

test("genes on alternative loci are named beside the answer, not as candidates", async ({ page }, info) => {
  const query = data.alternativeLoci;
  test.skip(!query, "this graph's test data names no identifier with genes on alternative loci");
  if (!query) return;
  await page.goto(convertUrl(query));
  await waitForResult(page);
  const answer = (await (await page.request.get(apiConvertUrl(query))).json()) as { alternative_locus_genes: string[] };
  expect(answer.alternative_locus_genes.length).toBeGreaterThan(0);
  // The line under the gene's ID leads to them.
  const copies = page.locator('.answer-end a[href="#set-apart"]');
  if (await copies.count()) {
    await copies.click();
    await expect(page.locator("#set-apart")).toBeInViewport();
  }
  // How the identifier was read says them, and that they are no candidates.
  const apart = page.locator(".why__part p", { hasText: "Set apart" });
  if (await apart.locator(".why__more").count()) await apart.locator(".why__more").click();
  for (const gene of answer.alternative_locus_genes) await expect(apart).toContainText(gene);
  await expectAccessible(page);
  await shot(page, info, "30-alternative-loci");
});

test("a very large answer: its head on the first screen, every list bounded, every ID a press away", async ({
  page,
}, info) => {
  const query = data.large;
  test.skip(!query, "this graph's test data names no very large answer");
  if (!query) return;
  test.setTimeout(180_000);
  await page.goto(convertUrl(query));
  await waitForResult(page);
  const answer = (await (await page.request.get(apiConvertUrl(query))).json()) as {
    candidates: { best: boolean; target: string }[];
  };
  expect(answer.candidates.length).toBeGreaterThan(100);
  const targets = new Set(answer.candidates.filter((c) => c.best).map((c) => c.target));
  // What it says, its first IDs and its status stand on the first screen, whatever its size.
  const status = await page.locator(".answer__status").boundingBox();
  expect(status?.y ?? Infinity).toBeLessThan(page.viewportSize()?.height ?? 0);
  // The page stays light.
  expect(await page.evaluate(() => document.getElementsByTagName("*").length)).toBeLessThan(6000);
  await page
    .getByRole("button", { name: `Show all ${String(targets.size)}`, exact: true })
    .first()
    .click();
  await expect(page.locator(".answer-set__ids > li")).toHaveCount(targets.size);
  await expectAccessible(page);
  await shot(page, info, "31-large-answer");
});
