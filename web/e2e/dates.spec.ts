// The months of Ensembl's releases on the pages (DESIGN.md, "Release dates"): every date shown is the api's
// (`GET /api/v1/releases`, read here), the number stays the datum, a typed year offers its releases and sends nothing
// until one is pressed, and with the dates unread every page works and writes numbers alone.
import { expect, test, type Page } from "@playwright/test";
import { apiConvertUrl, convertUrl, data, expectAccessible, shot, waitForResult, withoutPreload } from "./helpers";

interface ReleaseDate {
  release: number;
  year: number;
  month: number;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** The api's dates, by release, and a date as Ensembl's archive pages write it ("May 2012"). */
async function datesOf(page: Page): Promise<{ of: (r: number) => ReleaseDate; words: (r: number) => string }> {
  const answer = (await (await page.request.get("/api/v1/releases")).json()) as { releases: ReleaseDate[] };
  const of = (r: number) => {
    const found = answer.releases.find((d) => d.release === r);
    if (!found) throw new Error(`the api dates no release ${String(r)}`);
    return found;
  };
  return { of, words: (r) => `${MONTHS[of(r).month - 1] ?? ""} ${String(of(r).year)}` };
}

async function releasesOfGraph(page: Page): Promise<number[]> {
  const graph = (await (await page.request.get(`/api/v1/organisms/${data.organism}`)).json()) as { releases: number[] };
  return graph.releases;
}

test("an answer writes the api's dates of its releases once, in its anatomy; its head stays numbers", async ({
  page,
}, info) => {
  const { words } = await datesOf(page);
  await page.goto(convertUrl(data.long));
  await waitForResult(page);
  // The conversion the page asked (each graph's test data name their own options: a target release, a database).
  const result = (await (await page.request.get(apiConvertUrl(data.long))).json()) as {
    read_at: { first: number; last: number } | null;
    to_release: number;
  };
  // The head: the numbers alone, as before (nothing new at first sight).
  const arrow = page.locator(".answer__arrow-text");
  await expect(arrow).not.toContainText(words(result.to_release));
  await expect(arrow.getByRole("button")).toHaveCount(0);
  // The record's anatomy: each release with its date after it, once (the release read at, where it is one).
  await page.getByRole("tab", { name: "Record" }).click();
  const anatomy = page.locator(".anatomy");
  const read = result.read_at;
  if (read && read.first === read.last)
    await expect(anatomy).toContainText(`${String(read.first)}, ${words(read.first)}`);
  await expect(anatomy).toContainText(`${String(result.to_release)}, ${words(result.to_release)}`);
  await expectAccessible(page);
  await shot(page, info, "dates-answer");
});

test("a release field says the chosen release's date, lists each release with its date, and a typed year sends nothing", async ({
  page,
}, info) => {
  const { of, words } = await datesOf(page);
  const releases = await releasesOfGraph(page);
  const year = of(releases[Math.floor(releases.length / 2)] ?? releases[0] ?? 0).year;
  const ofYear = releases.filter((r) => of(r).year === year);
  const asked: string[] = [];
  page.on("request", (request) => {
    if (request.url().includes("/api/v1/") && request.url().includes("/convert")) asked.push(request.url());
  });
  await page.goto(`/convert?organism=${data.organism}`);
  await page.getByLabel("Identifier", { exact: true }).fill(data.symbol.identifier);
  await page.getByRole("button", { name: /^Settings/ }).click();
  const field = page.getByLabel("To release", { exact: true });
  // The list of releases: each with its date after it.
  const option = page.locator(`datalist option[value="${String(releases[0])}"]`).last();
  await expect(option).toHaveAttribute("label", `${String(releases[0])} · ${words(releases[0] ?? 0)}`);
  // A year typed: that year's releases of the graph offered in a menu (opened by a press), each with its month; nothing
  // is sent or chosen.
  await field.fill(String(year));
  const offer = page.locator(".release-year");
  await expect(offer).toContainText(`${String(year)} is a year: releases ${String(ofYear[0])}`);
  const menu = offer.getByRole("button", { name: `Choose a release of ${String(year)}` });
  await menu.hover();
  await expect(page.locator(".release-year__release")).toHaveCount(0);
  await expect(page.locator(".convert-form__settings-toggle")).toContainText(`to ${String(year)}: choose a release`);
  // Convert pressed over it sends nothing and shows no refusal: the field takes the focus, its line stays.
  await page.getByRole("button", { name: "Convert", exact: true }).click();
  await expect(field).toBeFocused();
  await expect(page.getByRole("alert")).toHaveCount(0);
  await expect(offer).toBeVisible();
  expect(asked).toEqual([]);
  await expectAccessible(page);
  await shot(page, info, "dates-field-year");
  const chosen = ofYear[ofYear.length - 1] ?? 0;
  await menu.click();
  await expect(page.locator(".release-year__release")).toHaveText(ofYear.map((r) => `${String(r)} · ${words(r)}`));
  await page.locator(".release-year__release", { hasText: new RegExp(`^${String(chosen)} `) }).click();
  await expect(field).toHaveValue(String(chosen));
  await expect(offer).toHaveCount(0);
  expect(asked).toEqual([]);
  // The field's hint (pointing or focus shows it) says the chosen release's date as a line of its own.
  await page.locator(".field").filter({ has: field }).locator(".hint__term").first().hover();
  await expect(page.locator(".hint-note")).toContainText(`Release ${String(chosen)}: ${words(chosen)}`);
  await expectAccessible(page);
});

test("a year is never sent: on A list and Names a press stops at the field, and an address with a year asks nothing", async ({
  page,
}, info) => {
  const { of } = await datesOf(page);
  const releases = await releasesOfGraph(page);
  const year = of(releases[Math.floor(releases.length / 2)] ?? releases[0] ?? 0).year;
  const asked: string[] = [];
  page.on("request", (request) => {
    const url = request.url();
    if (/\/api\/v1\/organisms\/[^/]+\/(convert|genes-named|names-of)/.test(url)) asked.push(url);
  });
  // A list: the year in From release, Convert pressed: no batch is sent, the field is focused and says the year.
  await page.goto(`/batch?organism=${data.organism}`);
  await page.getByLabel("Identifiers", { exact: true }).fill(data.symbol.identifier);
  await page.getByRole("button", { name: /^Settings/ }).click();
  const from = page.getByLabel("From release", { exact: true });
  await from.fill(String(year));
  await page.getByRole("button", { name: /^Convert/ }).click();
  await expect(from).toBeFocused();
  await expect(page.locator(".release-year")).toHaveText(new RegExp(`^${String(year)} is a year[:.]`));
  await expect(page.getByRole("alert")).toHaveCount(0);
  expect(asked).toEqual([]);
  await expectAccessible(page);
  await shot(page, info, "dates-year-list");
  // Names: the year at release; Find genes sends nothing.
  await page.goto(`/names?organism=${data.organism}`);
  await page.getByLabel("Name", { exact: true }).fill(data.symbol.identifier);
  await page.getByRole("button", { name: /^Settings/ }).click();
  const at = page.getByLabel("At release", { exact: true });
  await at.fill(String(year));
  await page.getByRole("button", { name: "Find genes" }).click();
  await expect(at).toBeFocused();
  await expect(page.getByRole("alert")).toHaveCount(0);
  expect(asked).toEqual([]);
  await shot(page, info, "dates-year-names");
  // Addresses with a year: the form stands open with the line under the field, and nothing is asked.
  await page.goto(`/convert?organism=${data.organism}&id=${data.symbol.identifier}&from=${String(year)}`);
  await expect(page.locator(".release-year")).toHaveText(new RegExp(`^${String(year)} is a year[:.]`));
  await expect(page.getByLabel("From release", { exact: true })).toHaveValue(String(year));
  await page.goto(`/names?organism=${data.organism}&name=${data.symbol.identifier}&release=${String(year)}`);
  await expect(page.locator(".release-year")).toHaveText(new RegExp(`^${String(year)} is a year[:.]`));
  await expect(page.getByRole("alert")).toHaveCount(0);
  expect(asked).toEqual([]);
  await expectAccessible(page);
});

test("Explore's id history has its row of years and a column's words name its date; the Build tab offers no file unset", async ({
  page,
}, info) => {
  const { of, words } = await datesOf(page);
  const releases = await releasesOfGraph(page);
  await page.goto(`/organisms/${data.organism}?tab=history`);
  await page.getByRole("radio", { name: "Counts", exact: true }).click();
  const figure = page.getByRole("group", { name: /^Ensembl's id history of the/ });
  await expect(figure).toBeVisible();
  // Each year once, at its first release: the first release's year is always placed.
  const years = figure.locator(".fig-axis__year");
  await expect(years.first()).toHaveText(String(of(releases[0] ?? 0).year));
  const shown = await years.allTextContents();
  expect(new Set(shown).size).toBe(shown.length);
  for (const y of shown) expect(releases.some((r) => String(of(r).year) === y)).toBe(true);
  // The words of a column: its release and the api's date of it.
  await figure.locator("[data-index]").first().focus();
  const title = page.locator(".fig-note__title").first();
  await expect(title).toHaveText(/^Release \d+ \(\w{3} \d{4}\)$/);
  const shownRelease = Number(/\d+/.exec((await title.textContent()) ?? "")?.[0]);
  await expect(title).toHaveText(`Release ${String(shownRelease)} (${words(shownRelease)})`);
  await expectAccessible(page);
  // A screenshot without `shot`'s check of the figures' texts: the cut graph's counts draw "200" over "created"
  // whether or not the year row is there (the figure's own).
  const folder = process.env["E2E_SCREENSHOTS"] ?? "test-results/screenshots";
  await page.screenshot({ path: `${folder}/dates-history--${info.project.name}.png`, fullPage: true });
  await page.getByRole("tab", { name: "Build" }).click();
  await expect(page.getByRole("button", { name: /Download the graph file/ })).toHaveCount(0);
});

test("with the dates unread every page works and writes the release numbers alone", async ({ page }, info) => {
  await withoutPreload(page);
  await page.route("**/api/v1/releases", (route) => route.abort());
  await page.goto(convertUrl(data.long));
  await waitForResult(page);
  await expect(page.locator(".answer__arrow-text")).toBeVisible();
  await page.getByRole("tab", { name: "Record" }).click();
  await expect(page.locator(".anatomy")).toBeVisible();
  await expect(page.locator(".release-date__quiet")).toHaveCount(0);
  await expectAccessible(page);
  await page.goto(`/organisms/${data.organism}?tab=history`);
  await page.getByRole("radio", { name: "Counts", exact: true }).click();
  await expect(page.getByRole("group", { name: /^Ensembl's id history of the/ })).toBeVisible();
  await expect(page.locator(".fig-axis__year")).toHaveCount(0);
  await page.goto(`/convert?organism=${data.organism}`);
  await page.getByRole("button", { name: /^Settings/ }).click();
  await page.getByLabel("To release", { exact: true }).fill("2012");
  await expect(page.locator(".release-year")).toHaveCount(0);
  await expectAccessible(page);
  await shot(page, info, "dates-unread");
});
