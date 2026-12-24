// The masthead and the footer (DESIGN.md, "The masthead and the footer"): one row in one place on every page at every
// width; the name IDTrack, the five sections in words from 768 px and in a sheet under it, the organism in view whole,
// every target large enough; the ways of working under Convert and Explore, opened by a press or a key, with what is in
// hand; "Server busy" only while a search would wait; the footer's two lines, alike on every page,
// from which the server's load opens.
import { expect, test, type Page } from "@playwright/test";
import {
  appDrawn,
  chooseOrganism,
  convertUrl,
  data,
  expectAccessible,
  goTo,
  isPhone,
  openServerLoad,
  organismsOf,
  organismTitle,
  waitForResult,
  settled,
  withLoad,
} from "./helpers";
import { chipName, comingOrganisms } from "../src/lib/organismNames";

const SECTIONS = ["Convert", "Explore", "Docs", "API", "About"];
const IN_ONE_GRAPH = ["/", "/convert", "/batch", "/join", "/names", "/organisms", `/organisms/${data.organism}`];

const fontsReady = (page: Page) =>
  page.evaluate(async () => {
    await document.fonts.ready;
  });

/** The row as it stands: the boxes of its parts, and what is wrong with them. */
const row = (page: Page) =>
  page.evaluate(() => {
    const shown = (e: Element) => e.getBoundingClientRect().width > 0;
    const mast = document.querySelector(".mast");
    const parts = [
      ...document.querySelectorAll(
        ".mast__brand, .mast__nav .mast__link, .mast__tools > :not(:has(.menu__trigger), .mast__menu), .mast__tools .menu__trigger, .mast__menu > button",
      ),
    ].filter(shown);
    const boxes = parts.map((e) => {
      const r = e.getBoundingClientRect();
      const name = (e.getAttribute("aria-label") ?? e.textContent).trim().slice(0, 24);
      // A glyph's target reaches past the column's edge, so that the glyph itself stands on it.
      const ink = (e.matches(".mast__glyph") ? e.querySelector("svg") : null)?.getBoundingClientRect() ?? r;
      return {
        name,
        left: r.left,
        right: r.right,
        end: ink.right,
        top: r.top,
        height: r.height,
        cut: e.scrollWidth - e.clientWidth,
      };
    });
    const pressed = parts
      .filter((e) => e.matches("a, button"))
      .map((e) => {
        const r = e.getBoundingClientRect();
        return Math.min(r.height, Math.max(r.width, e.matches(".mast__brand, .mast__link") ? r.height : 0));
      });
    return {
      boxes,
      least: Math.min(...pressed),
      height: mast?.getBoundingClientRect().height ?? 0,
      sideways: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    };
  });

test.describe("the row", () => {
  test("stands whole at every width for every organism: nothing cut, nothing over another, the name IDTrack in it", async ({
    page,
  }, info) => {
    test.skip(!info.project.name.startsWith("desktop-light"), "the widths are set here; the theme changes none");
    test.setTimeout(240_000);
    const wrong: string[] = [];
    for (const organism of await organismsOf(page.request)) {
      await page.goto(`/batch?organism=${organism}`);
      await expect(page.locator(".mast__organism:not(.mast__organism--waiting)")).toBeVisible();
      await fontsReady(page);
      for (const width of [320, 340, 360, 390, 480, 640, 641, 700, 767, 768, 800, 900, 1023, 1024, 1280, 1440, 1920]) {
        await page.setViewportSize({ width, height: 800 });
        // The name takes its short form where the row is narrow.
        await expect(page.locator(".mast__tools > .mast__organism")).toContainText(chipName(organism, width < 1024));
        // What the page draws by its own width is drawn again for this one.
        await settled(page);
        const m = await row(page);
        const where = `${organism} at ${String(width)} px`;
        if (m.sideways > 0) wrong.push(`${where}: the page scrolls ${String(m.sideways)} px sideways`);
        if (m.height > 64.5) wrong.push(`${where}: the row is ${String(m.height)} px tall`);
        const last = m.boxes[m.boxes.length - 1];
        const edge = width >= 768 ? 23.5 : 15.5;
        if ((m.boxes[0]?.left ?? 0) < edge || (last?.end ?? 0) > width - edge) wrong.push(`${where}: past the edges`);
        for (const [i, b] of m.boxes.entries()) {
          const next = m.boxes[i + 1];
          if (b.cut > 0) wrong.push(`${where}: "${b.name}" is cut by ${String(b.cut)} px`);
          if (next && b.right > next.left + 0.5) wrong.push(`${where}: "${b.name}" runs into "${next.name}"`);
        }
        await expect(page.locator(".mast__name")).toBeVisible();
        const words = await page.locator(".mast__nav .mast__link:visible").allTextContents();
        if (words.join() !== (width >= 768 ? SECTIONS.join() : ""))
          wrong.push(`${where}: the sections are ${words.join()}`);
        if (await page.getByRole("button", { name: "Menu", exact: true }).isVisible())
          if (width >= 768) wrong.push(`${where}: a button of the sections beside the sections`);
      }
    }
    expect(wrong).toEqual([]);
  });

  test("keeps its parts in one place on every page, and names the organism on those that work in one graph", async ({
    page,
  }, info) => {
    test.skip(!info.project.name.startsWith("desktop-light"), "the widths are set here; the theme changes none");
    test.setTimeout(120_000);
    const wrong: string[] = [];
    for (const width of [1440, 900]) {
      await page.setViewportSize({ width, height: 900 });
      let first: string | null = null;
      for (const path of IN_ONE_GRAPH) {
        await page.goto(`${path}?organism=${data.organism}`);
        await expect(page.locator(".mast__organism:not(.mast__organism--waiting)"), path).toBeVisible();
        await fontsReady(page);
        const at = JSON.stringify((await row(page)).boxes.map((b) => [b.name, Math.round(b.left), Math.round(b.top)]));
        first ??= at;
        if (at !== first) wrong.push(`${path} at ${String(width)} px: ${at}, not ${first}`);
      }
    }
    expect(wrong).toEqual([]);
    for (const path of ["/legal", "/privacy", "/licences", "/accessibility", "/no/such/page", "/organisms/nothing"]) {
      await page.goto(path);
      await expect(page.locator("main h1").first()).toBeVisible();
      await expect(page.locator(".mast__organism"), path).toHaveCount(0);
    }
  });

  test("gives every target 36 px, and a finger 44", async ({ page }, info) => {
    test.skip(!info.project.name.endsWith("light"), "the theme changes no size");
    await page.goto(`/convert?organism=${data.organism}`);
    await expect(page.locator(".mast__organism:not(.mast__organism--waiting)")).toBeVisible();
    const coarse = await page.evaluate(() => matchMedia("(pointer: coarse)").matches);
    expect((await row(page)).least).toBeGreaterThanOrEqual(coarse ? 44 : 36);
  });

  test("marks the section in view, on the API's page the API and not Docs", async ({ page }, info) => {
    test.skip(isPhone(info), "the sections are in the row from 768 px");
    for (const [path, name] of [
      ["/batch", "Convert"],
      ["/names", "Explore"],
      [`/organisms/${data.organism}`, "Explore"],
      ["/docs", "Docs"],
      ["/docs/api", "API"],
      ["/about", "About"],
    ] as const) {
      await page.goto(path);
      await expect(page.locator(".mast__nav .mast__link[aria-current]"), path).toHaveText([name]);
    }
    await page.goto("/no/such/page");
    await expect(page.locator(".mast__nav [aria-current]")).toHaveCount(0);
  });
});

const KEYS = {
  Convert: ["One identifier", "A list", "Several lists"],
  Explore: ["A gene or name", "An organism", "How IDs change"],
};

test.describe("the ways of working under Convert and Explore", () => {
  const word = (page: Page, name: string) => page.locator(".mast__nav").getByRole("button", { name, exact: true });
  const panel = (page: Page) => page.locator(".ways-panel");
  const keys = (page: Page) => panel(page).getByRole("link");
  const boxesOf = (page: Page, of: string) =>
    page.locator(of).evaluateAll((all) =>
      all.map((e) => {
        const { left, top, width } = e.getBoundingClientRect();
        return [left, top, width].map(Math.round);
      }),
    );

  test.beforeEach(({ page }) => {
    test.skip((page.viewportSize()?.width ?? 0) < 768, "the sections are in the row from 768 px");
  });

  test("a press opens the three keys and goes nowhere; they lie where they do on the section's pages", async ({
    page,
  }) => {
    await page.goto(`/organisms?organism=${data.organism}`);
    await expect(page.locator(".ways-head a")).toHaveCount(2);
    await expect(page.locator(".ways-head a").first()).toBeVisible();
    await fontsReady(page);
    const onPage = await boxesOf(page, ".ways-head .way-key");
    await page.goto(`/docs?organism=${data.organism}`);
    const address = page.url();
    // Never by pointing.
    await word(page, "Explore").hover();
    await page.waitForTimeout(400);
    await expect(panel(page)).toHaveCount(0);
    await word(page, "Explore").click();
    await expect(keys(page)).toHaveText(KEYS.Explore.map((name) => new RegExp(`^${name}`)));
    expect(page.url()).toBe(address);
    await expect(word(page, "Explore")).toHaveAttribute("aria-expanded", "true");
    await expect.poll(async () => (await boxesOf(page, ".ways-panel .way-key")).slice(0, 2)).toEqual(onPage);
    await expectAccessible(page);
    // The other word changes the keys in their place; the same word closes them, and so does a press beside them.
    await word(page, "Convert").click();
    await expect(keys(page)).toHaveText(KEYS.Convert.map((name) => new RegExp(`^${name}`)));
    await expect(panel(page)).toHaveCount(1);
    await word(page, "Convert").click();
    await expect(panel(page)).toHaveCount(0);
    await word(page, "Convert").click();
    await page.mouse.click(700, 800);
    await expect(panel(page)).toHaveCount(0);
    expect(page.url()).toBe(address);
    // Two presses from any page to any way, and the page opens at its heading.
    await word(page, "Convert").click();
    await panel(page).getByRole("link", { name: "Several lists" }).click();
    await expect(page).toHaveURL(
      (url) => url.pathname === "/join" && url.searchParams.get("organism") === data.organism,
    );
    await expect(panel(page)).toHaveCount(0);
    await expect(page.locator("main h1")).toBeFocused();
  });

  test("the way in view closes them, and its page is not asked for again", async ({ page }) => {
    await page.goto(`/batch?organism=${data.organism}`);
    await appDrawn(page);
    await word(page, "Convert").click();
    await expect(keys(page).and(page.locator('[aria-current="page"]'))).toHaveAccessibleName("A list");
    await panel(page).getByRole("link", { name: "A list" }).click();
    await expect(panel(page)).toHaveCount(0);
    await expect(page).toHaveURL(/\/batch\?/);
  });

  test("by keyboard: a key opens them at the way in use, the arrows go among them, Tab leaves, Escape gives the focus back", async ({
    page,
  }) => {
    await page.goto(`/join?organism=${data.organism}`);
    await appDrawn(page);
    await word(page, "Convert").focus();
    await page.keyboard.press("Enter");
    await expect(keys(page).nth(2)).toBeFocused();
    await page.keyboard.press("ArrowRight");
    await expect(keys(page).nth(0)).toBeFocused();
    await page.keyboard.press("ArrowDown");
    await expect(keys(page).nth(1)).toBeFocused();
    await page.keyboard.press("End");
    await expect(keys(page).nth(2)).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(word(page, "Convert")).toBeFocused();
    await expect(panel(page)).toHaveCount(0);
    for (const key of ["Space", "ArrowDown"]) {
      await word(page, "Explore").focus();
      await page.keyboard.press(key);
      await expect(keys(page).first()).toBeFocused();
      await page.keyboard.press("Escape");
    }
    await page.keyboard.press("Enter");
    await page.keyboard.press("End");
    await page.keyboard.press("Tab");
    await expect(page.locator(".mast__nav").getByRole("link", { name: "Docs" })).toBeFocused();
    await expect(panel(page)).toHaveCount(0);
  });

  test("with a key held, or the middle button, the word is a link to the section's first page", async ({ page }) => {
    await page.goto(`/about?organism=${data.organism}`);
    await appDrawn(page);
    const [opened] = await Promise.all([
      page.context().waitForEvent("page"),
      word(page, "Explore").click({ modifiers: ["ControlOrMeta"] }),
    ]);
    await expect(opened).toHaveURL(/\/names\?/);
    await expect(panel(page)).toHaveCount(0);
  });

  test("they take along what is in hand, what is typed and not sent too", async ({ page }) => {
    await page.goto(convertUrl(data.symbol));
    await waitForResult(page);
    const id = data.symbol.identifier;
    await word(page, "Explore").click();
    await expect(keys(page).first()).toHaveAccessibleName(`A gene or name with ${id}`);
    await expect(keys(page).first()).toContainText(`with ${id}`);
    await keys(page).first().click();
    await expect(page).toHaveURL((url) => url.pathname === "/names" && url.searchParams.get("name") === id);
    await page.goto(`/names?organism=${data.organism}`);
    await page.getByRole("textbox", { name: "A name or a gene ID" }).fill(` ${data.name} `);
    await word(page, "Convert").click();
    await expect(keys(page).first()).toHaveAccessibleName(`One identifier with ${data.name}`);
    await word(page, "Explore").click();
    await expect(keys(page).first()).toHaveAccessibleName("A gene or name");
    await word(page, "Convert").click();
    await keys(page).first().click();
    await expect(page).toHaveURL((url) => url.pathname === "/convert" && url.searchParams.get("id") === data.name);
  });
});

test.describe("the sheet of a phone's menu, under 768 px", () => {
  test.beforeEach(async ({ page }, info) => {
    test.skip(!info.project.name.endsWith("light"), "the theme is chosen here");
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`/convert?organism=${data.organism}`);
  });

  test("holds the six ways, the other sections and the theme in one window, and gives the focus back", async ({
    page,
  }) => {
    const button = page.getByRole("button", { name: "Menu", exact: true });
    await button.click();
    const sheet = page.locator(".ways-panel");
    await expect(sheet.getByRole("link")).toHaveText(
      [...KEYS.Convert, ...KEYS.Explore, "Docs", "API", "About"].map((name) => new RegExp(`^${name}`)),
    );
    await expect(sheet.locator('[aria-current="page"]')).toHaveAccessibleName("One identifier");
    await expectAccessible(page);
    for (const item of await sheet.locator("a, button").all())
      expect((await item.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44);
    // All of it in view, with nothing to scroll.
    await expect(sheet.locator(":scope")).toBeInViewport({ ratio: 1 });
    expect(await sheet.evaluate((e) => e.scrollHeight - e.clientHeight)).toBeLessThanOrEqual(0);
    // The theme in a word, the one a press gives; the sheet stays.
    const theme = sheet.getByRole("button", { name: / theme; now / });
    await expect(theme).toHaveText("Dark");
    await expect(theme).toHaveAccessibleName(/^Dark theme/);
    await theme.click();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    await expect(theme).not.toHaveText("Dark");
    await page.keyboard.press("Escape");
    await expect(sheet).toHaveCount(0);
    await expect(button).toBeFocused();
  });

  test("goes with the press on a way, and the page opens at its heading", async ({ page }) => {
    await goTo(page, "Explore", "An organism");
    await expect(page).toHaveURL(new RegExp(`/organisms/${data.organism}`));
    await expect(page.locator(".ways-panel")).toHaveCount(0);
    await expect(page.locator("main h1")).toBeFocused();
  });

  test("leaves with the page and is back when the reader scrolls up", async ({ page }) => {
    await page.goto(`/organisms/${data.organism}`);
    await expect(page.locator("main svg").first()).toBeVisible({ timeout: 30_000 });
    const mast = page.locator("header.mast");
    await page.mouse.move(200, 400);
    for (let i = 0; i < 4; i++) await page.mouse.wheel(0, 300);
    await expect(mast).toHaveClass(/mast--away/);
    await expect(mast).not.toBeInViewport();
    for (let i = 0; i < 3; i++) await page.mouse.wheel(0, -80);
    await expect(mast).not.toHaveClass(/mast--away/);
    await expect(mast).toBeInViewport();
  });
});

test.describe("the organism in view", () => {
  test("is a menu of the organisms held, the one in view marked, and of those that are coming", async ({ page }) => {
    const organisms = await organismsOf(page.request);
    await page.goto(`/convert?organism=${data.organism}`);
    await appDrawn(page);
    const shown = page.locator(".mast__organism:not(.mast__organism--waiting)");
    await expect(shown).toBeVisible();
    const trigger = page.getByRole("button", { name: /the organism in view/ });
    await expect(trigger).toHaveAccessibleName(new RegExp(`\\(${organismTitle(data.organism)}\\)`));
    await trigger.click();
    await expect(page.locator(".organisms__option:not([aria-disabled])")).toHaveCount(organisms.length);
    // What IDTrack supports and this server does not hold stands under words that say so, and is nothing to press.
    const coming = page.getByRole("list", { name: "Coming soon" });
    await expect(coming.getByRole("listitem")).toHaveCount(
      comingOrganisms(organisms.map((organism) => ({ organism }))).length,
    );
    await expect(coming.getByRole("button")).toHaveCount(0);
    await expect(page.getByText("Coming soon", { exact: true })).toBeVisible();
    await expect(page.locator('.organisms__option[aria-current="true"] .organisms__binomial')).toHaveText([
      organismTitle(data.organism),
    ]);
    await expectAccessible(page);
    await page.keyboard.press("Escape");
    await expect(page.locator(".organisms__option")).toHaveCount(0);
    await expect(trigger).toBeFocused();
  });

  test("opens inside the window at every width for every organism", async ({ page }, info) => {
    test.skip(!info.project.name.startsWith("desktop-light"), "the widths are set here; the theme changes none");
    const organisms = await organismsOf(page.request);
    test.skip(organisms.length < 2, "a server of one graph");
    test.setTimeout(180_000);
    for (const width of [320, 360, 390, 800, 1440]) {
      await page.setViewportSize({ width, height: 740 });
      for (const organism of organisms) {
        await page.goto(`/convert?organism=${organism}`);
        await appDrawn(page);
        await page.getByRole("button", { name: /the organism in view/ }).click();
        const card = page.locator("dialog.organisms");
        await expect(card).toBeVisible();
        const box = await card.boundingBox();
        const where = `${organism} at ${String(width)} px`;
        // A phone's sheet spans the window; a list stands 16 px inside it.
        const edge = (await card.getAttribute("data-sheet")) === null ? 15.5 : 0;
        expect(box?.x ?? -1, where).toBeGreaterThanOrEqual(edge);
        expect((box?.x ?? 0) + (box?.width ?? 9999), where).toBeLessThanOrEqual(width - edge);
        await page.keyboard.press("Escape");
      }
    }
  });

  test("is chosen by keyboard; every link carries it, and an address that names none shows the last one", async ({
    page,
  }, info) => {
    test.skip(isPhone(info), "a keyboard, and the sections in the row");
    const organisms = await organismsOf(page.request);
    test.skip(organisms.length < 2, "a server of one graph");
    const other = organisms.find((o) => o !== organisms[0]) ?? "";
    await page.goto(`/convert?organism=${organisms[0] ?? ""}`);
    const trigger = page.getByRole("button", { name: /the organism in view/ });
    await trigger.focus();
    await page.keyboard.press("Enter");
    await expect(page.locator(".organisms__option").first()).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(page.locator(".organisms__option").nth(1)).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(new RegExp(`organism=${other}`));
    await expect(trigger).toBeFocused();
    await expect(page.locator('p[role="status"]')).toHaveText(/^Organism: .+\.$/);
    const carried = await page
      .locator('.mast__brand, .mast__nav .mast__link, .foot a[href^="/docs"], .foot a[href^="/about"]')
      .evaluateAll((links) => links.map((l) => l.getAttribute("href") ?? ""));
    expect(carried.length).toBeGreaterThan(SECTIONS.length);
    for (const href of carried) expect(href).toContain(`organism=${other}`);
    await page.goto("/batch");
    await expect(trigger).toHaveAccessibleName(new RegExp(organismTitle(other)));
  });

  test("chosen on an organism's page it opens the other's; chosen on Explore it stays there", async ({
    page,
  }, info) => {
    test.skip(!info.project.name.startsWith("desktop-light"), "once");
    const organisms = await organismsOf(page.request);
    test.skip(organisms.length < 2, "a server of one graph");
    const other = organisms.find((o) => o !== data.organism) ?? data.organism;
    await page.goto(`/organisms/${data.organism}`);
    await chooseOrganism(page, other);
    await expect(page).toHaveURL((url) => url.pathname === `/organisms/${other}`);
    await page.goto(`/organisms?organism=${data.organism}`);
    await chooseOrganism(page, other);
    await expect(page).toHaveURL((url) => url.pathname === "/organisms" && url.searchParams.get("organism") === other);
  });
});

test.describe("the server's load", () => {
  test("is said in the masthead only while a search would wait, and moves no other tool", async ({ page }, info) => {
    test.skip(!info.project.name.startsWith("desktop-light"), "the widths are set here; the theme changes none");
    let full = false;
    await withLoad(page, (status) => {
      status.requests.searches_running = full ? status.requests.search_threads : 0;
    });
    await page.clock.install();
    for (const width of [1440, 768]) {
      full = false;
      await page.setViewportSize({ width, height: 900 });
      await page.goto(`/convert?organism=${data.organism}`);
      await expect(page.locator(".mast__organism:not(.mast__organism--waiting)")).toBeVisible();
      await fontsReady(page);
      const busy = page.locator(".mast__tools > .mast__busy");
      await expect(busy).toHaveCount(0);
      const rest = (await row(page)).boxes;
      full = true;
      await page.clock.runFor(60_000);
      await expect(busy).toBeVisible();
      await expect(busy.getByText("Server busy")).toBeVisible({ visible: width >= 1024 });
      const now = (await row(page)).boxes.filter((b) => !b.name.startsWith("Server busy"));
      expect(now).toEqual(rest);
      full = false;
      await page.clock.runFor(60_000);
      await expect(busy).toHaveCount(0);
    }
  });

  test("stands clear of the sections beside the longest organism's name", async ({ page }, info) => {
    test.skip(!info.project.name.startsWith("desktop-light"), "the widths are set here; the theme changes none");
    await withLoad(page, (status) => {
      status.requests.searches_running = status.requests.search_threads;
    });
    await page.clock.install();
    await page.goto(`/convert?organism=${data.organism}`);
    const organism = page.locator(".mast__tools > .mast__organism");
    let shown = chipName(data.organism, false);
    await expect(organism).toContainText(shown);
    await fontsReady(page);
    await page.clock.runFor(60_000);
    for (const width of [768, 900, 1023, 1024, 1280]) {
      await page.setViewportSize({ width, height: 900 });
      // The longest name of a graph's organism, in the form the row takes at this width, in the place of the one shown.
      const longest = chipName("macaca_fascicularis", width < 1024);
      await organism.evaluate(
        (e, [now, then]) => {
          const texts = document.createTreeWalker(e, NodeFilter.SHOW_TEXT);
          for (let t = texts.nextNode(); t; t = texts.nextNode()) if (t.nodeValue === now) t.nodeValue = then;
        },
        [shown, longest] as const,
      );
      shown = longest;
      await expect(organism).toContainText(longest);
      const gap = await page.evaluate(() => {
        const about = [...document.querySelectorAll(".mast__nav .mast__link")].at(-1)?.getBoundingClientRect();
        const sign = [...document.querySelectorAll(".mast__tools > .mast__busy button > *")]
          .map((e) => e.getBoundingClientRect())
          .find((r) => r.width > 0);
        return about && sign ? Math.round(sign.left - about.right) : null;
      });
      expect(gap, `${String(width)} px, beside ${longest}`).toBeGreaterThanOrEqual(16);
    }
  });

  test("on a phone the word stands in the sheet, and a press opens the server's load over it", async ({
    page,
  }, info) => {
    test.skip(!isPhone(info), "a phone's sheet");
    await withLoad(page, (status) => {
      status.requests.searches_running = status.requests.search_threads;
    });
    await page.clock.install();
    await page.goto(`/convert?organism=${data.organism}`);
    await appDrawn(page);
    await page.clock.runFor(60_000);
    await expect(page.locator(".mast__tools > .mast__busy")).toBeHidden();
    await page.getByRole("button", { name: "Menu", exact: true }).click();
    await page.clock.runFor(1000);
    await page
      .locator(".ways-panel")
      .getByRole("button", { name: /^Server busy/ })
      .click();
    await page.clock.runFor(1000);
    await expect(page.getByRole("dialog", { name: "Server load" })).toBeVisible();
  });

  test("opens from the foot of every page, and gives the focus back to what opened it", async ({ page }) => {
    for (const path of ["/", "/legal", "/docs/api"]) {
      await page.goto(path);
      const panel = await openServerLoad(page);
      await page.keyboard.press("Escape");
      await expect(panel).toBeHidden();
      await expect(page.locator("footer.foot").getByRole("button", { name: "Server load" })).toBeFocused();
    }
  });
});

test.describe("the footer", () => {
  /** A link's words without what only a screen reader hears. */
  const wordsOf = (page: Page) =>
    page.locator("footer.foot a, footer.foot button").evaluateAll((all) =>
      all.map((e) =>
        [...e.childNodes]
          .filter((n) => !(n instanceof Element && n.classList.contains("visually-hidden")))
          .map((n) => n.textContent)
          .join("")
          .replace(/\u00a0/g, " ")
          .trim(),
      ),
    );

  test("says what the site runs and who makes it, and leads on, the same on every page", async ({ page }) => {
    const version = (await (await page.request.get("/api/v1/version")).json()) as {
      idtrack_version: string;
      graphs: { snapshot_release: number }[];
    };
    let first: string[] | null = null;
    for (const path of ["/", "/convert", "/organisms", "/docs", "/docs/api", "/about", "/legal", "/no/such/page"]) {
      await page.goto(`${path}?organism=${data.organism}`);
      const foot = page.locator("footer.foot");
      await expect(foot).toContainText(`IDTrack ${version.idtrack_version} · Ensembl`);
      for (const { snapshot_release } of version.graphs) await expect(foot).toContainText(String(snapshot_release));
      const words = await wordsOf(page);
      first ??= words;
      expect(words, path).toEqual(first);
    }
    expect(first?.filter((w) => w !== "Cookies")).toEqual([
      "About",
      "Docs",
      "API",
      "GitHub ↗",
      "PyPI ↗",
      "Server load",
      "Theis Lab, Helmholtz Munich ↗",
      "Legal",
      "Privacy",
      "Licences",
      "Accessibility",
    ]);
    const foot = page.locator("footer.foot");
    await expect(foot.getByRole("link", { name: /^GitHub/ })).toHaveAttribute(
      "href",
      "https://github.com/theislab/idtrack",
    );
    await expect(foot.getByRole("link", { name: /^PyPI/ })).toHaveAttribute(
      "href",
      "https://pypi.org/project/idtrack/",
    );
  });

  test("is two lines on a wide window and stands whole on every other", async ({ page }, info) => {
    test.skip(!info.project.name.startsWith("desktop-light"), "the widths are set here; the theme changes none");
    await page.goto("/legal");
    await expect(page.locator("footer.foot")).toContainText("Ensembl");
    await fontsReady(page);
    for (const width of [320, 390, 640, 768, 1024, 1440, 1920]) {
      await page.setViewportSize({ width, height: 900 });
      const m = await page.locator("footer.foot").evaluate((foot) => {
        const items = [...foot.querySelectorAll("p, a, button")].filter((e) => !e.querySelector("a, button"));
        const boxes = items.map((e) => e.getBoundingClientRect()).filter((r) => r.width > 0);
        const middles = boxes.map((r) => r.top + r.height / 2);
        return {
          lines: middles.filter((t, i) => middles.findIndex((u) => Math.abs(u - t) <= 6) === i).length,
          out: boxes.filter((r) => r.left < 15.5 || r.right > document.documentElement.clientWidth - 15.5).length,
          sideways: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        };
      });
      expect(m.sideways, `${String(width)} px`).toBe(0);
      expect(m.out, `${String(width)} px: past the edges`).toBe(0);
      if (width >= 1024) expect(m.lines, `${String(width)} px`).toBe(2);
    }
  });
});
