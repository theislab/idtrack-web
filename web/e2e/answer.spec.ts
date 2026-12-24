// The page of one answer: its sentence says what became of the gene, and everything a careful reader checks stands under
// it without a press. Checked on the real graphs by the cases IDTrack's documentation names (a name another source gives
// another gene, a tie, an identifier the data does not hold, an ID of another organism), and on any graph by the page's
// rules: nothing is wider than the window, nothing moves once drawn, the form unfolds in its place, a wait is said and
// can be stopped, each action says that it is done.
import { expect, test, type Page } from "@playwright/test";
import { commonName } from "../src/lib/organismNames";
import {
  answerOf,
  appDrawn,
  convertButton,
  convertUrl,
  data,
  expectAccessible,
  expectWholeAndTyped,
  isPhone,
  lifeOf,
  listField,
  organismsOf,
  pressEdit,
  settled,
  waitForResult,
} from "./helpers";

// The real graphs (the small graph of the api's tests is also a pig's, without these cases).
const human = process.env["E2E_DATA"] === "human" && data.organism === "homo_sapiens";

async function open(page: Page, query: string): Promise<void> {
  await page.goto(`/convert?organism=${data.organism}&${query}`);
  await waitForResult(page);
}

/** The sentence an answer begins with. */
const saidOf = (page: Page) => page.getByRole("heading", { level: 1 });

/** Hold every conversion back until the function it gives is called. */
async function heldBack(page: Page): Promise<() => void> {
  let release: () => void = () => undefined;
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route("**/api/v1/organisms/*/convert?*", async (route) => {
    await held;
    await route.continue();
  });
  return release;
}

test("the page never has more searches on their way than the server takes of one visitor", async ({ page }) => {
  let now = 0;
  let most = 0;
  const asked: string[] = [];
  await page.route(/\/api\/v1\/organisms\/[^/]+\/(convert|dating|genes|join|names)/, async (route) => {
    now += 1;
    most = Math.max(most, now);
    asked.push(new URL(route.request().url()).pathname.replace(/^.*\//, ""));
    const response = await route.fetch();
    await new Promise((resolve) => setTimeout(resolve, 150));
    now -= 1;
    await route.fulfill({ response });
  });
  await page.goto(convertUrl(data.long));
  await waitForResult(page);
  // The drawing asks where it is seen, and the parts further down when the window nears them.
  await expect.poll(() => asked).toContain("genes-around");
  await page.evaluate(() => {
    window.scrollTo(0, document.documentElement.scrollHeight);
  });
  await expect.poll(() => asked).toEqual(expect.arrayContaining(["each-database", "evidence-check"]));
  await expect(page.locator(".evidence-check--waiting")).toHaveCount(0);
  // What is still on its way is answered before the test ends.
  await page.unrouteAll({ behavior: "wait" });
  expect(most).toBeLessThanOrEqual(2);
});

test.describe("what the answer says", () => {
  test("its sentence, its gene, how it was reached and how it was asked stand on the first screen", async ({
    page,
  }) => {
    await page.goto(convertUrl(data.long));
    await waitForResult(page);
    await expect(saidOf(page)).toContainText(data.long.identifier.replace(/\.\d+$/, ""));
    await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
    const height = page.viewportSize()?.height ?? 0;
    for (const part of [".asked", ".answer__said", ".answer-end", ".answer__status"]) {
      const box = await page.locator(part).first().boundingBox();
      expect((box?.y ?? height) + (box?.height ?? 0), part).toBeLessThanOrEqual(height);
    }
    // The page is flat: no tab, and no second view of the answer to be found.
    await expect(answerOf(page).getByRole("tab")).toHaveCount(0);
    for (const title of ["In other databases", /^Why /])
      await expect(answerOf(page).getByRole("heading", { level: 2, name: title })).toBeVisible();
    await expectWholeAndTyped(page);
    await expectAccessible(page);
  });

  test("what the server could not tell of it stands over the drawing, and a press asks again", async ({ page }) => {
    let answers = 0;
    await page.route("**/api/v1/organisms/*/convert?*", async (route) => {
      const response = await route.fetch();
      const whole = (await response.json()) as { path: object };
      const lacks = {
        ...whole,
        certainty: null,
        path: { ...whole.path, lives: [] },
        not_added: ["certainty", "path.lives"],
      };
      await route.fulfill({ response, json: answers++ ? whole : lacks });
    });
    await page.goto(convertUrl(data.long));
    await waitForResult(page);
    const missing = page.getByText("could not be told just now");
    await expect(missing).toBeVisible();
    // The answer is there as IDTrack gave it, and nothing passes for its history.
    await expect(page.locator(".answer-end")).not.toHaveCount(0);
    await expect(page.locator(".life")).toHaveCount(0);
    await expectWholeAndTyped(page);
    await expectAccessible(page);
    await page.getByRole("button", { name: "Ask again" }).click();
    await expect(missing).toHaveCount(0);
    await expect(page.locator(".life")).not.toHaveCount(0);
    expect(answers).toBe(2);
  });

  test("a name that other sources give another gene says so, each thing once", async ({ page }) => {
    test.skip(!human, "the human graph's documented case");
    await open(page, "id=HLA-DRB3&from=70&to=70&db=HGNC%20Symbol");
    const lines = page.getByRole("list", { name: /^What (could be meant|to weigh)$/ }).getByRole("listitem");
    const said = await lines.allTextContents();
    expect(said.length).toBeGreaterThan(0);
    expect(new Set(said).size).toBe(said.length);
    await expectAccessible(page);
  });

  test("a symbol that another gene had says whose it was and when, with the way to read it so", async ({ page }) => {
    test.skip(!human, "the human graph's MEG8");
    await open(page, "id=MEG8");
    const line = page.getByRole("list", { name: "What could be meant" }).getByRole("listitem");
    await expect(line).toHaveCount(1);
    await expect(line).toContainText("Also once the symbol of MIR493HG");
    await expect(line).toContainText("(ENSG00000258399) at releases 65 to 88 (2011 to 2017)");
    // It stands above the drawing, once that has come to its place.
    await settled(page);
    const [said, next] = [await line.boundingBox(), await page.locator(".plate").first().boundingBox()];
    expect((said?.y ?? 0) + (said?.height ?? 0)).toBeLessThanOrEqual(next?.y ?? 0);
    await expectWholeAndTyped(page);
    await expectAccessible(page);
    await answerOf(page).getByRole("link", { name: "Read it at release 88", exact: true }).click();
    await expect(page.locator(".answer-end:not(.answer-end--aside)")).toContainText("ENSG00000258399");
    await expect(page).toHaveURL(/from=88/);
    await expect(answerOf(page)).not.toContainText("at other times");
  });

  test("a tie names every gene of it, and says that nothing chooses among them", async ({ page }) => {
    test.skip(!human, "the human graph's MAT1");
    await open(page, "id=MAT1&from=60");
    await expect(page.locator(".answer-end:not(.answer-end--aside)")).toHaveCount(2);
    await expect(page.locator(".answer__status")).toContainText("Tie");
    await expect(page.getByRole("heading", { level: 2, name: "Why these genes" })).toBeVisible();
    await expectAccessible(page);
  });

  test("an answer of many targets keeps its room: nothing moves when its symbols come", async ({ page }) => {
    test.skip(!data.large, "this graph's test data names no very large answer");
    await page.addInitScript(() => {
      (window as unknown as { shift: number }).shift = 0;
      new PerformanceObserver((list) => {
        for (const entry of list.getEntries() as (PerformanceEntry & { value: number; hadRecentInput: boolean })[])
          if (!entry.hadRecentInput) (window as unknown as { shift: number }).shift += entry.value;
      }).observe({ type: "layout-shift", buffered: true });
    });
    if (data.large) await page.goto(convertUrl(data.large));
    await waitForResult(page);
    await page.waitForTimeout(500);
    expect(await page.evaluate(() => (window as unknown as { shift: number }).shift)).toBeLessThanOrEqual(0.01);
  });
});

test.describe("an identifier the data does not hold", () => {
  test("is told what its form is, and what a spreadsheet's date may have been", async ({ page }) => {
    test.skip(!human, "the human graph's names");
    const ways = page.locator(".answer__ways");
    await open(page, "id=Q15086");
    await expect(page.getByRole("heading", { name: /Q15086 has the form of a UniProt accession/ })).toBeVisible();
    await expect(ways.getByRole("link", { name: /UniProt’s entry Q15086/ })).toBeVisible();
    await open(page, "id=1-Mar");
    await expect(ways.getByRole("link", { name: /^Convert MARCH/ }).first()).toBeVisible();
    await expectAccessible(page);
  });

  test("an Ensembl ID of another organism is converted in that organism's data by one press", async ({ page }) => {
    test.skip(
      !human || !(await organismsOf(page.request)).includes("mus_musculus"),
      "the human graph beside the mouse graph",
    );
    await open(page, "id=ENSMUSG00000059552");
    await expect(answerOf(page)).toContainText(/mouse/);
    await expect(page.getByRole("link", { name: /among all names/ })).toHaveCount(0);
    await expectAccessible(page);
    await page.getByRole("link", { name: "Convert it in the mouse data" }).click();
    await expect(page).toHaveURL(/organism=mus_musculus/);
    await waitForResult(page);
    await expect(page.locator(".answer-end")).toContainText("ENSMUSG00000059552");
  });

  test("the opened row of a list tells an Ensembl ID of another organism, with the way to that organism's data", async ({
    page,
  }) => {
    test.skip(
      !human || !(await organismsOf(page.request)).includes("mus_musculus"),
      "the human graph beside the mouse graph",
    );
    await page.goto(`/batch?organism=${data.organism}`);
    await appDrawn(page);
    await listField(page).fill("TP53\nBRCA1\nENSMUSG00000059552");
    await convertButton(page).click();
    await page.getByRole("button", { name: "ENSMUSG00000059552" }).click();
    const said = page.locator(".list-opened", { hasText: "This is a mouse gene ID." });
    await said.getByRole("link", { name: "Convert it in mouse data" }).click();
    await expect(page).toHaveURL(/organism=mus_musculus/);
    await waitForResult(page);
    await expect(page.locator(".answer-end")).toContainText("ENSMUSG00000059552");
  });

  test("an Ensembl ID of an organism the server holds no graph of is told to be one, alone and in a list", async ({
    page,
  }, info) => {
    test.skip((await organismsOf(page.request)).includes("mus_musculus"), "a server that holds the mouse graph");
    // Every graph but the one asked: the words are of what the server holds.
    const asked: string[] = [];
    page.on("request", (request) => {
      const other = /\/organisms\/([a-z_]+)\//.exec(new URL(request.url()).pathname)?.[1];
      if (other && other !== data.organism) asked.push(request.url());
    });
    const says = `This site converts ${commonName(data.organism) ?? ""} identifiers for now.`;
    await open(page, "id=ENSMUSG00000059552");
    await expect(answerOf(page)).toContainText(/mouse/);
    await expect(answerOf(page)).toContainText(says);
    await expectAccessible(page);
    await page.goto(`/batch?organism=${data.organism}`);
    await appDrawn(page);
    await listField(page).fill("ENSMUSG00000059552\nENSMUSG00000017167\nENSMUST00000108658");
    await expect(page.locator(".list-read__organism")).toHaveText(`These are mouse IDs. ${says}`);
    // Nothing of it can be dated or drawn here, and nothing more is said.
    await expect(page.locator(".list-date")).toHaveCount(0);
    await expect(page.locator(".list-plate .life-fill--lane, .list-head path")).toHaveCount(0);
    await expect(page.locator(".list-plate__rule")).toBeVisible({ visible: !isPhone(info) });
    await expectAccessible(page);
    // Among others they are counted, and the others are dated and drawn.
    await listField(page).fill(`${data.symbol.identifier}\nENSMUSG00000059552`);
    await expect(page.locator(".list-read__organism")).toHaveText(`1 of these is a mouse ID. ${says}`);
    await expect(page.locator(".list-date__words")).toContainText("Fewer than ten");
    await expect(page.locator(".list-plate .life-fill--lane").first()).toBeVisible();
    expect(asked).toEqual([]);
  });
});

test.describe("the page keeps its shape", () => {
  test("an identifier of any length stays inside the window", async ({ page }) => {
    for (const n of [20, 40, 64, 256]) {
      await open(page, `id=${"QXZJKWQXZJ".repeat(26).slice(0, n)}`);
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(overflow, `${String(n)} characters: no sideways scroll`).toBeLessThanOrEqual(0);
    }
  });

  test("an identifier of 15, 18 or 21 characters fits its line, and nothing of the answer's head moves at rest", async ({
    page,
  }) => {
    const { snapshot_release: last } = (await (
      await page.request.get(`/api/v1/organisms/${data.organism}`)
    ).json()) as { snapshot_release: number };
    for (const identifier of [data.gene?.identifier, data.long.identifier, data.backward.identifier]) {
      if (identifier === undefined) continue;
      await open(page, `id=${identifier}&to=${String(last)}`);
      const moved = await page.locator(".answer__head").evaluate(async (head) => {
        const read = () =>
          [head, ...head.querySelectorAll("*")].map((e) => {
            const r = e.getBoundingClientRect();
            return [r.left, r.top, r.width, r.height].map(Math.round).join(" ");
          });
        await document.fonts.ready;
        const first = read();
        for (let i = 0; i < 60; i++) {
          await new Promise((resolve) => requestAnimationFrame(resolve));
          if (read().join() !== first.join()) return true;
        }
        return false;
      });
      expect(moved, identifier).toBe(false);
    }
  });

  test("on a phone each card of a table sets its values beside their columns' names", async ({ page }, info) => {
    test.skip(!isPhone(info), "the cards of a phone");
    await page.goto(convertUrl(data.long));
    await waitForResult(page);
    // Every cell of a card: its name (the cell's ::before) ends before its value begins.
    const crossed = await page.evaluate(() =>
      [...document.querySelectorAll<HTMLElement>("[data-result] .table--cards td[data-label]")]
        .filter((td) => td.getAttribute("data-label") !== "" && getComputedStyle(td).display !== "none")
        .filter((td) => {
          const before = getComputedStyle(td, "::before");
          const nameEnd = parseFloat(before.left) + parseFloat(before.width);
          return parseFloat(getComputedStyle(td).paddingLeft) < nameEnd - 1;
        })
        .map((td) => td.getAttribute("data-label")),
    );
    expect(crossed).toEqual([]);
  });

  test("under reduced motion the answer stands finished in its first frame", async ({ browser }) => {
    const context = await browser.newContext({ reducedMotion: "reduce" });
    const page = await context.newPage();
    await page.goto(convertUrl(data.long));
    await lifeOf(page).waitFor({ state: "attached" });
    await expect(saidOf(page)).toBeVisible();
    expect(await page.evaluate(() => document.getAnimations().filter((a) => a.playState === "running").length)).toBe(0);
    await context.close();
  });
});

test.describe("the conversion over its answer", () => {
  test("Edit unfolds the form in the line's place with everything that was asked; Cancel folds it, the answer kept", async ({
    page,
  }) => {
    await page.goto(`${convertUrl(data.long)}&inference=false`);
    await waitForResult(page);
    await expect(page.locator(".asked")).toContainText("inferred links off");
    const said = await saidOf(page).textContent();
    await pressEdit(page);
    const field = page.getByRole("textbox", { name: "Identifier", exact: true });
    await expect(field).toBeFocused();
    await expect(field).toHaveValue(data.long.identifier);
    await expect(page.locator(".asked")).toHaveCount(0);
    // The answer it is about stays under it.
    await expect(saidOf(page)).toHaveText(said ?? "");
    await expectAccessible(page);
    await page.getByRole("button", { name: "Cancel", exact: true }).click();
    await expect(page.getByRole("form", { name: "Conversion" })).toHaveCount(0);
    await expect(page.locator(".asked")).toBeVisible();
  });

  for (const wait of [0, 700])
    test(`on a phone the next conversion's sentence is in view, answered ${wait ? "after a while" : "at once"}`, async ({
      page,
    }) => {
      // So low that the open form pushes the answer out of the window's upper three quarters.
      await page.setViewportSize({ width: 390, height: 700 });
      await page.goto(convertUrl(data.long));
      await appDrawn(page);
      await waitForResult(page);
      await page.route("**/convert?**", async (route) => {
        await new Promise((resolve) => setTimeout(resolve, wait));
        await route.continue();
      });
      await pressEdit(page);
      await page.getByRole("textbox", { name: "Identifier", exact: true }).fill(data.symbol.identifier);
      await convertButton(page).click();
      await expect(saidOf(page)).toContainText(data.symbol.identifier);
      await expect(answerOf(page)).toBeVisible();
      await settled(page);
      // At rest: a scroll under way has come to its end.
      let at = -1;
      await expect.poll(async () => at === (at = await page.evaluate(() => window.scrollY))).toBe(true);
      await expect(saidOf(page)).toBeInViewport({ ratio: 1 });
      await expect(saidOf(page)).toBeFocused();
    });

  test("a long wait is said under what was asked, moves nothing, and can be stopped", async ({ page }) => {
    const release = await heldBack(page);
    await page.goto(convertUrl(data.symbol));
    // The page's own title takes the place of the frame's: between the two an element has no box.
    await appDrawn(page);
    await expect(saidOf(page)).toContainText(data.symbol.identifier);
    const top = async () => (await saidOf(page).boundingBox())?.y;
    await expect.poll(top).toBeDefined();
    const before = await top();
    const line = page.locator(".answer__waiting");
    await expect(line).toContainText("This takes longer than usual");
    expect(await top(), "nothing moves when the wait is said").toBe(before);
    await expectAccessible(page);
    await line.getByRole("button", { name: "Cancel" }).click();
    await expect(page.locator(".result-area")).toContainText("The conversion was cancelled.");
    release();
    await page.getByRole("button", { name: "Convert it again" }).click();
    await waitForResult(page);
  });
});

test.describe("taken along", () => {
  test("a line for a notebook, the address and the file each say that they are done", async ({
    page,
    context,
    browserName,
  }) => {
    test.skip(browserName !== "chromium", "the clipboard's permission is Chromium's to grant");
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await page.goto(convertUrl(data.symbol));
    await waitForResult(page);
    const menu = page.getByRole("button", { name: /^Copy or save/ });
    const acts = page.locator(".actions__list").first();
    // The menu goes once it has said that it is done.
    const press = async (name: RegExp) => {
      if (!(await acts.isVisible())) await menu.click();
      await acts.getByRole("button", { name }).click();
    };
    const copied = () => page.evaluate(() => navigator.clipboard.readText());
    await press(/^Copy as one line/);
    await expect(acts).toContainText("Copied");
    expect(await copied()).toContain(data.symbol.identifier);
    await expect(acts).toBeHidden();
    await press(/^Copy the link/);
    await expect.poll(copied).toContain("/convert?");
    // The address copied gives the same answer.
    const address = await copied();
    const file = page.waitForEvent("download");
    await expect(acts).toBeHidden();
    await press(/^Save the answer/);
    expect((await file).suggestedFilename()).toMatch(/\.json$/);
    const said = await saidOf(page).textContent();
    await page.goto(address);
    await waitForResult(page);
    await expect(saidOf(page)).toHaveText(said ?? "");
  });
});
