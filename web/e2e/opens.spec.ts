// What a press on a drawing opens (DESIGN.md, "The opened drawing"), on the site's pages with real answers: a press adds
// the genes behind a mark under the drawing, no mark of which moves; the address keeps what is open, so that a reload, a
// link and Back show it; it closes at its mark, at its words, in the line of steps and by Escape; a finger's touch names
// the mark first and its note holds the press; a gene's page, a name's and How IDs change open alike.
import { expect, test, type Locator, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { convertButton, convertUrl, data, expectAccessible, isPhone, listField, shot, waitForResult } from "./helpers";

/** An answer whose path passes a split and a merge of more genes than it draws. */
const query = data.cases?.find(({ name }) => name === "split-and-merge")?.query ?? data.long;

const drawingOf = (page: Page) => page.locator(".life__svg").first();
/** The splits and merges that a press opens. */
const eventsOf = (scope: Locator) =>
  scope.getByRole("button", { name: /^(Split into|Merge of|Next|Earlier|Its) .*Press to add/ });
const steps = (page: Page) => page.getByRole("group", { name: "What is opened in the drawing" });

async function open(page: Page, more = ""): Promise<void> {
  await page.goto(convertUrl(query) + more);
  await waitForResult(page);
  await expect(page.locator(".life__time")).toHaveCount(0, { timeout: 3_000 });
  await drawingOf(page).scrollIntoViewIfNeeded();
  await expect(eventsOf(page.locator(".answer-plate")).first()).toBeAttached();
}

/** The marks of the answer's own drawing and where each stands in it, without what a step added and without its splits
 *  and merges, whose words say what a press gives. */
const standing = (page: Page) =>
  drawingOf(page).evaluate((svg) => {
    const { left, top } = svg.getBoundingClientRect();
    return [...svg.querySelectorAll('[data-of]:not([data-of^="node:"], [data-of^="event:"])')]
      .filter((mark) => !mark.closest("[data-part], .life__lit"))
      .map((mark) => {
        const box = mark.getBoundingClientRect();
        return `${mark.getAttribute("data-of") ?? ""} ${mark.textContent} ${(box.left - left).toFixed(1)} ${(box.top - top).toFixed(1)}`;
      });
  });

/** Press a mark as this screen does: a mouse at once, a finger by the button of the note it opens. What the press before
 *  it opened is brought into the window by a smooth scroll, under which a mouse goes down on a mark and up beside it. */
async function press(page: Page, mark: Locator, phone: boolean): Promise<void> {
  const top = async () => (await mark.boundingBox())?.y;
  await expect
    .poll(async () => {
      const before = await top();
      await page.waitForTimeout(120);
      return before !== undefined && before === (await top());
    })
    .toBe(true);
  if (!phone) return mark.click();
  await mark.tap();
  await page.locator(".fig-note").getByRole("button").tap();
}

const appears = (mark: Locator, timeout: number) =>
  mark.waitFor({ state: "attached", timeout }).then(
    () => true,
    () => false,
  );

/** The first split or merge that a press opens in any drawing of a page: what lies round a drawing is asked as it comes
 *  near the window. */
async function firstEvent(page: Page): Promise<Locator | null> {
  const drawings = page.locator(".life__svg");
  if (!(await appears(drawings.first(), 10_000))) return null;
  for (const drawing of await drawings.all()) {
    await drawing.scrollIntoViewIfNeeded();
    const mark = eventsOf(drawing).first();
    if (await appears(mark, 1_500)) return mark;
  }
  return null;
}

test("a press adds the genes behind a mark, moves nothing of the answer, and closes at the same mark", async ({
  page,
}, info) => {
  await open(page);
  const before = await standing(page);
  const height = await drawingOf(page).evaluate((svg) => svg.clientHeight);
  const mark = eventsOf(drawingOf(page)).first();
  const name = ((await mark.getAttribute("aria-label")) ?? "").split(":")[0] ?? "";
  await press(page, mark, isPhone(info));
  await expect(page).toHaveURL(/[?&]open=(split|merge)\.\d+\.ENS[A-Z]*G\d{11}/);
  const part = drawingOf(page).locator("[data-part]").first();
  await expect(part).toBeAttached();
  // Each gene added is named by its ID, which leads to its page.
  await expect.poll(() => drawingOf(page).evaluate((svg) => svg.clientHeight)).toBeGreaterThan(height + 40);
  const after = await standing(page);
  expect(after).toEqual(before);
  await expectAccessible(page);
  await shot(page, info, "opens-one");
  // The mark says that it closes, and does so at one press or one touch.
  const closes = drawingOf(page)
    .getByRole("button", { name: new RegExp(`^${name}:.*Press to close`) })
    .first();
  await (isPhone(info) ? closes.tap() : closes.click());
  await expect(page).not.toHaveURL(/open=/);
  await expect(part).toHaveCount(0);
  expect(await standing(page)).toEqual(before);
});

test("the address keeps what is open, step by step, over a reload and Back", async ({ page }, info) => {
  await open(page);
  await press(page, eventsOf(drawingOf(page)).first(), isPhone(info));
  await expect(steps(page).getByRole("button")).toHaveCount(1);
  const [one] = await steps(page).getByRole("button").allTextContents();
  await expect(drawingOf(page).locator("[data-part]").first()).toBeAttached();
  await press(page, eventsOf(drawingOf(page)).first(), isPhone(info));
  await expect(steps(page).getByRole("button")).toHaveCount(3);
  await expect(drawingOf(page).locator("[data-part]").nth(1)).toBeAttached();
  const said = await steps(page).getByRole("button").allTextContents();
  expect(new Set(said).size).toBe(3);
  await page.reload();
  await waitForResult(page);
  await expect.poll(() => steps(page).getByRole("button").allTextContents()).toEqual(said);
  await page.goBack();
  await expect.poll(() => steps(page).getByRole("button").allTextContents()).toEqual([one]);
  await page.goForward();
  await steps(page).getByRole("button", { name: "Close all" }).click();
  await expect(page).not.toHaveURL(/open=/);
  await expect(drawingOf(page).locator("[data-part]")).toHaveCount(0);
});

test("by keyboard alone: Enter opens and closes, the focus stays on the mark, Escape takes back the last step", async ({
  page,
}, info) => {
  test.skip(isPhone(info), "a keyboard");
  await open(page);
  const mark = eventsOf(drawingOf(page)).first();
  await mark.focus();
  await expect(page.locator(".life .fig-note")).toContainText("Press to add");
  await page.keyboard.press("Enter");
  await expect(steps(page).getByRole("button")).toHaveCount(1);
  await expect(drawingOf(page).locator("[data-part]").first()).toBeAttached();
  const held = () => page.evaluate(() => document.activeElement?.getAttribute("aria-label") ?? "");
  expect(await held()).toContain("Press to close");
  await page.keyboard.press("Escape");
  await expect(page).not.toHaveURL(/open=/);
  expect(await held()).toContain("Press to add");
  await page.keyboard.press("Enter");
  await expect(steps(page).getByRole("button")).toHaveCount(1);
  await page.keyboard.press("Enter");
  await expect(page).not.toHaveURL(/open=/);
});

test("a finger's touch names a mark and opens nothing; the words over what was added close it at a touch", async ({
  page,
}, info) => {
  test.skip(!isPhone(info), "a touch screen");
  await open(page);
  const mark = eventsOf(drawingOf(page)).first();
  await mark.tap();
  const note = page.locator(".life .fig-note");
  await expect(note).toBeVisible();
  await expect(page).not.toHaveURL(/open=/);
  const add = note.getByRole("button", { name: /^Add / });
  expect((await add.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(43);
  await add.tap();
  await expect(note).toHaveCount(0);
  await expect(page).toHaveURL(/open=/);
  // The mark pressed stays in the window, under the rule that stays there.
  const pressed = drawingOf(page)
    .getByRole("button", { name: /Press to close what it opened/ })
    .first();
  await expect(pressed).toBeInViewport({ ratio: 0.9 });
  const cross = drawingOf(page)
    .getByRole("button", { name: /^(Split|Merge|Next|Earlier).* Press to close it/ })
    .first();
  await cross.tap();
  await expect(page).not.toHaveURL(/open=/);
});

test("where the server fails, the drawing stands and the step can be asked again", async ({ page }, info) => {
  await open(page);
  const before = await standing(page);
  const error = { code: "internal_error", message: "The server failed.", request_id: "test" };
  await page.route(/\/genes-around\?/, (route) =>
    route.fulfill({
      status: 500,
      json: { error: { ...error, argument: null, allowed: null, details: null } },
    }),
  );
  await press(page, eventsOf(drawingOf(page)).first(), isPhone(info));
  const again = steps(page).getByRole("button", { name: "Ask again" });
  await expect(again).toBeVisible();
  expect(await standing(page)).toEqual(before);
  await page.unroute(/\/genes-around\?/);
  await again.click();
  await expect(drawingOf(page).locator("[data-part]").first()).toBeAttached();
  await expect(again).toHaveCount(0);
});

test("the picture saved holds what is open, and the address that shows it", async ({ page }, info) => {
  test.skip(isPhone(info), "a phone saves the same");
  await open(page);
  await eventsOf(drawingOf(page)).first().click();
  const part = drawingOf(page).locator("[data-part]").first();
  await expect(part).toBeAttached();
  const [step = ""] = await steps(page).getByRole("button").allTextContents();
  await page.getByRole("button", { name: "Picture: copy or save this drawing" }).click();
  const coming = page.waitForEvent("download");
  await page.getByRole("button", { name: /^Save as SVG/ }).click();
  const text = await readFile(await (await coming).path(), "utf8");
  expect(text).toContain(step);
  expect(text).toMatch(/[?&;]open=(split|merge)\./);
  // What only a press on the page would do is not said in it.
  expect(text).not.toMatch(/close this|Press/);
});

test("on paper what is open is drawn, a strip for each step, with nothing that asks for a press", async ({
  page,
}, info) => {
  test.skip(isPhone(info), "a phone prints the same");
  await open(page);
  await eventsOf(drawingOf(page)).first().click();
  await expect(drawingOf(page).locator("[data-part]").first()).toBeAttached();
  const [step = ""] = await steps(page).getByRole("button").allTextContents();
  await page.emulateMedia({ media: "print" });
  const strips = page.locator(".sheet-upright .life__strip");
  await expect(strips).toHaveCount(2);
  await expect(strips.nth(1)).toContainText(step);
  for (const strip of await strips.all()) await expect(strip).not.toContainText(/close|show this/);
  // The strips stand one under the other without a gap, so that the lines go on from the one to the next.
  const boxes = await strips.evaluateAll((all) => all.map((strip) => strip.getBoundingClientRect()));
  expect(Math.abs((boxes[0]?.bottom ?? 0) - (boxes[1]?.top ?? 1))).toBeLessThan(0.5);
  await page.emulateMedia({ media: null });
  await expect(eventsOf(drawingOf(page)).first()).toBeAttached();
});

test("a row of a list opens its drawing in its place, and stays open", async ({ page }, info) => {
  await page.goto(`/batch?organism=${data.organism}`);
  await listField(page).fill([data.symbol.identifier, query.identifier].join("\n"));
  await convertButton(page).click();
  await expect(page.locator(".list-result")).toBeVisible();
  const row = page.locator(".list-row").filter({ hasText: query.identifier });
  await row.locator(".list-row__open").click();
  const mark = eventsOf(row).first();
  await expect(mark).toBeAttached();
  await press(page, mark, isPhone(info));
  await expect(page).toHaveURL(/[?&]open(-[^=&]+)?=/);
  await expect(row.locator("[data-part]").first()).toBeAttached();
  // The whole answer is reached with the same step open.
  await expect(row.getByRole("link", { name: /The whole answer/ })).toHaveAttribute("href", /[?&]open=(split|merge)\./);
  await expectAccessible(page);
});

test("a gene's page, a name's page and How IDs change open alike", async ({ page }, info) => {
  const pages = [
    ...(data.gene ? [`/organisms/${data.organism}/genes/${data.gene.identifier}`] : []),
    `/names?organism=${data.organism}&name=${data.symbol.identifier}`,
    `/organisms?organism=${data.organism}`,
  ];
  let opened = 0;
  for (const address of pages) {
    await page.goto(address);
    const mark = await firstEvent(page);
    if (!mark) continue;
    await press(page, mark, isPhone(info));
    await expect(page).toHaveURL(/[?&]open(-[^=&]+)?=/);
    await expect(page.locator("[data-part]").first()).toBeAttached();
    await expectAccessible(page);
    opened += 1;
  }
  expect(opened).toBeGreaterThan(0);
});

test("a name of a gene's row opens the genes that have had it, or says that no other has, and closes with the focus kept", async ({
  page,
}, info) => {
  test.skip(isPhone(info), "a phone presses the same row by its note");
  await page.goto(`/organisms/${data.organism}/genes/${data.gene?.identifier ?? ""}`);
  const row = page
    .locator(".gene-rows")
    .getByRole("button", { name: /Press to see which other genes have had it/ })
    .first();
  await expect(row).toBeAttached();
  const name = ((await row.getAttribute("aria-label")) ?? "").split(":")[0] ?? "";
  await row.focus();
  await page.keyboard.press("Enter");
  const opened = steps(page).getByRole("button").first();
  await expect(opened).toHaveAccessibleName(new RegExp(`(Genes named|No other gene has had) `));
  const same = page.locator(".gene-rows [data-index]:focus");
  await expect(same).toHaveAccessibleName(new RegExp(`^${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}:`));
  // The second press closes it, and the reader is still at the name.
  await page.keyboard.press("Enter");
  await expect(steps(page)).toHaveCount(0);
  await expect(same).toHaveAccessibleName(new RegExp(`^${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}:`));
});

test("a note is whole in the window wherever its mark stands, and one at a time", async ({ page }, info) => {
  await page.goto(`/organisms/${data.organism}`);
  const marks = page.locator(".organism-plate [data-index]");
  await expect(marks.first()).toBeAttached();
  const count = await marks.count();
  const height = page.viewportSize()?.height ?? 0;
  for (const place of [0.2, 0.5, 0.95].map((part) => Math.floor(part * (count - 1))))
    for (const block of ["start", "end"] as const) {
      const mark = marks.nth(place);
      await mark.evaluate((element, at) => {
        element.scrollIntoView({ block: at });
      }, block);
      if (isPhone(info)) await mark.dispatchEvent("pointerenter", { pointerType: "touch" });
      await mark.focus();
      const note = page.locator(".fig-note");
      await expect(note).toHaveCount(1);
      const box = await note.boundingBox();
      expect(box?.y, `mark ${String(place)} at the ${block}`).toBeGreaterThanOrEqual(0);
      expect((box?.y ?? 0) + (box?.height ?? 0), `mark ${String(place)} at the ${block}`).toBeLessThanOrEqual(height);
    }
});
