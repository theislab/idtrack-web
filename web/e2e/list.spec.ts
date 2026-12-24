// The page of a list as a person meets it: what is pasted is read, dated and drawn before anything is converted; the
// answer is the same plate with the names of today; a gene chosen in a tie is in every file; and nothing that passes
// loses the list.
import { readFileSync } from "node:fs";
import { expect, test, type Page, type Response } from "@playwright/test";
import type { BatchResponse } from "../src/api/types";
import { databaseLabel } from "../src/lib/databases";
import {
  answerTo,
  appDrawn,
  choiceOf,
  chooseOrganism,
  clipboardText,
  convertButton,
  data,
  exampleClaims,
  examplesHere,
  expectAccessible,
  expectWholeAndTyped,
  isPhone,
  listField,
  openWay,
  settled,
} from "./helpers";

const field = listField;
const rows = (page: Page) => page.locator(".list-row");
const open = (page: Page) => page.goto(`/batch?organism=${data.organism}`);

async function convert(page: Page, names: readonly string[]): Promise<void> {
  await open(page);
  await field(page).fill(names.join("\n"));
  await convertButton(page).click();
  await expect(page.locator(".list-result")).toBeVisible();
  await expect(page.locator(".list-progress")).toBeHidden({ timeout: 60_000 });
}
const inYourOrder = async (page: Page) => {
  await page.getByRole("button", { name: /^Order of the rows: / }).click();
  await page.getByRole("button", { name: "In your order", exact: true }).click();
};
/** The months over the band of the plate. */
const months = (page: Page) => page.locator(".list-plate .rule__head text").filter({ hasText: /^[A-Z][a-z]+ \d{4}/ });

/** The api's answers of the same list, read as the page reads a short one: each name as it means today. */
async function answers(page: Page, names: readonly string[]) {
  const response = await page.request.post(`/api/v1/organisms/${data.organism}/convert/batch`, {
    data: { identifiers: names, from_release: null },
  });
  return ((await response.json()) as BatchResponse).results;
}

/** A list goes on being converted while a test ends: an answer it still waits for is nobody's. */
test.afterEach(({ page }) => page.unrouteAll({ behavior: "ignoreErrors" }));

test("a list is read, converted, and shown a line a name, with what has no gene in one press", async ({ page }) => {
  await open(page);
  await expect(field(page)).toBeVisible();
  await expectAccessible(page);
  await field(page).fill(data.batch.join("\n"));
  await expect(page.locator(".list-read")).toContainText(String(data.batch.length));
  await expect(page.locator(".list-date__words")).toContainText("each is read as it means today");
  await convertButton(page).click();
  await expect(page.locator(".list-progress")).toBeHidden({ timeout: 60_000 });
  await expect(page).toHaveURL(/[?&]list=/);
  const results = await answers(page, data.batch);
  const one = results.filter((r) => r.status === "converted").length;
  await expect(page.locator("h1")).toContainText(`${String(one)} of ${String(results.length)}`);
  await expect(rows(page)).toHaveCount(data.batch.length);
  // Each kind is one press away: here at least the name that is no gene's.
  await page.locator('[data-view="lost"]').click();
  await expect(rows(page).filter({ hasText: "NOT_A_GENE" })).toHaveCount(1);
  await page.locator('[data-view="all"]').click();
  await inYourOrder(page);
  for (const [i, name] of data.batch.entries()) await expect(rows(page).nth(i)).toContainText(name);
  await expectWholeAndTyped(page);
  await expectAccessible(page);
});

test("a dated list says when it was written before it is converted, and is read there", async ({ page }) => {
  const list = data.dated;
  test.skip(!list, "the graph's data names no list that has a date");
  await open(page);
  await field(page).fill((list ?? []).join("\n"));
  await expect(page.locator(".list-date__words")).toContainText(/fit Ensembl .* best\./);
  await expect(page.locator(".list-head path")).toBeVisible();
  await expect(page.locator(".list-plate .life-fill--lane").first()).toBeVisible();
  const said = await page.locator(".list-date__words").innerText();
  const when = (await months(page).textContent()) ?? "";
  expect(when).toMatch(/\d{4}$/);
  const sent = page.waitForRequest((r) => r.url().endsWith("/convert/batch?format=json"));
  await convertButton(page).click();
  const body = (await sent).postDataJSON() as { from_release: number | string };
  expect(String(body.from_release)).toMatch(/^\d+(-\d+)?$/);
  expect(said).toContain(String(body.from_release).split("-")[0]);
  await expect(page.locator(".list-result")).toBeVisible();
  await expect(months(page)).toHaveText(when);
  await expect(page.locator("h1")).toHaveText(new RegExp(`^A list from .*${when.slice(-4)}`), { timeout: 60_000 });
  // Read otherwise, from the result itself.
  await page.getByRole("button", { name: /^Written at/ }).click();
  const again = page.waitForRequest((r) => r.url().endsWith("/convert/batch?format=json"));
  await page.getByRole("option", { name: /^Not known/ }).click();
  expect(((await again).postDataJSON() as { from_release: null }).from_release).toBeNull();
  await expect(page.locator(".list-result .lede")).toContainText("as it means today");
  await expect(months(page)).toHaveCount(0);
});

test("a list that is read as today says which releases it fits, and is read there with a press", async ({ page }) => {
  const list = data.dated;
  test.skip(!list, "the graph's data names no list that has a date");
  await open(page);
  // Among more names that no release knows, the IDs still give the date, and not where the list is read.
  const names = (list ?? []).map((_, i) => `NOT_A_GENE_${String(i)}`);
  await field(page).fill([...(list ?? []), ...names, "NOT_A_GENE"].join("\n"));
  const said = page.locator(".list-date__words");
  await expect(said).toContainText(/fit Ensembl .*\. Each identifier is read as it means today\./);
  const sent = page.waitForRequest((r) => r.url().endsWith("/convert/batch?format=json"));
  await convertButton(page).click();
  expect(((await sent).postDataJSON() as { from_release: null }).from_release).toBeNull();
  await expect(page.locator(".list-progress")).toBeHidden({ timeout: 60_000 });
  await expect(page.locator("h1")).toContainText(/^Identifiers of \d{4}/);
  const press = page.getByRole("button", { name: /^Read it at \d{4}/ });
  const again = page.waitForRequest((r) => r.url().endsWith("/convert/batch?format=json"));
  await press.click();
  expect(((await again).postDataJSON() as { from_release: string }).from_release).toMatch(/^\d+-\d+$/);
  await expect(page.locator("h1")).toContainText(/^A list from \d{4}/, { timeout: 60_000 });
  await expect(press).toHaveCount(0);
  await expect(months(page)).toHaveCount(1);
});

test("the rows add up to the line over them, and stand by their date or in the list's own order", async ({ page }) => {
  await convert(page, data.dated ?? data.batch);
  const names = () => page.locator(".list-row__open > .mono").allTextContents();
  const byDate = await names();
  await inYourOrder(page);
  const given = [...new Set(data.dated ?? data.batch)];
  await expect.poll(names).toEqual(given);
  expect([...byDate].sort()).toEqual([...given].sort());
  // At the last release the line stands as high as the rows that reach the rule's end.
  const last = parseInt(
    await page
      .locator(".list-head text")
      .filter({ hasText: / at \d+$/ })
      .innerHTML(),
    10,
  );
  const reach = await page.locator(".list-row").evaluateAll(
    (all) =>
      all.filter((row) => {
        const lane = row.querySelector("svg")?.getBoundingClientRect().right ?? 0;
        return [...row.querySelectorAll(".list-plate .life-fill--lane")].some(
          (bar) => Math.abs(bar.getBoundingClientRect().right - lane) < 1.5,
        );
      }).length,
  );
  expect(reach).toBe(last);
});

test("a name that another gene had at other releases stands, and is good to know", async ({ page }) => {
  test.skip(data.organism !== "homo_sapiens", "the human graph's MEG8");
  await convert(page, ["MEG8", "TP53"]);
  // Nothing of it is left to decide, and the title counts it.
  await expect(page.locator("h1")).toHaveText(/each of the 2 names leads to one gene\.$/);
  await expect(page.locator('.list-filters [data-view="decide"]')).toHaveCount(0);
  await page.locator('.list-filters .chip:nth-child(2)[data-view="know"]').click();
  await expect(rows(page)).toHaveCount(1);
  await expect(rows(page).first()).toContainText("also once the symbol of MIR493HG");
  await rows(page).first().locator(".list-row__gene").click();
  await expect(rows(page).first().locator(".list-opened__cautions")).toContainText(
    "MEG8 was the symbol of MIR493HG (ENSG00000258399) at releases 65 to 88 (2011 to 2017)",
  );
  await expect(
    rows(page)
      .first()
      .getByRole("link", { name: /^Read it at release/ }),
  ).toHaveAttribute("href", /\/convert\?.*id=MEG8.*from=\d+/);
  await expectAccessible(page);
  await page.goto(`/batch?organism=${data.organism}&from=88`);
  await field(page).fill("MEG8\nTP53");
  await convertButton(page).click();
  await expect(page.locator(".list-progress")).toBeHidden({ timeout: 60_000 });
  await expect(page.locator(".list-result .lede")).toContainText("read at Ensembl 88");
  await expect(page.locator(".list-result")).not.toContainText("it meant something else");
});

test("a bar is hollow where its name was another gene's, and the plate says that mark only then", async ({ page }) => {
  test.skip(data.organism !== "homo_sapiens", "the human graph's NAA38");
  const hollow = page.locator(".list-result .list-row rect.life-fill--none.life-stroke--asked");
  await convert(page, ["NAA38", "TP53"]);
  await expect(hollow).not.toHaveCount(0);
  const row = rows(page).filter({ hasText: "NAA38" });
  await expect(row).toContainText("another gene’s in");
  await expect(row).toContainText("also once the symbol of LSM8");
  await expect(page.locator(".list-result")).toContainText("Green while its gene has the name, hollow while another’s");
  await expectAccessible(page);
  await page.goto(`/batch?organism=${data.organism}`);
  await convert(page, ["TP53", "EGFR"]);
  await expect(hollow).toHaveCount(0);
  await expect(page.locator(".list-result")).toContainText("Green while a release has the name");
});

test("neither the form nor the answer is wider than the narrowest window, and no words of the rule are cut", async ({
  page,
}, info) => {
  test.skip(!info.project.name.endsWith("-light"), "a theme has no width");
  await page.setViewportSize({ width: 320, height: 700 });
  const outside = () =>
    page.evaluate(() => {
      const { scrollWidth, clientWidth } = document.documentElement;
      const cut = [...document.querySelectorAll(".list-plate svg text")].filter((text) => {
        const { left, right } = text.getBoundingClientRect();
        return left < -1 || right > clientWidth + 1;
      });
      return [
        ...(scrollWidth > clientWidth ? [`the page, by ${String(scrollWidth - clientWidth)} px`] : []),
        ...cut.map((text) => text.textContent),
      ];
    });
  await page.goto(`/batch?organism=${data.organism}`);
  await appDrawn(page);
  // Enough names for the field that finds one.
  await field(page).fill([...data.batch, ...Array.from({ length: 30 }, (_, i) => `NAME${String(i)}`)].join("\n"));
  await expect(page.locator(".list-plate .life-fill--lane").first()).toBeVisible();
  expect(await outside()).toEqual([]);
  await convertButton(page).click();
  await expect(page.getByRole("searchbox", { name: "Find" })).toBeVisible();
  expect(await outside()).toEqual([]);
});

test("every row holds the identifier given and the ID asked for, whole and within the page, in every window", async ({
  page,
}, info) => {
  test.skip(!info.project.name.endsWith("-light"), "a theme has no width");
  // Beside the graph's own names, human ones whose rows have the most to say.
  const more = data.organism === "homo_sapiens" ? ["TAF9", "HTT", "C4B_2", "CTD-2060L22.1", "HLA-DRB4"] : [];
  await convert(page, [...data.batch, ...more]);
  for (const width of [320, 360, 390, 768, 900, 1024, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await settled(page);
    const faults = await rows(page).evaluateAll((all) =>
      all.flatMap((row) => {
        const given = row.querySelector(".list-row__open > .mono");
        const name = given?.textContent ?? "";
        const line = row.querySelector(".list-row__line")?.getBoundingClientRect();
        const out = [...row.querySelectorAll(".list-row__gene, .list-row__why, .list-row__note, .list-row__id")].filter(
          (words) => {
            const range = document.createRange();
            range.selectNodeContents(words);
            const { right, bottom } = range.getBoundingClientRect();
            return !line || right > line.right + 0.5 || bottom > line.bottom + 0.5;
          },
        );
        return [
          ...(given && given.scrollWidth > given.clientWidth + 1 ? [`${name} is cut`] : []),
          ...(row.querySelector(".list-row__gene") && !row.querySelector(".list-row__id")?.textContent
            ? [`${name} has no ID`]
            : []),
          ...out.map((words) => `${name}: “${words.textContent}” runs out of its row`),
        ];
      }),
    );
    expect(faults, `at ${String(width)} px`).toEqual([]);
  }
});

test("a row opens at a press anywhere on it and at Enter, and tells what became of the name", async ({ page }) => {
  await convert(page, data.batch);
  // The first with one gene: a tie and a name without a gene say so in the name's place.
  const row = rows(page)
    .filter({ has: page.locator(".list-row__name") })
    .first();
  await row.locator(".list-row__gene").click();
  await expect(row.locator(".list-opened__became")).not.toHaveText("Reading its history…");
  await expect(row.locator(".life__svg").first()).toBeVisible();
  await expect(row.getByRole("link", { name: /The whole answer/ })).toHaveAttribute("href", /\/convert\?.*id=/);
  await expectAccessible(page);
  await row.locator(".list-row__open").focus();
  await page.keyboard.press("Enter");
  await expect(row.locator(".list-opened")).toHaveCount(0);
});

/** An answer of two genes put in the place of the first name's. */
async function withTie(page: Page): Promise<void> {
  await page.route("**/convert/batch?format=json", async (route) => {
    const response = await answerTo(route);
    const answer = (await response.json()) as BatchResponse;
    for (const result of answer.results) {
      const [first] = result.candidates;
      if (result.query_id !== data.batch[0] || !first) continue;
      const other = { ...first, gene: "ENSG00000999999.1", target: "ENSG00000999999.1", symbol: "OTHER1" };
      result.status = "tie";
      result.candidates = [first, other];
      result.answer_genes = [first.gene, other.gene];
    }
    await route.fulfill({ response, json: answer });
  });
}

test("a gene chosen in a tie stands in the row, in every copy and in every file, and can be undone", async ({
  page,
}, info) => {
  test.skip(isPhone(info), "the same menus as a sheet");
  await withTie(page);
  await convert(page, data.batch);
  const name = data.batch[0] ?? "";
  const row = rows(page).filter({ has: page.locator(".list-row__open", { hasText: new RegExp(`^${name}$`) }) });
  await expect(row.locator(".list-row__why")).toHaveText(/^tie: .* or OTHER1$/);
  await row.locator(".list-row__open").click();
  await row.getByRole("button", { name: "Use this one, OTHER1" }).click();
  await expect(row.locator(".list-row__note")).toHaveText("your choice, of 2");
  await expect(row.locator(".list-row__name")).toContainText("OTHER1");
  const save = async (kind: string) => {
    await page.getByRole("button", { name: "Download", exact: true }).click();
    const [file] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: kind }).click()]);
    expect(file.suggestedFilename()).toMatch(/^idtrack_list_ensembl\d+(_answers)?\./);
    return readFileSync(await file.path());
  };
  expect((await save("Your list, CSV")).toString()).toMatch(new RegExp(`\\n${name},OTHER1,ENSG00000999999\\.1,"your`));
  expect((await save("Every answer, TSV")).toString()).toMatch(new RegExp(`\\n${name}\\t.*OTHER1`));
  expect((await save("Every answer, JSON")).toString()).toContain("OTHER1");
  expect((await save("Your list, Excel")).subarray(0, 2).toString()).toBe("PK");
  // The choice is kept with the list, and the row stands open as it stood.
  await page.reload();
  await expect(page.locator(".list-progress")).toBeHidden();
  await expect(row.locator(".list-row__name")).toContainText("OTHER1");
  await row.getByRole("button", { name: /^Undo/ }).click();
  await expect(row.locator(".list-row__why")).toHaveText(/^tie: .* or OTHER1$/);
});

test("a converted list is given the IDs of its genes in another database, without converting it again", async ({
  page,
}, info) => {
  await convert(page, data.batch);
  const lists: string[] = [];
  page.on("request", (request) => {
    if (request.url().includes("/convert/batch")) lists.push(request.url());
  });
  await page.getByRole("button", { name: /^Add a column of IDs/ }).click();
  await page.getByRole("option", { name: /^EntrezGene/ }).click();
  const shown = page.getByRole("group", { name: "IDs in the table" });
  const column = shown.getByRole("button", { name: /^EntrezGene / });
  await expect(column).toHaveAttribute("aria-pressed", "true");
  await expect(column).toContainText(/\d of [\d\s]+ genes?|every gene/);
  await expectAccessible(page);
  const ids = page.locator(".list-row__id");
  await expect(ids.filter({ hasText: /^\d+$/ }).first()).toBeVisible();
  // It is in the file, and stays with the list; the gene IDs stand in the table again at a press.
  if (!isPhone(info)) {
    await page.getByRole("button", { name: "Download", exact: true }).click();
    const [file] = await Promise.all([
      page.waitForEvent("download"),
      page
        .getByRole("button", { name: /for programs/ })
        .first()
        .click(),
    ]);
    expect(readFileSync(await file.path(), "utf8")).toContain("idtrack_EntrezGene");
  }
  await page.reload();
  await expect(column).toHaveAttribute("aria-pressed", "true");
  await shown.getByRole("button", { name: "Ensembl gene ID" }).click();
  await expect(ids.filter({ hasText: /^ENS/ }).first()).toBeVisible();
  await shown.getByRole("button", { name: "Remove the column EntrezGene" }).click();
  await expect(shown).toBeHidden();
  expect(lists).toEqual([]);
});

test("answers of which a fault kept back how sure they are stand apart, and are asked again alone", async ({
  page,
}) => {
  const names = [...data.batch];
  const [first = "", second = ""] = (await answers(page, names)).flatMap((r) =>
    r.status === "converted" && r.certainty?.code === "settled" ? [r.query_id] : [],
  );
  const lacking = [first, second];
  const asked: string[][] = [];
  await page.route("**/convert/batch?format=json", async (route) => {
    const { identifiers, evidence } = route.request().postDataJSON() as { identifiers: string[]; evidence: boolean };
    const response = await route.fetch();
    // The first answer and the first press come without it; what is asked for an opened row is another request.
    if (evidence || asked.push(identifiers) > 2) return route.fulfill({ response });
    const body = (await response.json()) as BatchResponse;
    const results = body.results.map((r) =>
      lacking.includes(r.query_id) ? { ...r, certainty: null, not_added: ["certainty"] } : r,
    );
    return route.fulfill({ response, json: { ...body, results } });
  });
  await convert(page, names);
  await expect(page.locator(".lede")).toContainText("For two answers, how sure they are could not be told.");
  const part = page.locator('.list-filters [data-view="untold"]');
  await expect(part).toHaveText("2 of unknown certainty");
  await part.click();
  await expect(rows(page)).toHaveCount(2);
  for (const row of await rows(page).all()) {
    await expect(row.locator(".list-row__id")).toHaveText(/^ENS/);
    await expect(row.locator(".list-row__note")).toHaveText("how sure is not known");
  }
  await expectWholeAndTyped(page);
  await expectAccessible(page);
  const offer = page.locator(".list-dates").filter({ hasText: "how sure 2 answers are" });
  const again = page.getByRole("button", { name: "Ask again", exact: true });
  await offer.getByRole("button", { name: "Ask again", exact: true }).click();
  await expect(page.locator(".list-dates")).toContainText("could not tell it this time either");
  await again.click();
  await expect(again).toHaveCount(0);
  await expect(page.locator(".lede")).not.toContainText("could not be told");
  expect(asked.slice(1).map((ids) => [...ids].sort())).toEqual([lacking.toSorted(), lacking.toSorted()]);
  // Told, they are among the others again.
  await expect(rows(page)).toHaveCount(names.length);
  await expect(page.locator(".list-row__note").filter({ hasText: "how sure is not known" })).toHaveCount(0);
});

test("the names that share a gene are counted, and stand together in one press", async ({ page }) => {
  const name = data.symbol.identifier;
  const [answer] = await answers(page, [name]);
  const id = answer?.answer_genes[0]?.split(".")[0] ?? "";
  // Another name of the batch stands between the two, and a repeat shares nothing with itself.
  const between = data.batch.find((other) => other !== name) ?? "";
  await convert(page, [name, between, between, id]);
  const shared = page.locator('.list-filters [data-view="shared"]');
  await expect(shared).toHaveText("2 share a gene");
  await shared.click();
  // By their date the one that came last stands first, and which one that is differs by organism.
  await inYourOrder(page);
  await expect(page.locator(".list-row__open")).toHaveText([name, id]);
  await expectAccessible(page);
});

test("the dates that can have been one gene each are taken in one press, and given back in one", async ({ page }) => {
  const dates = Array.from({ length: 12 }, (_, i) => `${String(i + 1)}-Sep`);
  const one = (await answers(page, dates)).filter(
    ({ other_readings: read }) =>
      read.length === 1 && read[0]?.reason === "spreadsheet_date" && read[0].genes.length === 1,
  );
  test.skip(!one.length, "the graph has no symbol that a spreadsheet makes a date of");
  const [day = ""] = one.map((r) => r.query_id.split("-")[0] ?? "");
  // As a program writes the same date.
  const iso = `2016-09-${day.padStart(2, "0")}`;
  await convert(page, [data.symbol.identifier, iso]);
  await page.locator('.list-filters [data-view="decide"]').click();
  const said = page.locator(".list-dates");
  await expect(said).toContainText("1 date can have been one gene alone.");
  const row = rows(page).filter({ has: page.locator(".list-row__open", { hasText: iso }) });
  await said.getByRole("button", { name: "Use it" }).click();
  await expect(row.locator(".list-row__note")).toHaveText("your choice");
  await expect(page.locator('.list-filters [data-view="chosen"]')).toHaveText("1 chosen by you");
  await expectAccessible(page);
  await said.getByRole("button", { name: "Undo" }).click();
  await expect(row.locator(".list-row__why")).toHaveText(/^a date: /);
  await expect(page.locator('.list-filters [data-view="chosen"]')).toHaveCount(0);
});

test("a visitor who goes on while a list's date is sought is not brought back by it", async ({ page }) => {
  let found: () => void = () => undefined;
  const sought = new Promise<void>((resolve) => (found = resolve));
  let code: () => void = () => undefined;
  const loaded = new Promise<void>((resolve) => (code = resolve));
  await page.route("**/dating*", async (route) => {
    await sought;
    await route.continue();
  });
  await open(page);
  await field(page).fill(data.batch.join("\n"));
  await convertButton(page).click();
  await expect(page.getByText("Finding its date…")).toBeVisible();
  // The next page's code is still on its way when the date comes.
  await page.route("**/assets/JoinPage*", async (route) => {
    await loaded;
    await route.continue();
  });
  await openWay(page, "Several lists");
  found();
  await page.waitForTimeout(150);
  code();
  await expect(page).toHaveURL(/\/join/);
  await page.waitForTimeout(500);
  await expect(page).toHaveURL(/\/join/);
  await expect(page.getByRole("heading", { level: 1, name: "Several lists" })).toBeVisible();
});

test("a busy and a lost server are waited for, and the list goes on by itself", async ({ page }) => {
  let nth = 0;
  await page.route("**/convert/batch?format=json", async (route) => {
    nth++;
    // Later than the test presses: the list also asks by itself.
    if (nth === 1)
      await route.fulfill({
        status: 503,
        headers: { "Retry-After": "30" },
        json: { error: { code: "server_busy", message: "The server is busy.", details: {}, request_id: "x" } },
      });
    else if (nth === 2) await route.abort("connectionrefused");
    else await route.continue();
  });
  // A lost server answers nothing: one whose status answers is asked again without a press.
  await page.route("**/api/v1/status*", (route) => (nth === 2 ? route.abort("connectionrefused") : route.continue()));
  await open(page);
  await field(page).fill(data.batch.join("\n"));
  await convertButton(page).click();
  await expect(page.locator(".list-progress__words")).toContainText("The server");
  for (let i = 0; i < 2; i++) {
    const ask = page.getByRole("button", { name: "Ask now" });
    await expect(ask).toBeVisible({ timeout: 15_000 });
    await ask.click();
    if (i === 0) await expect(page.locator(".list-progress__words")).toContainText("does not answer");
  }
  await expect(page.locator(".list-progress")).toBeHidden({ timeout: 30_000 });
  await expect(rows(page)).toHaveCount(data.batch.length);
});

test("a list goes on as soon as a server that went away answers again, without waiting its time out", async ({
  page,
}) => {
  let away = false;
  let asked = 0;
  await page.route("**/api/v1/status*", (route) => (away ? route.abort("connectionrefused") : route.continue()));
  await page.route("**/convert/batch?format=json", (route) => {
    asked++;
    return away ? route.abort("connectionrefused") : route.continue();
  });
  await open(page);
  await field(page).fill(data.batch.join("\n"));
  away = true;
  await convertButton(page).click();
  // Lost three times in a row, the list is next asked again 20 s later.
  for (let i = 1; i < 3; i++) {
    await expect.poll(() => asked, { timeout: 4000 }).toBe(i);
    await page.getByRole("button", { name: "Ask now" }).click();
  }
  await expect.poll(() => asked, { timeout: 4000 }).toBe(3);
  await expect(page.locator(".list-progress__words")).toContainText("does not answer");
  await expect(page.locator(".list-progress__words")).toContainText(/in (1[6-9]|20) s/);
  away = false;
  // The masthead's monitor, which asks for the server's load every 15 s at most, hears it first.
  await expect(page.locator(".list-progress")).toBeHidden({ timeout: 16_500 });
  await expect(rows(page)).toHaveCount(data.batch.length);
});

test("a list is kept in the browser: Back, a reload, Earlier lists, and Forget", async ({ page }) => {
  await convert(page, data.batch);
  const title = await page.locator("h1").innerText();
  await page.reload();
  await expect(page.locator("h1")).toHaveText(title);
  const address = page.url();
  await page.goBack();
  await expect(field(page)).toHaveValue(data.batch.join("\n"));
  const kept = page.locator(".list-kept");
  await expect(kept.getByRole("listitem")).toHaveCount(1);
  await expectAccessible(page);
  await kept.getByRole("link").click();
  await expect(page.locator("h1")).toHaveText(title);
  await page.goBack();
  await kept.getByRole("button", { name: /^Forget/ }).click();
  await expect(kept).toHaveCount(0);
  await page.goto(address);
  await expect(page.getByText("This browser does not have that list")).toContainText("Link to this list");
});

/** What a browser does that keeps nothing: it refuses the database, or has no room left for anything more in it. */
const REFUSED = () => {
  IDBFactory.prototype.open = () => {
    throw new DOMException("The storage is refused.", "SecurityError");
  };
};
const FULL = () => {
  IDBObjectStore.prototype.put = function (this: IDBObjectStore) {
    this.transaction.abort();
    throw new DOMException("There is no room left.", "QuotaExceededError");
  };
};
const unkept = (page: Page) => page.getByText("This browser does not keep this list. Download it before you leave.");

for (const [why, breaks] of [
  ["refuses its storage", REFUSED],
  ["has no room left", FULL],
] as const)
  test(`a list that the browser does not keep is said to be one, where the browser ${why}`, async ({ page }) => {
    await page.addInitScript(breaks);
    await convert(page, data.batch);
    await expect(unkept(page)).toBeVisible();
    await expect(page.getByRole("button", { name: "Download", exact: true })).toBeVisible();
    await expectAccessible(page);
    await page.reload();
    await expect(page.getByText("This browser does not have that list")).toContainText("could not be kept");
  });

test("a gene chosen where no room is left is said not to be kept, and a list that is kept says nothing", async ({
  page,
}) => {
  await withTie(page);
  await convert(page, data.batch);
  const row = rows(page).filter({ has: page.locator(".list-row__why", { hasText: / or OTHER1$/ }) });
  await expect(row).toHaveCount(1);
  await expect(unkept(page)).toHaveCount(0);
  await page.evaluate(FULL);
  await row.locator(".list-row__open").click();
  await page.getByRole("button", { name: "Use this one, OTHER1" }).click();
  await expect(unkept(page)).toBeVisible();
});

/** How many answers this browser holds of its lists. */
const answersKept = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<number>((resolve, reject) => {
        const opening = window.indexedDB.open("idtrack-lists");
        opening.onerror = () => {
          reject(new Error("not opened"));
        };
        opening.onsuccess = () => {
          const parts = opening.result.transaction("answers").objectStore("answers").getAll() as IDBRequest<
            unknown[][]
          >;
          parts.onsuccess = () => {
            opening.result.close();
            resolve(parts.result.flat().length);
          };
        };
      }),
  );

test("a list that is loaded again on its way asks for none of its answers again", async ({ page }) => {
  const names = Array.from({ length: 1500 }, (_, i) => `NONAME${String(i)}`);
  const asked: string[][] = [];
  let held = true;
  await page.route("**/convert/batch?format=json", async (route) => {
    asked.push((route.request().postDataJSON() as { identifiers: string[] }).identifiers);
    // The third part does not come before the page is loaded again.
    if (asked.length !== 3 || !held) await route.continue();
  });
  await open(page);
  await field(page).fill(names.join("\n"));
  await convertButton(page).click();
  await expect.poll(() => asked.length, { timeout: 30_000 }).toBe(3);
  // Written down as they came, and not first as the page goes, which a browser may not wait for.
  await expect.poll(() => answersKept(page), { timeout: 5000 }).toBe(asked.slice(0, 2).flat().length);
  held = false;
  await page.reload();
  await expect(page.locator(".list-progress")).toBeHidden({ timeout: 60_000 });
  const before = new Set(asked.slice(0, 2).flat());
  expect(before.size).toBeGreaterThan(200);
  expect(
    asked
      .slice(3)
      .flat()
      .filter((name) => before.has(name)),
  ).toEqual([]);
});

test("Edit opens the list in its place; Cancel and Escape leave it as it was", async ({ page }) => {
  await convert(page, data.batch);
  const title = await page.locator("h1").innerText();
  for (const leave of ["Cancel", "Escape"]) {
    await page.getByRole("button", { name: "Edit", exact: true }).click();
    await expect(field(page)).toHaveValue(data.batch.join("\n"));
    if (leave === "Cancel") await page.getByRole("button", { name: "Cancel" }).click();
    else await page.keyboard.press("Escape");
    await expect(page.locator("h1")).toHaveText(title);
  }
  await page.getByRole("button", { name: "Edit", exact: true }).click();
  await field(page).fill(data.batch.slice(0, 2).join("\n"));
  await convertButton(page).click();
  await expect(page.locator('[data-view="all"]')).toContainText("2");
});

test("a printed list goes on over the sheets between two rows", async ({ page }) => {
  await convert(page, data.batch);
  await page.emulateMedia({ media: "print" });
  const breaks = (selector: string) =>
    page
      .locator(selector)
      .first()
      .evaluate((element) => getComputedStyle(element).breakInside);
  expect(await breaks("figure:has(.list-table)")).toBe("auto");
  expect(await breaks(".list-row")).toBe("avoid");
});

test("a link holds the list itself, and opens it converted", async ({ page, context }) => {
  await convert(page, data.batch);
  const title = await page.locator("h1").innerText();
  await page.getByRole("button", { name: "Copy", exact: true }).click();
  await page.getByRole("button", { name: /^Link to this list/ }).click();
  await expect(page.getByRole("button", { name: "Copied" })).toBeVisible();
  const address = await clipboardText(page);
  expect(address).toContain("#list=");
  const other = await context.newPage();
  const asked: string[] = [];
  other.on("request", (request) => asked.push(request.url()));
  await other.goto(address);
  await expect(other.locator("h1")).toHaveText(title, { timeout: 30_000 });
  // What stands after # goes to no server as an address.
  expect(asked.filter((url) => url.includes("list="))).toEqual([]);
  await other.goto(address.slice(0, -40));
  await other.reload();
  await expect(other.getByText("That address is incomplete")).toBeVisible();
});

test("whoever opens the link of a list sees what its sender saw: its date, how it was read and what to press", async ({
  page,
  context,
}) => {
  const list = data.dated;
  test.skip(!list, "the graph's data names no list that has a date");
  // Its IDs give a date at which it is not read, because too many of its names are in no release.
  const names = [...(list ?? []), ...(list ?? []).map((_, i) => `NOT_A_GENE_${String(i)}`), "NOT_A_GENE"];
  await convert(page, names);
  const said = async (at: Page) => ({
    title: await at.locator("h1").innerText(),
    lede: await at.locator(".list-result header .lede").innerText(),
    read: await at.getByRole("button", { name: /^Read it at \d{4}/ }).innerText(),
    corner: await at.locator(".list-read-at").innerText(),
    rows: await rows(at).allInnerTexts(),
  });
  const sent = await said(page);
  await page.getByRole("button", { name: "Copy", exact: true }).click();
  await page.getByRole("button", { name: /^Link to this list/ }).click();
  await expect(page.getByRole("button", { name: "Copied" })).toBeVisible();
  const address = await clipboardText(page);
  const other = await context.newPage();
  // Put over the open page of lists, where only what follows # is new.
  await open(other);
  await expect(field(other)).toBeVisible();
  await other.goto(address);
  await expect(other.locator(".list-result")).toBeVisible({ timeout: 30_000 });
  await expect(other.locator(".list-progress")).toBeHidden({ timeout: 60_000 });
  await expect(other).toHaveURL(/[?&]list=/);
  expect(await said(other)).toEqual(sent);
  // And over a result: the new list takes its place.
  await convert(other, data.batch);
  await other.evaluate((fragment) => {
    window.location.hash = fragment;
  }, new URL(address).hash);
  await expect(other.locator("h1")).toHaveText(sent.title, { timeout: 30_000 });
});

test("a list is signed under its plate, with the sentence for a methods section", async ({ page }) => {
  await convert(page, data.batch);
  const signature = page.locator(".list-result .signature");
  await expect(signature).toContainText("IDTrack");
  await signature.getByRole("button", { name: "Cite" }).click();
  await expect(signature.getByRole("region", { name: "How to cite this" })).toContainText(/converted/);
  await expectAccessible(page);
});

test("columns are found, said and changed; a text that does not say which column is asked about", async ({ page }) => {
  await open(page);
  const [a = "", b = "", c = ""] = data.batch;
  await field(page).fill(`logFC\tgene\n1.5\t${a}\n0.2\t${b}\n-3\t${c}`);
  await expect(page.locator(".list-read")).toContainText("column 2, gene");
  await page.getByLabel("Column").selectOption("lines");
  await expect(page.locator(".list-read")).toContainText("4");
  await field(page).fill("");
  await convertButton(page).click();
  await expect(page.getByRole("alert")).toHaveText("Paste a list first, or open a file.");
  await expect(field(page)).toBeFocused();
});

test("the columns to choose among stand whole in the window, the table's own key first, however long their cells are", async ({
  page,
}, info) => {
  test.skip(!info.project.name.endsWith("-light"), "a theme has no width");
  // The groups of a proteomics table: each row has a group of its own, and names many proteins beside it.
  const many = (n: number) => Array.from({ length: 12 }, (_, i) => `Q${String(n)}AB${String(i % 10)}${String(i % 7)}`);
  const row = (n: number) => [many(n).slice(0, 2).join(";"), many(1).join(";"), "A1_HUMAN", data.batch[n] ?? ""];
  const table = [["Protein.Group", "Protein.Ids", "Protein.Names", "Genes"], ...[1, 2, 3, 4].map(row)];
  for (const [width, height] of [
    [1440, 900],
    [900, 1000],
    [390, 844],
  ] as const) {
    await page.setViewportSize({ width, height });
    await page.goto(`/batch?organism=${data.organism}`);
    await appDrawn(page);
    await listField(page).fill(table.map((cells) => cells.join("\t")).join("\n"));
    const columns = page.locator(".list-read__columns button");
    await expect(columns).toHaveText([/^Protein\.Group/, /^Protein\.Ids/, /^Genes/]);
    for (const column of await columns.all()) {
      const box = await column.boundingBox();
      expect((box?.x ?? 0) + (box?.width ?? 0), `${String(width)} px`).toBeLessThanOrEqual(width);
      const [title, sample] = [
        await column.locator(".list-read__title").boundingBox(),
        await column.locator(".list-read__sample").boundingBox(),
      ];
      expect((title?.y ?? 0) + (title?.height ?? 0), "the title over its values").toBeLessThan((sample?.y ?? 0) + 0.5);
    }
  }
  await page.getByRole("button", { name: "Protein.Group" }).click();
  await expect(page.locator(".list-read")).toContainText("4 rows, 4 of them with several");
});

test("before a list is given: what it looks like, and the examples, each of which fills the list and its setting", async ({
  page,
}) => {
  const { lists, placeholders } = await examplesHere(page);
  await open(page);
  const [first] = lists;
  if (first) {
    // An example in pencil, from its recorded answer: some of its names, with what became of them.
    await expect(page.locator(".list-plate[data-pencil]")).toBeVisible();
    const drawn = ((await field(page).getAttribute("placeholder")) ?? "").split("\n");
    expect(drawn.length).toBeGreaterThan(3);
    for (const name of drawn) expect(first.identifiers).toContain(name);
    await expect(page.locator(".list-rows__now, .list-rows__under")).toHaveCount(drawn.length);
    await expectAccessible(page);
    await page.getByRole("button", { name: "Use this list" }).click();
    await expect(field(page)).toHaveValue(first.identifiers.join("\n"));
    await expect(page.locator(".list-plate[data-pencil]")).toHaveCount(0);
    // The button pressed is gone with the example: the focus is on Convert, which says how many names it takes.
    await expect(convertButton(page)).toBeFocused();
    await expect(convertButton(page)).toContainText(/\d/);
  } else await expect(field(page)).toHaveAttribute("placeholder", placeholders.list.join("\n"));
  // The others stand under the form while its field is empty; an organism without an example has none.
  const group = page.getByRole("group", { name: "Examples", exact: true });
  await expect(group).toHaveCount(0);
  for (const list of lists.slice(1)) {
    await field(page).fill("");
    await expect(group.getByRole("button")).toHaveCount(lists.length - 1);
    const button = group.getByRole("button", { name: list.label, exact: true });
    await expect(button).toHaveAccessibleDescription(list.text);
    await button.click();
    await expect(field(page)).toHaveValue(list.identifiers.join("\n"));
    await expect(choiceOf(page, "Written at")).toContainText(
      list.from_release === null
        ? "not known"
        : list.from_release === "infer"
          ? "found from the list"
          : `release ${String(list.from_release)}`,
    );
    await expect(choiceOf(page, "What you get back")).toContainText(
      list.to_database === null ? "Ensembl gene ID" : databaseLabel(list.to_database),
    );
  }
});

test("each example gives what it says with the request its button makes", async ({ page }) => {
  const { lists } = await examplesHere(page);
  test.skip(lists.length === 0, "the organism has no example of a list");
  for (const [place, { key, label, from_release }] of lists.entries()) {
    const { dated, statuses } = exampleClaims().lists[key]?.answer ?? { dated: null, statuses: {} };
    const asked: Promise<BatchResponse>[] = [];
    const readAt: unknown[] = [];
    const note = (response: Response) => {
      if (!response.url().includes("/convert/batch")) return;
      readAt.push((response.request().postDataJSON() as { from_release?: unknown }).from_release ?? null);
      asked.push(response.json() as Promise<BatchResponse>);
    };
    // The list of the one before stands in its field again.
    await open(page);
    await appDrawn(page);
    await field(page).fill("");
    await page.getByRole("button", { name: place ? label : "Use this list", exact: true }).click();
    page.on("response", note);
    await convertButton(page).click();
    await expect(page.locator(".list-result")).toBeVisible();
    await expect(page.locator(".list-progress")).toBeHidden({ timeout: 60_000 });
    page.off("response", note);
    const results = (await Promise.all(asked)).flatMap((answer) => answer.results);
    const found: Record<string, number> = {};
    for (const { status } of results) found[status] = (found[status] ?? 0) + 1;
    expect(found, label).toEqual(statuses);
    expect(new Set(readAt.map(String)), label).toEqual(
      new Set([from_release === "infer" ? (dated ?? []).join("-") : String(from_release)]),
    );
  }
});

test("the button stands in the window before a list is given and after, however tall the plate", async ({ page }) => {
  for (const [width, height] of [
    [1366, 768],
    [1440, 900],
    [820, 1180],
    [390, 844],
  ] as const) {
    await page.setViewportSize({ width, height });
    await open(page);
    await expect(convertButton(page), `empty at ${String(width)}`).toBeInViewport({ ratio: 1 });
    await field(page).fill(Array.from({ length: 60 }, (_, i) => `NAME${String(i)}`).join("\n"));
    await expect(convertButton(page), `sixty names at ${String(width)}`).toBeInViewport({ ratio: 1 });
  }
});

test("a thousand names pasted at once never hold the page; the rows in view are drawn, and every row is reached", async ({
  page,
}) => {
  const names = Array.from({ length: 1000 }, (_, i) => `NAME${String(i)}`);
  const real = await answers(page, data.batch);
  await page.route("**/convert/batch?format=json", async (route) => {
    const { identifiers } = route.request().postDataJSON() as { identifiers: string[] };
    const response = await page.request.post(`/api/v1/organisms/${data.organism}/convert/batch?format=json`, {
      data: { identifiers: data.batch, from_release: null },
    });
    const answer = (await response.json()) as BatchResponse;
    answer.results = identifiers.flatMap((id, i) => {
      const like = real[i % real.length];
      return like ? [{ ...like, query_id: id }] : [];
    });
    await route.fulfill({ json: answer });
  });
  await open(page);
  await expect(field(page)).toBeVisible();
  const longest = await page.evaluate(async (text) => {
    const area = document.querySelector("textarea");
    if (!area) throw new Error("no field");
    let longest = 0;
    let before = performance.now();
    let on = true;
    const frame = () => {
      const now = performance.now();
      longest = Math.max(longest, now - before);
      before = now;
      if (on) requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")?.set?.call(area, text);
    area.dispatchEvent(new Event("input", { bubbles: true }));
    await new Promise((done) => setTimeout(done, 1000));
    on = false;
    return longest;
  }, names.join("\n"));
  expect(longest, "the longest frame, ms").toBeLessThan(400);
  await expect(page.locator(".list-read")).toContainText("1");
  await convertButton(page).click();
  await expect(page.locator(".list-progress")).toBeHidden({ timeout: 60_000 });
  expect(await rows(page).count()).toBeLessThan(200);
  await inYourOrder(page);
  await expect(rows(page).first()).toContainText("NAME0");
  // Its place among all is told, though a few are drawn; and the row with the focus stays, however far it is scrolled.
  const first = rows(page).first().locator(".list-row__open");
  await first.focus();
  await page.evaluate(() => {
    window.scrollTo({ top: document.body.scrollHeight });
  });
  const last = rows(page).filter({ hasText: "NAME999" });
  await expect(last).toHaveCount(1);
  await expect(last.locator(".list-row__line")).toHaveAttribute("aria-rowindex", "1001");
  await expect(rows(page).filter({ hasText: "NAME500" })).toHaveCount(0);
  await expect(first).toBeFocused();
});

test("the end of a list is told to a reader who listens, and nothing under its head moves before or then", async ({
  page,
}) => {
  await page.addInitScript(() => {
    const seen: number[] = [];
    const rows: number[] = [];
    Object.assign(window, { seen, rows });
    const look = () => {
      const [plate, row] = [".list-plate", ".list-row"].map((one) => document.querySelector(`.list-result ${one}`));
      if (plate) seen.push(Math.round(plate.getBoundingClientRect().top + window.scrollY));
      // Of a list on its way every name has its row.
      if (row) rows.push(Math.round(row.getBoundingClientRect().top + window.scrollY));
      requestAnimationFrame(look);
    };
    look();
  });
  const names = [...data.batch, ...Array.from({ length: 300 }, (_, i) => `NAME${String(i)}`)];
  await convert(page, names);
  const title = await page.locator("h1").innerText();
  await expect(page.locator('[role="status"]').filter({ hasText: title })).toHaveCount(1);
  // Also as the count becomes the sentences, and what can be done with a whole list joins its row.
  await page.waitForTimeout(500);
  const places = await page.evaluate(() => {
    const { seen, rows } = window as unknown as Record<"seen" | "rows", number[]>;
    return [seen, rows].map((of) => [...new Set(of)]);
  });
  expect(places.map((of) => of.length)).toEqual([1, 1]);
});

test("the plate of a list is signed: a Key to its marks, its picture to save, and what is drawn", async ({ page }) => {
  await convert(page, data.batch);
  const sign = page.locator(".plate__sign");
  const hollow = await page.locator(".list-row rect.life-fill--none.life-stroke--asked").count();
  await expect(sign).toContainText(
    hollow ? /Green while its gene has the \w+, hollow/ : "Green while a release has the",
  );
  await sign.getByRole("button", { name: "Key" }).click();
  await expect(page.locator(".plate__legend")).toContainText(
    hollow ? /at which its gene has the .+ at which the \w+ is another gene’s/ : "the releases that have the",
  );
  await sign.getByRole("button", { name: /^Picture/ }).click();
  const [saved] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Save as SVG" }).click(),
  ]);
  expect(saved.suggestedFilename()).toMatch(/^idtrack_.+_ensembl\d+\.svg$/);
});

test("the rows stand on the rule over them at every width on both sides of the one that gives the plate its gutter", async ({
  page,
}) => {
  await convert(page, data.batch);
  let stood: [number, number] | null = null;
  for (const width of [1280, 801, 776, 768, 767, 760, 752, 721, 390]) {
    await page.setViewportSize({ width, height: 900 });
    await settled(page);
    // Where the lanes together begin and end on the rule, in parts of its length.
    const [begins = NaN, ends = NaN, length = NaN] = await page.evaluate(() => {
      const boxes = (at: string) => [...document.querySelectorAll(at)].map((mark) => mark.getBoundingClientRect());
      const [rule] = boxes(".list-plate .rule__svg line").sort((a, b) => b.width - a.width);
      const lanes = boxes(".list-row__lane svg *").filter((box) => box.width > 0);
      if (!rule || !lanes.length) return [];
      const part = (x: number) => (x - rule.left) / rule.width;
      return [part(Math.min(...lanes.map((b) => b.left))), part(Math.max(...lanes.map((b) => b.right))), rule.width];
    });
    stood ??= [begins, ends];
    for (const off of [begins - stood[0], ends - stood[1]])
      expect(Math.abs(off) * length, `at ${String(width)} px`).toBeLessThan(2);
    // The identifier stands beside its lane where there is a gutter, and over it where there is none.
    const [given, lane] = [page.locator(".list-row__open").first(), page.locator(".list-row__lane").first()];
    const [a, b] = [await given.boundingBox(), await lane.boundingBox()];
    if (width < 768)
      expect((a?.y ?? 0) + (a?.height ?? 0), `at ${String(width)} px`).toBeLessThanOrEqual((b?.y ?? 0) + 1);
    else expect((a?.x ?? 0) + (a?.width ?? 0), `at ${String(width)} px`).toBeLessThanOrEqual((b?.x ?? 0) + 1);
  }
});

test("a filter or a text puts its rows right under the rule of a long list, in place of its outline", async ({
  page,
}) => {
  await convert(page, [...data.batch, ...Array.from({ length: 80 }, (_, i) => `NAME${String(i)}`)]);
  const outline = page.locator(".list-silhouette");
  /** From the foot of the rule to the first row, px. */
  const between = async () => {
    const [rule, row] = await Promise.all([
      page.locator(".list-plate .rule__head").boundingBox(),
      rows(page).first().boundingBox(),
    ]);
    return Math.round((row?.y ?? Infinity) - (rule ? rule.y + rule.height : 0));
  };
  await expect(outline).toBeVisible();
  await page.locator('[data-view="lost"]').click();
  await expect(outline).toHaveCount(0);
  expect(await between()).toBeLessThan(12);
  await page.locator('[data-view="all"]').click();
  await expect(outline).toBeVisible();
  await page.getByRole("searchbox", { name: "Find" }).fill("NAME7");
  await expect(outline).toHaveCount(0);
  await expect(rows(page)).toHaveCount(11);
  expect(await between()).toBeLessThan(12);
});

test("a list kept with answers of another form is converted anew when it is opened", async ({ page }) => {
  await open(page);
  await convert(page, data.batch);
  const title = await page.locator("h1").innerText();
  // The page writes the list down once more when it is done, after its title stands.
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          new Promise<boolean>((resolve) => {
            const opening = window.indexedDB.open("idtrack-lists");
            opening.onsuccess = () => {
              const heads = opening.result.transaction("heads").objectStore("heads").getAll() as IDBRequest<
                { done: boolean }[]
              >;
              heads.onsuccess = () => {
                opening.result.close();
                resolve(heads.result.length > 0 && heads.result.every(({ done }) => done));
              };
            };
          }),
      ),
    )
    .toBe(true);
  // What another version of the page wrote: a form of its own, and answers that this one cannot read.
  await page.evaluate(
    (id) =>
      new Promise<void>((resolve, reject) => {
        const opening = window.indexedDB.open("idtrack-lists");
        opening.onsuccess = () => {
          const transaction = opening.result.transaction(["heads", "answers"], "readwrite");
          const heads = transaction.objectStore("heads");
          const head = heads.get(id) as IDBRequest<Record<string, unknown>>;
          head.onsuccess = () => {
            heads.put({ ...head.result, form: 0 });
          };
          transaction.objectStore("answers").put([{ id: "older" }], [id, 0]);
          transaction.oncomplete = () => {
            opening.result.close();
            resolve();
          };
          transaction.onabort = () => {
            reject(new Error("not written"));
          };
        };
      }),
    new URL(page.url()).searchParams.get("list") ?? "",
  );
  await page.reload();
  await expect(page.locator(".list-progress")).toBeHidden({ timeout: 60_000 });
  await expect(page.locator("h1")).toHaveText(title);
  await expect(rows(page)).toHaveCount(data.batch.length);
});

test("a change of organism leaves the result, keeps the list for the new data, and the result is there on return", async ({
  page,
}) => {
  await page.goto(`/batch?organism=${data.organism}`);
  const held = (await (await page.request.get("/api/v1/organisms")).json()) as { organisms: { organism: string }[] };
  const other = held.organisms.map((o) => o.organism).find((o) => o !== data.organism);
  test.skip(!other, "a server of two organisms");
  await convert(page, data.batch);
  const title = await page.locator("h1").innerText();
  const address = page.url();
  await chooseOrganism(page, other ?? "");
  await expect(page).toHaveURL(new RegExp(`organism=${other ?? ""}`));
  await expect(field(page)).toHaveValue(data.batch.join("\n"));
  await expect(page.getByText("This browser does not have that list")).toHaveCount(0);
  await page.goto(address);
  await expect(page.locator("h1")).toHaveText(title);
});

test("a list of another organism's IDs is said to be one as it is pasted, with the way to that organism's data", async ({
  page,
}) => {
  const { organisms } = (await (await page.request.get("/api/v1/organisms")).json()) as {
    organisms: { organism: string }[];
  };
  const held = organisms.map((o) => o.organism);
  test.skip(!held.includes("homo_sapiens") || !held.includes("mus_musculus"), "the human data beside the mouse data");
  await page.goto("/batch?organism=homo_sapiens");
  const ids = "ENSMUSG00000059552\nENSMUSG00000017167";
  await field(page).fill(ids);
  await expect(page.locator(".list-read__organism")).toContainText("These are mouse IDs.");
  await page.getByRole("link", { name: "Convert the list in mouse data" }).click();
  await expect(page).toHaveURL(/organism=mus_musculus/);
  await expect(field(page)).toHaveValue(ids);
  await expect(page.locator(".list-read__organism")).toHaveCount(0);
});
