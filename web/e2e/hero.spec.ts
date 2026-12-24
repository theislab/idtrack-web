// The home's picture, the rings, robust: it only ever describes the organism named beside it (a switch with the new
// graph's answers slow or refused); what keeps it away is said in its caption, and asked again where the read's plan
// says so; at every size the disc is whole, clear of every word, and nothing moves when it takes the place of the
// outline the page's frame holds; a ring says its counts by pointer, by touch and by the arrow keys; the entrance ends
// at any press, never begins under reduced motion, and leaves no work behind it; and forced colours keep it readable.
import { expect, test, type Page } from "@playwright/test";
import type { HistoryResponse } from "../src/api/types";
import { followedIn, isCheckedGraph } from "../src/lib/examples";
import { appDrawn, data, graphOf, isPhone, systemColoursOf, withoutPreload } from "./helpers";

/** The graphs the server holds. */
async function organismsOf(page: Page): Promise<string[]> {
  const body = (await (await page.request.get("/api/v1/organisms")).json()) as { organisms: { organism: string }[] };
  return body.organisms.map((o) => o.organism);
}

/** Go to another organism the way the page does (its router, no reload). */
async function switchTo(page: Page, organism: string): Promise<void> {
  await page.evaluate((o) => {
    window.history.pushState(null, "", `/?organism=${o}`);
    window.dispatchEvent(new PopStateEvent("popstate"));
  }, organism);
}

const picture = (page: Page) => page.getByRole("figure").filter({ has: page.locator(".rings__disc") });
const rings = (page: Page) => page.getByRole("slider", { name: "Ensembl release" });
const state = (page: Page) => page.locator(".rings__state");

/** The picture drawn whole: its entrance over. */
async function drawn(page: Page): Promise<void> {
  await expect(page.locator(".rings__drawing[data-still]")).toHaveCount(1, { timeout: 60_000 });
}

/** Whether the server's graph holds the gene that the picture begins with: without it the rings stand alone. */
async function follows(page: Page): Promise<boolean> {
  const gene = followedIn(data.organism)?.gene;
  return gene !== undefined && (await page.request.get(`/api/v1/organisms/${data.organism}/genes/${gene}`)).ok();
}

/** A refusal of the server, as the api writes one. */
const refusal = (status: number, code: string, headers: Record<string, string> = {}) => ({
  status,
  contentType: "application/json",
  headers: { "x-request-id": "e2e", ...headers },
  body: JSON.stringify({
    error: { code, message: "Refused.", argument: null, allowed: null, details: null, request_id: "e2e" },
  }),
});

const historyOf = (organism: string) => `**/api/v1/organisms/${organism}/history*`;

test("a switch of organism never shows the previous graph's picture under the new name", async ({ page }, info) => {
  test.skip(isPhone(info), "the switch is the same on every window");
  const other = (await organismsOf(page)).find((o) => o !== data.organism);
  test.skip(!other, "the server holds one graph");
  if (!other) return;
  await page.goto(`/?organism=${data.organism}`);
  await drawn(page);
  const before = await picture(page).textContent();
  // The new graph's answer held back: meanwhile nothing of the previous graph is said or drawn.
  let release: () => void = () => undefined;
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(historyOf(other), async (route) => {
    await held;
    await route.continue();
  });
  await switchTo(page, other);
  await expect(state(page)).toHaveText("The rings are being drawn.");
  await expect(rings(page)).toHaveCount(0);
  release();
  await drawn(page);
  expect(await picture(page).textContent()).not.toBe(before);
  // Refused: said, and nothing of the previous graph.
  await page.route(historyOf(data.organism), (route) => route.fulfill(refusal(400, "unknown_organism")));
  await page.goto(`/?organism=${other}`);
  await drawn(page);
  await switchTo(page, data.organism);
  await expect(state(page)).toContainText("The picture is not drawn: the server answered 400 (unknown_organism).");
  await expect(rings(page)).toHaveCount(0);
});

test("a refusal that names its wait is said in the caption and asked again after it", async ({ page }) => {
  let first = 0;
  let answered = 0;
  await page.route(historyOf(data.organism), (route) => {
    first ||= Date.now();
    if (Date.now() - first <= 1500) return route.fulfill(refusal(503, "server_busy", { "retry-after": "2" }));
    answered++;
    return route.continue();
  });
  await page.goto(`/?organism=${data.organism}`);
  await expect(state(page)).toHaveText(
    "The picture is not drawn: the server answered 503 (server_busy). It is asked again in 2 s.",
  );
  await drawn(page);
  expect(answered).toBe(1);
  await expect(state(page)).toHaveCount(0);
});

for (const outage of ["no answer", "a maintenance page"] as const)
  test(`after ${outage}, the picture is drawn on the same page once the server answers again`, async ({ page }) => {
    let first = 0;
    let asked = 0;
    await page.route(historyOf("*"), (route) => {
      asked++;
      first ||= Date.now();
      if (Date.now() - first > 3000) return route.continue();
      if (outage === "no answer") return route.abort("connectionrefused");
      return route.fulfill({
        status: 503,
        contentType: "text/html",
        headers: { "retry-after": "4" },
        body: "<!doctype html><title>Down for maintenance</title>",
      });
    });
    let loads = 0;
    page.on("load", () => {
      loads++;
    });
    await page.goto(`/?organism=${data.organism}`);
    await expect(state(page)).toHaveText(
      `The picture is not drawn: no server answered. It is asked again in ${outage === "no answer" ? "5" : "4"} s, or as soon as the server answers.`,
    );
    await drawn(page);
    expect(asked).toBeGreaterThan(1);
    expect(loads).toBe(1);
    await expect(state(page)).toHaveCount(0);
  });

test("the server unreachable, no graph, an organism not held: each said in the caption, the question still there", async ({
  page,
}) => {
  await withoutPreload(page);
  // The server unreachable: no answer to the organisms nor to the server's load (an answer of /status would ask the
  // read again at once, and the first wait said would not be the one seen).
  await page.route("**/api/v1/organisms", (route) => route.abort());
  await page.route("**/api/v1/status", (route) => route.abort());
  await page.goto("/");
  await expect(state(page)).toHaveText(
    "The picture is not drawn: no server answered. It is asked again in 5 s, or as soon as the server answers.",
  );
  await expect(page.locator(".rings__outline")).toBeVisible();
  await expect(page.getByRole("form", { name: "Convert an identifier" })).toBeVisible();
  await page.unroute("**/api/v1/status");
  await page.unroute("**/api/v1/organisms");
  await page.route("**/api/v1/organisms", (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ organisms: [] }) }),
  );
  await page.goto("/");
  await expect(state(page)).toHaveText("The server is still loading its data. Reload this page in a minute.");
  await page.unroute("**/api/v1/organisms");
  await page.goto("/?organism=nothing");
  await expect(page.locator(".hero__note")).toContainText("No organism is called nothing here. This page asks");
  await drawn(page);
});

test("a server's fault is asked once more after 10 s, and said so; the picture is then drawn", async ({ page }) => {
  test.setTimeout(120_000);
  let asked = 0;
  await page.route(historyOf(data.organism), (route) =>
    asked++ > 0 ? route.continue() : route.fulfill(refusal(500, "internal_error")),
  );
  await page.goto(`/?organism=${data.organism}`);
  await expect(state(page)).toHaveText(
    "The picture is not drawn: the server answered 500 (internal_error). It is asked again in 10 s.",
  );
  await drawn(page);
  expect(asked).toBe(2);
  await expect(state(page)).toHaveCount(0);
});

test("a second fault of the same request keeps 'reload the page', and nothing more is asked", async ({ page }) => {
  test.setTimeout(120_000);
  let asked = 0;
  await page.route(historyOf(data.organism), (route) => {
    asked++;
    return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ not: "history" }) });
  });
  await page.goto(`/?organism=${data.organism}`);
  await expect(state(page)).toContainText("could not be read. It is asked again in 10 s.");
  await expect(state(page)).toContainText("could not be read. Reload the page to ask again.", { timeout: 30_000 });
  await page.waitForTimeout(12_000);
  expect(asked).toBe(2);
});

test("a gene that cannot be read leaves the disc without its path, and says nothing false", async ({ page }) => {
  await page.route("**/api/v1/organisms/*/genes/*", (route) => route.fulfill(refusal(404, "unknown_gene")));
  await page.goto(`/?organism=${data.organism}`);
  await drawn(page);
  await expect(page.locator(".rings__path")).toHaveCount(0);
  await expect(state(page)).toHaveCount(0);
});

const WINDOWS: [number, number][] = [
  [2560, 1440],
  [1920, 1080],
  [1680, 1050],
  [1440, 900],
  [1366, 768],
  [1280, 720],
  [1180, 820],
  [1024, 1366],
  [1024, 600],
  [960, 600],
  [900, 700],
  [844, 390],
  [820, 1180],
  [768, 1024],
  [700, 900],
  [390, 844],
  [320, 568],
];

/** What is wrong with the sheet as it stands: a disc cut off, a word under the disc, words over each other, a page
 *  wider than its window. The path's own words and the note of what is in hand lie on the disc by their nature: they are
 *  read against the others. */
async function faultsOf(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const faults: string[] = [];
    const disc = document.querySelector(".rings__disc")?.getBoundingClientRect();
    if (!disc) return ["no disc"];
    const [cx, cy, r] = [disc.x + disc.width / 2, disc.y + disc.height / 2, disc.width / 2];
    if (disc.left < 0 || disc.right > document.documentElement.clientWidth) faults.push("the disc is cut off");
    if (Math.abs(disc.width - disc.height) > 1) faults.push("the disc is no circle");
    // The counts of a ring in hand may stand over the disc's foot, on paper of their own.
    const caption = document.querySelector(".rings__caption");
    const over = caption && getComputedStyle(caption).position === "sticky" ? caption : null;
    const texts: { text: string; box: DOMRect; parent: Element }[] = [];
    // A word along the rim letter by letter: Firefox gives it one box, which ends far past its last letter.
    const lettersOf = (word: SVGTextElement) =>
      Array.from({ length: word.getNumberOfChars() }, (_, i) => {
        const { x, y, width, height } = word.getExtentOfChar(i);
        const corners = [
          [x, y],
          [x + width, y],
          [x, y + height],
          [x + width, y + height],
        ].map(([a, b]) => new DOMPoint(a, b).matrixTransform(word.getScreenCTM() ?? undefined));
        const [left, top] = [Math.min(...corners.map((c) => c.x)), Math.min(...corners.map((c) => c.y))];
        return new DOMRect(
          left,
          top,
          Math.max(...corners.map((c) => c.x)) - left,
          Math.max(...corners.map((c) => c.y)) - top,
        );
      });
    const walk = document.createTreeWalker(document.querySelector(".hero") ?? document.body, NodeFilter.SHOW_TEXT);
    while (walk.nextNode()) {
      const text = (walk.currentNode.textContent ?? "").trim();
      const parent = walk.currentNode.parentElement;
      if (!text || !parent || parent.closest(".visually-hidden, .rings__drawing")) continue;
      if (!parent.checkVisibility({ visibilityProperty: true })) continue;
      const range = document.createRange();
      range.selectNodeContents(walk.currentNode);
      const curved = parent.closest("textPath")?.closest("text");
      for (const box of curved ? lettersOf(curved) : range.getClientRects())
        if (box.width > 0) texts.push({ text, box, parent });
    }
    const ofPath = (parent: Element) => parent.closest(".rings__tour") !== null;
    for (const { text, box, parent } of texts) {
      if (box.right > document.documentElement.clientWidth + 1) faults.push(`"${text}" stands past the window`);
      if (ofPath(parent)) continue;
      // The point of the word's box nearest the disc's middle.
      const x = Math.max(box.left, Math.min(cx, box.right));
      const y = Math.max(box.top, Math.min(cy, box.bottom));
      if (!over?.contains(parent) && !parent.closest(".rings__note") && Math.hypot(x - cx, y - cy) < r + 1)
        faults.push(`"${text}" lies on the disc`);
    }
    texts.forEach((a, i) => {
      for (const b of texts.slice(i + 1)) {
        // Lines of one text stand as close as its own leading sets them; the path's words among themselves:
        // tests/histories.test.ts, to the letter.
        if (a.parent === b.parent || (ofPath(a.parent) && ofPath(b.parent))) continue;
        const wide = Math.min(a.box.right, b.box.right) - Math.max(a.box.left, b.box.left);
        const high = Math.min(a.box.bottom, b.box.bottom) - Math.max(a.box.top, b.box.top);
        if (wide > 1 && high > 6) faults.push(`"${a.text}" and "${b.text}" lie on each other`);
      }
    });
    if (document.documentElement.scrollWidth > document.documentElement.clientWidth) faults.push("the page is wider");
    return faults;
  });
}

test("at every size the disc is whole and clear of every word, with a ring in hand too", async ({ page }, info) => {
  test.skip(isPhone(info), "the windows are set here, on the desktop projects");
  test.setTimeout(300_000);
  await page.emulateMedia({ reducedMotion: "reduce" });
  const checked = isCheckedGraph(await graphOf(page));
  for (const [width, height] of WINDOWS) {
    await page.setViewportSize({ width, height });
    await page.goto(`/?organism=${data.organism}`);
    await drawn(page);
    await page.evaluate(() => document.fonts.ready.then(() => true));
    expect(await faultsOf(page), `${String(width)}x${String(height)}`).toEqual([]);
    // The other histories, each brought by the control: their words are clear of the page's.
    const next = page.getByRole("button", { name: "Next history" });
    if (checked) {
      await expect(next).toBeVisible();
      for (let i = 0; i < 6; i++) {
        await next.click();
        expect(await faultsOf(page), `${String(width)}x${String(height)}, history ${String(i + 2)}`).toEqual([]);
      }
    }
    await rings(page).focus();
    await page.keyboard.press("PageDown");
    await expect(page.locator(".rings__at")).toBeVisible();
    expect(await faultsOf(page), `${String(width)}x${String(height)}, a ring in hand`).toEqual([]);
    // From a small laptop's window on, the title, the question and the whole disc are on the first screen.
    if (width >= 960 && height >= 600) {
      const low = await page.evaluate(() =>
        Math.max(
          ...[".rings__disc", ".hero__ask", ".hero__examples"].map(
            (s) => document.querySelector(s)?.getBoundingClientRect().bottom ?? 1e6,
          ),
        ),
      );
      expect(low, `${String(width)}x${String(height)}`).toBeLessThanOrEqual(height);
    }
  }
});

test("a tablet held upright is a sheet of its own: the words, the disc across it, its key, on one screen", async ({
  page,
}, info) => {
  test.skip(isPhone(info), "the windows are set here, on the desktop projects");
  await page.emulateMedia({ reducedMotion: "reduce" });
  for (const [width, height] of WINDOWS.filter(([w, h]) => w >= 768 && h > w)) {
    await page.setViewportSize({ width, height });
    await page.goto(`/?organism=${data.organism}`);
    await drawn(page);
    const [words, disc, key] = await page.evaluate(() =>
      [".hero__question", ".rings__disc", ".rings__caption"].map(
        (s) => document.querySelector(s)?.getBoundingClientRect() ?? new DOMRect(),
      ),
    );
    const window = `${String(width)}x${String(height)}`;
    expect(disc?.top, window).toBeGreaterThan(words?.bottom ?? Infinity);
    expect(key?.top, window).toBeGreaterThan(disc?.bottom ?? Infinity);
    expect(key?.bottom, window).toBeLessThanOrEqual(height);
    expect(disc?.width, window).toBeGreaterThan(0.55 * width);
  }
});

test("the title keeps its sentence; the white stands before the question, and is never a hole", async ({
  page,
}, info) => {
  test.skip(isPhone(info), "the windows are set here, on the desktop projects");
  for (const [width, height] of WINDOWS) {
    await page.setViewportSize({ width, height });
    await page.goto(`/?organism=${data.organism}`);
    const gaps = await page.evaluate(() => {
      const box = (selector: string) => document.querySelector(selector)?.getBoundingClientRect() ?? new DOMRect();
      return {
        sentence: box(".hero__lede").top - box(".hero__title").bottom,
        question: box(".hero__ask").top - box(".hero__lede").bottom,
      };
    });
    expect(gaps.sentence, `${String(width)}x${String(height)}`).toBeLessThanOrEqual(24.5);
    expect(gaps.question, `${String(width)}x${String(height)}`).toBeGreaterThanOrEqual(16);
    if (width >= 1280) expect(gaps.question, `${String(width)}x${String(height)}`).toBeLessThanOrEqual(200.5);
  }
});

test("nothing moves from the page's frame to the drawn picture", async ({ page }) => {
  await page.addInitScript(() => {
    const seen = window as unknown as { shifts: number; discs: string[]; under: number[] };
    seen.shifts = 0;
    seen.discs = [];
    seen.under = [];
    new PerformanceObserver((list) => {
      for (const e of list.getEntries() as (PerformanceEntry & { value: number })[]) seen.shifts += e.value;
    }).observe({ type: "layout-shift", buffered: true });
    const look = () => {
      const b = document.querySelector(".rings__disc")?.getBoundingClientRect();
      const box = b ? [b.x, b.y, b.width, b.height].map((v) => Math.round(v)).join(" ") : "";
      if (box && seen.discs.at(-1) !== box) seen.discs.push(box);
      // What stands under the picture on a phone, below the window's edge, where a shift is not counted.
      const under = document.querySelector(".hero__ways")?.getBoundingClientRect().top;
      if (under !== undefined && Math.abs((seen.under.at(-1) ?? -9) - under) > 1) seen.under.push(under);
      if (performance.now() < 6000) requestAnimationFrame(look);
    };
    requestAnimationFrame(look);
  });
  await page.goto(`/?organism=${data.organism}`);
  await drawn(page);
  await page.waitForTimeout(500);
  const seen = await page.evaluate(() => {
    const { shifts, discs, under } = window as unknown as { shifts: number; discs: string[]; under: number[] };
    return { shifts, discs, under };
  });
  expect(seen.discs, "the disc's box, each time it changed").toHaveLength(1);
  expect(seen.under, "the place of the ways under it, each time it changed").toHaveLength(1);
  expect(seen.shifts).toBeLessThan(0.01);
});

test("in no frame of a window made narrower is the page wider than it", async ({ page }, info) => {
  test.skip(isPhone(info), "the windows are set here, on the desktop projects");
  await page.setViewportSize({ width: 860, height: 800 });
  await page.goto(`/?organism=${data.organism}`);
  await drawn(page);
  // One history has followed another, so that every canvas of the picture has been drawn on. (Without one the rings stand
  // alone.)
  if (await follows(page)) await expect(page.locator(".rings__sheet:not(:empty) > :nth-child(2)")).toHaveCount(2);
  await page.evaluate(() => {
    const seen = window as unknown as { over: number[]; looks: number };
    [seen.over, seen.looks] = [[], 0];
    const look = () => {
      const { scrollWidth, clientWidth } = document.documentElement;
      seen.looks++;
      if (scrollWidth > clientWidth) seen.over.push(scrollWidth - clientWidth);
      requestAnimationFrame(look);
    };
    look();
  });
  for (const width of [801, 761, 841, 761, 700, 641, 860, 390]) {
    await page.setViewportSize({ width, height: 800 });
    await page.waitForTimeout(300);
  }
  const { over, looks } = await page.evaluate(() => {
    const { over, looks } = window as unknown as { over: number[]; looks: number };
    return { over, looks };
  });
  expect(looks).toBeGreaterThan(20);
  expect(over, "how far the page was wider, frame by frame").toEqual([]);
});

test("a ring says its release and its counts: pointed at, walked by the arrow keys, let go by Escape", async ({
  page,
}, info) => {
  await page.goto(`/?organism=${data.organism}`);
  await drawn(page);
  const history = (await (
    await page.request.get(`/api/v1/organisms/${data.organism}/history`)
  ).json()) as HistoryResponse;
  const releases = history.releases.map((r) => r.release);
  const last = releases.at(-1) ?? 0;
  await expect(rings(page)).toHaveAttribute("aria-valuenow", String(last));
  await rings(page).focus();
  await page.keyboard.press("ArrowDown");
  const before = history.releases.at(-2);
  await expect(rings(page)).toHaveAttribute("aria-valuenow", String(before?.release));
  await expect(rings(page)).toHaveAttribute("aria-valuetext", new RegExp(`^Ensembl ${String(before?.release)} \\(`));
  await expect(page.locator(".rings__at")).toHaveText(`Ensembl ${String(before?.release)}`);
  const counted = (await page.locator(".rings__count").first().textContent())?.replace(/\D/g, "");
  expect(Number(counted)).toBe(before?.created);
  await page.keyboard.press("Home");
  await expect(rings(page)).toHaveAttribute("aria-valuenow", String(releases[0]));
  await page.keyboard.press("Escape");
  await expect(rings(page)).toHaveAttribute("aria-valuenow", String(last));
  // The pointer half way out, at the left of the disc; a finger on a phone, whose ring stays until a touch elsewhere.
  const box = await rings(page).boundingBox();
  if (!box) throw new Error("no disc");
  const [x, y] = [box.x + box.width / 4, box.y + box.height / 2];
  if (isPhone(info)) await rings(page).tap({ position: { x: box.width / 4, y: box.height / 2 } });
  else await page.mouse.move(x, y);
  // Its counts are in view beside it, on a phone too.
  await expect(page.locator(".rings__at")).toBeInViewport();
  await expect(page.locator(".rings__count").last()).toBeInViewport({ ratio: 1 });
  const held = Number(await rings(page).getAttribute("aria-valuenow"));
  expect(releases.indexOf(held)).toBeGreaterThan(releases.length * 0.3);
  expect(releases.indexOf(held)).toBeLessThan(releases.length * 0.55);
  if (isPhone(info)) await page.getByRole("heading", { level: 1 }).tap();
  else await page.mouse.move(2, 200);
  await expect(page.locator(".rings__at")).toHaveCount(0);
});

test("the entrance ends at a key, is seen once a page load, and what stands asks for no frame", async ({ page }) => {
  await page.addInitScript(() => {
    const seen = window as unknown as { frames: number };
    seen.frames = 0;
    const ask = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = (callback) => {
      seen.frames++;
      return ask(callback);
    };
  });
  await page.goto(`/?organism=${data.organism}`);
  await appDrawn(page);
  await expect(page.locator(".rings__drawing")).toBeVisible({ timeout: 60_000 });
  await page.keyboard.press("Shift");
  await expect(page.locator(".rings__drawing[data-still]")).toHaveCount(1, { timeout: 1000 });
  // Somebody writes: no other history comes, and nothing is drawn.
  await page.locator('.hero__ask input[name="id"]').focus();
  await page.waitForTimeout(1000);
  const frames = await page.evaluate(() => (window as unknown as { frames: number }).frames);
  await page.waitForTimeout(2000);
  expect(await page.evaluate(() => (window as unknown as { frames: number }).frames)).toBe(frames);
  // Away and back in the same page load: the disc stands at once.
  await page.evaluate(() => {
    window.history.pushState(null, "", "/legal");
    window.dispatchEvent(new PopStateEvent("popstate"));
  });
  await expect(page.locator(".rings")).toHaveCount(0);
  await page.goBack();
  await expect(page.locator(".rings__drawing")).toHaveCount(1);
  await expect(page.locator(".rings__drawing")).toHaveAttribute("data-still", "", { timeout: 300 });
});

test("reduced motion shows the finished picture at once", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.addInitScript(() => {
    const seen = window as unknown as { moved: boolean };
    seen.moved = false;
    new MutationObserver(() => {
      const drawing = document.querySelector(".rings__drawing");
      if (drawing && !drawing.hasAttribute("data-still")) seen.moved = true;
    }).observe(document, { childList: true, subtree: true });
  });
  await page.goto(`/?organism=${data.organism}`);
  await drawn(page);
  expect(await page.evaluate(() => (window as unknown as { moved: boolean }).moved)).toBe(false);
});

test("on paper the path wipes nothing of the disc under it: its canvas is a group of its own", async ({ page }) => {
  test.skip(!(await follows(page)), "the graph does not hold the gene that is followed");
  await page.goto(`/?organism=${data.organism}`);
  await expect(page.locator(".rings__drawing[data-still]")).toHaveCount(1, { timeout: 60_000 });
  await page.emulateMedia({ media: "print" });
  const over = page.locator(".rings__drawing ~ * canvas");
  expect(await over.count()).toBeGreaterThan(0);
  for (const canvas of await over.all())
    expect(await canvas.evaluate((element) => Number(getComputedStyle(element).opacity))).toBeLessThan(1);
});

test("in forced colours of a dark scheme the rings take the system's colours, not the dark theme's own", async ({
  page,
}, info) => {
  test.skip(!info.project.name.startsWith("desktop-light"), "the scheme is set here");
  await page.emulateMedia({ forcedColors: "active", colorScheme: "dark", reducedMotion: "reduce" });
  await page.goto(`/?organism=${data.organism}`);
  await drawn(page);
  // Every inked pixel is a mix of the system's colours: its text colour laid on its ground, its grey text (the
  // retirements) on either; the sides of the line and the marks' lengths still tell the kinds apart.
  if (await follows(page)) {
    const path = await systemColoursOf(page.locator(".rings__sheet[data-front] .rings__path"));
    expect(path.inked).toBeGreaterThan(200);
    expect(path.coloured / path.inked, "pixels of the path in a colour of the site").toBeLessThan(0.01);
  }
  const seen = await systemColoursOf(page.locator(".rings__canvas"));
  expect(seen.inked).toBeGreaterThan(1000);
  expect(seen.coloured / seen.inked, "pixels of a colour of the site").toBeLessThan(0.01);
  expect(seen.greyText, "the retirements in the grey text").toBeGreaterThan(0);
});
