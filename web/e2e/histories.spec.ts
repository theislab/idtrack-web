// The histories the home follows through its rings, one after another (lib/hero/tour.ts): the gene the page is sent
// with first, then the others, none twice before all were shown, each a link to its own answer; they wait while
// somebody works on the page, stop at their control and stay stopped, and under reduced motion none comes by itself;
// nothing else on the page moves for them; and what the file says of each is what this server answers today.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import type { ConversionResult } from "../src/api/types";
import { isCheckedGraph } from "../src/lib/examples";
import { historyFrom, type Written } from "../src/lib/hero/histories";
import { historyOf } from "../src/lib/hero/historyOf";
import { answerOf, apiConvertUrl, data, graphOf, isPhone, waitForResult } from "./helpers";

const asked = (page: Page) => page.getByRole("link", { name: /, written at \d+: its answer$/ });
const stop = (page: Page) => page.getByRole("button", { name: "Stop the histories" });
const start = (page: Page) => page.getByRole("button", { name: "Go on with the histories" });
const next = (page: Page) => page.getByRole("button", { name: "Next history" });
/** The longest name that a phone's disc has room for. */
const SHORT = 7;
/** The identifier that stands. */
const standing = async (page: Page) => (await asked(page).getAttribute("aria-label"))?.split(",")[0] ?? "";

/** How many histories come before one comes again, at most 12: a phone's disc has room for the short names only, and the
 *  file of a small graph has few of them. */
function before12(short: boolean): number {
  const file = join(import.meta.dirname, `../src/generated/histories/${data.organism}.json`);
  const { histories } = JSON.parse(readFileSync(file, "utf8")) as { histories: [identifier: string][] };
  return Math.min(12, histories.filter(([identifier]) => !short || identifier.length <= SHORT).length);
}

/** The home with its picture drawn and the other histories read. */
async function home(page: Page, control = stop(page)): Promise<void> {
  await page.goto(`/?organism=${data.organism}`);
  await expect(page.locator(".rings__drawing[data-still]")).toHaveCount(1, { timeout: 60_000 });
  await expect(control).toBeVisible();
  await page.evaluate(() => {
    document.querySelector(".rings__disc")?.scrollIntoView({ block: "center", behavior: "instant" });
  });
}

/** The same with the page's clock in the test's hand: time passes by `page.clock.runFor`. */
async function homeByTheClock(page: Page): Promise<void> {
  await page.clock.install({ time: 0 });
  await home(page);
  await page.clock.pauseAt(3_600_000);
}

/** Let the page's time pass until another history stands than `last`, for at most `seconds`. */
async function another(page: Page, last: string, seconds = 8): Promise<string> {
  for (let i = 0; i < seconds * 5; i++) {
    await page.clock.runFor(200);
    const now = await standing(page);
    if (now !== last) return now;
  }
  return last;
}

test.beforeEach(async ({ page }) => {
  test.skip(!isCheckedGraph(await graphOf(page)), "the histories are those of another graph");
});

test("one history after another, the gene of the page first, each a link to its own answer", async ({ page }, info) => {
  test.setTimeout(180_000);
  await homeByTheClock(page);
  const box = () => page.locator(".rings__disc").boundingBox();
  const disc = await box();
  const seen = [await standing(page)];
  const all = before12(isPhone(info));
  expect(all).toBeGreaterThan(4);
  while (seen.length < all) {
    const now = await another(page, seen.at(-1) ?? "");
    expect(seen, "none comes twice").not.toContain(now);
    seen.push(now);
  }
  expect(await box()).toEqual(disc);
  if (isPhone(info)) expect(Math.max(...seen.map((s) => s.length))).toBeLessThanOrEqual(SHORT);
  else expect(new Set(seen.map((s) => /^[A-Z]*/.exec(s)?.[0])).size).toBeGreaterThan(4);
  const identifier = seen.at(-1) ?? "";
  await expect(asked(page)).toHaveAttribute("href", new RegExp(`[?&]id=${identifier}(&|$)`));
  await page.clock.resume();
  await stop(page).click();
  await asked(page).click();
  await waitForResult(page);
  await expect(answerOf(page)).toContainText(identifier);
});

test("while one is drawn the page asks for no frame: its pen has a thread of its own", async ({ page }) => {
  await page.addInitScript(() => {
    const seen = window as unknown as { frames: number };
    seen.frames = 0;
    const ask = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = (callback) => {
      seen.frames++;
      return ask(callback);
    };
  });
  await home(page);
  const first = await standing(page);
  const frames = () => page.evaluate(() => (window as unknown as { frames: number }).frames);
  await page.waitForTimeout(500);
  const before = await frames();
  await expect.poll(() => standing(page), { timeout: 10_000 }).not.toBe(first);
  // Its words come at the pen's times, then the whole stands on the sheet and the pen's own canvas is empty again.
  await expect(page.locator(".rings__sheet[data-front] .rings__word:not([data-on])")).toHaveCount(0);
  await expect(page.locator(".rings__sheet[data-comes]")).toHaveCount(0);
  expect(await frames()).toBe(before);
  await stop(page).click();
  const canvas = (selector: string) =>
    page.locator(selector).evaluate((element: HTMLCanvasElement) => {
      const copy = document.createElement("canvas");
      [copy.width, copy.height] = [200, 200];
      const pen = copy.getContext("2d");
      pen?.drawImage(element, 0, 0, 200, 200);
      return pen?.getImageData(0, 0, 200, 200).data.some((value) => value > 0);
    });
  await expect.poll(() => canvas(".rings__pen")).toBe(false);
  expect(await canvas(".rings__sheet[data-front] .rings__path")).toBe(true);
});

/** A point on the path that stands, halfway from the middle to the edge among what is painted of it: whatever way a path
 *  takes, that is on it and away from its ends. */
async function onPath(page: Page): Promise<{ x: number; y: number }> {
  // One that is still being drawn stands on the pen's canvas: its time passes first.
  for (let i = 0; i < 20 && (await page.locator(".rings__sheet[data-comes]").count()); i++)
    await page.clock.runFor(100);
  return page.locator(".rings__sheet[data-front] .rings__path").evaluate((canvas: HTMLCanvasElement) => {
    const { width, height } = canvas;
    const copy = document.createElement("canvas");
    [copy.width, copy.height] = [width, height];
    const pen = copy.getContext("2d");
    pen?.drawImage(canvas, 0, 0);
    const { data } = pen?.getImageData(0, 0, width, height) ?? { data: [] };
    const painted: { x: number; y: number; out: number }[] = [];
    for (let i = 0; i < width * height; i += 1) {
      const [x, y] = [i % width, Math.floor(i / width)];
      if ((data[i * 4 + 3] ?? 0) > 250) painted.push({ x, y, out: Math.hypot(x - width / 2, y - height / 2) });
    }
    const middle = painted.sort((p, q) => p.out - q.out)[Math.floor(painted.length / 2)];
    if (!middle) throw new Error("no path is painted");
    const box = canvas.getBoundingClientRect();
    return { x: box.x + (middle.x / width) * box.width, y: box.y + (middle.y / height) * box.height };
  });
}

test("one comes every two seconds, whatever its path is like", async ({ page }) => {
  test.setTimeout(120_000);
  await homeByTheClock(page);
  let last = await another(page, await standing(page));
  const waits: number[] = [];
  for (let passed = 100; waits.length < 6 && passed < 3000; passed += 100) {
    await page.clock.runFor(100);
    const now = await standing(page);
    if (now === last) continue;
    waits.push(passed);
    [last, passed] = [now, 0];
  }
  expect(waits).toHaveLength(6);
  for (const wait of waits) expect(Math.abs(wait - 2000), String(waits)).toBeLessThanOrEqual(100);
});

test("the path in hand stops them and says what is there; a press opens its answer", async ({ page }, info) => {
  test.setTimeout(120_000);
  await homeByTheClock(page);
  const disc = page.locator(".rings__disc");
  await disc.evaluate((element) => {
    element.scrollIntoView({ block: "center", behavior: "instant" });
  });
  const note = page.locator(".rings__note");
  const { x, y } = await onPath(page);
  const point = () => (isPhone(info) ? page.touchscreen.tap(x, y) : page.mouse.move(x, y));
  await point();
  await expect(note).toBeInViewport({ ratio: 1 });
  await expect(note).toContainText(/Release \d+, \w{3} \d{4}/);
  await expect(note).toContainText(/ENS\w*G\d+/);
  await expect(page.locator(".rings__bead")).toHaveCount(1);
  const held = await standing(page);
  expect(await another(page, held, 12), "as long as it is in hand").toBe(held);
  await expect(note).toBeVisible();
  // By the keyboard too, release by release, and let go by Escape.
  if (!isPhone(info)) {
    await page.mouse.move(2, 200);
    await expect(note).toHaveCount(0);
    await page.locator(".rings__drawing").focus();
    await page.keyboard.press("ArrowDown");
    await expect(note).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(note).toHaveCount(0);
    await point();
    await expect(note).toBeVisible();
  }
  const pressed = await standing(page);
  await page.clock.resume();
  if (isPhone(info)) await page.touchscreen.tap(x, y);
  else await page.mouse.click(x, y);
  await waitForResult(page);
  await expect(answerOf(page)).toContainText(pressed);
});

test("a pointer left lying beside the path holds nothing", async ({ page }, info) => {
  test.skip(isPhone(info), "a finger does not lie");
  test.setTimeout(120_000);
  await homeByTheClock(page);
  const disc = await page.locator(".rings__disc").boundingBox();
  if (!disc) throw new Error("no disc");
  await page.mouse.move(disc.x + disc.width / 4, disc.y + disc.height / 2);
  await expect(page.locator(".rings__at")).toBeVisible();
  const held = await standing(page);
  await page.clock.runFor(2000);
  expect(await standing(page), "while it is new there").toBe(held);
  expect(await another(page, held)).not.toBe(held);
  await expect(page.locator(".rings__at")).toHaveCount(0);
});

test("they wait while somebody writes or rests on the path's words, and go on after", async ({ page }, info) => {
  test.setTimeout(180_000);
  await homeByTheClock(page);
  const first = await standing(page);
  const holds: [string, () => Promise<void>, () => Promise<void>][] = [
    [
      "the field",
      () => page.locator('.hero__ask input[name="id"]').focus(),
      () => page.locator('.hero__ask input[name="id"]').blur(),
    ],
  ];
  if (!isPhone(info)) {
    holds.push(
      ["the identifier under the pointer", () => asked(page).hover(), () => page.mouse.move(2, 200)],
      ["the link in focus", () => asked(page).focus(), () => asked(page).blur()],
    );
  }
  let last = first;
  for (const [name, take, give] of holds) {
    await take();
    // What is being drawn is drawn to its end; then nothing comes.
    await page.clock.runFor(4000);
    const held = await standing(page);
    expect(await another(page, held, 12), name).toBe(held);
    await give();
    last = await another(page, held);
    expect(last, `after ${name}`).not.toBe(held);
  }
});

test("the control stops them, they stay stopped on the next visit of the page, and go on where they were", async ({
  page,
}) => {
  test.setTimeout(120_000);
  await homeByTheClock(page);
  const second = await another(page, await standing(page));
  await stop(page).click();
  await expect(start(page)).toBeFocused();
  await page.clock.runFor(4000);
  expect(await another(page, second, 12)).toBe(second);
  await page.evaluate(() => {
    window.history.pushState(null, "", "/legal");
    window.dispatchEvent(new PopStateEvent("popstate"));
  });
  await expect(page.locator(".rings")).toHaveCount(0);
  await page.goBack();
  await expect(async () => {
    await page.clock.runFor(200);
    await expect(start(page)).toBeVisible({ timeout: 100 });
  }).toPass();
  expect(await standing(page)).toBe(second);
  expect(await another(page, second, 12)).toBe(second);
  // Under the pointer that pressed it.
  await start(page).click();
  expect(await another(page, second)).not.toBe(second);
});

test("under reduced motion one history stands, and the control brings the next at once", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.addInitScript(() => {
    const seen = window as unknown as { frames: number };
    seen.frames = 0;
    const ask = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = (callback) => {
      seen.frames++;
      return ask(callback);
    };
  });
  await home(page, next(page));
  const first = await standing(page);
  const frames = () => page.evaluate(() => (window as unknown as { frames: number }).frames);
  const before = await frames();
  await page.waitForTimeout(6000);
  expect(await standing(page)).toBe(first);
  expect(await frames()).toBe(before);
  await next(page).click();
  expect(await standing(page)).not.toBe(first);
  // The whole of it stands: its answer and what happened, and nothing of the one before.
  const sheets = page.locator(".rings__sheet");
  await expect(page.locator(".rings__sheet[data-front] .rings__word:not([data-on])")).toHaveCount(0);
  expect(await sheets.evaluateAll((all) => all.map((s) => getComputedStyle(s).opacity).sort())).toEqual(["0", "1"]);
  expect(await page.evaluate(() => document.getAnimations().length)).toBe(0);
});

test("a reader who does not see them is told once that they come, and finds the link and the control", async ({
  page,
}) => {
  test.setTimeout(120_000);
  await homeByTheClock(page);
  const said = () => page.locator("figure:has(.rings__disc)").ariaSnapshot();
  /** All that is said but the link, which names the identifier that stands. */
  const steady = async () => (await said()).replace(/- '?link ".*\n.*\/url: .*/, "- link");
  const before = await steady();
  expect(before).toContain("one at a time");
  await another(page, await standing(page));
  expect(await steady()).toBe(before);
  await expect(page.locator(".rings__tour [aria-live], .rings__tour [role=status]")).toHaveCount(0);
});

test("what the file says of each history is what the server answers", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop-light", "the answers are the same on every window");
  test.setTimeout(300_000);
  const file = JSON.parse(
    readFileSync(join(import.meta.dirname, "..", "src", "generated", "histories", `${data.organism}.json`), "utf8"),
  ) as { histories: Written[] };
  for (const history of file.histories.map(historyFrom)) {
    const url = apiConvertUrl({ identifier: history.identifier, from: history.release });
    const answer = (await (await page.request.get(url)).json()) as ConversionResult;
    expect(historyOf(answer, history.form), `${history.identifier}, read at ${String(history.release)}`).toEqual(
      history,
    );
  }
});
