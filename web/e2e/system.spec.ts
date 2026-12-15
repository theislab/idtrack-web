// The visual system's rules, on every page at every width from the smallest phone to a wide screen: nothing scrolls
// sideways, no figure's text runs out of its figure or overlaps another (expectWholeAndTyped); the masthead is opaque,
// one layout on every page, and what scrolls into view stops below it; focus is an outline that forced colours keep.
import { expect, test, type Page } from "@playwright/test";
import {
  convertUrl,
  data,
  expectAccessible,
  expectWholeAndTyped,
  isPhone,
  journeysAnswered,
  pageDrawn,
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
      // The headline, and the picture's caption drawn (a window too short for it leaves the caption out).
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      await expect(page.locator(".hero2__caption")).toBeAttached();
    },
  ],
  ["answer", convertUrl(data.long), waitForResult],
  ["backward", convertUrl(data.backward), waitForResult],
  [
    "batch",
    `/batch?organism=${data.organism}`,
    async (page) => {
      // The page's own form: the head drawn from the server's frame before the code runs is replaced once it runs.
      await expect(page.getByRole("form", { name: "Batch conversion" })).toBeVisible();
    },
  ],
  [
    "names",
    `/names?organism=${data.organism}&name=${data.name}`,
    async (page) => {
      await expect(page.locator("main table").first()).toBeVisible();
    },
  ],
  [
    "explore",
    "/organisms",
    async (page) => {
      // A graph whose showcase answers no journey says so in one sentence and draws no figure.
      if (!(await journeysAnswered(page.request, data.organism))) {
        await expect(page.locator(".journeys-story__none")).toBeVisible();
        return;
      }
      // The journeys are a plate: its rows drawn (each its path, or the words that it has none to draw), its signature
      // line no longer waiting.
      await expect(page.locator(".journeys-story figure.plate")).toBeVisible();
      await expect(page.locator(".journeys-story .jr-row").first()).toBeVisible();
      await expect
        .poll(() =>
          page
            .locator(".journeys-story .jr-row")
            .evaluateAll((rows) => rows.every((r) => r.querySelector("svg.pd, .jr-row__none") !== null)),
        )
        .toBe(true);
      await expect(page.locator(".journeys-story .plate__sign")).not.toContainText("drawn when they arrive");
    },
  ],
  [
    "explore, the graphs",
    "/organisms?tab=graphs",
    async (page) => {
      // The five graphs as five fields on one axis (explore's plate): its release rule drawn.
      await expect(page.locator(".gfield__axis")).toBeVisible();
    },
  ],
  [
    "organism",
    `/organisms/${data.organism}`,
    async (page) => {
      // The organism's strip (the engraved still and its bands).
      await expect(page.locator(".ostrip__bands").first()).toBeVisible();
    },
  ],
  [
    "organism, databases by release",
    `/organisms/${data.organism}?tab=databases`,
    async (page) => {
      await expect(page.locator(".dbm svg")).toBeVisible();
    },
  ],
  [
    "method",
    "/method",
    async (page) => {
      await expect(page.locator("figure.play").first()).toBeVisible();
    },
  ],
  [
    "method, each family whole",
    "/method?accuracy=family",
    async (page) => {
      await expect(page.locator(".bench").first()).toBeVisible();
    },
  ],
  [
    "developers",
    "/developers",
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
      await expect(page.locator(".doc__section").first()).toBeVisible();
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
        await expectWholeAndTyped(page, name !== "developers");
      }
    });
  }
});

test.describe("six steps of type", () => {
  for (const [name, url, ready] of PAGES) {
    test(`${name}: at most six sizes of the scale in use, each a step of it`, async ({ page }, info) => {
      test.skip(!info.project.name.endsWith("light"), "once per width");
      await page.goto(url);
      await pageDrawn(page);
      await ready(page);
      const sizes = await page.evaluate(() => {
        const seen = new Set<number>();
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
          seen.add(Math.round(parseFloat(style.fontSize) * 2) / 2);
        }
        return [...seen].sort((x, y) => x - y);
      });
      // The scale's six steps and the home's display steps (tokens.css); a page uses at most six.
      for (const size of sizes)
        expect([11, 13.5, 15, 17, 28, 40, 44, 72], `${name}: ${String(size)} px`).toContain(size);
      expect(sizes.length, `${name}: ${sizes.join(", ")}`).toBeLessThanOrEqual(6);
    });
  }
});

test("the masthead: glass, the same places on every page, what scrolls into view stops below it", async ({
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
        filter: s.backdropFilter,
        position: s.position,
        height: e.getBoundingClientRect().height,
        padding: parseFloat(html.scrollPaddingTop),
      };
    });
    // Glass: the page shows through blurred, never sharp.
    expect(style.filter, name).toContain("blur");
    expect(style.position).toBe("sticky");
    expect(style.padding).toBeGreaterThanOrEqual(style.height);
    const theme = await page.locator(".theme-button").boundingBox();
    const palette = await page.locator(".mast__palette").boundingBox();
    places[name] = Math.round((theme?.x ?? 0) * 10 + (palette?.y ?? 0));
  }
  expect(new Set(Object.values(places)).size, JSON.stringify(places)).toBe(1);
});

/** Answers of /status for each state the load monitor shows, with the widest values of its kind (a share of 99.9 %,
 *  memory of three digits of GiB) or the narrowest (0.0 %, 0.01 GiB), so that a value's change is measured. */
type StatusRoute =
  "waiting" | "ok" | "busy" | "memory" | "saturated" | "late" | "refused" | "unreadable" | "unreachable";
const STATES: StatusRoute[] = [
  "waiting",
  "ok",
  "busy",
  "memory",
  "saturated",
  "late",
  "refused",
  "unreadable",
  "unreachable",
];

async function routeStatus(page: Page, state: StatusRoute, widest: boolean): Promise<void> {
  let answered = 0;
  await page.route("**/api/v1/status", async (route) => {
    answered += 1;
    if (state === "waiting" || (state === "late" && answered > 1)) {
      await new Promise((resolve) => setTimeout(resolve, 60_000));
      return;
    }
    if (state === "unreachable" && answered > 1) return route.abort();
    if (state === "unreadable" && answered > 1)
      return route.fulfill({ status: 200, contentType: "application/json", body: "{" });
    if (state === "refused" && answered > 1)
      return route.fulfill({
        status: 429,
        headers: { "content-type": "application/json", "retry-after": "60", "x-request-id": "t" },
        body: JSON.stringify({
          error: {
            code: "rate_limited",
            message: "Too many.",
            argument: null,
            allowed: null,
            details: null,
            request_id: "t",
          },
        }),
      });
    const response = await route.fetch();
    const body = (await response.json()) as {
      workers_alive: number;
      cpu: { share_of_available: number | null; cores_used: number | null };
      memory: { pss_bytes: number | null; limit_bytes: number | null };
      requests: {
        searches_waiting: number;
        searches_running: number;
        searches_queued?: number | null;
        connections_waiting?: number | null;
      };
    };
    body.cpu.cores_used = widest ? body.workers_alive * 0.999 : 0;
    body.cpu.share_of_available = widest ? 0.999 : 0;
    body.memory.pss_bytes = Math.round((widest ? 999.99 : 0.01) * 2 ** 30);
    body.memory.limit_bytes = state === "memory" ? Math.round(body.memory.pss_bytes / 0.95) : 4096 * 2 ** 30;
    body.requests.searches_running = state === "busy" ? body.workers_alive : 0;
    // The work waiting decides "saturated": none but in that state, whatever the server under test is doing (a loaded
    // server's own queue would make every state saturated now and then).
    body.requests.searches_waiting = state === "saturated" ? 3 : 0;
    if (typeof body.requests.searches_queued === "number") body.requests.searches_queued = 0;
    if (typeof body.requests.connections_waiting === "number") body.requests.connections_waiting = 0;
    await route.fulfill({ response, body: JSON.stringify(body) });
  });
}

test("the load monitor holds no empty room, and neither a new value nor a state moves another tool", async ({
  page,
}, info) => {
  test.skip(!info.project.name.startsWith("desktop-light"), "the widths are set here; the theme changes no width");
  test.setTimeout(420_000);
  const widths = [1440, 1280, 1279, 1100, 1024, 1023, 861, 641, 390, 320];
  const seen: Record<string, number> = {};
  // The chip's, search's and the theme's boxes at each width, as the first state left them: every state the same.
  const tools: Record<number, string> = {};
  const wrong: string[] = [];
  for (const state of STATES)
    for (const widest of [true, false]) {
      await page.unrouteAll({ behavior: "ignoreErrors" });
      await routeStatus(page, state, widest);
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.goto(`/convert?organism=${data.organism}`);
      // The other tools are measured once they are drawn (the organism's chip follows the list of organisms).
      await expect(page.locator(".org-chip__button")).toBeVisible();
      const trigger = page.locator(".load-monitor__trigger");
      const word = {
        waiting: /reading/,
        ok: /Memory/,
        busy: /busy/,
        memory: /memory high/,
        saturated: /saturated/,
        late: /late/,
      }[state as string];
      // The second ask, which the failing states need, is sent 15 s after the first.
      if (state === "refused" || state === "unreadable" || state === "unreachable")
        await page.locator(`.load-monitor__trigger--${state}`).waitFor({ timeout: 30_000 });
      else await expect(trigger).toContainText(word ?? state, { timeout: 30_000 });
      await page.evaluate(async () => {
        await document.fonts.ready;
      });
      // A state that warns is drawn in the warning ink (its word and its dot), a failing one in the danger ink.
      const ink = {
        busy: "warn",
        memory: "warn",
        saturated: "warn",
        late: "warn",
        refused: "danger",
        unreadable: "danger",
        unreachable: "danger",
      }[state as string];
      if (ink && widest) {
        const read = await trigger.evaluate((element, which) => {
          const probe = document.createElement("span");
          probe.style.color = `var(--state-${which})`;
          document.body.append(probe);
          const want = getComputedStyle(probe).color;
          probe.remove();
          const dot = element.querySelector(".load-dot");
          const word = element.querySelector(".load-monitor__word");
          const painted = (e: Element | null) => {
            if (!e) return null;
            // Its shape is painted by its background (a fill, a gradient) and its ring (an inset shadow).
            const style = getComputedStyle(e);
            return `${style.backgroundColor} ${style.backgroundImage} ${style.boxShadow}`;
          };
          return { want, dot: painted(dot), word: word ? getComputedStyle(word).color : null };
        }, ink);
        if (read.word !== null && read.word !== read.want)
          wrong.push(`${state}: its word in ${read.word}, not ${read.want}`);
        // (An unreachable server's dot is a ring broken at its top in the quiet ink: no answer read, no state judged.)
        if (state !== "unreachable" && !read.dot?.includes(read.want))
          wrong.push(`${state}: its dot in ${JSON.stringify(read.dot)}, not ${read.want}`);
      }
      for (const width of widths) {
        await page.setViewportSize({ width, height: 900 });
        const box = await trigger.evaluate((element) => {
          // What it shows at rest: the dot, the subject, the state's word and the readings, where a width shows them.
          const shown = [...element.querySelectorAll(".load-dot, .load-monitor__rest > *")]
            .map((e) => e.getBoundingClientRect())
            .filter((r) => r.width > 0);
          const inner = element.getBoundingClientRect();
          const style = getComputedStyle(element);
          const from = inner.left + parseFloat(style.borderLeftWidth) + parseFloat(style.paddingLeft);
          const to = inner.right - parseFloat(style.borderRightWidth) - parseFloat(style.paddingRight);
          const left = Math.min(...shown.map((r) => r.left));
          const right = Math.max(...shown.map((r) => r.right));
          // Where the navigation shares the masthead's row with the tools, its last link ends before they begin.
          const links = [...document.querySelectorAll(".mast__nav .mast__link")];
          const nav = links[links.length - 1]?.getBoundingClientRect();
          const tools = document.querySelector(".mast__tools")?.getBoundingClientRect();
          const sameRow = nav && tools && nav.width > 0 ? nav.top < tools.bottom && tools.top < nav.bottom : false;
          return {
            width: inner.width,
            // Room beyond what it shows, unless the trigger is at its least size, a finger's or a pointer's target.
            empty:
              inner.width <= parseFloat(style.minWidth) + 0.5 || inner.width <= 44.5 ? 0 : to - from - (right - left),
            fits: left >= inner.left - 0.5 && right <= inner.right + 0.5,
            clear: !sameRow || !nav || !tools || nav.right <= tools.left + 0.5,
          };
        });
        const where = `${state}${widest ? " (widest)" : ""} at ${width} px`;
        if ([641, 1023, 1280, 1440].includes(width)) {
          const boxes = JSON.stringify(
            await page.evaluate(() =>
              [".org-chip__button", ".mast__palette", ".theme-button"].map((sel) => {
                const r = document.querySelector(sel)?.getBoundingClientRect();
                return r ? [r.left, r.top, r.width, r.height].map((v) => Math.round(v * 2) / 2) : null;
              }),
            ),
          );
          tools[width] ??= boxes;
          if (tools[width] !== boxes) wrong.push(`${where}: the other tools moved, ${boxes} against ${tools[width]}`);
        }
        const key = `${state} ${width}`;
        if (widest) seen[key] = box.width;
        else if (Math.abs((seen[key] ?? 0) - box.width) > 0.5)
          wrong.push(`${where}: ${box.width} px, ${seen[key] ?? 0} px with the widest values`);
        if (!box.fits) wrong.push(`${where}: the content runs out of the trigger`);
        if (box.empty > 1) wrong.push(`${where}: ${box.empty.toFixed(1)} px of empty room`);
        if (!box.clear) wrong.push(`${where}: the navigation runs into the tools`);
      }
    }
  expect(wrong).toEqual([]);
});

test("focus is an outline, kept as the highlight colour in forced colours", async ({ page }) => {
  await page.emulateMedia({ forcedColors: "active" });
  await page.goto(`/convert?organism=${data.organism}`);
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
  await page.locator(".theme-button").focus();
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
          // A section of the page: every h2 of the content but a statement's title and the first request's card.
          const sections = [...document.querySelectorAll("main h2")].filter(
            (e) => !e.closest(".notice") && !e.classList.contains("api-first__title"),
          );
          const weights = new Set<string>();
          for (const e of document.querySelectorAll("body *")) {
            if (![...e.childNodes].some((n) => n.nodeType === 3 && (n.textContent ?? "").trim())) continue;
            const s = getComputedStyle(e);
            if (s.display === "none" || s.visibility === "hidden") continue;
            weights.add(s.fontWeight);
          }
          // Every page's head, the Convert page's before a conversion too: the title and one sentence.
          const head = document.querySelector("main .page-head");
          return {
            h1: h1 ? { face: face(h1), size: size(h1), text: h1.textContent } : null,
            sections: sections.map((e) => ({ text: e.textContent.slice(0, 30), face: face(e), size: size(e) })),
            weights: [...weights].sort(),
            head: head
              ? {
                  h1: head.querySelector(":scope > h1") !== null,
                  lede: head.querySelector(":scope > .lede") !== null,
                }
              : null,
          };
        });
        // Over an answer the page's title is its name for a screen reader (the section's tabs say where the page is,
        // and the answer is the subject), with no head of its own.
        const answer = name === "answer" || name === "backward";
        if (answer) {
          expect(found.h1?.text, `${name} ${width}`).toBe("Convert");
        } else {
          expect(found.h1?.face, `${name} ${width}`).toBe("Source Serif 4 Variable");
          expect(found.h1?.size, `${name} ${width}`).toBe(width >= 720 ? 40 : 28);
        }
        for (const s of found.sections) {
          expect(s.face, `${name} ${width}: ${s.text}`).toBe("Source Serif 4 Variable");
          expect(s.size, `${name} ${width}: ${s.text}`).toBe(width >= 720 ? 28 : 17);
        }
        for (const w of found.weights) expect(["400", "520", "640"], `${name} ${width}: weight ${w}`).toContain(w);
        // Names over an answer: the head is the title alone, the answer the screen's subject.
        if (!answer) expect(found.head, `${name}: the page's head`).toEqual({ h1: true, lede: name !== "names" });
      }
    });
  }
});

test("the phone's masthead: one row, the page's 16 px edges, for every organism on every page, the sections in a drawer", async ({
  page,
}, info) => {
  test.skip(!info.project.name.startsWith("desktop"), "the widths are set here; once per theme");
  test.setTimeout(420_000);
  const organisms = (
    (await (await page.request.get("/api/v1/organisms")).json()) as { organisms: { organism: string }[] }
  ).organisms.map((o) => o.organism);
  const wrong: string[] = [];
  for (const width of [320, 340, 360, 390]) {
    await page.setViewportSize({ width, height: 740 });
    for (const organism of organisms)
      for (const path of ["/", "/convert", "/batch", "/names", "/organisms", "/method", "/developers"]) {
        await page.goto(`${path}?organism=${organism}`);
        await expect(page.locator(".org-chip__button")).toBeVisible();
        await page.evaluate(async () => {
          await document.fonts.ready;
        });
        const m = await page.evaluate(() => {
          const box = (sel: string) => document.querySelector(sel)?.getBoundingClientRect() ?? null;
          const tools = [...document.querySelectorAll(".mast__tools > *")].filter(
            (e) => e.getBoundingClientRect().width > 0,
          );
          return {
            masthead: box(".mast")?.height ?? 0,
            brand: box(".mast__brand")?.left ?? 0,
            right: Math.max(...tools.map((e) => e.getBoundingClientRect().right)),
            chip: box(".org-chip__button")?.height ?? 0,
            scroll: document.documentElement.scrollWidth - document.documentElement.clientWidth,
          };
        });
        const where = `${path} ${organism} at ${width} px`;
        if (m.masthead > 57) wrong.push(`${where}: the masthead is ${m.masthead} px tall`);
        if (m.brand < 15.5) wrong.push(`${where}: the mark at ${m.brand}`);
        if (m.right > width - 15.5) wrong.push(`${where}: a tool ends at ${m.right}`);
        if (m.chip > 37) wrong.push(`${where}: the chip is ${m.chip} px tall (two lines)`);
        if (m.scroll > 0) wrong.push(`${where}: the page scrolls ${m.scroll} px sideways`);
      }
  }
  expect(wrong).toEqual([]);
  // Below 1024 px the sections stand in a drawer opened by its button; the home has one picture and no choice of it.
  // Below 360 px the theme is chosen in that drawer too (the row keeps the organism's whole name): its row says the
  // theme in force and the next, and a press sets the next.
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto(`/?organism=${data.organism}`);
  await expect(page.locator(".mast__tools .theme-button")).toBeHidden();
  await expect(page.getByRole("button", { name: /^Home page picture/ })).toHaveCount(0);
  await page.getByRole("button", { name: "Sections" }).click();
  const drawer = page.getByRole("dialog", { name: "IDTrack" });
  await expect(drawer.getByRole("link", { name: "Explore" })).toBeVisible();
  const before = await page.locator("html").getAttribute("data-theme");
  const theme = drawer.getByRole("button", { name: /^Theme: \w+ mode; switch to/ });
  await expect(theme).toBeVisible();
  await theme.click();
  await expect(page.locator("html")).not.toHaveAttribute("data-theme", before ?? "light");
  // From 360 px the theme's button stands in the row again.
  await page.setViewportSize({ width: 360, height: 740 });
  await expect(page.locator(".mast__tools .theme-button")).toBeVisible();
});

/** The pages whose head the build draws into the page the server sends (src/prerender.tsx). */
const FRAMED = ["/batch", "/names", "/organisms", "/method", "/developers"];

test("every page is drawn before its code runs: the masthead and the page's head, in the places the page keeps", async ({
  browser,
}, info) => {
  test.skip(!info.project.name.startsWith("desktop-light"), "the frame is the same in every theme");
  for (const width of [1440, 390]) {
    const off = await browser.newContext({ viewport: { width, height: 900 }, javaScriptEnabled: false });
    const on = await browser.newContext({ viewport: { width, height: 900 } });
    for (const path of FRAMED) {
      const raw = await off.newPage();
      await raw.goto(`${path}?organism=${data.organism}`);
      await expect(raw.locator(".mast .mast__nav .mast__link")).toHaveCount(4);
      await expect(raw.getByRole("heading", { level: 1 })).toBeVisible();
      const place = (p: Page) =>
        p.locator(".page-head .lede").evaluate((e) => {
          const r = e.getBoundingClientRect();
          return [Math.round(r.left), Math.round(r.top), Math.round(r.width), e.textContent];
        });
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

test("every page's lede starts at one x, under its title", async ({ page }, info) => {
  test.skip(!info.project.name.startsWith("desktop-light"), "the widths are set here");
  await page.setViewportSize({ width: 1440, height: 900 });
  const starts = new Set<number>();
  for (const path of FRAMED) {
    await page.goto(path.includes("?") ? path : `${path}?organism=${data.organism}`);
    await expect(page.locator("footer.foot")).toBeVisible();
    const lede = page.locator(".page-head .lede");
    await expect(lede).toBeVisible();
    starts.add(Math.round(await lede.evaluate((e) => e.getBoundingClientRect().left)));
  }
  expect([...starts]).toHaveLength(1);
});

test("the masthead names the organism whole in its chip from 641 px, on one line at every width, and every section (its last, API, too) is in the row from 1024 px", async ({
  page,
}, info) => {
  test.skip(!info.project.name.startsWith("desktop-light"), "the widths are set here");
  const organisms = (
    (await (await page.request.get("/api/v1/organisms")).json()) as { organisms: { organism: string }[] }
  ).organisms.map((o) => o.organism);
  for (const width of [641, 861, 1000, 1023, 1024, 1080, 1280, 1366, 1440, 1920]) {
    await page.setViewportSize({ width, height: 800 });
    for (const organism of organisms) {
      await page.goto(`/batch?organism=${organism}`);
      await expect(page.locator(".org-chip__button")).toBeVisible();
      await page.evaluate(async () => {
        await document.fonts.ready;
      });
      const m = await page.evaluate(() => {
        const chip = document.querySelector<HTMLElement>(".org-chip__button");
        const name = document.querySelector<HTMLElement>(".org-chip__name");
        const nav = document.querySelector<HTMLElement>(".mast__nav");
        const docs = [...document.querySelectorAll(".mast__nav .mast__link")].pop()?.getBoundingClientRect();
        const row = nav?.getBoundingClientRect();
        return {
          fits: Boolean(chip && name && name.scrollWidth <= name.clientWidth + 0.5),
          line: (chip?.getBoundingClientRect().height ?? 99) <= 37,
          name: name?.textContent ?? "",
          nav: nav ? getComputedStyle(nav).display !== "none" : false,
          docs: Boolean(docs && row && docs.left >= row.left - 0.5 && docs.right <= row.right + 0.5),
        };
      });
      // On a phone, where the row is short, the name may end in an ellipsis (its whole name in the chip's name, below);
      // from 641 px it stands whole for every organism; always on one line.
      if (width >= 641) expect(m.fits, `${organism} at ${width} px: the name stands whole in its chip`).toBe(true);
      expect(m.line, `${organism} at ${width} px: the chip on one line`).toBe(true);
      expect(m.name.length, `${organism} at ${width} px`).toBeGreaterThan(2);
      if (width >= 1024) {
        expect(m.nav, `${width} px: the sections in the row`).toBe(true);
        expect(m.docs, `${organism} at ${width} px: the last section in the row`).toBe(true);
      } else expect(m.nav, `${width} px: the sections in the menu`).toBe(false);
      // Whatever the width, the chip names the whole organism to a screen reader.
      await expect(page.locator(".org-chip__button")).toHaveAccessibleName(
        new RegExp(`the organism in view \\(${organism.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase())}\\)`),
      );
    }
  }
});

/** Boxes of the cards shown, against the window: every one 16 px inside its edges (measured once their opening has
 *  run: every animation that ends has ended). */
async function cardsOut(page: Page): Promise<string[]> {
  await page.evaluate(() =>
    Promise.all(
      document
        .getAnimations()
        .filter((a) => a.effect?.getTiming().iterations !== Infinity)
        .map((a) => a.finished.catch(() => undefined)),
    ),
  );
  return page.evaluate(() => {
    const out: string[] = [];
    const w = document.documentElement.clientWidth;
    const h = window.innerHeight;
    // A Key that flows under its signature line stands in the page, not over it: it is no card over the window.
    for (const card of document.querySelectorAll(
      ".hovercard__card:not(.hovercard__card--flow), dialog[open] .drawer__sheet",
    )) {
      const r = card.getBoundingClientRect();
      if (r.width === 0) continue;
      const sheet = card.classList.contains("drawer__sheet");
      // A sheet from the bottom spans the window's width by design; a card stands 16 px inside every edge.
      const edge = sheet ? 0 : 15.5;
      if (r.left < edge || r.right > w - edge || r.top < (sheet ? 0 : edge) || r.bottom > h - (sheet ? 0 : edge))
        out.push(
          `${card.className} at [${Math.round(r.left)}, ${Math.round(r.top)}, ${Math.round(r.right)}, ${Math.round(r.bottom)}]`,
        );
    }
    return out;
  });
}

test.describe("cards and menus", () => {
  test("the organisms open inside the window at every phone width for every organism; the focus comes back", async ({
    page,
  }, info) => {
    test.skip(!info.project.name.startsWith("desktop"), "the widths are set here; once per theme");
    test.setTimeout(180_000);
    const organisms = (
      (await (await page.request.get("/api/v1/organisms")).json()) as { organisms: { organism: string }[] }
    ).organisms.map((o) => o.organism);
    for (const width of [320, 340, 360, 390, 800]) {
      await page.setViewportSize({ width, height: 740 });
      for (const organism of organisms) {
        await page.goto(`/?organism=${organism}`);
        const chip = page.locator(".org-chip__button");
        await chip.click();
        // Below 641 px a sheet from the bottom, a row of 56 px each; wider, a popover under the chip.
        const options = page.locator(".org-chip__option");
        await expect(options.first()).toBeVisible();
        expect(await cardsOut(page), `${organism} at ${width} px`).toEqual([]);
        if (width < 641) expect((await options.first().boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(56);
        await page.keyboard.press("Escape");
        await expect(options).toHaveCount(0);
        await expect(chip).toBeFocused();
      }
    }
    // A choice by keyboard: the focus on the chip, the organism said on the status line.
    if (organisms.length > 1) {
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.goto(`/convert?organism=${organisms[0] ?? ""}`);
      const chip = page.locator(".org-chip__button");
      await chip.focus();
      // The menu opens with the focus on its first organism; Tab goes to the next.
      await page.keyboard.press("Enter");
      await expect(page.locator(".org-chip__option").first()).toBeFocused();
      await page.keyboard.press("Tab");
      await expect(page.locator(".org-chip__option").nth(1)).toBeFocused();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(new RegExp(`organism=${organisms[1] ?? ""}`));
      await expect(chip).toBeFocused();
      await expect(page.locator('p[role="status"]')).toHaveText(/^Organism: .+\.$/);
    }
  });

  test("every menu opens on a press and every hint on the focus, inside the window, and the focus comes back", async ({
    page,
  }, info) => {
    test.skip(!info.project.name.startsWith("desktop"), "the widths are set here; once per theme");
    test.setTimeout(180_000);
    for (const width of [320, 390, 1440]) {
      await page.setViewportSize({ width, height: width < 641 ? 740 : 900 });
      for (const path of ["/method", `/batch?organism=${data.organism}`, convertUrl(data.long)]) {
        await page.goto(path);
        await pageDrawn(page);
        if (path.includes("id=")) await waitForResult(page);
        // Every menu opens under a press inside the window and gives the focus back on Escape.
        // (A menu whose list is a sheet from the bottom on a phone, the organisms', opens a dialog: not counted here.)
        const menus = page.locator('.menu__trigger:visible:not([aria-haspopup="dialog"])');
        const n = Math.min(await menus.count(), 6);
        for (let i = 0; i < n; i++) {
          const trigger = menus.nth(i);
          await trigger.scrollIntoViewIfNeeded();
          await trigger.click();
          await expect(page.locator(".menu__card").first()).toBeVisible();
          expect(await cardsOut(page), `${path} menu #${i} at ${width} px`).toEqual([]);
          await page.keyboard.press("Escape");
          await expect(page.locator(".menu__card")).toHaveCount(0);
          expect(await page.evaluate(() => document.activeElement?.tagName), `${path} #${i}`).not.toBe("BODY");
        }
        // Every hint's note shows on the keyboard's focus inside the window, and Escape hides it.
        const hints = page.locator(".hint__term:visible");
        const m = Math.min(await hints.count(), 6);
        for (let i = 0; i < m; i++) {
          const hint = hints.nth(i);
          await hint.scrollIntoViewIfNeeded();
          await hint.focus();
          await expect(page.locator(".hint-note").first()).toBeVisible();
          expect(await cardsOut(page), `${path} hint #${i} at ${width} px`).toEqual([]);
          await page.keyboard.press("Escape");
          await expect(page.locator(".hint-note")).toHaveCount(0);
        }
        expect(n + m, `${path} at ${width} px: a menu or a hint`).toBeGreaterThan(0);
      }
    }
    // A field's hint shows its note on the keyboard's focus; a press does nothing more.
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`/batch?organism=${data.organism}`);
    const hint = page.getByRole("img", { name: /^Hint: / }).first();
    await hint.focus();
    await expect(page.locator(".hint-note")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.locator(".hint-note")).toHaveCount(0);
  });
});

test("a hint's note stays while the pointer moves from the term onto it, and hides when both are left", async ({
  page,
}, info) => {
  test.skip(isPhone(info), "pointing: a mouse");
  await page.goto(`/batch?organism=${data.organism}`);
  const hint = page.getByRole("img", { name: /^Hint: / }).first();
  await hint.scrollIntoViewIfNeeded();
  const term = await hint.boundingBox();
  if (!term) throw new Error("no hint");
  await page.mouse.move(term.x + term.width / 2, term.y + term.height / 2);
  const note = page.locator(".hint-note");
  await expect(note).toBeVisible();
  const box = await note.boundingBox();
  if (!box) throw new Error("no note");
  // Onto the note, across the gap between them, and rest there: it stays.
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 8 });
  await page.waitForTimeout(800);
  await expect(note).toBeVisible();
  // The note takes the pointer itself (nothing in it is a control).
  expect(
    await page.evaluate(
      ([x, y]) => document.elementFromPoint(x ?? 0, y ?? 0)?.closest(".hint-note") !== null,
      [box.x + box.width / 2, box.y + box.height / 2],
    ),
  ).toBe(true);
  // Leaving both hides it.
  await page.mouse.move(2, 2, { steps: 4 });
  await expect(note).toHaveCount(0);
});

test("a phone's signature line: three rows at most, the request cut at its separators", async ({ page }, info) => {
  test.skip(!isPhone(info), "a phone's line");
  await page.goto(convertUrl(data.long));
  await waitForResult(page);
  const lines = await page.locator("figure.plate > .plate__sign").evaluateAll((signs) =>
    signs.map((sign) => {
      const rows = new Set(
        [...sign.children]
          .filter((c) => !c.classList.contains("plate__more") && c.getClientRects().length > 0)
          .map((c) => Math.round(c.getBoundingClientRect().top / 4)),
      );
      const claim = sign.querySelector(".plate__claim");
      const one = claim
        ? claim.getBoundingClientRect().height <= parseFloat(getComputedStyle(claim).lineHeight) + 1
        : true;
      const request = sign.querySelector(".plate__request [aria-hidden]")?.textContent ?? "";
      return { rows: rows.size, one, request };
    }),
  );
  expect(lines.length).toBeGreaterThan(0);
  for (const line of lines) {
    expect(line.rows, JSON.stringify(line)).toBeLessThanOrEqual(3);
    expect(line.one, JSON.stringify(line)).toBe(true);
    // Each part of a cut query is a whole parameter (a name, "=", a value) or "…".
    for (const part of line.request.includes("?") ? (line.request.split("?")[1] ?? "").split("&") : [])
      expect(part === "…" || /^[a-z_]+=[^…]+$/.test(part), line.request).toBe(true);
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
  // Names' lanes and the five fields draw on the plates' one gutter (components/figure/gutter.ts); so does Convert's
  // plate where the graph has examples.
  for (const address of [
    `/names?organism=${data.organism}&name=${encodeURIComponent(data.name)}`,
    `/organisms?organism=${data.organism}&tab=graphs`,
  ]) {
    await page.goto(address);
    // A rule is a line of no height: it is read by its box, once drawn.
    const line = page.locator("figure.plate line.fig-axis__line").first();
    await expect(line).toBeAttached({ timeout: 60_000 });
    const rule = await line.evaluate((l) => {
      const r = l.getBoundingClientRect();
      return { x: r.left, width: r.width };
    });
    const column = await page.locator("figure.plate").first().boundingBox();
    if (!column) throw new Error("no plate");
    const width = column.width;
    const gutter = isPhone(info) ? 0 : 2 * ((width - 11 * 24) / 12 + 24);
    expect(Math.abs(rule.x - (column.x + gutter)), address).toBeLessThanOrEqual(1.5);
    expect(Math.abs(rule.x + rule.width - (column.x + width)), address).toBeLessThanOrEqual(1.5);
  }
});

test.describe("tab lists", () => {
  const NAMED = [
    `${convertUrl(data.long)}&tab=record`,
    `/organisms/${data.organism}?tab=history`,
    "/method?accuracy=tools",
  ];

  test("every tab list is flush with the column: its first word at the title's x, 24 px between tabs, 15 px (13.5 on a phone)", async ({
    page,
  }, info) => {
    const phone = isPhone(info);
    let lists = 0;
    for (const address of [
      convertUrl(data.long),
      `/organisms/${data.organism}`,
      "/method",
      `/organisms?organism=${data.organism}`,
    ]) {
      await page.goto(address);
      if (address.includes("id=")) await waitForResult(page);
      await expect(page.locator("footer.foot")).toBeVisible();
      const read = await page.evaluate(() => {
        const text = (e: Element) => {
          const range = document.createRange();
          range.selectNodeContents(e);
          return range.getBoundingClientRect();
        };
        const h1 = document.querySelector("main h1");
        const column = document.querySelector("main .page, main")?.getBoundingClientRect();
        return [...document.querySelectorAll(".tabs__list")]
          .filter((l) => l.getClientRects().length > 0)
          .map((list) => {
            const tabs = [...list.querySelectorAll<HTMLElement>(".tabs__tab")].filter((t) => t.getClientRects().length);
            const boxes = tabs.map((t) => t.getBoundingClientRect());
            return {
              first: tabs[0] ? text(tabs[0]).left : 0,
              edge: h1 ? text(h1).left : (column?.left ?? 0),
              gaps: boxes.slice(1).map((b, i) => Math.round(b.left - (boxes[i]?.right ?? 0))),
              sizes: [...new Set(tabs.map((t) => getComputedStyle(t).fontSize))],
              scrolled: list.scrollLeft,
            };
          });
      });
      lists += read.length;
      for (const list of read) {
        if (list.scrolled) continue;
        expect(
          Math.abs(list.first - list.edge),
          `${address}: first tab at ${String(list.first)}, column ${String(list.edge)}`,
        ).toBeLessThanOrEqual(1.5);
        for (const gap of list.gaps) expect(gap, `${address}: gap between tabs`).toBe(24);
        expect(list.sizes, address).toEqual([phone ? "13.5px" : "15px"]);
      }
    }
    expect(lists).toBeGreaterThanOrEqual(2);
  });

  test("the chosen tab is always in view; a list wider than its room says so at its edges", async ({ page }, info) => {
    test.skip(!info.project.name.startsWith("desktop"), "the widths are set here; once per theme");
    test.setTimeout(180_000);
    for (const width of [320, 390]) {
      await page.setViewportSize({ width, height: 844 });
      for (const path of NAMED) {
        await page.goto(path);
        await expect(page.locator('[role="tab"][aria-selected="true"]').first()).toBeVisible({ timeout: 30_000 });
        await page.waitForTimeout(500);
        const lists = await page.evaluate(() =>
          [...document.querySelectorAll('[role="tablist"]')].map((list) => {
            const l = list.getBoundingClientRect();
            const r = list.querySelector('[aria-selected="true"]')?.getBoundingClientRect();
            const rail = list.parentElement?.className ?? "";
            const more = list.scrollWidth > list.clientWidth + 1;
            return {
              name: list.getAttribute("aria-label"),
              shown: r ? r.left >= l.left - 1 && r.right <= l.right + 1 : true,
              marked: !more || /tabs__rail--(start|end)/.test(rail),
            };
          }),
        );
        for (const list of lists) {
          expect(list.shown, `${path} at ${width}: ${list.name}: the chosen tab in view`).toBe(true);
          expect(list.marked, `${path} at ${width}: ${list.name}: more tabs said at the edge`).toBe(true);
        }
      }
    }
  });

  test("an address that names a tab shows its list with its context, or brings a low list under the masthead", async ({
    page,
  }, info) => {
    test.skip(!info.project.name.startsWith("desktop-light"), "the place is the same in every theme");
    for (const path of NAMED) {
      await page.goto(path);
      const chosen = page.locator('[role="tab"][aria-selected="true"]').first();
      await expect(chosen).toBeVisible({ timeout: 30_000 });
      // The page holds the place it chose while what stands above the list is drawn: read it once it is still.
      const place = () =>
        page.evaluate(() => {
          const named = [...document.querySelectorAll('[role="tab"][aria-selected="true"]')].find(
            (t) => t.getBoundingClientRect().top >= 0 && t.getBoundingClientRect().bottom <= innerHeight,
          );
          const list = named?.closest('[role="tablist"]');
          const context = document.querySelector("main [data-tabs-context]");
          return {
            top: list ? Math.round(list.getBoundingClientRect().top) : -1,
            bottom: list ? Math.round(list.getBoundingClientRect().bottom) : -1,
            scrolled: Math.round(window.scrollY),
            low: Math.round(innerHeight * 0.6),
            height: innerHeight,
            // The masthead's edge (the `scroll-margin-top` of the tabs' element, `.tabs`, which the rule reads) and
            // where the line the tabs are about stands.
            edge: Number.parseFloat(getComputedStyle(named?.closest(".tabs") ?? document.body).scrollMarginTop) || 0,
            context: context ? Math.round(context.getBoundingClientRect().top) : null,
          };
        });
      let last = await place();
      await expect
        .poll(async () => {
          const now = await place();
          const still = now.top === last.top && now.scrolled === last.scrolled;
          last = now;
          return still;
        })
        .toBe(true);
      const { top, bottom, scrolled, low, height, edge, context } = last;
      expect(top, `${path}: a chosen tab in the first screen`).toBeGreaterThanOrEqual(0);
      // The rule (components/v2/overflow.ts, addressedScroll): a list in the upper 60 % of the window at the page's
      // top keeps the page at its top, its context in view; a lower one is brought up under the masthead, or, where
      // the line the tabs are about (`data-tabs-context`) and the list fit in the window together, the page stands at
      // that line with the list under it.
      if (scrolled === 0)
        expect(top, `${path}: at the page's top, the list in its upper 60 %`).toBeLessThanOrEqual(low);
      else if (context !== null && Math.abs(context - edge) <= 2)
        expect(bottom, `${path}: at the line the tabs are about, the list under it in the window`).toBeLessThanOrEqual(
          height,
        );
      else expect(top, `${path}: brought up, near the top`).toBeLessThan(400);
    }
  });

  test("in forced colours the chosen tab keeps its bar, and the shell reads whole to axe", async ({ page }, info) => {
    test.skip(!info.project.name.startsWith("desktop-light"), "forced colours are their own theme");
    await page.emulateMedia({ forcedColors: "active" });
    await page.goto(`/organisms/${data.organism}?tab=databases`);
    const bar = page.locator(".tabs__bar").first();
    await expect(bar).toBeVisible();
    const fill = await bar.evaluate((e) => getComputedStyle(e).backgroundColor);
    expect(fill).not.toBe("rgba(0, 0, 0, 0)");
    const option = page.locator('.segmented__option[aria-checked="true"]').first();
    if (await option.count()) expect(await option.evaluate((e) => getComputedStyle(e).outlineStyle)).not.toBe("none");
    // The shell in forced colours, as axe reads it: the masthead, a card open, the load panel.
    await expectAccessible(page);
    await page.goto(`/convert?organism=${data.organism}`);
    await page.locator(".org-chip__button").click();
    await expect(page.locator(".org-chip__option").first()).toBeVisible();
    await expectAccessible(page);
    await page.keyboard.press("Escape");
    await page.locator(".load-monitor__trigger").click();
    await expect(page.getByRole("dialog", { name: "Server load" })).toBeVisible();
    await expectAccessible(page);
  });
});

test.describe("the organism in view", () => {
  test("is carried by every link of the shell and kept for an address that names none", async ({ page }) => {
    const organisms = (
      (await (await page.request.get("/api/v1/organisms")).json()) as { organisms: { organism: string }[] }
    ).organisms.map((o) => o.organism);
    const other = organisms[organisms.length - 1] ?? data.organism;
    await page.goto(`/convert?organism=${other}`);
    // Once the page knows the organism in view (its chip names it; the page's frame, drawn before the organisms are
    // known, has none to carry).
    await expect(page.locator(".org-chip__button")).toHaveAccessibleName(new RegExp(other.replace(/_/g, " "), "i"));
    for (const href of await page
      .locator(".mast__nav .mast__link")
      .evaluateAll((links) => links.map((l) => l.getAttribute("href") ?? "")))
      expect(href, href).toContain(`organism=${other}`);
    await expect(page.locator(".foot__links a", { hasText: "API" })).toHaveAttribute(
      "href",
      new RegExp(`organism=${other}`),
    );
    // An address that names none shows the one last in view.
    await page.goto("/batch");
    await expect(page.locator(".org-chip__button")).toHaveAccessibleName(new RegExp(other.replace(/_/g, " "), "i"));
    // A graph's own page puts its organism in view, and its chip names it; no page has no chip of its own.
    await page.goto(`/organisms/${data.organism}`);
    await expect(page.locator(".mast__brand")).toHaveAttribute("href", new RegExp(`organism=${data.organism}`));
    await expect(page.locator(".org-chip__button")).toHaveAccessibleName(
      new RegExp(data.organism.replace(/_/g, " "), "i"),
    );
    await page.goto("/no/such/page");
    await expect(page.getByRole("heading", { level: 1, name: "No such page" })).toBeVisible();
    await expect(page.locator(".org-chip__button")).toHaveCount(0);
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
    // A page named as the masthead names it, its title beside.
    await expect(page.locator(".palette__option").first()).toHaveText(/^APIIDTrack over HTTP/);
    await field.fill("dark");
    await expect(page.locator(".palette__option").first()).toHaveText(/^Switch to the dark theme/);
    await page.keyboard.press("Enter");
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    await expect(page.locator('p[role="status"]')).toHaveText("Theme: dark.");
    await expect(page.locator("dialog.palette")).toHaveCount(0);
    expect(await page.evaluate(() => document.activeElement?.tagName)).not.toBe("BODY");
  });

  test("the theme button says the theme now in force; the readings stand at rest on a wide screen only", async ({
    page,
  }, info) => {
    test.skip(!info.project.name.startsWith("desktop-light"), "the widths are set here");
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`/convert?organism=${data.organism}`);
    await page.locator(".theme-button").click();
    await expect(page.locator('p[role="status"]')).toHaveText("Theme: dark.");
    const readings = page.locator(".load-monitor__readings");
    await expect(readings).toBeVisible();
    await expect(readings).toContainText(/CPU\s*\d+\.\d %/);
    await expect(readings).toContainText(/Memory\s*\d+\.\d\d GiB/);
    // Narrower, the readings are the panel's: the dot stays, and pointing unfolds nothing.
    for (const width of [1279, 1081, 861, 641]) {
      await page.setViewportSize({ width, height: 900 });
      await expect(readings).toBeHidden();
      await page.locator(".load-monitor__trigger").hover();
      await expect(page.locator(".load-monitor__trigger .load-dot")).toBeVisible();
      await expect(page.locator(".load-monitor__label").first()).toBeHidden();
      await page.mouse.move(0, 400);
    }
  });

  test("a page prints as dark ink on white without the site's controls, whatever the theme", async ({ page }, info) => {
    test.skip(!info.project.name.startsWith("desktop-dark"), "the dark theme is the case to print");
    await page.emulateMedia({ media: "print" });
    for (const path of ["/legal", convertUrl(data.long)]) {
      await page.goto(path);
      await expect(page.locator("footer.foot")).toBeAttached();
      if (path.includes("id=")) await waitForResult(page);
      const m = await page.evaluate(() => ({
        mast: [...document.querySelectorAll(".mast")].map((e) => getComputedStyle(e).display).join(),
        ink: getComputedStyle(document.body).color,
        forms: [...document.querySelectorAll("form, .sections, .tabs__rail")].filter(
          (e) => getComputedStyle(e).display !== "none",
        ).length,
      }));
      expect(m.mast, path).toBe("none");
      expect(m.ink, path).toBe("rgb(0, 0, 0)");
      expect(m.forms, path).toBe(0);
    }
  });
});
