// What a press does (web/DESIGN.md, "What a press does"), held page by page: every interactive element is a link, a
// button, a menu, a fold, a tab, an (i) or a figure's Key, with the look of its kind and no other's; pointing opens
// nothing; no browser tooltip is set; what one press reveals holds no further fold, tabs or menu of actions, and
// no tabs stand in tabs; every plate has its Key first on its line, its entries the marks drawn. Then the (i) and the
// choices of a form in the browser itself: by mouse, by keyboard alone and by touch.
//
// Each page is a test of its own and reports every fault it finds (soft expectations), so that a page's area reads its
// own list. To walk some pages only: E2E_PAGES="answer,list" npx playwright test e2e/interaction.spec.ts
import { expect, test, type Locator, type Page } from "@playwright/test";
import { appDrawn, convertButton, convertUrl, data, isPhone, listField, waitForResult } from "./helpers";

const PAGES: [string, string, (page: Page) => Promise<void>][] = [
  ["home", `/?organism=${data.organism}`, () => Promise.resolve()],
  ["convert", `/convert?organism=${data.organism}`, () => Promise.resolve()],
  ["answer", convertUrl(data.long), waitForResult],
  ["list", `/batch?organism=${data.organism}`, () => Promise.resolve()],
  [
    "list result",
    `/batch?organism=${data.organism}`,
    async (page) => {
      await listField(page).fill(data.batch.join("\n"));
      await convertButton(page).click();
      await page.locator(".list-row").first().waitFor();
    },
  ],
  [
    "list, a row opened",
    `/batch?organism=${data.organism}`,
    async (page) => {
      await listField(page).fill(data.batch.join("\n"));
      await convertButton(page).click();
      await page.locator(".list-row__gene").first().click();
      await page.locator(".list-opened .life__svg").first().waitFor();
    },
  ],
  ["names", `/names?organism=${data.organism}&name=${data.name}`, () => Promise.resolve()],
  ["explore", `/organisms?organism=${data.organism}`, () => Promise.resolve()],
  ["organism", `/organisms/${data.organism}`, () => Promise.resolve()],
  ["api", `/docs/api?organism=${data.organism}`, () => Promise.resolve()],
  ["api, an endpoint", `/docs/api/reference/convert?organism=${data.organism}`, () => Promise.resolve()],
  ["legal notice", "/legal", () => Promise.resolve()],
  ["privacy", "/privacy", () => Promise.resolve()],
  ["licences", "/licences", () => Promise.resolve()],
  ["accessibility", "/accessibility", () => Promise.resolve()],
  ["not found", "/no/such/page", () => Promise.resolve()],
];

const ONLY = (process.env["E2E_PAGES"] ?? "")
  .split(",")
  .map((p) => p.trim())
  .filter(Boolean);

/** Every element of the page that a visitor can press, by the kind its markup says it is, with its look. */
interface Control {
  where: string;
  kind: "link" | "button" | "menu" | "fold" | "tab" | "info" | "key" | "other";
  solid: boolean;
  boxed: boolean;
  chevron: boolean;
  caret: boolean;
  out: boolean;
  arrow: boolean;
  /** The site's one main action that leads to its page (the home's): a filled box whose words end in →. */
  primary: boolean;
}

/** The controls of `root` (the page's `main`, or a part of the shell) and their looks (what the eye reads before
 *  pressing); `skip`: what a part names as its navigation row beside `nav`. */
function controlsOf(page: Page, root = "main", skip = ""): Promise<Control[]> {
  return page.evaluate(
    ([rootSelector, skipSelector]) => {
      const main = document.querySelector(rootSelector) ?? document.body;
      const visible = (e: Element) => {
        const r = e.getBoundingClientRect();
        const st = getComputedStyle(e);
        return r.width > 0 && r.height > 0 && st.visibility !== "hidden" && !e.closest("[hidden], [inert]");
      };
      const describe = (e: Element) => {
        const text = e.textContent.replace(/\s+/g, " ").trim().slice(0, 40);
        return `${e.tagName.toLowerCase()}.${[...e.classList].slice(0, 2).join(".")} "${text}"`;
      };
      const out: Control[] = [];
      const nodes = main.querySelectorAll('a[href], button, [role="button"], [role="link"], [role="tab"], summary');
      // A card that goes to a page is a link whose title says so, underlined solid (the card itself is not).
      const titledCard = (e: Element) =>
        e.tagName === "A" &&
        [...e.querySelectorAll("*")].some((d) => {
          const s = getComputedStyle(d);
          return s.textDecorationLine.includes("underline") && s.textDecorationStyle === "solid";
        });
      for (const e of nodes) {
        if (!visible(e) || e.closest("svg, nav, [role=tablist] .tabs__more, .tabs__more")) continue;
        if (skipSelector && e.closest(skipSelector)) continue;
        const st = getComputedStyle(e);
        const line = st.textDecorationLine.includes("underline");
        const sides = ["Top", "Right", "Bottom", "Left"].filter(
          (s) =>
            parseFloat(st.getPropertyValue(`border-${s.toLowerCase()}-width`)) >= 1 &&
            st.getPropertyValue(`border-${s.toLowerCase()}-style`) !== "none",
        ).length;
        const filled = st.backgroundColor !== "rgba(0, 0, 0, 0)" && st.backgroundColor !== "transparent";
        const first = e.firstElementChild;
        const kind: Control["kind"] = e.classList.contains("plate__key")
          ? "key"
          : e.getAttribute("role") === "tab" || e.getAttribute("role") === "radio"
            ? "tab"
            : e.classList.contains("info")
              ? "info"
              : e.classList.contains("menu__trigger")
                ? "menu"
                : first?.classList.contains("fold__chevron") || e.tagName === "SUMMARY"
                  ? "fold"
                  : e.tagName === "A" || e.getAttribute("role") === "link"
                    ? "link"
                    : e.tagName === "BUTTON" || e.getAttribute("role") === "button"
                      ? "button"
                      : "other";
        const href = e.getAttribute("href") ?? "";
        const titled = !line && titledCard(e);
        out.push({
          where: describe(e),
          kind,
          solid: line || titled,
          boxed: sides >= 3 || (filled && kind === "button"),
          chevron: Boolean(first?.classList.contains("fold__chevron")),
          caret: Boolean(e.querySelector(":scope > .caret")),
          out: /^https?:\/\//.test(href) && !href.startsWith(location.origin),
          arrow: e.textContent.includes("↗"),
          primary: e.classList.contains("button--primary") && e.textContent.trim().endsWith("→"),
        });
      }
      return out;
    },
    [root, skip] as const,
  );
}

/** The faults of a page's controls against the exclusive looks. */
function lookFaults(controls: Control[]): string[] {
  const faults: string[] = [];
  for (const c of controls) {
    if (c.primary && c.kind === "link") continue;
    if (c.solid && c.kind !== "link") faults.push(`an underline on a ${c.kind}: ${c.where}`);
    if (c.kind === "link" && !c.solid) faults.push(`a link without its underline: ${c.where}`);
    if (c.kind === "link" && c.boxed) faults.push(`a link drawn as a box: ${c.where}`);
    if (c.kind === "link" && c.out !== c.arrow)
      faults.push(`a link ${c.out ? "that leaves the site without" : "with"} ↗: ${c.where}`);
    if (c.kind === "button" && !c.boxed) faults.push(`a button drawn as bare words: ${c.where}`);
    if (c.kind === "menu" && (!c.boxed || !c.caret)) faults.push(`a menu that is not a box ending in ▾: ${c.where}`);
    if (c.kind !== "menu" && c.caret) faults.push(`a ▾ on a ${c.kind}: ${c.where}`);
    if (c.kind === "fold" && c.boxed) faults.push(`a fold drawn as a box: ${c.where}`);
    if (c.kind === "other") faults.push(`an element of no kind: ${c.where}`);
  }
  return faults;
}

/** How many of each kind a page's walk takes, so that every page ends inside the test's limit on a loaded machine:
 *  the first of each kind in the page's order; the report says how many it took of how many there were. */
const BOUND = { fold: 5, menu: 4, details: 4, pointing: 12 } as const;

/** Every walk's count: "8 of 23" (the bound taken and what the page holds), by kind. */
type Walked = Record<string, string>;

/** What each press of a page's folds, menus and `details` rows reveals: a fold, a menu of actions or tabs
 *  inside it is a second level (a form's choice, `.picker__button`, and an (i) are none). The openers are marked once, as the page arrives (a press changes `aria-expanded`, so a locator by
 *  state would lose its place), then opened one at a time, read and closed again: the first `BOUND` of each kind. A
 *  figure's Key is its figure's own control (keyFaults reads it). Tabs inside tabs are read as the page stands. */
async function depthFaults(page: Page, walked: Walked, root = "main"): Promise<string[]> {
  const faults: string[] = await page.evaluate(
    (r) =>
      [...document.querySelectorAll(`${r} [role="tabpanel"] [role="tablist"]`)].map(
        (t) => `tabs inside tabs: ${t.getAttribute("aria-label") ?? t.textContent.slice(0, 40)}`,
      ),
    root,
  );
  const marked = await page.evaluate(
    ([bound, r]) => {
      const visible = (e: Element) => e.getClientRects().length > 0 && !e.closest("[hidden], [inert]");
      const kinds: Record<string, Element[]> = {
        menu: [...document.querySelectorAll(`${r} .menu__trigger`)].filter(visible),
        fold: [...document.querySelectorAll(`${r} button[aria-expanded="false"]`)]
          .filter((e) => !e.matches('.menu__trigger, .plate__key, .info, [role="tab"]'))
          .filter(visible),
        details: [...document.querySelectorAll(`${r} details:not([open]) > summary`)].filter(visible),
      };
      const counts: Record<string, [number, number]> = {};
      let k = 0;
      for (const [kind, all] of Object.entries(kinds)) {
        const taken = all.slice(0, bound[kind as "fold" | "menu" | "details"]);
        counts[kind] = [taken.length, all.length];
        for (const e of taken) e.setAttribute("data-walk", String(k++));
      }
      return { counts, total: k };
    },
    [BOUND, root] as const,
  );
  for (const [kind, [taken, all]] of Object.entries(marked.counts)) walked[kind] = `${String(taken)} of ${String(all)}`;
  for (let i = 0; i < marked.total; i++) {
    const opener = page.locator(`[data-walk="${String(i)}"]`);
    if (!(await opener.isVisible().catch(() => false))) continue;
    const name = ((await opener.textContent().catch(() => "")) ?? "").replace(/\s+/g, " ").trim().slice(0, 40);
    await opener.click({ timeout: 2000 }).catch(() => undefined);
    await page.waitForTimeout(200);
    const inside = await opener
      .evaluate((e) => {
        const id = e.getAttribute("aria-controls");
        const region = e.tagName === "SUMMARY" ? e.parentElement : id ? document.getElementById(id) : null;
        if (!region) return [];
        const nested = [
          ...region.querySelectorAll(
            'button[aria-expanded]:not(.plate__key, .info, .picker__button), summary, [role="tablist"]',
          ),
        ].filter((n) => n !== e && n.getClientRects().length > 0);
        return nested.map((n) => n.textContent.replace(/\s+/g, " ").trim().slice(0, 30));
      })
      .catch(() => [] as string[]);
    for (const what of inside) faults.push(`"${what}" inside what "${name}" opened`);
    await page.keyboard.press("Escape");
    // A list over the page closes on Escape (the browser says so a moment later); a fold in the page on its own press.
    if (await opener.evaluate((e) => e.matches(".menu__trigger")).catch(() => false)) {
      const closed = expect(opener).toHaveAttribute("aria-expanded", "false", { timeout: 2000 });
      if (!(await closed.then(() => true).catch(() => false))) faults.push(`Escape leaves "${name}" open`);
    } else if ((await opener.getAttribute("aria-expanded").catch(() => null)) === "true")
      await opener.click({ timeout: 2000 }).catch(() => undefined);
    if (
      await opener
        .evaluate((e) => e.tagName === "SUMMARY" && Boolean(e.parentElement?.hasAttribute("open")))
        .catch(() => false)
    )
      await opener.click({ timeout: 2000 }).catch(() => undefined);
  }
  return faults;
}

/** Where an (i) stands and what the page says to a program that reads it aloud: never in a cell, a column's head, a
 *  label, a link or a list of choices; no browser tooltip; no button that promises a menu of an application's keys. */
function placeFaults(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const faults: string[] = [];
    const name = (e: Element) => (e.getAttribute("aria-label") ?? e.textContent).trim().slice(0, 40);
    for (const mark of document.querySelectorAll("main .info")) {
      const inside = mark.closest("td, th, label, a, [role=listbox], .menu");
      if (inside) faults.push(`an (i) in a ${inside.tagName.toLowerCase()}: ${name(mark)}`);
      if (!name(mark).startsWith("About: ")) faults.push(`an (i) not named after what it explains: ${name(mark)}`);
    }
    // A frame's title is its name for a screen reader; everything else's is a tooltip.
    for (const e of document.querySelectorAll("body [title]:not(iframe)")) faults.push(`a browser tooltip: ${name(e)}`);
    for (const e of document.querySelectorAll('[aria-haspopup="true"], [aria-haspopup="menu"]'))
      faults.push(`a promise of a menu's keys: ${name(e)}`);
    return faults;
  });
}

/** Controls that open something because the pointer rests on them: every one shows its own hover state and no more. */
async function pointingFaults(page: Page, walked: Walked): Promise<string[]> {
  const faults: string[] = [];
  const controls = page.locator(
    'main a[href]:visible, main button:not([role="tab"]):visible, main [role="link"]:visible',
  );
  const all = await controls.count();
  const n = Math.min(all, BOUND.pointing);
  walked["pointing"] = `${String(n)} of ${String(all)}`;
  for (let i = 0; i < n; i++) {
    const c = controls.nth(i);
    await c.hover({ timeout: 2000 }).catch(() => undefined);
    await page.waitForTimeout(400);
    const shown = await page
      .locator('dialog[open], dialog:popover-open, [role="tooltip"]:visible, .fig-note:visible')
      .count()
      .catch(() => 0);
    if (shown)
      faults.push(`pointing opens something on a control: ${((await c.textContent()) ?? "").trim().slice(0, 40)}`);
    await page.mouse.move(0, 0);
  }
  return faults;
}

/** Every plate: the Key first on its signature line, its entries the kinds of mark its drawing holds. */
async function keyFaults(page: Page): Promise<string[]> {
  const faults: string[] = [];
  const plates = page.locator("main figure.plate:visible");
  const n = await plates.count();
  for (let i = 0; i < n; i++) {
    const plate = plates.nth(i);
    const claim = (
      (await plate
        .locator(".plate__claim")
        .first()
        .textContent()
        .catch(() => "")) ?? ""
    )
      .trim()
      .slice(0, 40);
    const first = await plate.evaluate((f) => f.querySelector("figcaption")?.firstElementChild?.className ?? "");
    if (!first.includes("plate__key")) {
      faults.push(`a figure without its Key first on its line: ${claim}`);
      continue;
    }
    // A plate can hold another (a row of a list opened), whose marks and Key are its own.
    const key = plate.locator("> figcaption > .plate__key");
    if ((await key.getAttribute("aria-expanded")) !== "true") await key.click();
    const kinds = await plate.evaluate((f) => {
      // A mark names its entry (`data-glyph`), or the several a life line's mark answers to (`data-entry`).
      const drawn = new Set(
        [...f.querySelectorAll(".plate__drawing [data-glyph], .plate__drawing [data-entry]")]
          .filter((e) => e.closest("figure.plate") === f)
          .flatMap((e) => (e.getAttribute("data-entry") ?? e.getAttribute("data-glyph") ?? "").split(" ")),
      );
      const named = new Set(
        [...f.querySelectorAll(":scope > .plate__key-room .plate__legend [data-glyph]")].map(
          (e) => e.getAttribute("data-glyph") ?? "",
        ),
      );
      return { drawn: [...drawn], named: [...named] };
    });
    for (const k of kinds.drawn)
      if (!kinds.named.includes(k)) faults.push(`a mark drawn and not in the Key (${k}): ${claim}`);
    for (const k of kinds.named)
      if (!kinds.drawn.includes(k)) faults.push(`a Key entry for a mark not drawn (${k}): ${claim}`);
    await key.click();
  }
  return faults;
}

test.describe("what a press does", () => {
  for (const [name, url, ready] of PAGES) {
    test(name, async ({ page }, info) => {
      test.skip(ONLY.length > 0 && !ONLY.includes(name), "not among E2E_PAGES");
      test.skip(!info.project.name.startsWith("desktop-light"), "the grammar is the same in every theme");
      test.setTimeout(300_000);
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.goto(url);
      await ready(page);
      await page.waitForTimeout(800);
      // Every step of the walk waits 3 s at most: an element a press drew anew (a marked opener re-rendered) is left,
      // not waited for until the test's limit.
      page.setDefaultTimeout(3000);
      const walked: Walked = {};
      // Each stage's time is written beside its counts, so a page that runs long says where.
      const timed = async <T>(stage: string, run: () => Promise<T>): Promise<T> => {
        const start = Date.now();
        const out = await run();
        walked[`${stage} s`] = ((Date.now() - start) / 1000).toFixed(1);
        return out;
      };
      const report = {
        // A mark that copies the ID or the address of the line it stands beside is a glyph without a box.
        looks: await timed("looks", async () => lookFaults(await controlsOf(page, "main", ".docs-mark, .copy-mark"))),
        keys: await timed("keys", () => keyFaults(page)),
        places: await timed("places", () => placeFaults(page)),
        depth: await timed("depth", () => depthFaults(page, walked)),
        pointing: await timed("pointing", () => pointingFaults(page, walked)),
      };
      await info.attach("faults", {
        body: JSON.stringify({ walked, ...report }, null, 1),
        contentType: "application/json",
      });
      // The walk's bounds, stated: how many of each kind were taken of how many the page holds.
      console.log(`${name}: walked ${JSON.stringify(walked)}`);
      for (const [what, faults] of Object.entries(report)) expect.soft(faults, `${name}: ${what}`).toEqual([]);
    });
  }
});

test.describe("what a press does, in the shell", () => {
  test("the organism's list, the server's load, the search and the phone's sections", async ({ page }, info) => {
    test.skip(ONLY.length > 0 && !ONLY.includes("shell"), "not among E2E_PAGES");
    test.skip(!info.project.name.startsWith("desktop-light"), "the grammar is the same in every theme");
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`/convert?organism=${data.organism}`);
    await page.waitForLoadState("networkidle");
    // The masthead at rest: its mark is the home's link of its navigation row, its organism is words that end
    // in ▾, its two tools are glyphs without a box.
    expect(lookFaults(await controlsOf(page, "header.mast", ".mast__brand, .mast__word, .mast__glyph"))).toEqual([]);

    /** What stands in `surface` that opens further. */
    const deeper = (surface: Locator) =>
      surface.evaluate((r) =>
        [...r.querySelectorAll('button[aria-expanded]:not(.info), summary, [role="tablist"], .menu__trigger')].map(
          (e) => e.textContent.trim().slice(0, 30),
        ),
      );
    const organism = page.locator(".mast__organism .menu__trigger");
    if (await organism.count()) {
      await organism.click();
      const list = page.getByRole("dialog", { name: /the organism in view/ });
      await expect(list).toBeVisible();
      expect(await deeper(list)).toEqual([]);
      await page.keyboard.press("Escape");
      await expect(list).toBeHidden();
      await expect(organism).toBeFocused();
    }

    const load = page.locator("footer.foot").getByRole("button", { name: "Server load" });
    await load.click();
    const says = page.getByRole("dialog", { name: "Server load" });
    await expect(says).toBeVisible();
    expect(await deeper(says)).toEqual([]);
    await page.keyboard.press("Escape");
    await expect(says).toBeHidden();
    await expect(load).toBeFocused();

    await page.locator(".mast__palette").click();
    const palette = page.locator("dialog.palette");
    await expect(palette).toBeVisible();
    expect(await deeper(palette)).toEqual([]);
    await page.keyboard.press("Escape");
    await expect(palette).toBeHidden();

    await page.setViewportSize({ width: 320, height: 568 });
    const menu = page.getByRole("button", { name: "Menu", exact: true });
    await menu.click();
    const sheet = page.locator(".ways-panel");
    await expect(sheet).toBeVisible();
    expect(await deeper(sheet)).toEqual([]);
    await page.keyboard.press("Escape");
    await expect(menu).toBeFocused();
  });

  test("no key alone does anything outside a field; Ctrl K opens the search", async ({ page }, info) => {
    test.skip(isPhone(info), "keys");
    await page.goto(convertUrl(data.long));
    await waitForResult(page);
    const address = page.url();
    for (const key of ["/", "?", "k", "s", "ArrowLeft", "ArrowRight"]) await page.keyboard.press(key);
    await expect(page.locator("dialog[open]")).toHaveCount(0);
    expect(page.url()).toBe(address);
    await page.keyboard.press("ControlOrMeta+k");
    await expect(page.locator("dialog.palette")).toBeVisible();
  });
});

/** The name of what holds the focus: a control's accessible words, or the open surface itself. */
const focused = (page: Page) =>
  page.evaluate(() => {
    const e = document.activeElement;
    if (!e || e === document.body) return "nothing";
    if (e.tagName === "DIALOG") return "the panel";
    return (e.getAttribute("aria-label") ?? e.textContent).replace(/\s+/g, " ").trim();
  });

test.describe("the (i)", () => {
  const written = (page: Page) => page.getByRole("button", { name: "About: Written at" });
  const panelOf = (page: Page) => page.getByRole("dialog", { name: "Written at", exact: true });

  test("opens on a press alone, under its field and inside the window", async ({ page }, info) => {
    test.skip(isPhone(info), "a sheet on a phone");
    await page.goto(`/convert?organism=${data.organism}`);
    await appDrawn(page);
    const mark = written(page);
    await mark.hover();
    await page.waitForTimeout(400);
    await mark.focus();
    await expect(page.locator("dialog:popover-open")).toHaveCount(0);
    await mark.click();
    const panel = panelOf(page);
    await expect(panel).toBeVisible();
    await expect(panel).toContainText("Ensembl release");
    const field = page.getByRole("button", { name: /^Written at/ });
    const [at, under] = [await panel.boundingBox(), await field.boundingBox()];
    if (!at || !under) throw new Error("the panel and its field have boxes");
    expect(at.width).toBe(440);
    expect(Math.abs(at.x - under.x)).toBeLessThanOrEqual(1);
    expect(Math.abs(at.y - (under.y + under.height) - 8)).toBeLessThanOrEqual(1);
    // In a window too low for it under the field it stands above; it never covers the field.
    await page.keyboard.press("Escape");
    await page.setViewportSize({ width: 700, height: 520 });
    await field.evaluate((e) => {
      window.scrollBy(0, e.getBoundingClientRect().bottom - window.innerHeight + 40);
    });
    await mark.click();
    await expect(panel).toBeVisible();
    const [low, above] = [await panel.boundingBox(), await field.boundingBox()];
    if (!low || !above) throw new Error("the panel and its field have boxes");
    expect(low.y + low.height).toBeLessThanOrEqual(above.y);
    expect(low.y).toBeGreaterThanOrEqual(0);
    // Its field goes, and it goes with it by a press elsewhere, which keeps the focus where it was put.
    await page.setViewportSize({ width: 1440, height: 900 });
    await expect(panel).toBeVisible();
    await page.getByLabel("Identifier", { exact: true }).click();
    await expect(panel).toBeHidden();
    await expect(page.getByLabel("Identifier", { exact: true })).toBeFocused();
  });

  test("whose text arrives late takes the side that has room for the text", async ({ page }, info) => {
    test.skip(isPhone(info), "a sheet has one place");
    let arrive: () => void = () => undefined;
    const late = new Promise<void>((go) => (arrive = go));
    await page.route(/\/assets\/info-[^/]+\.js$/, async (route) => {
      await late;
      await route.continue();
    });
    // The mark of a list's page, with room for a line of text under it and for the whole text above.
    await page.goto("/batch");
    const mark = written(page);
    const box = await mark.boundingBox();
    const size = page.viewportSize();
    if (!box || !size) throw new Error("no mark on the page");
    await page.setViewportSize({ width: size.width, height: Math.round(box.y + box.height) + 190 });
    await mark.click();
    const panel = page.locator("dialog.info-panel");
    await expect(panel).toContainText("Loading the text");
    arrive();
    await expect(panel).not.toContainText("Loading the text");
    await expect(panel).toHaveAttribute("data-side", "above");
    const [hidden, bottom] = await panel.evaluate((e) => [
      e.scrollHeight - e.clientHeight,
      e.getBoundingClientRect().bottom,
    ]);
    expect(hidden, "the whole text is in view").toBeLessThanOrEqual(1);
    expect(bottom, "and what it explains is not covered").toBeLessThanOrEqual(box.y + box.height);
  });

  test("by keyboard: the panel, its ×, its link, then on in the page; Shift and Tab goes back", async ({
    page,
  }, info) => {
    test.skip(isPhone(info), "a keyboard");
    await page.goto(`/convert?organism=${data.organism}`);
    await appDrawn(page);
    const mark = written(page);
    const panel = panelOf(page);
    await mark.focus();
    await page.keyboard.press("Enter");
    await expect(panel).toBeFocused();
    await page.keyboard.press("Tab");
    expect(await focused(page)).toBe("Close");
    // Its text has come, and with it the section its link names.
    await expect(panel.getByRole("link")).toHaveText(/^Documentation: /);
    await page.keyboard.press("Tab");
    expect(await focused(page)).toMatch(/^Documentation: /);
    // Past its last stop it closes, and the focus is on what follows the mark on the page.
    await page.keyboard.press("Tab");
    await expect(panel).toBeHidden();
    expect(await focused(page)).toMatch(/^Convert to/);
    await page.keyboard.press("Shift+Tab");
    await expect(mark).toBeFocused();
    // From the panel itself, Shift and Tab is the mark again; Escape and × give the focus back to it.
    await page.keyboard.press("Enter");
    await expect(panel).toBeFocused();
    await page.keyboard.press("Shift+Tab");
    await expect(mark).toBeFocused();
    if (await panel.isVisible()) await page.keyboard.press("Escape");
    await expect(panel).toBeHidden();
    await page.keyboard.press("Enter");
    await expect(panel).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(panel).toBeHidden();
    await expect(mark).toBeFocused();
    await page.keyboard.press("Enter");
    await page.keyboard.press("Tab");
    await page.keyboard.press("Enter");
    await expect(panel).toBeHidden();
    await expect(mark).toBeFocused();
  });

  test("its link opens the section of the documentation that says more, and the panel goes with the page", async ({
    page,
  }) => {
    await page.goto(`/convert?organism=${data.organism}`);
    await appDrawn(page);
    await written(page).click();
    const link = panelOf(page).getByRole("link");
    await expect(link).toHaveText(/^Documentation: /);
    const to = new URL((await link.getAttribute("href")) ?? "", page.url());
    await link.click();
    await expect(page).toHaveURL((url) => url.pathname === to.pathname && url.hash === to.hash);
    await expect(page.locator("dialog[open], dialog:popover-open")).toHaveCount(0);
    await expect(page.locator(to.hash)).toBeInViewport();
  });

  test("fades, and stands at once under reduced motion", async ({ page }, info) => {
    test.skip(isPhone(info), "a sheet on a phone");
    /** How long what moves in the panel as it opens takes, in ms. */
    const lasts = async () => {
      await written(page).click();
      const time = await panelOf(page).evaluate((e) =>
        Math.max(
          0,
          ...e.getAnimations({ subtree: true }).map((a) => Number(a.effect?.getComputedTiming().endTime ?? 0)),
        ),
      );
      await page.keyboard.press("Escape");
      await expect(panelOf(page)).toBeHidden();
      return time;
    };
    await page.goto(`/convert?organism=${data.organism}`);
    expect(await lasts()).toBeLessThanOrEqual(200);
    await page.emulateMedia({ reducedMotion: "reduce" });
    expect(await lasts()).toBeLessThanOrEqual(1);
  });

  test("on a phone it is a sheet at the window's foot, with targets a finger meets", async ({ page }, info) => {
    test.skip(!isPhone(info), "a phone");
    await page.goto(`/convert?organism=${data.organism}`);
    const mark = written(page);
    await mark.scrollIntoViewIfNeeded();
    // What answers a finger is 44 px though the mark is 24.
    const box = await mark.boundingBox();
    if (!box) throw new Error("the mark has a box");
    const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
    for (const dy of [-20, 20])
      expect(
        await page.evaluate(
          ([a, b]) => document.elementFromPoint(a ?? 0, b ?? 0)?.closest("button")?.ariaLabel,
          [x, y + dy],
        ),
      ).toBe("About: Written at");
    await mark.tap();
    const sheet = panelOf(page);
    await expect(sheet).toBeVisible();
    await page.waitForTimeout(400);
    expect(await sheet.evaluate((e) => e.matches(":modal"))).toBe(true);
    const content = await sheet.locator(".surface__content").boundingBox();
    const window = page.viewportSize();
    if (!content || !window) throw new Error("the sheet has a box");
    expect(Math.round(content.x)).toBe(0);
    expect(Math.round(content.width)).toBe(window.width);
    expect(Math.round(content.y + content.height)).toBe(window.height);
    expect((await sheet.getByRole("button", { name: "Close" }).boundingBox())?.height).toBeGreaterThanOrEqual(40);
    expect((await sheet.getByRole("link").boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44);
    // A touch on the dimmed page closes it.
    await page.touchscreen.tap(window.width / 2, 40);
    await expect(sheet).toBeHidden();
    await expect(mark).toBeFocused();
  });
});

test.describe("the choices of a form, by keyboard", () => {
  test("Written at takes a year as releases and never sends the form", async ({ page }, info) => {
    test.skip(isPhone(info), "a keyboard");
    const asked: string[] = [];
    page.on("request", (r) => {
      if (r.url().includes("/convert?") && r.url().includes("/api/")) asked.push(r.url());
    });
    await page.goto(`/convert?organism=${data.organism}`);
    await appDrawn(page);
    await page.getByLabel("Identifier", { exact: true }).fill(data.symbol.identifier);
    const choice = page.getByRole("button", { name: /^Written at/ });
    await choice.focus();
    await page.keyboard.press("Enter");
    const field = page.getByRole("combobox", { name: "A release, a range, a year or a month" });
    await expect(field).toBeFocused();
    await page.keyboard.type("2014");
    const options = page.getByRole("option");
    await expect(options.first()).toContainText("current in 2014");
    const first = ((await options.first().textContent()) ?? "").match(/\d+/g)?.slice(0, 2) ?? [];
    await page.keyboard.press("Enter");
    await expect(field).toBeHidden();
    await expect(choice).toBeFocused();
    for (const release of first) await expect(choice).toContainText(release);
    expect(asked).toEqual([]);
    // Escape leaves what was chosen as it is.
    await page.keyboard.press("Enter");
    await expect(field).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(field).toBeHidden();
    await expect(choice).toBeFocused();
    for (const release of first) await expect(choice).toContainText(release);
  });
});
