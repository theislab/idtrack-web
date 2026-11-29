// The home: one picture of the graph in view, a headline, a sentence and two calls to action, nothing else to press;
// its picture menu. The Convert page before a conversion: its title, the form with examples from the showcase (the
// journeys of the graph are Explore's, e2e/journeys.spec.ts). An example converts a journey of the showcase that
// travels; a conversion turns the page into the answer under the form in one row, the answer on the first screen; the
// strip above an answer that is a case steps through the cases.
import { expect, test, type Page } from "@playwright/test";
import type { ConversionResult, ShowcaseResponse } from "../src/api/types";
import { isCaseKind } from "../src/lib/home/caseKinds";
import { caseHref, caseQueryOf } from "../src/lib/home/links";
import { convolutedAnswers } from "../src/lib/hero/cordsModel";
import { convertUrl, data, expectAccessible, shot, waitForResult } from "./helpers";

async function showcaseOf(page: Page, organism: string): Promise<ShowcaseResponse> {
  return (await (await page.request.get(`/api/v1/organisms/${organism}/showcase`)).json()) as ShowcaseResponse;
}

/** The api requests a page makes that convert (the home converts nothing itself). */
function conversionsAsked(page: Page): string[] {
  const asked: string[] = [];
  page.on("request", (r) => {
    if (/\/api\/v1\/organisms\/[^/]+\/convert(\?|$)/.test(r.url())) asked.push(r.url());
  });
  return asked;
}

/** Whether the hero's words, as seen, are the same pixels with the picture and without it: nothing of the picture lies
 *  under a word. The picture is drawn whole first (the renderer counts its frames, a 2D drawing its finished drawings,
 *  on the field: `data-frames`). */
async function wordsClearOfPicture(page: Page): Promise<boolean> {
  await expect(page.locator(".hero2__field[data-mode] canvas")).toHaveCount(1, { timeout: 30_000 });
  await expect
    .poll(async () => page.locator(".hero2__field").getAttribute("data-frames"), { timeout: 60_000 })
    .toMatch(/^[1-9]/);
  const box = await page.evaluate(() => {
    const words = document.querySelector(".hero2__words");
    if (!words) return null;
    const range = document.createRange();
    const boxes = [...words.children].flatMap((child) =>
      child.classList.contains("hero2__actions")
        ? [...child.children].map((c) => c.getBoundingClientRect())
        : (range.selectNodeContents(child), [range.getBoundingClientRect()]),
    );
    const seen = boxes.filter((b) => b.width > 0 && b.height > 0);
    const x = Math.max(0, Math.min(...seen.map((b) => b.left)) - 4);
    const y = Math.max(0, Math.min(...seen.map((b) => b.top)) - 4);
    return {
      x,
      y,
      width: Math.max(...seen.map((b) => b.right)) + 4 - x,
      height: Math.max(...seen.map((b) => b.bottom)) + 4 - y,
    };
  });
  if (!box) return false;
  const withPicture = await page.screenshot({ clip: box, animations: "disabled" });
  await page.locator(".hero2__field canvas").evaluate((c: HTMLElement) => (c.style.visibility = "hidden"));
  const without = await page.screenshot({ clip: box, animations: "disabled" });
  await page.locator(".hero2__field canvas").evaluate((c: HTMLElement) => (c.style.visibility = ""));
  return withPicture.equals(without);
}

test("the home is one picture: a headline, a sentence, two calls to action, nothing else to press", async ({
  page,
}, info) => {
  const asked = conversionsAsked(page);
  // The home of the graph under test (a server of several graphs shows the first by default).
  await page.goto(`/?organism=${data.organism}`);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(/^Every gene id\s*has a history\.$/);
  const hero = page.locator(".hero2");
  // Exactly two controls in the hero: Convert, and the documentation.
  const controls = hero.locator("a[href], button, input, select, textarea, [tabindex]:not([tabindex='-1'])");
  await expect(controls).toHaveCount(2);
  await expect(hero.getByRole("link", { name: "Convert an identifier" })).toHaveAttribute(
    "href",
    new RegExp(`^/convert\\?organism=`),
  );
  await expect(hero.getByRole("link", { name: /Read the documentation/ })).toBeVisible();
  // The picture is hidden from assistive technology; its caption names what is drawn and the endpoint it comes from.
  await expect(hero.locator(".hero2__field")).toHaveAttribute("aria-hidden", "true");
  await expect(hero.locator(".hero2__caption")).toContainText(`GET /api/v1/organisms/${data.organism}/lineages`, {
    timeout: 30_000,
  });
  const fit = await page.evaluate(() => {
    const box = document.querySelector(".hero2")?.getBoundingClientRect();
    return {
      bottom: (box?.bottom ?? 0) + window.scrollY,
      viewport: window.innerHeight,
      wide: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
    };
  });
  expect(fit.bottom).toBeLessThanOrEqual(fit.viewport + 1);
  expect(fit.wide).toBe(false);
  expect(await wordsClearOfPicture(page), "no line of the picture crosses a word").toBe(true);
  await expectAccessible(page);
  await shot(page, info, "01-home");
  expect(asked, "the home converts nothing").toEqual([]);
});

test("the home's caption keeps its request: where its one line would wrap, the journey's words go, never the request", async ({
  page,
}, info) => {
  test.skip((info.project.use.viewport?.width ?? 0) < 1366, "the caption keeps to one line from 1,366 px");
  await page.goto(`/?organism=${data.organism}`);
  const caption = page.locator(".hero2__caption");
  await expect(caption.locator(".hero2__said:not(.hero2__said--pending)")).toHaveCount(1, { timeout: 60_000 });
  // The claim is widened until the line, without the journey's entry, has 10 px to spare: the request must stay.
  const visit = await page.evaluate(() => {
    const c = document.querySelector<HTMLElement>(".hero2__caption");
    const claim = document.querySelector<HTMLElement>(".hero2__claim");
    const entry = document.querySelector<HTMLElement>(".hero2__visit");
    if (!c || !claim) return null;
    const style = getComputedStyle(c);
    const room = c.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
    const fit = c.getAttribute("data-fit");
    c.removeAttribute("data-fit");
    if (entry) entry.style.display = "none";
    c.style.flexWrap = "nowrap";
    c.style.width = "max-content";
    const natural = c.scrollWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
    c.style.flexWrap = "";
    c.style.width = "";
    if (entry) entry.style.display = "";
    if (fit) c.setAttribute("data-fit", fit);
    claim.style.paddingRight = `${String(Math.max(0, room - natural - (entry ? 10 : -40)))}px`;
    window.dispatchEvent(new Event("resize"));
    return entry !== null;
  });
  expect(visit).not.toBeNull();
  await expect(caption.locator(".hero2__source")).toBeVisible();
  await expect(caption.locator(".hero2__source")).toHaveText(`GET /api/v1/organisms/${data.organism}/lineages`);
  if (visit) {
    // With the journey's entry let go, the line is one line again.
    await expect(caption).toHaveAttribute("data-fit", "visit");
    const height = await caption.evaluate(
      (c) => c.getBoundingClientRect().height / parseFloat(getComputedStyle(c).lineHeight),
    );
    expect(height).toBeLessThanOrEqual(1.5);
  }
});

test("in forced colours of a dark scheme the pictures take the system's colours, not the dark theme's own", async ({
  page,
}, info) => {
  test.skip(!info.project.name.startsWith("desktop-light"), "the scheme is set here");
  await page.emulateMedia({ forcedColors: "active", colorScheme: "dark", reducedMotion: "reduce" });
  for (const picture of ["lineages", "rings"] as const) {
    await page.goto("/privacy");
    await page.evaluate((p) => {
      if (p === "lineages") window.localStorage.removeItem("idtrack-hero");
      else window.localStorage.setItem("idtrack-hero", p);
    }, picture);
    await page.goto(`/?organism=${data.organism}`);
    const field = page.locator(".hero2__field");
    await expect(field).toHaveAttribute("data-picture", picture);
    await expect.poll(async () => field.getAttribute("data-frames"), { timeout: 60_000 }).toMatch(/^[1-9]/);
    test.skip((await field.getAttribute("data-mode")) !== "canvas2d", "the pixels are read from a 2D still");
    // Every inked pixel is a mix of the system's colours (its text colour laid on its ground; its grey text, a thread
    // of the context and the rings' retirements, on either): none of the dark theme's indigo ramp or silver.
    const seen = await field.locator("canvas").evaluate((canvas: HTMLCanvasElement) => {
      const system = (name: string) => {
        const probe = document.body.appendChild(document.createElement("span"));
        probe.style.color = name;
        const rgb = (getComputedStyle(probe).color.match(/\d+/g) ?? []).slice(0, 3).map(Number);
        probe.remove();
        return rgb;
      };
      const [text, ground, grey] = ["CanvasText", "Canvas", "GrayText"].map(system);
      // The distance of a colour from the mixes of two colours (the segment between them).
      const off = (p: number[], a: number[], b: number[]) => {
        const d = a.map((v, k) => (b[k] ?? 0) - v);
        const t = Math.max(
          0,
          Math.min(
            1,
            d.reduce((s, v, k) => s + v * ((p[k] ?? 0) - (a[k] ?? 0)), 0) / (d.reduce((s, v) => s + v * v, 0) || 1),
          ),
        );
        return Math.hypot(...p.map((v, k) => v - ((a[k] ?? 0) + t * (d[k] ?? 0))));
      };
      const data = canvas.getContext("2d")?.getImageData(0, 0, canvas.width, canvas.height).data ?? [];
      let inked = 0;
      let coloured = 0;
      let greyText = 0;
      for (let i = 0; i < data.length; i += 16) {
        if ((data[i + 3] ?? 0) < 30) continue;
        inked++;
        const p = [data[i] ?? 0, data[i + 1] ?? 0, data[i + 2] ?? 0];
        if (text && ground && grey) {
          if (Math.hypot(...p.map((v, k) => v - (grey[k] ?? 0))) < 24) greyText++;
          if (Math.min(off(p, ground, text), off(p, ground, grey), off(p, text, grey)) > 24) coloured++;
        }
      }
      return { inked, coloured, greyText };
    });
    expect(seen.inked, picture).toBeGreaterThan(1000);
    expect(seen.coloured / seen.inked, `${picture}: pixels of a colour of the site`).toBeLessThan(0.01);
    if (picture === "rings") expect(seen.greyText, "the rings' retirements in the grey text").toBeGreaterThan(0);
  }
});

test("the home's picture menu offers three pictures and keeps the choice", async ({ page }) => {
  // The home of the graph under test (a server of several graphs shows the first by default).
  await page.goto(`/?organism=${data.organism}`);
  const button = page.getByRole("button", { name: /^Home page picture: / });
  await button.click();
  const menu = page.getByRole("menu", { name: "Home page picture" });
  await expect(menu.getByRole("menuitemradio")).toHaveCount(3);
  await expect(menu.getByRole("menuitemradio", { checked: true })).toHaveText("Lineages through the releases");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await expect(menu).toBeHidden();
  await expect(button).toBeFocused();
  await expect(page.locator(".hero2__field")).toHaveAttribute("data-picture", "rings");
  await expect(page.locator(".hero2__caption")).toContainText(`GET /api/v1/organisms/${data.organism}/history`, {
    timeout: 30_000,
  });
  await page.reload();
  await expect(page.locator(".hero2__field")).toHaveAttribute("data-picture", "rings");
  await page.goto("/method");
  await expect(page.getByRole("button", { name: /^Home page picture: / })).toHaveCount(0);
});

test("the convoluted journeys: the showcase's answers as knotted cords, inside the column and clear of every word", async ({
  page,
}, info) => {
  await page.addInitScript(() => {
    window.localStorage.setItem("idtrack-hero", "cords");
  });
  await page.goto(`/?organism=${data.organism}`);
  const field = page.locator(".hero2__field");
  await expect(field).toHaveAttribute("data-picture", "cords");
  await expect(page.locator(".hero2__caption")).toContainText(`GET /api/v1/organisms/${data.organism}/showcase`, {
    timeout: 30_000,
  });
  // A showcase with no answer to draw (the small test graph: its journeys, found on the whole graph, reach nothing in
  // it) is said in the caption and on the field; every other is drawn.
  const answers = convolutedAnswers(await showcaseOf(page, data.organism), 18);
  if (answers.length === 0) {
    await expect(field).toHaveAttribute("data-mode", "none");
    await expect(page.locator(".hero2__caption")).toContainText("holds no answer with a path to draw.");
    await expect(field.locator("canvas")).toHaveCount(0);
    await expectAccessible(page);
    return;
  }
  await expect(field).toHaveAttribute("data-mode", /^(webgl2|canvas2d)$/);
  // The text alternative counts what is drawn in at most 120 words and names the journey this visit follows, one of
  // the showcase's most convoluted answers.
  const words = (await page.locator(".hero2__figure > p.visually-hidden").textContent()) ?? "";
  expect(words.trim().split(/\s+/).length).toBeLessThanOrEqual(120);
  expect(answers.some((r) => words.includes(`journey this visit follows is ${r.query_id} `))).toBe(true);
  // The scale's words stand inside the content column and clear of the headline, the sentence and the two actions.
  await page.waitForTimeout(500);
  const clashes = await page.evaluate(() => {
    const words = document.querySelector(".hero2__words");
    const style = words ? getComputedStyle(words) : null;
    const box = words?.getBoundingClientRect();
    const left = (box?.left ?? 0) + parseFloat(style?.paddingLeft ?? "0");
    const right = (box?.right ?? window.innerWidth) - parseFloat(style?.paddingRight ?? "0");
    const boxes = [...document.querySelectorAll(".hero2__words > *")].map((w) => {
      const range = document.createRange();
      range.selectNodeContents(w);
      return range.getBoundingClientRect();
    });
    const labels = [...document.querySelectorAll<HTMLElement>(".hero2__scale-end, .hero2__scale-change")].filter(
      (l) => Number(getComputedStyle(l).opacity) > 0,
    );
    const out: string[] = [];
    if (!labels.length) out.push("no scale drawn");
    for (const l of labels) {
      const r = l.getBoundingClientRect();
      if (r.left < left - 0.5 || r.right > right + 0.5) out.push(`${l.textContent} outside the column`);
      for (const b of boxes)
        if (r.left < b.right && r.right > b.left && r.top < b.bottom && r.bottom > b.top)
          out.push(`${l.textContent} over the words`);
    }
    return out;
  });
  expect(clashes).toEqual([]);
  await expectAccessible(page);
  await shot(page, info, "01-home-cords");
});

test("the Convert page: its title and the form", async ({ page }, info) => {
  const asked = conversionsAsked(page);
  await page.goto(`/convert?organism=${data.organism}`);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Convert an identifier");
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
    top: (document.querySelector("[data-result] h2")?.getBoundingClientRect().top ?? 1e6) + window.scrollY,
    height: window.innerHeight,
  }));
}

test("a conversion from the hero: the hero gives way to the answer under the form in one row", async ({
  page,
}, info) => {
  await page.goto(`/convert?organism=${data.organism}`);
  const form = page.getByRole("form", { name: "Conversion" });
  await form.getByLabel("Identifier").fill(data.symbol.identifier);
  // Every setting is folded in one line that says them, and opens on a press.
  const fold = form.getByRole("button", { name: /^Settings/ });
  await expect(fold).toHaveAttribute("aria-expanded", "false");
  await fold.click();
  await expect(form.getByLabel("To release")).toBeVisible();
  await form.getByRole("button", { name: "Convert" }).click();
  await waitForResult(page);
  await expect(page.locator(".convert-landing")).toHaveCount(0);
  // No page intro over the answer: the page's name, the form folded into the verdict's query (its settings and Edit),
  // then the answer, on the first screen.
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Convert");
  await expect(page.locator(".page--convert .lede")).toHaveCount(0);
  await expect(page.locator(".convert-form--compact")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Edit the conversion" })).toHaveAttribute("aria-expanded", "false");
  await expect(page.locator("[data-result] h2").first()).toBeFocused();
  const { top, height } = await answerTop(page);
  expect(top).toBeLessThan(height * 0.6);
  await shot(page, info, "03-hero-gave-way");
});

test("a link to an answer opens on the answer: the form folded into its query", async ({ page }, info) => {
  await page.goto(convertUrl(data.symbol));
  await waitForResult(page);
  const { top, height } = await answerTop(page);
  expect(top).toBeLessThan(height * 0.6);
  await expectAccessible(page);
  await shot(page, info, "03b-link-opens-on-answer");
});

test("a case's answer: the strip above it names the case and steps to the next", async ({ page }) => {
  const showcase = await showcaseOf(page, data.organism);
  // Every case of the showcase is in the tour, whatever its kind.
  const cases = showcase.cases.filter(
    (c): c is (typeof showcase.cases)[number] & { result: ConversionResult } => c.result !== null && isCaseKind(c.kind),
  );
  test.skip(cases.length === 0, "the server holds no cases for this graph (another graph than they were checked on)");
  const first = cases[0];
  if (!first) return;
  await page.goto(caseHref(caseQueryOf(data.organism, first.query)));
  await waitForResult(page);
  const tour = page.getByRole("navigation", { name: "The cases of this graph" });
  await expect(tour).toContainText(`Case 1 of ${cases.length}`);
  if (cases.length > 1) {
    await tour.getByRole("link", { name: /Next/ }).click();
    await waitForResult(page);
    await expect(page).toHaveURL(new RegExp(`id=${encodeURIComponent(cases[1]?.query.identifier ?? "")}`));
    await expect(tour).toContainText(`Case 2 of ${cases.length}`);
  }
  await expectAccessible(page);
});

test("a showcase the server refuses: the form still converts", async ({ page }, info) => {
  const asked = conversionsAsked(page);
  await page.route("**/api/v1/organisms/*/showcase", (route) =>
    route.fulfill({
      status: 429,
      headers: { "content-type": "application/json", "retry-after": "30" },
      body: JSON.stringify({
        error: {
          code: "rate_limited",
          message: "Too many requests from this client: wait 30 seconds.",
          argument: null,
          allowed: null,
          details: null,
          request_id: "e2e",
        },
      }),
    }),
  );
  await page.goto(`/convert?organism=${data.organism}`);
  await expect(page.getByRole("form", { name: "Conversion" })).toBeVisible();
  await expectAccessible(page);
  await shot(page, info, "04-start-showcase-refused");
  expect(asked).toEqual([]);
});
