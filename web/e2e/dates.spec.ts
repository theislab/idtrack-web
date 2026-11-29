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

test("an answer writes the api's dates of its two releases once, in its anatomy; its head stays numbers", async ({
  page,
}, info) => {
  const { words } = await datesOf(page);
  await page.goto(convertUrl(data.long));
  await waitForResult(page);
  // The conversion the page asked (each graph's test data name their own options: a target release, a database).
  const result = (await (await page.request.get(apiConvertUrl(data.long))).json()) as {
    from_release: number;
    to_release: number;
  };
  // The head: the numbers alone, as before (nothing new at first sight).
  const arrow = page.locator(".answer__arrow-text");
  await expect(arrow).not.toContainText(words(result.to_release));
  await expect(arrow.getByRole("button")).toHaveCount(0);
  // The record's anatomy: each release with its date after it, once.
  await page.getByRole("tab", { name: "Record" }).click();
  const anatomy = page.locator(".anatomy");
  await expect(anatomy).toContainText(`${String(result.from_release)} (${words(result.from_release)})`);
  await expect(anatomy).toContainText(`${String(result.to_release)} (${words(result.to_release)})`);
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
  // A year typed: that year's releases of the graph offered, each a press; nothing is sent or chosen.
  await field.fill(String(year));
  const offer = page.locator(".release-year");
  await expect(offer).toHaveText(new RegExp(`^Ensembl published .* in ${String(year)}$`));
  await expect(offer.getByRole("button")).toHaveText(ofYear.map(String));
  expect(asked).toEqual([]);
  await expectAccessible(page);
  await shot(page, info, "dates-field-year");
  const chosen = ofYear[ofYear.length - 1] ?? 0;
  await offer.getByRole("button", { name: `Release ${String(chosen)}` }).click();
  await expect(field).toHaveValue(String(chosen));
  await expect(offer).toHaveCount(0);
  expect(asked).toEqual([]);
  // The field's hint card says the chosen release's date as a line of its own.
  const hint = page.locator(".field").filter({ has: field }).getByRole("button", { name: "Hint" });
  await hint.click();
  await expect(page.locator(".hovercard__card")).toContainText(`Release ${String(chosen)}: ${words(chosen)}`);
  await expectAccessible(page);
});

test("Explore's id history has its row of years and a column's words name its date; the Build tab offers no file unset", async ({
  page,
}, info) => {
  const { of, words } = await datesOf(page);
  const releases = await releasesOfGraph(page);
  await page.goto(`/organisms/${data.organism}?tab=history`);
  await page.getByRole("radio", { name: "Counts per release" }).click();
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
  await page.getByRole("radio", { name: "Counts per release" }).click();
  await expect(page.getByRole("group", { name: /^Ensembl's id history of the/ })).toBeVisible();
  await expect(page.locator(".fig-axis__year")).toHaveCount(0);
  await page.goto(`/convert?organism=${data.organism}`);
  await page.getByRole("button", { name: /^Settings/ }).click();
  await page.getByLabel("To release", { exact: true }).fill("2012");
  await expect(page.locator(".release-year")).toHaveCount(0);
  await expectAccessible(page);
  await shot(page, info, "dates-unread");
});
