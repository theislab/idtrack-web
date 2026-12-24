// The home: one sheet, on which the question can be asked (its picture: e2e/hero.spec.ts), with the collection's three
// questions and the five other ways of working beside it (the plate under it: e2e/years.spec.ts). The Convert page
// before a conversion: its title and its form (its examples: e2e/convert.spec.ts).
// A conversion turns the page into the answer, on the first screen, under one line that says how it was asked.
import { expect, test, type Page } from "@playwright/test";
import { convertHref } from "../src/lib/convertParameters";
import { parametersOf } from "../src/lib/examples";
import {
  appDrawn,
  choiceOf,
  choose,
  convertUrl,
  data,
  examplesHere,
  expectAccessible,
  shot,
  waitForResult,
  WITHOUT_SCRIPT,
} from "./helpers";

/** The api requests a page makes that convert (the home converts nothing itself). */
function conversionsAsked(page: Page): string[] {
  const asked: string[] = [];
  page.on("request", (r) => {
    if (/\/api\/v1\/organisms\/[^/]+\/convert(\?|$)/.test(r.url())) asked.push(r.url());
  });
  return asked;
}

test("the home is one sheet: the headline, the question itself, known ones, and the picture", async ({
  page,
}, info) => {
  const asked = conversionsAsked(page);
  // The home of the graph under test (a server of several graphs shows the first by default).
  await page.goto(`/?organism=${data.organism}`);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(/^Every gene ID\s*has a history\.$/);
  const form = page.getByRole("form", { name: "Convert an identifier" });
  await expect(form.getByLabel("Identifier", { exact: true })).toBeEditable();
  await expect(choiceOf(form, "Written at")).toContainText("not known");
  // The collection's questions, each a link to its answer with what it shows (a graph it was not checked on offers
  // none, and its field shows a plain name); a list and two lists each have their page.
  const { home, placeholders } = await examplesHere(page);
  await expect(form.getByLabel("Identifier", { exact: true })).toHaveAttribute("placeholder", placeholders.identifier);
  const examples = page.getByRole("list", { name: "Examples" });
  await expect(examples.getByRole("listitem")).toHaveText(
    home.map((e) => new RegExp(`^${e.identifier} from release ${String(e.from_release)} \\(20\\d\\d\\), ${e.shows}$`)),
  );
  for (const [k, example] of home.entries())
    await expect(examples.getByRole("link").nth(k)).toHaveAttribute(
      "href",
      convertHref(data.organism, parametersOf(example)),
    );
  // The five other ways of working, by the names and in the sections of the site.
  const ways = page.locator(".hero__ways");
  await expect(ways.first().getByRole("link")).toHaveText(["A list", "Several lists"]);
  await expect(ways.last().getByRole("link")).toHaveText(["A gene or name", "An organism", "How IDs change"]);
  for (const [name, address] of [
    ["A list", /^\/batch/],
    ["Several lists", /^\/join/],
    ["A gene or name", /^\/names/],
    ["An organism", /^\/organisms\/./],
    ["How IDs change", /^\/organisms/],
  ] as const)
    await expect(ways.getByRole("link", { name, exact: true })).toHaveAttribute("href", address);
  // The picture is a figure with its name, its sentences and one control.
  await expect(page.locator(".rings__drawing[data-still]")).toHaveCount(1, { timeout: 60_000 });
  const figure = page.getByRole("figure", { name: /Ensembl’s releases of .*, one ring each/ });
  await expect(figure).toBeVisible();
  await expect(figure.getByRole("slider")).toHaveCount(1);
  expect(
    await figure.evaluate((f) => document.getElementById(f.getAttribute("aria-describedby") ?? "")?.textContent),
  ).toMatch(/^Each Ensembl release from \d+/);
  await expectAccessible(page);
  await shot(page, info, "01-home");
  expect(asked, "the home converts nothing").toEqual([]);
});

test("the question is asked on the home: typed, with its release, whose ring is lit, and answered", async ({
  page,
}) => {
  await page.goto(`/?organism=${data.organism}`);
  await appDrawn(page);
  await expect(page.locator(".rings__drawing")).toHaveCount(1, { timeout: 60_000 });
  const form = page.getByRole("form", { name: "Convert an identifier" });
  await form.getByRole("button", { name: "Convert" }).click();
  await expect(form.locator(".field__error")).toHaveText("Enter an identifier to convert.");
  await expect(form.getByLabel("Identifier", { exact: true })).toBeFocused();
  await form.getByLabel("Identifier", { exact: true }).fill(data.symbol.identifier);
  await expect(form.locator(".field__error")).toHaveCount(0);
  const slider = page.getByRole("slider", { name: "Ensembl release" });
  const first = await slider.getAttribute("aria-valuemin");
  await choose(page, "Written at", first ?? "");
  await expect(slider).toHaveAttribute("aria-valuenow", first ?? "");
  await page.keyboard.press("Escape");
  await form.getByRole("button", { name: "Convert" }).click();
  await waitForResult(page);
  const url = new URL(page.url());
  expect(url.pathname).toBe("/convert");
  expect(url.searchParams.get("id")).toBe(data.symbol.identifier);
  expect(url.searchParams.get("from")).toBe(first);
});

test("the question is asked before any code has run: the frame's form opens the same answer, and keeps what is typed", async ({
  browser,
  baseURL,
}) => {
  const context = await browser.newContext({ ...WITHOUT_SCRIPT, ...(baseURL ? { baseURL } : {}) });
  const page = await context.newPage();
  await page.goto("/");
  await page.locator('.hero__ask input[name="id"]').fill("BRCA2");
  await page.locator(".hero__ask .ask__go").click();
  await expect(page).toHaveURL((url) => url.pathname === "/convert" && url.searchParams.get("id") === "BRCA2");
  await context.close();
  // Typed while the code is on its way: kept when the page is drawn over the frame.
  const slow = await browser.newPage(baseURL ? { baseURL } : {});
  await slow.route("**/assets/*.js", async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 1500));
    await route.continue();
  });
  await slow.goto("/", { waitUntil: "commit" });
  await slow.locator('.hero__ask input[name="id"]').click();
  await slow.keyboard.type("BRCA2, typed one letter at a time", { delay: 90 });
  await expect(slow.locator(".rings__drawing")).toHaveCount(1, { timeout: 60_000 });
  await expect(slow.locator('.hero__ask input[name="id"]')).toHaveValue("BRCA2, typed one letter at a time");
  await slow.close();
});

test("the Convert page: its title and the form", async ({ page }, info) => {
  const asked = conversionsAsked(page);
  await page.goto(`/convert?organism=${data.organism}`);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("One identifier");
  await expect(page.getByRole("form", { name: "Conversion" })).toBeVisible();
  await page.waitForLoadState("networkidle");
  const wide = await page.evaluate(
    () => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
  );
  expect(wide).toBe(false);
  await expectAccessible(page);
  await shot(page, info, "02-convert");
  expect(asked, "the Convert page converts nothing by itself").toEqual([]);
});

/** Where the answer stands: the top of its first heading, and the window's height. */
async function answerTop(page: Page): Promise<{ top: number; height: number }> {
  return page.evaluate(() => ({
    top: (document.querySelector("[data-result] h1")?.getBoundingClientRect().top ?? 1e6) + window.scrollY,
    height: window.innerHeight,
  }));
}

test("a conversion from the hero: the form gives way to the answer under one line", async ({ page }, info) => {
  await page.goto(`/convert?organism=${data.organism}`);
  await appDrawn(page);
  const form = page.getByRole("form", { name: "Conversion" });
  await form.getByLabel("Identifier", { exact: true }).fill(data.symbol.identifier);
  // How it is read and what comes back stands under the field, in one sentence of choices.
  await expect(choiceOf(form, "Written at")).toBeVisible();
  await expect(choiceOf(form, "Convert to")).toBeVisible();
  await form.getByRole("button", { name: "Convert", exact: true }).click();
  await waitForResult(page);
  await expect(page.locator(".convert-example")).toHaveCount(0);
  // No page intro over the answer: its sentence is the page's title, focused, under one line that says how it was asked.
  await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
  await expect(page.locator(".answer__said")).toContainText(data.symbol.identifier);
  await expect(page.locator(".answer__said")).toBeFocused();
  await expect(page.locator(".page--convert .lede")).toHaveCount(0);
  await expect(form).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Edit the conversion" })).toBeVisible();
  const { top, height } = await answerTop(page);
  expect(top).toBeLessThan(height * 0.6);
  await shot(page, info, "03-hero-gave-way");
});

test("a link to an answer opens on the answer, the form folded", async ({ page }, info) => {
  await page.goto(convertUrl(data.symbol));
  await waitForResult(page);
  const { top, height } = await answerTop(page);
  expect(top).toBeLessThan(height * 0.6);
  await expectAccessible(page);
  await shot(page, info, "03b-link-opens-on-answer");
});
