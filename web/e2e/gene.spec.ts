// A gene id's page (`/organisms/<organism>/genes/<gene id>`): its head and its life drawn on the first screen, its
// versions, Ensembl's events and its names under it; reached from an answer's gene ids; an id the graph does not hold
// and a version it never had said with the way on. The graph's test data names the gene (`gene`: one with versions,
// events before and after it, and names).
import { expect, test, type Page } from "@playwright/test";
import { boxesOf, convertUrl, data, expectAccessible, isPhone, shot, waitForResult } from "./helpers";

const gene = data.gene?.identifier ?? "";
const pageOf = (id: string) => `/organisms/${data.organism}/genes/${encodeURIComponent(id)}`;

interface Life {
  gene: string;
  versions: { gene: string }[];
  before: unknown[];
  after: unknown[];
  within: unknown[];
}

async function lifeOf(page: Page, id: string): Promise<Life> {
  const response = await page.request.get(`/api/v1/organisms/${data.organism}/genes/${encodeURIComponent(id)}`);
  expect(response.status()).toBe(200);
  return (await response.json()) as Life;
}

async function drawn(page: Page): Promise<void> {
  await expect(page.locator(".page--gene")).not.toHaveAttribute("aria-busy", "true");
  await expect(page.locator(".gene-life__svg")).toBeVisible();
}

/** What the first screen holds of the page's own content (the masthead and the footer apart), as the first-sight
 *  counting rule counts it (as e2e/api.spec.ts): its words, its numbers (a drawing's own labels apart) and its
 *  controls; its boxes are `boxesOf`'s. */
async function firstScreen(page: Page): Promise<{ words: number; numbers: number; controls: number }> {
  return page.evaluate(() => {
    const root = document.querySelector("main") ?? document.body;
    const seen = (r: DOMRect) => r.width > 0 && r.height > 0 && r.top < innerHeight && r.bottom > 0;
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    let words = 0;
    let numbers = 0;
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const parent = node.parentElement;
      if (!parent || parent.closest(".visually-hidden, svg, header.mast, footer.foot")) continue;
      const style = getComputedStyle(parent);
      if (style.visibility === "hidden" || style.display === "none") continue;
      const range = document.createRange();
      range.selectNodeContents(node);
      if (!seen(range.getBoundingClientRect())) continue;
      const runs = (node.textContent ?? "").split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w));
      words += runs.length;
      numbers += runs.filter((w) => /^[(]?\d[\d,.]*[)]?[,.:;]?$/.test(w)).length;
    }
    const controls = [
      ...root.querySelectorAll("a[href], button, summary, input, select, textarea, [tabindex='0']"),
    ].filter((e) => !e.closest("header.mast, footer.foot") && seen(e.getBoundingClientRect())).length;
    return { words, numbers, controls };
  });
}

test.beforeEach(() => {
  test.skip(!gene, "this graph's test data names no gene for its page");
});

test("a gene's page: its head and its life on the first screen, Ensembl's events on either side drawn and listed", async ({
  page,
}, info) => {
  const life = await lifeOf(page, gene);
  await page.goto(pageOf(gene));
  await drawn(page);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(gene);
  await expect(page.locator(".gene-head__line")).toContainText("listed at release");
  // The events into it and from it meet its thread at a knot on each side; each other id is a link to its page.
  await expect(page.locator(".gene-life__knot[data-side='before']").first()).toBeAttached();
  await expect(page.locator(".gene-life__knot[data-side='after']").first()).toBeAttached();
  const links = page.locator(".gene-life__link");
  expect(await links.count()).toBeGreaterThan(1);
  for (const href of await links.evaluateAll((all) => all.map((a) => a.getAttribute("href") ?? "")))
    expect(href).toMatch(new RegExp(`^/organisms/${data.organism}/genes/ENS[A-Z]*G\\d{11}`));
  // Under it: a row per version and place, a row per event, the names.
  const versions = page.getByRole("region", { name: "Versions" }).getByRole("table");
  expect(await versions.locator("tbody tr").count()).toBeGreaterThanOrEqual(life.versions.length);
  const events = page.getByRole("region", { name: "Ensembl’s events" }).getByRole("table");
  await expect(events.locator("tbody tr")).toHaveCount(life.before.length + life.within.length + life.after.length);
  await expect(page.getByRole("heading", { name: "Names", level: 2 })).toBeVisible();
  // The first screen: the head and the figure, inside the first-sight limits (1440 and 390).
  await page.evaluate(() => {
    window.scrollTo(0, 0);
  });
  if (info.project.name.endsWith("light")) {
    const phone = isPhone(info);
    const counts = await firstScreen(page);
    const boxes = await boxesOf(page, "main");
    expect(counts.words).toBeLessThanOrEqual(phone ? 70 : 125);
    expect(counts.numbers).toBeLessThanOrEqual(phone ? 8 : 16);
    expect(counts.controls).toBeLessThanOrEqual(phone ? 6 : 10);
    expect(boxes.length).toBeLessThanOrEqual(phone ? 5 : 8);
    // The head, then the figure, then the versions under it.
    const figure = (await page.locator("figure.gene-life").boundingBox()) ?? { y: 0, height: 0 };
    expect((await page.locator(".gene-head").boundingBox())?.y ?? 0).toBeLessThan(figure.y);
    expect((await versions.boundingBox())?.y ?? 0).toBeGreaterThan(figure.y + figure.height);
  }
  await expectAccessible(page);
  await shot(page, info, "60-gene-page");
});

test("a version in the address marks its row and its label; the page is the id's", async ({ page }) => {
  const life = await lifeOf(page, gene);
  const version = life.versions[life.versions.length - 1]?.gene ?? gene;
  await page.goto(pageOf(version));
  await drawn(page);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(gene);
  await expect(page.locator(".gene-head__line")).toContainText(`${version} marked`);
  await expect(page.locator("tr[aria-current='true']")).toContainText(version);
  await expect(page.locator(`.gene-life__version[data-version='${version}']`)).toHaveClass(/fig-text--strong/);
});

test("a gene id of an answer opens its page", async ({ page }) => {
  await page.goto(convertUrl({ identifier: gene }));
  await waitForResult(page);
  const link = page.locator(`article.result a[href^='/organisms/${data.organism}/genes/']`).first();
  await expect(link).toBeVisible();
  const href = (await link.getAttribute("href")) ?? "";
  await link.click();
  await expect(page).toHaveURL(new RegExp(`${href.replace(/[.]/g, "\\.")}$`));
  await drawn(page);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    decodeURIComponent(href.split("/").pop() ?? "").replace(/\.\d+$/, ""),
  );
});

test("an id the graph does not hold: the api's message and the conversion of the string instead", async ({
  page,
}, info) => {
  for (const asked of [`${gene.slice(0, -5)}99999`, data.name]) {
    const answer = await page.request.get(`/api/v1/organisms/${data.organism}/genes/${encodeURIComponent(asked)}`);
    expect(answer.status()).toBe(400);
    const { error } = (await answer.json()) as { error: { code: string; message: string } };
    expect(error.code).toBe("unknown_identifier");
    await page.goto(pageOf(asked));
    await expect(page.getByRole("alert")).toContainText(error.message.slice(0, 40));
    const instead = page.getByRole("link", { name: `Convert ${asked} instead` });
    await expect(instead).toHaveAttribute("href", new RegExp(`/convert\\?.*id=${encodeURIComponent(asked)}`));
  }
  await expectAccessible(page);
  await shot(page, info, "61-gene-unknown");
});

test("a version the id never had: the api's message and the id's page", async ({ page }) => {
  await page.goto(pageOf(`${gene}.99`));
  await expect(page.getByRole("alert")).toContainText("names a version that this graph does not hold");
  await expect(page.getByRole("link", { name: `The page of ${gene}, every version` })).toHaveAttribute(
    "href",
    pageOf(gene),
  );
});
