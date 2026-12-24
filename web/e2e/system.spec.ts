// The visual system's rules, on every page at every width from the smallest phone to a wide screen: nothing scrolls
// sideways, no figure's text runs out of its figure or overlaps another (expectWholeAndTyped); the masthead is opaque,
// one layout on every page, and what scrolls into view stops below it; focus is an outline that forced colours keep.
import { expect, test, type Page } from "@playwright/test";
import {
  appDrawn,
  convertUrl,
  data,
  examplesHere,
  expectAccessible,
  expectWholeAndTyped,
  isPhone,
  openServerLoad,
  pageDrawn,
  settled,
  waitForResult,
} from "./helpers";

const PAGES: [string, string, (page: Page) => Promise<void>][] = [
  [
    "convert",
    `/convert?organism=${data.organism}`,
    async (page) => {
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    },
  ],
  [
    "home",
    `/?organism=${data.organism}`,
    async (page) => {
      // The headline, and the picture drawn.
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      await expect(page.locator(".rings__drawing[data-still]")).toBeAttached({ timeout: 60_000 });
    },
  ],
  ["answer", convertUrl(data.long), waitForResult],
  ["backward", convertUrl(data.backward), waitForResult],
  [
    "batch",
    `/batch?organism=${data.organism}`,
    async (page) => {
      // The page's own form: the head drawn from the server's frame before the code runs is replaced once it runs.
      await expect(page.getByRole("form", { name: "A list" })).toBeVisible();
    },
  ],
  [
    "names",
    `/names?organism=${data.organism}&name=${data.name}`,
    async (page) => {
      await expect(page.locator(".rrows")).toBeVisible();
    },
  ],
  [
    "explore",
    "/organisms",
    async (page) => {
      // The lives are a plate: its rows drawn, each its answer's life, its signature line no longer waiting.
      await expect(page.locator("main h1")).toBeVisible();
      // Data without checked examples draws none.
      if (!(await examplesHere(page)).explore.length) return;
      await expect(page.locator(".explore-lives figure.plate")).toBeVisible();
      await expect(page.locator(".explore-lives .fate").first()).toBeVisible();
      await expect
        .poll(() =>
          page
            .locator(".explore-lives .fate")
            .evaluateAll((rows) => rows.every((r) => r.querySelector("svg") !== null)),
        )
        .toBe(true);
    },
  ],
  [
    "organism",
    `/organisms/${data.organism}`,
    async (page) => {
      // The section through its gene IDs with what each release changed, and its databases.
      await expect(page.locator(".layers__svg")).toBeVisible();
      await expect(page.locator(".flat__svg")).toBeVisible();
      await expect(page.locator(".organism-databases, .rrows").first()).toBeVisible();
    },
  ],
  [
    "api",
    "/docs/api",
    async (page) => {
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    },
  ],
  ...(
    [
      ["legal notice", "/legal"],
      ["privacy (German)", "/privacy/de"],
      ["licences", "/licences"],
      ["accessibility", "/accessibility"],
    ] as const
  ).map(([name, url]): [string, string, (page: Page) => Promise<void>] => [
    name,
    url,
    async (page) => {
      await expect(page.locator(".docs-section").first()).toBeVisible();
    },
  ]),
  [
    "not found",
    "/no/such/page",
    async (page) => {
      await expect(page.getByRole("heading", { level: 1, name: "No such page" })).toBeVisible();
    },
  ],
];

/** The sizes every page is drawn at: a small phone, the zoom of 400 % on a screen 1280 by 1024 px (WCAG 1.4.10) and
 *  of 200 % on one 1440 by 900 px, a tablet, a laptop, a wide screen. */
const SIZES: [number, number][] = [
  [320, 640],
  [320, 256],
  [720, 450],
  [768, 900],
  [1024, 900],
  [2560, 900],
];

test.describe("every page at every width", () => {
  for (const [name, url, ready] of PAGES) {
    test(`${name}: whole, legible figures, no sideways scroll`, async ({ page }, info) => {
      test.skip(!info.project.name.startsWith("desktop"), "the widths are set here; once per theme");
      for (const [width, height] of SIZES) {
        await page.setViewportSize({ width, height });
        await page.goto(url);
        await pageDrawn(page);
        await ready(page);
        await page.evaluate(async () => {
          await document.fonts.ready;
        });
        await page.waitForTimeout(700);
        await expectWholeAndTyped(page, name !== "api");
      }
    });
  }
});

test.describe("six steps of type", () => {
  for (const [name, url, ready] of PAGES) {
    test(`${name}: at most six sizes of the scale in use, each a step of it, beside the keys of the ways`, async ({
      page,
    }, info) => {
      test.skip(!info.project.name.endsWith("light"), "once per width");
      await page.goto(url);
      await pageDrawn(page);
      await ready(page);
      const { sheets, keys } = await page.evaluate(() => {
        // The home is three sheets, one under the other, each a page of its own; any other page is one.
        const parts = [...document.querySelectorAll(".hero, #years, .yours-room")];
        const seen = [document.body, ...parts].map(() => new Set<number>());
        const keys = new Set<number>();
        const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
        for (let node = walker.nextNode(); node; node = walker.nextNode()) {
          const element = node.parentElement;
          if (!element || !node.textContent?.trim() || element.closest(".visually-hidden, [hidden], svg title"))
            continue;
          const box = element.getBoundingClientRect();
          const style = getComputedStyle(element);
          // Text set at no size draws no glyph (on a phone the API page's base, which the page's head states, stays in
          // a path's heading for its name only): it is no size in use.
          if (!box.width || !box.height || style.visibility === "hidden" || parseFloat(style.fontSize) === 0) continue;
          const on = seen[1 + parts.findIndex((part) => part.contains(element))];
          (element.closest(".ways-head") ? keys : on)?.add(Math.round(parseFloat(style.fontSize) * 2) / 2);
        }
        return { sheets: seen.map((sizes) => [...sizes].sort((x, y) => x - y)), keys: [...keys] };
      });
      // The scale's steps and the home's display (tokens.css); a page uses at most six.
      for (const size of [...sheets.flat(), ...keys])
        expect([11, 13.5, 15, 17, 22, 28, 40, 44, 64, 88], `${name}: ${String(size)} px`).toContain(size);
      for (const sizes of sheets) expect(sizes.length, `${name}: ${sizes.join(", ")}`).toBeLessThanOrEqual(6);
    });
  }
});

test("the masthead: opaque, the same places on every page, what scrolls into view stops below it", async ({
  page,
}, info) => {
  test.skip(info.project.name.startsWith("phone"), "the phone's masthead scrolls away with the page");
  const places: Record<string, number> = {};
  for (const [name, url, ready] of PAGES.slice(0, 8)) {
    await page.goto(url);
    await pageDrawn(page);
    await ready(page);
    const masthead = page.locator(".mast");
    const style = await masthead.evaluate((e) => {
      const s = getComputedStyle(e);
      const html = getComputedStyle(document.documentElement);
      return {
        ground: s.backgroundColor,
        position: s.position,
        height: e.getBoundingClientRect().height,
        padding: parseFloat(html.scrollPaddingTop),
      };
    });
    // Opaque: what passes under it is not read through it.
    expect(style.ground, name).toMatch(/^rgb\(/);
    expect(style.position).toBe("sticky");
    expect(style.padding).toBeGreaterThanOrEqual(style.height);
    const theme = await page.locator(".mast__theme").boundingBox();
    const palette = await page.locator(".mast__palette").boundingBox();
    places[name] = Math.round((theme?.x ?? 0) * 10 + (palette?.y ?? 0));
  }
  expect(new Set(Object.values(places)).size, JSON.stringify(places)).toBe(1);
});

test("focus is an outline, kept as the highlight colour in forced colours", async ({ page }) => {
  await page.emulateMedia({ forcedColors: "active" });
  await page.goto(`/convert?organism=${data.organism}`);
  await appDrawn(page);
  await page.keyboard.press("Tab");
  await page.keyboard.press("Tab");
  const ring = await page.evaluate(() => {
    const element = document.activeElement as HTMLElement | null;
    if (!element) return null;
    const style = getComputedStyle(element);
    return { style: style.outlineStyle, width: parseFloat(style.outlineWidth) };
  });
  expect(ring?.style).not.toBe("none");
  expect(ring?.width ?? 0).toBeGreaterThanOrEqual(2);
  // The theme button shows its ring too.
  await page.locator(".mast__theme").focus();
  const theme = await page.evaluate(() => getComputedStyle(document.activeElement as HTMLElement).outlineStyle);
  expect(theme).not.toBe("none");
});

test.describe("one heading system on every page", () => {
  // The home's headline is the display, its only use; every other page's title
  // is the title tier.
  for (const [name, url, ready] of PAGES.filter(([page]) => page !== "home")) {
    test(`${name}: the title, the sections' serif tier, three weights, one head`, async ({ page }, info) => {
      test.skip(!info.project.name.startsWith("desktop"), "the widths are set here; once per theme");
      for (const width of [1440, 390]) {
        await page.setViewportSize({ width, height: 900 });
        await page.goto(url);
        await pageDrawn(page);
        await ready(page);
        await expect(page.locator("main h1")).toBeVisible();
        await page.evaluate(async () => {
          await document.fonts.ready;
        });
        const found = await page.evaluate(() => {
          const face = (e: Element) => getComputedStyle(e).fontFamily.split(",")[0]?.replace(/"/g, "") ?? "";
          const size = (e: Element) => parseFloat(getComputedStyle(e).fontSize);
          const h1 = document.querySelector("main h1");
          // A section of the page: every h2 of the content but a statement's title.
          const headings = [...document.querySelectorAll("main h2")].filter((e) => !e.closest(".notice"));
          const tier = (e: Element) => ({
            text: e.textContent.slice(0, 30),
            face: face(e),
            size: size(e),
            // On a page of text and under an answer a section's title stands in the gutter beside what it is of, a step
            // smaller.
            beside: e.closest(".docs-text, .answer-section") !== null,
            // A part of a drawing is named as the drawing names all it holds: in the plate's gutter, in its face. A
            // section that stands under a drawing's rule, as Names' rows by database, is a section all the same. The IDs an
            // answer's drawing only counts are listed under it as a part of it.
            drawn: e.matches(".beside__name, .gene-group__title, .answer-set__title"),
          });
          const weights = new Set<string>();
          for (const e of document.querySelectorAll("body *")) {
            if (![...e.childNodes].some((n) => n.nodeType === 3 && (n.textContent ?? "").trim())) continue;
            const s = getComputedStyle(e);
            if (s.display === "none" || s.visibility === "hidden") continue;
            weights.add(s.fontWeight);
          }
          // Every page's head: the title and one sentence, or the title of a way of working beside the keys of the two others.
          const head = document.querySelector("main :is(.page-head, .docs-head)");
          return {
            h1: h1 ? { face: face(h1), size: size(h1), text: h1.textContent } : null,
            sections: headings.map(tier),
            weights: [...weights].sort(),
            head: head
              ? {
                  h1: head.querySelector(":scope > h1") !== null,
                  lede: head.querySelector(":scope > .lede") !== null,
                }
              : null,
            keys: document.querySelectorAll("main .way-key__line").length,
          };
        });
        // Over an answer the page's title is its sentence, with no head of its own; Names over an answer is titled with
        // the name itself, in the face of every identifier.
        const answer = name === "answer" || name === "backward";
        expect(found.h1?.face, `${name} ${width}`).toBe(name === "names" ? "JetBrains Mono Variable" : "IDTrack Serif");
        expect(found.h1?.size, `${name} ${width}`).toBe(width >= 720 ? 40 : 28);
        for (const s of found.sections) {
          expect(s.face, `${name} ${width}: ${s.text}`).toBe(s.drawn ? "Inter Variable" : "IDTrack Serif");
          if (!s.drawn) expect(s.size, `${name} ${width}: ${s.text}`).toBe(width >= 720 && !s.beside ? 28 : 22);
        }
        for (const w of found.weights) expect(["400", "520", "640"], `${name} ${width}: weight ${w}`).toContain(w);
        if (found.keys) expect(found.keys, `${name}: the keys of the ways`).toBe(2);
        if (!(found.keys || answer)) expect(found.head, `${name}: the page's head`).toEqual({ h1: true, lede: true });
      }
    });
  }
});

/** The pages whose head the build draws into the page the server sends (src/prerender.tsx). */
const FRAMED = ["/batch", "/names", "/organisms", "/docs/api"];
/** The head of a way of working whole, its title and the keys of the two others; of another page the sentence under its
 *  title. */
const HEAD = "main :is(.ways-head, :not(.ways-title) > h1 ~ .lede)";

test("every page is drawn before its code runs: the masthead and the page's head, in the places the page keeps", async ({
  browser,
}, info) => {
  test.skip(!info.project.name.startsWith("desktop-light"), "the frame is the same in every theme");
  for (const width of [1440, 820, 390]) {
    // The code is on its way and does not come: what a page says where no script runs at all is another page
    // (site.spec.ts).
    const off = await browser.newContext({ viewport: { width, height: 900 } });
    await off.route("**/assets/*.js", () => undefined);
    const on = await browser.newContext({ viewport: { width, height: 900 } });
    for (const path of FRAMED) {
      const raw = await off.newPage();
      await raw.goto(`${path}?organism=${data.organism}`, { waitUntil: "commit" });
      await expect(raw.locator(".mast .mast__nav .mast__link")).toHaveCount(5);
      await expect(raw.getByRole("heading", { level: 1 })).toBeVisible();
      // Shown, not only there: a page whose stylesheet is on its way is held hidden until it has come.
      const place = async (p: Page) => {
        await expect(p.locator(HEAD)).toBeVisible();
        return p.locator(HEAD).evaluate((e) => {
          const r = e.getBoundingClientRect();
          // Without script one line more stands over the frame (components/NeedsScript.tsx).
          const said = document.querySelector("main .needs-script")?.getBoundingClientRect().height ?? 0;
          return [Math.round(r.left), Math.round(r.top - said), Math.round(r.width), e.textContent];
        });
      };
      const before = await place(raw);
      const page = await on.newPage();
      const problems: string[] = [];
      page.on("console", (m) => {
        if (m.type() === "error" || m.type() === "warning") problems.push(m.text());
      });
      await page.goto(`${path}?organism=${data.organism}`);
      await expect(page.locator("footer.foot")).toBeVisible(); // the app drew the page: the frame is replaced
      expect(await place(page), `${path} at ${width} px: the head the code draws is the frame's`).toEqual(before);
      expect(problems, `${path}: nothing refused (an inline style or script) or preloaded in vain`).toEqual([]);
      await raw.close();
      await page.close();
    }
    await off.close();
    await on.close();
  }
});

test("every page's head starts at one x", async ({ page }, info) => {
  test.skip(!info.project.name.startsWith("desktop-light"), "the widths are set here");
  await page.setViewportSize({ width: 1440, height: 900 });
  const starts = new Set<number>();
  // A page of the documentation stands beside its rail, and its sentence under its title there.
  for (const path of FRAMED) {
    await page.goto(path.includes("?") ? path : `${path}?organism=${data.organism}`);
    await expect(page.locator("footer.foot")).toBeVisible();
    await expect(page.locator(HEAD)).toBeVisible();
    // Both read in one moment: the page's head as sent gives its place to the page's own.
    const [title, under] = await page
      .locator(HEAD)
      .evaluate((e) =>
        [e.matches(".ways-head") ? e : e.closest("main")?.querySelector("h1"), e].map((of) =>
          Math.round(of?.getBoundingClientRect().left ?? NaN),
        ),
      );
    expect(under, `${path}: under its title`).toBe(title);
    if (!path.startsWith("/docs")) starts.add(under ?? NaN);
  }
  expect([...starts]).toHaveLength(1);
});

/** Boxes of the cards shown, against the window: every one 16 px inside its edges (measured once their opening has
 *  run: every animation that runs to an end has ended). */
async function cardsOut(page: Page): Promise<string[]> {
  await page.evaluate(() =>
    Promise.all(
      document
        .getAnimations()
        .filter((a) => a.playState === "running" && a.effect?.getTiming().iterations !== Infinity)
        .map((a) => a.finished.catch(() => undefined)),
    ),
  );
  return page.evaluate(() => {
    const out: string[] = [];
    const w = document.documentElement.clientWidth;
    const h = window.innerHeight;
    // A Key that flows under its signature line stands in the page, not over it: it is no card over the window.
    for (const card of document.querySelectorAll("dialog.surface")) {
      const r = card.getBoundingClientRect();
      if (r.width === 0) continue;
      const sheet = card.matches("[data-sheet]");
      // A sheet from the bottom spans the window's width by design; a card stands 16 px inside every edge; each to within
      // the half pixel that a browser rounds away.
      const edge = (sheet ? 0 : 16) - 0.5;
      if (r.left < edge || r.right > w - edge || r.top < edge || r.bottom > h - edge)
        out.push(
          `${card.className} at [${Math.round(r.left)}, ${Math.round(r.top)}, ${Math.round(r.right)}, ${Math.round(r.bottom)}]`,
        );
    }
    return out;
  });
}

test.describe("cards and menus", () => {
  test("every menu, choice and (i) opens on a press, inside the window, and the focus comes back", async ({
    page,
  }, info) => {
    test.skip(!info.project.name.startsWith("desktop"), "the widths are set here; once per theme");
    test.setTimeout(180_000);
    let opened = 0;
    for (const width of [320, 390, 1440]) {
      await page.setViewportSize({ width, height: width < 641 ? 740 : 900 });
      for (const path of [
        `/docs/api?organism=${data.organism}`,
        `/batch?organism=${data.organism}`,
        convertUrl(data.long),
      ]) {
        await page.goto(path);
        await pageDrawn(page);
        if (path.includes("id=")) await waitForResult(page);
        // Every menu, choice and (i) opens under a press inside the window and gives the focus back on Escape.
        const menus = page.locator(".menu__trigger:visible, .info:visible");
        const n = Math.min(await menus.count(), 10);
        for (let i = 0; i < n; i++) {
          const trigger = menus.nth(i);
          await trigger.scrollIntoViewIfNeeded();
          await trigger.click();
          await expect(page.locator("dialog.surface")).toBeVisible();
          expect(await cardsOut(page), `${path} surface #${i} at ${width} px`).toEqual([]);
          await page.keyboard.press("Escape");
          await expect(page.locator("dialog.surface")).toHaveCount(0);
          expect(await page.evaluate(() => document.activeElement?.tagName), `${path} #${i}`).not.toBe("BODY");
        }
        opened += n;
      }
    }
    expect(opened).toBeGreaterThan(0);
  });
});

test("a phone's signature line: the claim in two lines at most, beside a Key alone or under two buttons", async ({
  page,
}, info) => {
  test.skip(!isPhone(info), "a phone's line");
  await page.goto(convertUrl(data.long));
  await waitForResult(page);
  const lines = await page.locator("figure.plate > .plate__sign").evaluateAll((signs) =>
    signs.map((sign) => {
      const rows = new Set(
        [...sign.children]
          .filter((c) => c.getClientRects().length > 0)
          .map((c) => Math.round(c.getBoundingClientRect().top / 4)),
      );
      const claim = sign.querySelector(".plate__claim");
      const claimed = claim
        ? Math.round(claim.getBoundingClientRect().height / parseFloat(getComputedStyle(claim).lineHeight))
        : 0;
      return {
        rows: rows.size,
        buttons: sign.querySelectorAll(":scope > :is(button, .surface-root)").length,
        claimed,
      };
    }),
  );
  expect(lines.length).toBeGreaterThan(0);
  for (const line of lines) {
    expect(line.rows, JSON.stringify(line)).toBeLessThanOrEqual(line.buttons > 1 ? 2 : 1);
    expect(line.claimed, JSON.stringify(line)).toBeLessThanOrEqual(2);
  }
});

test("a plate's Key opens beside or under its drawing, never over it, and stays while the pointer crosses the figure", async ({
  page,
}) => {
  await page.goto(convertUrl(data.long));
  await waitForResult(page);
  const plate = page
    .locator("figure.plate")
    .filter({ has: page.locator(".plate__key") })
    .first();
  const key = plate.locator(".plate__key");
  await key.scrollIntoViewIfNeeded();
  await key.click();
  await expect(key).toHaveAttribute("aria-expanded", "true");
  const card = page.getByRole("region", { name: "Key of the figure" });
  await expect(card).toBeVisible();
  // Never over the drawing: its box and the drawing's do not meet.
  const drawing = await plate.locator(".plate__drawing").boundingBox();
  const box = await card.boundingBox();
  if (drawing && box) {
    const meet =
      box.x < drawing.x + drawing.width &&
      drawing.x < box.x + box.width &&
      box.y < drawing.y + drawing.height &&
      drawing.y < box.y + box.height;
    expect(meet).toBe(false);
  }
  // Everything in it is reached by keyboard (a card that scrolls is a tab stop: axe's scrollable-region-focusable).
  await expectAccessible(page);
  // A press only: the pointer crossing the figure keeps it; a second press closes it.
  if (drawing) await page.mouse.move(drawing.x + drawing.width / 2, drawing.y + drawing.height / 2, { steps: 5 });
  await page.waitForTimeout(400);
  await expect(key).toHaveAttribute("aria-expanded", "true");
  await key.click();
  await expect(key).toHaveAttribute("aria-expanded", "false");
});

test("every inner plate's release rule stands at one place in the column", async ({ page }, info) => {
  // Names' lanes and an organism's figures draw on the plates' one gutter (components/figure/gutter.ts); so does Convert's
  // plate where the graph has examples.
  for (const address of [
    `/names?organism=${data.organism}&name=${encodeURIComponent(data.name)}`,
    `/organisms/${data.organism}`,
  ]) {
    await page.goto(address);
    // A rule is a line of no height: it is read by its box, once drawn.
    const head = page.locator("figure.plate:not([aria-busy]) .rule__head").first();
    await expect(head.locator("line").first()).toBeAttached({ timeout: 60_000 });
    await settled(page);
    // Both read in one moment: the plates that arrive meanwhile move them together.
    const [rule, column, numbers] = await page.evaluate(() => {
      const head = document.querySelector("figure.plate .rule__head");
      const level = [...(head?.querySelectorAll("line") ?? [])].find(
        (l) => l.getAttribute("y1") === l.getAttribute("y2"),
      );
      const box = (of: Element | null | undefined) => {
        const r = of?.getBoundingClientRect();
        return { x: r?.left ?? NaN, width: r?.width ?? NaN };
      };
      // The releases and their years under the axis, from the first's left edge to the last's right.
      const under = [...(head?.querySelectorAll("text") ?? [])]
        .filter((t) => /^\d+$/.test(t.textContent))
        .map((t) => t.getBoundingClientRect());
      const x = Math.min(...under.map((r) => r.left));
      return [
        box(level),
        box(document.querySelector("figure.plate")),
        { x, width: Math.max(...under.map((r) => r.right)) - x },
      ] as const;
    });
    const width = column.width;
    const gutter = isPhone(info) ? 0 : 2 * ((width - 11 * 24) / 12 + 24);
    // It begins at the third axis. An end with nothing beside it, on a phone the first too, is its label's: the label
    // ends on the column's edge, and the axis short of it by less than half a label.
    if (gutter) expect(Math.abs(rule.x - (column.x + gutter)), address).toBeLessThanOrEqual(1.5);
    const free = [column.x + width - (numbers.x + numbers.width), ...(gutter ? [] : [numbers.x - column.x])];
    const short = [column.x + width - (rule.x + rule.width), ...(gutter ? [] : [rule.x - column.x])];
    // Half a label is taken as whole pixels, and a browser sets its letters on parts of one: less than two are left.
    for (const px of free) {
      expect(px, address).toBeGreaterThanOrEqual(0);
      expect(px, address).toBeLessThan(2);
    }
    for (const px of short) {
      expect(px, address).toBeGreaterThanOrEqual(0);
      expect(px, address).toBeLessThan(14);
    }
  }
});

test.describe("forced colours", () => {
  test("of the languages of the code, the chosen one alone is outlined", async ({ page }) => {
    await page.emulateMedia({ forcedColors: "active" });
    await page.goto("/docs/api");
    // The app's own page: read while it takes the place of the server's frame, an option taken out of it has no style.
    await appDrawn(page);
    const languages = page.getByRole("radiogroup", { name: "The language of the code" }).first().getByRole("radio");
    await expect(languages.first()).toBeVisible();
    const told = await languages.evaluateAll((all) =>
      all.map((e) => [e.getAttribute("aria-checked") === "true", getComputedStyle(e).outlineStyle !== "none"]),
    );
    expect(told.length).toBeGreaterThan(1);
    expect(told.filter(([, outlined]) => outlined)).toEqual([[true, true]]);
  });

  test("in forced colours the option chosen is told, and the shell reads whole to axe", async ({ page }, info) => {
    test.skip(!info.project.name.startsWith("desktop-light"), "forced colours are their own theme");
    await page.emulateMedia({ forcedColors: "active" });
    await page.goto(convertUrl(data.long));
    await waitForResult(page);
    const option = page.locator('.segmented__option[aria-checked="true"]').first();
    if (await option.count()) expect(await option.evaluate((e) => getComputedStyle(e).outlineStyle)).not.toBe("none");
    // The shell in forced colours, as axe reads it: the masthead, a card open, the server's load.
    await expectAccessible(page);
    await page.goto(`/convert?organism=${data.organism}`);
    await appDrawn(page);
    const organism = page.getByRole("button", { name: /the organism in view/ });
    if (await organism.count()) {
      await organism.click();
      await expect(page.locator(".organisms__option").first()).toBeVisible();
      await expectAccessible(page);
      await page.keyboard.press("Escape");
    }
    await openServerLoad(page);
    await expectAccessible(page);
  });
});

test.describe("the masthead's tools", () => {
  test("the palette's code is there before the first press; a page's name ranks over what is typed", async ({
    page,
  }, info) => {
    test.skip(isPhone(info), "a keyboard's shortcut");
    await page.goto(`/convert?organism=${data.organism}`);
    await page.waitForLoadState("networkidle");
    // Fetched once the page is idle: the press asks for no code.
    await expect
      .poll(() =>
        page.evaluate(() => performance.getEntriesByType("resource").some((e) => e.name.includes("CommandPalette"))),
      )
      .toBe(true);
    const asked: string[] = [];
    page.on("request", (request) => {
      if (request.url().endsWith(".js")) asked.push(request.url());
    });
    await page.keyboard.press("ControlOrMeta+k");
    const field = page.getByRole("combobox", { name: /^Search/ });
    await expect(field).toBeFocused();
    expect(asked.filter((u) => u.includes("CommandPalette"))).toEqual([]);
    await field.fill("api");
    // A page named as the masthead names it.
    await expect(page.locator(".palette__option").first()).toHaveText("API");
    await field.fill("dark");
    await expect(page.locator(".palette__option").first()).toHaveText(/^Switch to the dark theme/);
    await page.keyboard.press("Enter");
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    await expect(page.locator('p[role="status"]')).toHaveText("Theme: dark.");
    await expect(page.locator("dialog.palette")).toHaveCount(0);
    await expect.poll(() => page.evaluate(() => document.activeElement?.tagName)).not.toBe("BODY");
  });

  test("the theme button says the theme now in force", async ({ page }, info) => {
    test.skip(!info.project.name.startsWith("desktop-light"), "from the light theme");
    await page.goto(`/convert?organism=${data.organism}`);
    await appDrawn(page);
    await page.locator(".mast__theme").click();
    await expect(page.locator('p[role="status"]')).toHaveText("Theme: dark.");
  });

  test("a page prints as dark ink on white without the site's controls, whatever the theme", async ({ page }, info) => {
    test.skip(!info.project.name.startsWith("desktop-dark"), "the dark theme is the case to print");
    for (const path of ["/legal", convertUrl(data.long)]) {
      await page.goto(path);
      // Set on the page itself: Firefox forgets what was set before its first one.
      await page.emulateMedia({ media: "print" });
      await expect(page.locator("footer.foot")).toBeAttached();
      if (path.includes("id=")) await waitForResult(page);
      const m = await page.evaluate(() => ({
        mast: [...document.querySelectorAll(".mast")].map((e) => getComputedStyle(e).display).join(),
        ink: getComputedStyle(document.body).color,
        forms: [...document.querySelectorAll("form, .ways-head")].filter((e) => getComputedStyle(e).display !== "none")
          .length,
      }));
      expect(m.mast, path).toBe("none");
      expect(m.ink, path).toBe("rgb(0, 0, 0)");
      expect(m.forms, path).toBe(0);
    }
  });
});
