// Names against the real server: the genes a name has named, as lives and as rows by database; one spelled in another
// letter case; a name no gene has; a gene ID, which opens the gene's page; and the requests and the room of an answer.
import { expect, test } from "@playwright/test";
import type { GenesNamedResponse } from "../src/api/types";
import { databaseLabel } from "../src/lib/databases";
import { appDrawn, data, examplesHere, expectAccessible, lifeOf, shot } from "./helpers";

const address = (name: string) => `/names?organism=${data.organism}&name=${encodeURIComponent(name)}`;
const api = (name: string) => `/api/v1/organisms/${data.organism}/genes-named?name=${encodeURIComponent(name)}`;
const stable = (gene: string) => gene.replace(/\.\d+$/, "");

test("a name: its genes drawn on one rule, then a row for each database that gave it, each gene a link", async ({
  page,
}, info) => {
  await page.goto(`/names?organism=${data.organism}`);
  await appDrawn(page);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("A gene or name");
  await page.getByRole("textbox", { name: "A name or a gene ID" }).fill(data.name);
  await page.getByRole("button", { name: "Look up", exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`name=${encodeURIComponent(data.name)}`));
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(data.name);
  const answer = (await (await page.request.get(api(data.name))).json()) as GenesNamedResponse;
  const genes = [...new Set(answer.matches.map((m) => stable(m.gene)))];
  // A lane a gene ID, versions apart, at most twelve; each the link to its page.
  await expect(lifeOf(page)).toBeVisible();
  const lanes = page.locator(".life__gene a");
  await expect(lanes).toHaveCount(Math.min(genes.length, 12));
  // The same genes as groups of rows, a row for each database and kind of name.
  const groups = page.locator(".rrows__group");
  await expect(groups).toHaveCount(Math.min(genes.length, 12));
  for (const group of await groups.all()) {
    const link = group.getByRole("link").first();
    const gene = (await link.innerText()).trim();
    expect(genes).toContain(gene);
    await expect(link).toHaveAttribute("href", `/organisms/${data.organism}/genes/${gene}`);
    const databases = new Set(
      answer.matches.filter((m) => stable(m.gene) === gene).map((m) => databaseLabel(m.database)),
    );
    const labels = await group.locator(".rrow__label").allInnerTexts();
    expect(new Set(labels.map((l) => l.replace(/, a synonym$/, "")))).toEqual(databases);
  }
  await expectAccessible(page);
  await shot(page, info, "23-names");
  await groups.first().getByRole("link").first().click();
  await expect(page).toHaveURL(new RegExp(`/organisms/${data.organism}/genes/`));
});

test("a name written in another letter case is found by the same request, and said", async ({ page }) => {
  const typed = data.name.toLowerCase();
  const asWritten = (await (await page.request.get(api(typed))).json()) as GenesNamedResponse;
  test.skip(asWritten.matches.length > 0, "the graph has the name in small letters");
  const asked: string[] = [];
  page.on("request", (r) => {
    if (r.url().includes("/api/v1/") && /genes-named|names-of|convert/.test(r.url())) asked.push(r.url());
  });
  await page.goto(address(typed));
  await expect(page.locator(".names-spelled")).toContainText(data.name);
  await expect(lifeOf(page)).toBeVisible();
  expect(asked).toHaveLength(1);
});

test("a name no gene has: said, with the conversion of it", async ({ page }, info) => {
  await page.goto(address("NOT_A_NAME_AT_ALL"));
  await expect(page.locator(".page-head .lede")).toHaveText("No gene of this data has the name, in any letter case.");
  await expect(page.locator(".names-answer .plate")).toHaveCount(0);
  await expect(page.locator(".names-none").getByRole("link")).toHaveAttribute(
    "href",
    /\/convert\?.*id=NOT_A_NAME_AT_ALL/,
  );
  await expectAccessible(page);
  await shot(page, info, "24-names-none");
});

test("a gene ID, typed or in the address, opens the gene's page", async ({ page }) => {
  test.skip(!data.gene, "this graph's test data names no gene");
  const gene = data.gene?.identifier ?? "";
  const its = new RegExp(`/organisms/${data.organism}/genes/${gene}$`);
  await page.goto(`/names?organism=${data.organism}`);
  await appDrawn(page);
  await page.getByRole("textbox", { name: "A name or a gene ID" }).fill(gene);
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(its);
  await page.goto(address(gene));
  await expect(page).toHaveURL(its);
});

test("before a question an example is drawn, and each example asks its name", async ({ page }) => {
  await page.goto(`/names?organism=${data.organism}`);
  await appDrawn(page);
  const { names } = await examplesHere(page);
  test.skip(!names.length, "this graph has no checked examples");
  await expect(lifeOf(page)).toBeVisible();
  const other = names[1]?.name ?? "";
  await page.getByRole("link", { name: other, exact: true }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(other);
});

test("an answer's address asks once, and nothing above the drawing moves while it comes", async ({ page }) => {
  const asked: string[] = [];
  page.on("request", (r) => {
    if (r.url().includes("/genes-named")) asked.push(r.url());
  });
  await page.addInitScript(() => {
    const shifts: number[] = [];
    (window as unknown as { __shifts: number[] }).__shifts = shifts;
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries() as (PerformanceEntry & { value: number; hadRecentInput: boolean })[])
        if (!entry.hadRecentInput) shifts.push(entry.value);
    }).observe({ type: "layout-shift", buffered: true });
  });
  await page.goto(address(data.name));
  await expect(page.locator(".rrows")).toBeVisible();
  await page.waitForTimeout(1500);
  expect(asked).toHaveLength(1);
  const shift = await page.evaluate(() =>
    (window as unknown as { __shifts: number[] }).__shifts.reduce((a, b) => a + b, 0),
  );
  expect(shift).toBeLessThanOrEqual(0.01);
});

test("the open Key of a half screen, under its drawing, leaves the drawing's foot in the window", async ({
  page,
}, info) => {
  test.skip(info.project.name.startsWith("phone"), "the window is set here, on the desktop projects");
  await page.setViewportSize({ width: 900, height: 700 });
  await page.goto(address(data.name));
  await expect(lifeOf(page)).toBeVisible();
  await page.getByRole("button", { name: "Key", exact: true }).first().click();
  const legend = page.locator(".plate__legend").first();
  await expect(legend).toBeVisible();
  const entries = await legend.locator("li").count();
  const height = (await legend.boundingBox())?.height;
  expect(height).toBeLessThanOrEqual(Math.ceil(entries / 3) * 24 + 40);
  await expect(legend.locator("li").last()).toBeInViewport();
  await expect(page.locator(".rrow").last()).toBeInViewport();
});
