// One grammar of interaction (web/DESIGN.md, "What a visitor can do"), held page by page: every interactive element is
// a link, a button, a menu, a fold, tabs or a hint (or a figure's Key), with the look of its kind and no other's; no
// control answers pointing; a hint's note is inert and short; what one press reveals holds no further fold, menu,
// tabs or drawer, and no tabs stand in tabs; every plate has its Key first on its line, its entries the marks drawn.
//
// Each page is a test of its own and reports every fault it finds (soft expectations), so that a page's area reads its
// own list. To walk some pages only: E2E_PAGES="answer,batch" npx playwright test e2e/interaction.spec.ts
import { expect, test, type Page } from "@playwright/test";
import { convertUrl, data, waitForResult } from "./helpers";

const PAGES: [string, string, (page: Page) => Promise<void>][] = [
  ["home", `/?organism=${data.organism}`, () => Promise.resolve()],
  ["convert", `/convert?organism=${data.organism}`, () => Promise.resolve()],
  ["answer", convertUrl(data.long), waitForResult],
  ["batch", `/batch?organism=${data.organism}`, () => Promise.resolve()],
  [
    "batch result",
    `/batch?organism=${data.organism}`,
    async (page) => {
      await page.getByLabel("Identifiers", { exact: true }).fill(data.batch.join("\n"));
      await page.getByRole("button", { name: /^Convert/ }).click();
      await page.locator(".strip__svg").waitFor();
    },
  ],
  [
    "batch threads",
    `/batch?organism=${data.organism}&view=releases`,
    async (page) => {
      await page.getByLabel("Identifiers", { exact: true }).fill(data.batch.join("\n"));
      await page.getByRole("button", { name: /^Convert/ }).click();
      await page.locator(".threads__svg").waitFor();
    },
  ],
  ["names", `/names?organism=${data.organism}&name=${data.name}`, () => Promise.resolve()],
  ["explore", `/organisms?organism=${data.organism}`, () => Promise.resolve()],
  ["explore, the graphs", `/organisms?organism=${data.organism}&tab=graphs`, () => Promise.resolve()],
  ["organism", `/organisms/${data.organism}`, () => Promise.resolve()],
  ["organism, history", `/organisms/${data.organism}?tab=history`, () => Promise.resolve()],
  ["organism, databases", `/organisms/${data.organism}?tab=databases`, () => Promise.resolve()],
  ["method", `/method?organism=${data.organism}`, () => Promise.resolve()],
  ["method, accuracy", `/method?organism=${data.organism}&accuracy=family`, () => Promise.resolve()],
  ["developers", `/developers?organism=${data.organism}`, () => Promise.resolve()],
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
  kind: "link" | "button" | "menu" | "fold" | "tab" | "hint" | "key" | "other";
  solid: boolean;
  dotted: boolean;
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
      const nodes = main.querySelectorAll(
        'a[href], button, [role="button"], [role="link"], [role="tab"], .hint__term, summary',
      );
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
        const style = st.textDecorationStyle;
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
            : e.classList.contains("hint__term")
              ? "hint"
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
          solid: (line && style === "solid") || titled,
          dotted: line && style === "dotted",
          boxed: sides >= 3 || (filled && kind === "button"),
          chevron: Boolean(first?.classList.contains("fold__chevron")),
          caret: e.textContent.trim().endsWith("▾"),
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
    if (c.dotted && c.kind !== "hint") faults.push(`a dotted underline on a ${c.kind}: ${c.where}`);
    if (c.solid && c.kind !== "link") faults.push(`a solid underline on a ${c.kind}: ${c.where}`);
    if (c.kind === "link" && !c.solid) faults.push(`a link without its solid underline: ${c.where}`);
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
const BOUND = { fold: 5, menu: 4, details: 4, hint: 8, pointing: 12 } as const;

/** Every walk's count: "8 of 23" (the bound taken and what the page holds), by kind. */
type Walked = Record<string, string>;

/** What each press of a page's folds, menus and `details` rows reveals: a fold, a menu, a drawer or tabs inside it is
 *  a second level. The openers are marked once, as the page arrives (a press changes `aria-expanded`, so a locator by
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
          .filter((e) => !e.matches('.menu__trigger, .plate__key, [role="tab"]'))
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
            'button[aria-expanded]:not(.plate__key), summary, [role="tablist"], .menu__trigger',
          ),
        ].filter((n) => n !== e && n.getClientRects().length > 0);
        return nested.map((n) => n.textContent.replace(/\s+/g, " ").trim().slice(0, 30));
      })
      .catch(() => [] as string[]);
    for (const what of inside) faults.push(`"${what}" inside what "${name}" opened`);
    await page.keyboard.press("Escape");
    if ((await opener.getAttribute("aria-expanded").catch(() => null)) === "true")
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

/** Every hint's note: inert and short (at most about 40 words, nothing to press in it). */
async function hintFaults(page: Page, walked: Walked): Promise<string[]> {
  const faults: string[] = [];
  const hints = page.locator("main .hint__term:visible");
  const all = await hints.count();
  const n = Math.min(all, BOUND.hint);
  walked["hint"] = `${String(n)} of ${String(all)}`;
  for (let i = 0; i < n; i++) {
    const hint = hints.nth(i);
    await hint.focus().catch(() => undefined);
    const note = page.locator(".hint-note").last();
    if (!(await note.isVisible().catch(() => false))) {
      faults.push(`a hint that shows no note: ${(await hint.textContent()) ?? ""}`);
      continue;
    }
    const read = await note.evaluate((e) => ({
      words: e.textContent.trim().split(/\s+/).length,
      controls: e.querySelectorAll("a, button, input, select, textarea, [tabindex]").length,
    }));
    const name = ((await hint.textContent()) ?? (await hint.getAttribute("aria-label")) ?? "").trim().slice(0, 30);
    if (read.controls) faults.push(`a hint's note with a control in it: ${name}`);
    if (read.words > 45) faults.push(`a hint's note of ${String(read.words)} words: ${name}`);
    await page.keyboard.press("Escape");
  }
  return faults;
}

/** Controls that show something on pointing: a link or a button must show nothing but its own hover state. */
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
      .locator('.hint-note, [role="tooltip"]:visible, .fig-note:visible, .menu__card')
      .count()
      .catch(() => 0);
    if (shown)
      faults.push(`pointing shows something on a control: ${((await c.textContent()) ?? "").trim().slice(0, 40)}`);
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
    const key = plate.locator(".plate__key");
    if ((await key.getAttribute("aria-expanded")) !== "true") await key.click();
    const kinds = await plate.evaluate((f) => {
      const drawn = new Set(
        [...f.querySelectorAll(".plate__drawing [data-glyph]")].map((e) => e.getAttribute("data-glyph") ?? ""),
      );
      const named = new Set(
        [...f.querySelectorAll(".plate__legend [data-glyph]")].map((e) => e.getAttribute("data-glyph") ?? ""),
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

test.describe("one grammar of interaction", () => {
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
        looks: await timed("looks", async () => lookFaults(await controlsOf(page))),
        keys: await timed("keys", () => keyFaults(page)),
        hints: await timed("hints", () => hintFaults(page, walked)),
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

test.describe("one grammar of interaction, in the shell", () => {
  test("the masthead, the footer, the palette and the drawers", async ({ page }, info) => {
    test.skip(ONLY.length > 0 && !ONLY.includes("shell"), "not among E2E_PAGES");
    test.skip(!info.project.name.startsWith("desktop-light"), "the grammar is the same in every theme");
    test.setTimeout(240_000);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`/convert?organism=${data.organism}`);
    await page.waitForLoadState("networkidle");
    const faults: Record<string, string[]> = {};
    // The masthead (its mark is the home's link of its navigation row) and the footer, as they stand.
    faults["masthead"] = lookFaults(await controlsOf(page, "header.mast", ".mast__brand"));
    faults["footer"] = lookFaults(await controlsOf(page, "footer.foot"));
    // The footer's one fold, opened: it holds links, nothing that opens further.
    const fold = page.locator("footer.foot .foot__fold");
    await fold.click();
    await expect(fold).toHaveAttribute("aria-expanded", "true");
    faults["footer, depth"] = await page
      .locator("footer.foot .foot__open")
      .evaluate((r) =>
        [...r.querySelectorAll('button, summary, [role="tablist"], .menu__trigger')].map(
          (e) => `"${e.textContent.trim().slice(0, 30)}" inside the footer's fold`,
        ),
      );
    faults["footer, opened"] = lookFaults(await controlsOf(page, "footer.foot .foot__open"));
    await fold.click();
    // The organism's list (a menu), the load drawer and the palette: each holds nothing that opens further.
    await page.locator(".org-chip__button").click();
    faults["organism menu, depth"] = await page
      .locator(".menu__card")
      .evaluate((r) =>
        [...r.querySelectorAll('button[aria-expanded], summary, [role="tablist"], .menu__trigger')].map(
          (e) => `"${e.textContent.trim().slice(0, 30)}" inside the organisms' menu`,
        ),
      );
    await page.keyboard.press("Escape");
    await page.locator(".load-monitor__trigger").click();
    const drawer = page.getByRole("dialog", { name: "Server load" });
    await expect(drawer).toBeVisible();
    faults["load drawer"] = lookFaults(await controlsOf(page, "dialog.load-panel"));
    faults["load drawer, depth"] = await page
      .locator("dialog.load-panel")
      .evaluate((d) =>
        [...d.querySelectorAll('button[aria-expanded], summary, [role="tablist"], .menu__trigger')].map(
          (e) => `"${e.textContent.trim().slice(0, 30)}" inside the drawer`,
        ),
      );
    await page.keyboard.press("Escape");
    await expect(drawer).toBeHidden();
    await page.locator(".mast__palette").click();
    const palette = page.locator("dialog.palette");
    await expect(palette).toBeVisible();
    faults["palette, depth"] = await palette.evaluate((d) =>
      [...d.querySelectorAll('button[aria-expanded], summary, [role="tablist"], .menu__trigger')].map(
        (e) => `"${e.textContent.trim().slice(0, 30)}" inside the palette`,
      ),
    );
    await page.keyboard.press("Escape");
    // The phone's drawer of the sections: links, and below 360 px the theme's button.
    await page.setViewportSize({ width: 320, height: 568 });
    await page.getByRole("button", { name: "Sections" }).click();
    const sections = page.getByRole("dialog", { name: "IDTrack" });
    await expect(sections).toBeVisible();
    faults["sections drawer"] = lookFaults(await controlsOf(page, "dialog.drawer--menu"));
    await info.attach("faults", { body: JSON.stringify(faults, null, 1), contentType: "application/json" });
    for (const [what, list] of Object.entries(faults)) expect.soft(list, `shell: ${what}`).toEqual([]);
  });
});
