// The months of Ensembl's releases on the pages (DESIGN.md, "Release dates"): every date shown is the api's
// (`GET /api/v1/releases`, read here), the number stays the datum, a typed year offers its releases and sends nothing
// until one is pressed, and with the dates unread every page works and writes numbers alone.
import { expect, test, type Page } from "@playwright/test";
import {
  apiConvertUrl,
  appDrawn,
  choiceOf,
  convertUrl,
  data,
  expectAccessible,
  releasesOfGraph,
  shot,
  waitForResult,
  withoutPreload,
} from "./helpers";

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

test("an answer writes the api's dates of its releases beside them: as asked, over its IDs and where it was read", async ({
  page,
}, info) => {
  const { words, of } = await datesOf(page);
  await page.goto(convertUrl(data.long));
  await waitForResult(page);
  // The conversion the page asked (each graph's test data name their own options: a target release, a database).
  const result = (await (await page.request.get(apiConvertUrl(data.long))).json()) as {
    read_at: { first: number; last: number } | null;
    to_release: number;
  };
  const to = result.to_release;
  await expect(page.locator(".asked")).toContainText(`release ${String(to)} (${words(to)})`);
  const read = result.read_at;
  if (read && read.first === read.last)
    await expect(page.locator(".why__part", { hasText: "How it was read" })).toContainText(String(of(read.first).year));
  await expectAccessible(page);
  await shot(page, info, "dates-answer");
});

test("a choice of a release lists each with its month, and a year typed is turned into releases; nothing is sent", async ({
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
  await appDrawn(page);
  await page.getByLabel("Identifier", { exact: true }).fill(data.symbol.identifier);
  // The target: a year lists the releases published in it, each with its month.
  await choiceOf(page, "Convert to").click();
  const field = page.locator(".picker__field");
  await expect(page.getByRole("option").first()).toContainText(", the last");
  await field.fill(String(year));
  const options = page.getByRole("option");
  await expect(options).toHaveCount(ofYear.length);
  for (const release of ofYear)
    await expect(options.filter({ hasText: new RegExp(`^${String(release)}(?!\\d)`) })).toContainText(String(year));
  await expectAccessible(page);
  await shot(page, info, "dates-target-year");
  const chosen = ofYear[ofYear.length - 1] ?? 0;
  await options.filter({ hasText: new RegExp(`^${String(chosen)}(?!\\d)`) }).click();
  // The button says the release and its month.
  await expect(choiceOf(page, "Convert to")).toContainText(`release ${String(chosen)}`);
  await expect(choiceOf(page, "Convert to")).toContainText(words(chosen));
  // Written at: the year is a range of releases, or an older one; what is chosen is said as releases.
  await expect(field).toHaveCount(0);
  await choiceOf(page, "Written at").click();
  await field.fill(String(year));
  await expect(options.first()).toContainText(`current in ${String(year)}`);
  for (const release of ofYear)
    await expect(options.filter({ hasText: new RegExp(`^${String(release)}(?!\\d)`) })).toHaveCount(1);
  await shot(page, info, "dates-written-year");
  await options.first().click();
  await expect(choiceOf(page, "Written at")).toContainText(/releases? \d+/);
  expect(asked).toEqual([]);
  await expectAccessible(page);
});

test("a year in an address is read as the releases current in it, which the address then names", async ({ page }) => {
  const { of } = await datesOf(page);
  const releases = await releasesOfGraph(page);
  const year = of(releases[Math.floor(releases.length / 2)] ?? releases[0] ?? 0).year;
  const named = (url: URL) => {
    const from = url.searchParams.get("from") ?? "";
    const last = Number(from.split("-").at(-1));
    return /^\d+(-\d+)?$/.test(from) && releases.includes(last) && of(last).year === year;
  };
  const asked: (string | null)[] = [];
  page.on("request", (request) => {
    const url = new URL(request.url());
    if (/\/api\/v1\/organisms\/[^/]+\/convert$/.test(url.pathname)) asked.push(url.searchParams.get("from_release"));
  });
  await page.goto(`/convert?organism=${data.organism}&id=${data.symbol.identifier}&from=${String(year)}`);
  await expect(page).toHaveURL(named);
  await waitForResult(page);
  // The range alone is asked, never the year.
  expect(asked).toEqual([new URL(page.url()).searchParams.get("from")]);
  await page.goto(`/batch?organism=${data.organism}&from=${String(year)}`);
  await expect(choiceOf(page, "Written at")).toContainText(/releases? \d+/);
  await expectAccessible(page);
});

test("an organism's page has the years of its releases, a release's words name its date, and no file is offered unset", async ({
  page,
}, info) => {
  const { of } = await datesOf(page);
  const releases = await releasesOfGraph(page);
  await page.goto(`/organisms/${data.organism}`);
  const figure = page.locator(".organism-plate");
  await expect(figure).toBeVisible();
  // Under each release the rule names, its year: the first release's and the last one's are always there.
  const labels = figure.locator(".rule__head text").filter({ hasText: /^\d+$/ });
  await expect(labels.first()).toBeVisible();
  const shown = (await labels.allTextContents()).map(Number);
  const named = shown.filter((n) => releases.includes(n));
  expect(named).toContain(releases[0]);
  expect(named).toContain(releases[releases.length - 1]);
  expect(shown.filter((n) => !releases.includes(n))).toEqual(named.map((r) => of(r).year));
  // The words of a release: its number and the api's month of it, written whole.
  await figure.locator(".flat__svg [tabindex='0']").focus();
  await page.keyboard.press("End");
  const last = of(releases.at(-1) ?? 0);
  const month = new Date(Date.UTC(last.year, last.month - 1)).toLocaleString("en-GB", {
    month: "long",
    timeZone: "UTC",
  });
  await expect(page.locator(".fig-note__title").first()).toHaveText(
    `Release ${String(last.release)}, ${month} ${String(last.year)}`,
  );
  await expectAccessible(page);
  await shot(page, info, "dates-history");
  await expect(page.getByRole("button", { name: /Download the graph file/ })).toHaveCount(0);
});

test("with the dates unread every page works and writes the release numbers alone", async ({ page }, info) => {
  await withoutPreload(page);
  await page.route("**/api/v1/releases", (route) => route.abort());
  await page.goto(convertUrl(data.long));
  await waitForResult(page);
  await expect(page.locator(".asked")).toContainText(/release \d+/);
  await expect(page.locator(".asked")).not.toContainText("(");
  await expectAccessible(page);
  await page.goto(`/organisms/${data.organism}`);
  await expect(page.locator(".organism-plate .layers__svg")).toBeVisible();
  await expect(page.locator(".rule__head text").filter({ hasText: /^20\d\d$/ })).toHaveCount(0);
  await page.goto(`/convert?organism=${data.organism}`);
  await appDrawn(page);
  await choiceOf(page, "Convert to").click();
  await page.locator(".picker__field").fill("2012");
  await expect(page.getByRole("option")).toHaveCount(0);
  await expectAccessible(page);
  await shot(page, info, "dates-unread");
});
