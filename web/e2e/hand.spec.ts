// The system every page draws with, in the browser (DESIGN.md, "The figure grammar", "Tidiness", "How the page
// behaves"): a change of page is one crossfade that carries nothing over, the page in view stands until the next can be
// drawn, and without view transitions the page changes at once; no figure writes a request of the API; links and tags
// keep their one style; what was asked is kept for Back; and a finger is no mouse.
import { expect, test, type Page } from "@playwright/test";
import { boxesOf, convertUrl, data, waitForResult, withoutViewTransitions } from "./helpers";

/** Presses the masthead's link to a page (in its card on a phone). */
const pressSection = (page: Page, path: string) =>
  page.evaluate((to) => {
    document.querySelector<HTMLAnchorElement>(`header.mast a[href^="${to}"]`)?.click();
  }, path);

test.describe("a change of page", () => {
  test("is one crossfade of the whole window, and carries nothing of the old page over the new one", async ({
    page,
  }) => {
    // What the browser moves while a page turns, read once its pictures are taken.
    await page.addInitScript(() => {
      const turns: string[][] = [];
      (window as unknown as { turns: typeof turns }).turns = turns;
      const start = document.startViewTransition.bind(document);
      document.startViewTransition = ((update: () => void) => {
        const turn = start(update);
        void turn.ready.then(() => {
          turns.push(
            document
              .getAnimations()
              .map((a) => (a.effect as KeyframeEffect | null)?.pseudoElement ?? "")
              .filter((name) => name.startsWith("::view-transition") && !name.endsWith("(root)")),
          );
        });
        return turn;
      }) as typeof document.startViewTransition;
    });
    await page.goto(convertUrl(data.long));
    await waitForResult(page);
    await pressSection(page, "/docs");
    await expect(page).toHaveURL(/\/docs/);
    await expect.poll(() => page.evaluate(() => (window as unknown as { turns: string[][] }).turns)).toEqual([[]]);
  });

  for (const reducedMotion of ["no-preference", "reduce"] as const)
    test(`keeps the page in view while the next one's code is on its way (motion: ${reducedMotion})`, async ({
      page,
    }) => {
      await page.emulateMedia({ reducedMotion });
      let come: () => void = () => undefined;
      const held = new Promise<void>((resolve) => (come = resolve));
      await page.route(/\/assets\/DocsPage-[^/]*\.js$/, async (route) => {
        await held;
        await route.continue();
      });
      await page.goto("/convert");
      await page.waitForLoadState("networkidle");
      const title = await page.locator("h1").innerText();
      await pressSection(page, "/docs");
      await expect(page.locator('.mast__wait[data-wait="on"]')).toHaveCount(1);
      // Longer than the browser or React would hold an empty page back.
      await page.waitForTimeout(800);
      expect(await page.locator("h1").innerText()).toBe(title);
      come();
      await expect(page).toHaveURL(/\/docs/);
      await expect(page.locator("h1")).not.toHaveText(title);
      await expect(page.locator('.mast__wait[data-wait="on"]')).toHaveCount(0);
    });

  test("without the View Transitions API changes the page at once, and Back returns", async ({ page }) => {
    await withoutViewTransitions(page);
    await page.goto(convertUrl(data.long));
    await waitForResult(page);
    expect(await page.evaluate(() => "startViewTransition" in document)).toBe(false);
    await pressSection(page, "/docs");
    await expect(page).toHaveURL(/\/docs/);
    await expect(page.locator("h1")).toBeVisible();
    await page.goBack();
    await expect(page).toHaveURL(/\/convert/);
    await waitForResult(page);
  });
});

test.describe("a plate", () => {
  test("has one caption, and no figure writes a request of the API", async ({ page }) => {
    const names = `/names?organism=${data.organism}&name=${encodeURIComponent(data.name)}`;
    let seen = 0;
    for (const path of ["/convert", convertUrl(data.long), names]) {
      await page.goto(path);
      await page.waitForLoadState("networkidle");
      const plates = await page.locator("figure.plate").evaluateAll((figures) =>
        figures.map((f) => {
          return {
            captions: f.querySelectorAll(":scope > figcaption").length,
            request: f.textContent.includes("/api/v1"),
          };
        }),
      );
      for (const plate of plates) expect(plate).toEqual({ captions: 1, request: false });
      seen += plates.length;
    }
    // Names' lanes are a plate, and a plate is no box: nothing of its signature line is bordered, filled or shadowed but
    // its boxed buttons, the Key first on the line and then the picture's menu.
    expect(seen).toBeGreaterThanOrEqual(1);
    const boxes = await boxesOf(page, "figure.plate .plate__sign");
    expect(boxes.filter((b) => !/^button\.(plate__key|menu__trigger)\b/.test(b.name))).toEqual([]);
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
    // A link is underlined solid.
    const links = await page.locator("#main a[href]").evaluateAll((all) =>
      all
        .map((a) => [a.textContent.trim().slice(0, 40), getComputedStyle(a)] as const)
        .filter(([, s]) => s.textDecorationLine.includes("underline"))
        .map(([text, s]) => [text, s.textDecorationStyle] as const),
    );
    for (const [text, style] of links) expect(style, text).toBe("solid");
  });
});

test("Back finds the question as it was asked, on the home and on Convert", async ({ page }) => {
  for (const path of ["/", "/convert"]) {
    await page.goto(path);
    await page.waitForLoadState("networkidle");
    const field = page.getByLabel("Identifier", { exact: true });
    await field.fill(data.symbol.identifier);
    await page.getByRole("button", { name: /^Written at/ }).click();
    await page.locator(".picker__field").fill("84");
    await page.locator(".picker__field").press("Enter");
    await field.press("Enter");
    await waitForResult(page);
    await page.goBack();
    await expect(field, path).toHaveValue(data.symbol.identifier);
    await expect(page.getByRole("button", { name: /^Written at/ }), path).toContainText("84");
  }
});

test("the word of a section that has no page of its own leads to its first page", async ({ page }) => {
  await page.goto("/explore");
  await expect(page).toHaveURL(/\/names(\?|$)/);
});

test("a title that is read takes the focus without a ring", async ({ page }) => {
  await page.goto(`/names?name=${data.symbol.identifier}`);
  const title = page.locator("main h1").first();
  await expect(title).toBeVisible();
  await page.keyboard.press("Tab");
  await title.evaluate((h1: HTMLElement) => {
    h1.tabIndex = -1;
    h1.focus();
  });
  await expect(title).toBeFocused();
  expect(await title.evaluate((h1) => getComputedStyle(h1).outlineStyle)).toBe("none");
});

test.describe("on a tablet", () => {
  test.use({ viewport: { width: 1024, height: 768 }, hasTouch: true });

  test("a choice opened by a finger leaves the keyboard down, its words in the middle of their rows", async ({
    page,
  }) => {
    await page.goto("/convert");
    await page.waitForLoadState("networkidle");
    const button = page.getByRole("button", { name: /^Written at/ });
    const field = page.locator(".picker__field");
    await button.tap();
    await expect(page.locator(".surface.picker")).toBeFocused();
    const off = await page
      .locator(".picker__option")
      .nth(3)
      .evaluate((option) => {
        const [row, words] = [option, option.firstElementChild ?? option].map((e) => e.getBoundingClientRect());
        return row && words ? Math.abs((row.top + row.bottom) / 2 - (words.top + words.bottom) / 2) : Infinity;
      });
    expect(off).toBeLessThanOrEqual(1);
    await page.keyboard.press("Escape");
    await expect(button).toBeFocused();
    // From the keys the field takes what is typed at once.
    await page.keyboard.press("Enter");
    await expect(field).toBeFocused();
  });
});

test("an (i) stands at one distance from its word, and in the middle of its capitals", async ({ page }) => {
  await page.goto(convertUrl(data.symbol));
  await waitForResult(page);
  const places = await page.locator(".answer .info").evaluateAll((marks) =>
    marks.flatMap((mark) => {
      const disc = mark.querySelector("svg")?.getBoundingClientRect();
      const root = mark.closest(".info-root");
      const before = root?.previousSibling;
      if (!disc || !root || !before || (before instanceof Element && before.matches(".surface-root"))) return [];
      const range = document.createRange();
      range.selectNodeContents(before);
      // The words on the mark's own line: what stands under them is no neighbour of it.
      const middle = (disc.top + disc.bottom) / 2;
      const words = [...range.getClientRects()]
        .filter((r) => r.width > 1 && r.top < middle && r.bottom > middle)
        .at(-1);
      return words ? [disc.left - words.right] : [];
    }),
  );
  expect(places.length).toBeGreaterThan(2);
  for (const place of places) expect(Math.abs(place - 8)).toBeLessThanOrEqual(0.6);
});
