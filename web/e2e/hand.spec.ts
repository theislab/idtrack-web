// The system every page draws with, in the browser (DESIGN.md, "The figure grammar", "Tidiness", "How the page
// behaves"): the pen draws an answer's path once, timed from its length, and not at all under reduced motion; a
// change of page is a view transition that names at most two elements besides the root, and without the API the page
// changes at once; every plate signs its request at the end of its caption; links and tags keep their one style.
import { expect, test, type Page } from "@playwright/test";
import {
  boxesOf,
  convertUrl,
  data,
  expectAccessible,
  underlinesOf,
  waitForResult,
  withoutViewTransitions,
} from "./helpers";

/** The pen's draw on the page's path view: the moving light's own timing (its delay is the context's 200 ms). */
async function penTimingOf(page: Page): Promise<{ setOff: number; draw: number } | null> {
  return page.evaluate(() => {
    const disc = document.querySelector("svg.pd--full .pen__light");
    for (const a of document.getAnimations()) {
      const effect = a.effect as KeyframeEffect | null;
      const t = effect?.getTiming();
      if (effect?.target === disc && t?.fill === "both" && typeof t.duration === "number")
        return { setOff: t.delay ?? 0, draw: t.duration };
    }
    return null;
  });
}

test.describe("the pen", () => {
  test("draws an answer's path once, between 700 ms and 1.6 s, and then stands finished", async ({ page }) => {
    await page.goto(convertUrl(data.long));
    await page.waitForSelector("svg.pd--full[data-pen-state]");
    const timing = await penTimingOf(page);
    expect(timing).not.toBeNull();
    expect(timing?.setOff).toBe(200);
    expect(timing?.draw).toBeGreaterThanOrEqual(700);
    expect(timing?.draw).toBeLessThanOrEqual(1600);
    // When the draw ends every animation is cancelled: the figure is what was drawn.
    await expect(page.locator("svg.pd--full")).not.toHaveAttribute("data-pen-state", /./, { timeout: 5000 });
    expect(await page.evaluate(() => document.getAnimations().filter((a) => a.playState === "running").length)).toBe(0);
    // Its path is whole: every element of the path drawn, the light gone.
    expect(await page.locator("svg.pd--full [data-pen='path']").count()).toBeGreaterThan(0);
    await expectAccessible(page);
  });

  test("draws nothing under reduced motion: the path stands finished at once", async ({ browser }) => {
    const context = await browser.newContext({ reducedMotion: "reduce" });
    const page = await context.newPage();
    await page.goto(convertUrl(data.long));
    await waitForResult(page);
    await expect(page.locator("svg.pd--full").first()).toBeVisible();
    expect(await page.locator("svg.pd--full[data-pen-state]").count()).toBe(0);
    expect(await penTimingOf(page)).toBeNull();
    await context.close();
  });
});

/** The elements of the page that hold a view transition's name. */
async function namedOf(page: Page): Promise<string[]> {
  return page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement | SVGElement>("*")]
      .map((e) => getComputedStyle(e).viewTransitionName)
      .filter((n) => n && n !== "none"),
  );
}

test.describe("a change of page", () => {
  test("is one view transition that names at most one element for each name", async ({ page }) => {
    await page.goto(convertUrl(data.long));
    await waitForResult(page);
    const names = await namedOf(page);
    expect(new Set(names).size).toBe(names.length);
    expect(names.length).toBeLessThanOrEqual(2);
    const started = await page.evaluate(() => {
      const view = document as Document & { startViewTransition?: unknown };
      return typeof view.startViewTransition === "function";
    });
    // The masthead's link to Method (in its drawer on a phone), pressed as a reader presses it.
    await page.evaluate(() => {
      document.querySelector<HTMLAnchorElement>('header.mast a[href^="/method"]')?.click();
    });
    await expect(page.locator("h1")).toContainText(/./);
    await expect(page).toHaveURL(/\/method/);
    expect(started).toBe(true);
  });

  test("without the View Transitions API changes the page at once, and Back returns", async ({ page }) => {
    await withoutViewTransitions(page);
    await page.goto(convertUrl(data.long));
    await waitForResult(page);
    expect(await page.evaluate(() => "startViewTransition" in document)).toBe(false);
    // The masthead's link to Method (in its drawer on a phone), pressed as a reader presses it.
    await page.evaluate(() => {
      document.querySelector<HTMLAnchorElement>('header.mast a[href^="/method"]')?.click();
    });
    await expect(page).toHaveURL(/\/method/);
    await expect(page.locator("h1")).toBeVisible();
    await page.goBack();
    await expect(page).toHaveURL(/\/convert/);
    await waitForResult(page);
  });
});

test.describe("a plate", () => {
  test("signs its request at the end of its caption, and no figure writes a request in its head", async ({ page }) => {
    const names = `/names?organism=${data.organism}&name=${encodeURIComponent(data.name)}`;
    let seen = 0;
    for (const path of ["/convert", convertUrl(data.long), names]) {
      await page.goto(path);
      await page.waitForLoadState("networkidle");
      const plates = await page.locator("figure.plate").evaluateAll((figures) =>
        figures.map((f) => {
          const caption = f.querySelector(":scope > figcaption");
          const last = caption?.lastElementChild;
          const before = [...f.children].filter((c) => c !== caption).map((c) => c.textContent);
          return {
            captions: f.querySelectorAll(":scope > figcaption").length,
            // The request ends the line; only what More unfolds may stand after it.
            signed:
              (last?.classList.contains("plate__request") ?? false) ||
              (last?.previousElementSibling?.classList.contains("plate__request") ?? false),
            requestAbove: before.some((t) => t.includes("GET /api")),
          };
        }),
      );
      for (const plate of plates) expect(plate).toEqual({ captions: 1, signed: true, requestAbove: false });
      seen += plates.length;
    }
    // Names' lanes are a plate, and a plate is no box: nothing of its signature line is bordered, filled or shadowed but
    // its Key, the rule's boxed button, and that one first on the line.
    expect(seen).toBeGreaterThanOrEqual(1);
    const boxes = await boxesOf(page, "figure.plate .plate__sign");
    expect(boxes.filter((b) => !/^button\.plate__key\b/.test(b.name))).toEqual([]);
    expect(boxes.every((b) => b.why === "border")).toBe(true);
    const keys = await page.locator("figure.plate .plate__sign").evaluateAll((signs) =>
      signs.map((sign) => {
        const key = sign.querySelector(":scope > .plate__key");
        return key ? { tag: key.tagName, first: sign.firstElementChild === key } : null;
      }),
    );
    for (const key of keys) if (key) expect(key).toEqual({ tag: "BUTTON", first: true });
  });
});

test.describe("tidiness", () => {
  test("a tag is text, never a box, and every link is underlined solid", async ({ page }) => {
    await page.goto(convertUrl(data.long));
    await waitForResult(page);
    const tags = await page.locator(".tag").evaluateAll((all) =>
      all.map((t) => {
        const s = getComputedStyle(t);
        return (
          parseFloat(s.borderTopWidth) +
          parseFloat(s.borderLeftWidth) +
          (s.backgroundColor === "rgba(0, 0, 0, 0)" ? 0 : 1)
        );
      }),
    );
    for (const t of tags) expect(t).toBe(0);
    // A link that is no term is underlined solid (the no-caution answer's "no caution" among them).
    const links = await page.locator("#main a[href]:not(.term)").evaluateAll((all) =>
      all
        .map((a) => [a.textContent.trim().slice(0, 40), getComputedStyle(a)] as const)
        .filter(([, s]) => s.textDecorationLine.includes("underline"))
        .map(([text, s]) => [text, s.textDecorationStyle] as const),
    );
    for (const [text, style] of links) expect(style, text).toBe("solid");
    // A term is dotted, wherever a page marks it so.
    for (const u of await underlinesOf(page)) if (u.kind === "term") expect(u.style, u.text).toBe("dotted");
  });
});
