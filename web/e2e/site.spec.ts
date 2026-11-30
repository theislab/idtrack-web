// The site's own pages (legal notice, privacy, licences, accessibility), the page of an address that is no page, the
// maintenance page Caddy serves while the api cannot answer, and the files beside the pages (robots.txt, the sitemap,
// security.txt, the web manifest, the icons and the card): each served as it should be, each page accessible in both
// themes at both widths, and no page asking anything of another site before the visitor's consent.
import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { convertUrl, data, expectAccessible, isPhone, shot, waitForResult } from "./helpers";

const PAGES: { path: string; h1: string; title: string; lang?: string }[] = [
  { path: "/legal", h1: "Legal notice", title: "Legal notice · IDTrack" },
  { path: "/legal/de", h1: "Impressum", title: "Impressum · IDTrack", lang: "de" },
  { path: "/privacy", h1: "Privacy", title: "Privacy · IDTrack" },
  { path: "/privacy/de", h1: "Datenschutz", title: "Datenschutz · IDTrack", lang: "de" },
  { path: "/licences", h1: "Licences", title: "Licences · IDTrack" },
  { path: "/accessibility", h1: "Accessibility", title: "Accessibility · IDTrack" },
  { path: "/accessibility/de", h1: "Barrierefreiheit", title: "Barrierefreiheit · IDTrack", lang: "de" },
];

for (const p of PAGES) {
  test(`${p.path}: its heading, title, canonical address, language, and accessible`, async ({
    page,
    baseURL,
  }, info) => {
    const response = await page.goto(p.path);
    expect(response?.status()).toBe(200);
    // The page declares its language to the browser before any script has run, and keeps it.
    expect(await response?.text()).toContain(`<html lang="${p.lang ?? "en"}">`);
    await expect(page.getByRole("heading", { level: 1, name: p.h1 })).toBeVisible();
    await expect(page).toHaveTitle(p.title);
    const origin = new URL(baseURL ?? "http://127.0.0.1").origin;
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", `${origin}${p.path}`);
    await expect(page.locator('meta[property="og:image"]')).toHaveAttribute("content", `${origin}/social-card.png`);
    await expect(page.locator("html")).toHaveAttribute("lang", p.lang ?? "en");
    await expect(page.locator('meta[property="og:locale"]')).toHaveAttribute(
      "content",
      p.lang === "de" ? "de_DE" : "en_GB",
    );
    if (p.lang) {
      await expect(page.locator(".doc")).toHaveAttribute("lang", p.lang);
      for (const english of ["header.mast", "footer.foot"])
        await expect(page.locator(english)).toHaveAttribute("lang", "en");
    }
    // Dated, and every section listed beside the text is on the page.
    await expect(page.locator(".doc__meta time")).toHaveAttribute("datetime", /^\d{4}-\d{2}-\d{2}$/);
    // The cover is as tall as its text (the head and the summary, closed by its rule), and on a wide screen the first
    // section follows at the page's rhythm on the first screen: no empty paper under the summary.
    await expect(page.locator(".doc__cover .doc__summary p").first()).toBeVisible();
    const height = page.viewportSize()?.height ?? 0;
    const cover = await page.locator(".doc__cover").evaluate((c) => {
      const last = Math.max(...[...c.children].map((e) => e.getBoundingClientRect().bottom));
      const pad = parseFloat(getComputedStyle(c).paddingBottom);
      return { slack: c.getBoundingClientRect().bottom - last - pad };
    });
    expect(cover.slack).toBeLessThanOrEqual(1);
    const summary = await page.locator(".doc__summary").evaluate((s) => s.getBoundingClientRect().bottom);
    expect(summary).toBeLessThanOrEqual(height);
    if (!isPhone(info)) {
      const first = await page
        .locator(".doc__section")
        .first()
        .evaluate((s) => s.getBoundingClientRect().top);
      expect(first).toBeLessThan(height);
    }
    for (const link of await page.locator(".doc__contents a").all()) {
      const id = ((await link.getAttribute("href")) ?? "").slice(1);
      await expect(page.locator(`[id="${id}"]`)).toHaveCount(1);
    }
    await expectAccessible(page);
    await shot(page, info, `site${p.path.replaceAll("/", "-")}`);
  });
}

test("the legal pages are readable before any code has run (drawn whole by the server)", async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false });
  const page = await context.newPage();
  await page.goto("/legal");
  await expect(page.getByRole("heading", { level: 1, name: "Legal notice" })).toBeVisible();
  await expect(page.getByText("Helmholtz Zentrum München").first()).toBeVisible();
  await page.goto("/privacy/de");
  await expect(page.getByRole("heading", { level: 2, name: "Ihre Rechte" })).toBeVisible();
  await context.close();
});

test("each page with a German version links it both ways, and the document leaves for English", async ({ page }) => {
  for (const [en, de, name] of [
    ["/legal", "/legal/de", "Impressum"],
    ["/privacy", "/privacy/de", "Datenschutz"],
    ["/accessibility", "/accessibility/de", "Barrierefreiheit"],
  ] as const) {
    await page.goto(en);
    await page.getByRole("link", { name: "Deutsch" }).click();
    await expect(page).toHaveURL(new RegExp(`${de}$`));
    await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();
    await expect(page.locator("html")).toHaveAttribute("lang", "de");
    await page.getByRole("link", { name: "English" }).click();
    await expect(page).toHaveURL(new RegExp(`${en}$`));
    await expect(page.locator("html")).toHaveAttribute("lang", "en");
  }
});

test("a document prints alone, in dark ink on white whatever the theme, its parts spaced", async ({ page }) => {
  await page.addInitScript(() => {
    window.localStorage.setItem("idtrack-theme", "dark");
  });
  await page.goto("/legal/de");
  await expect(page.getByRole("heading", { level: 1, name: "Impressum" })).toBeVisible();
  await page.emulateMedia({ media: "print" });
  await expect(page.locator("header.mast")).toBeHidden();
  await expect(page.locator("footer.foot")).toBeHidden();
  for (const contents of await page.locator(".doc__contents").all()) await expect(contents).toBeHidden();
  await expect(page.getByRole("heading", { level: 1, name: "Impressum" })).toBeVisible();
  const printed = await page.evaluate(() => {
    const ink = (selector: string) => {
      const element = document.querySelector(selector);
      return element ? getComputedStyle(element).color : "";
    };
    const first = document.querySelector("#anbieter ~ p");
    const next = first?.nextElementSibling;
    return {
      label: ink(".doc__facts dt"),
      meta: ink(".doc__meta"),
      gap: first && next ? next.getBoundingClientRect().top - first.getBoundingClientRect().bottom : 0,
    };
  });
  // The light theme's quiet ink (#484e58) on the page, never the dark theme's pale one; the address below its line.
  expect(printed.label).toBe("rgb(72, 78, 88)");
  expect(printed.meta).toBe("rgb(72, 78, 88)");
  expect(printed.gap).toBeGreaterThan(8);
});

test("the privacy page's keys of the browser's storage break only after a hyphen or a colon", async ({ page }) => {
  for (const width of [1440, 390, 320]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/privacy");
    const breaks = await page.locator(".doc__key .mono").evaluateAll((keys) =>
      keys.flatMap((key) => {
        // Each character's line, in order: a new line may begin only after "-" or ":".
        const found: string[] = [];
        const walker = document.createTreeWalker(key, NodeFilter.SHOW_TEXT);
        let previous: { char: string; top: number } | null = null;
        for (let node = walker.nextNode(); node; node = walker.nextNode()) {
          const text = node.textContent ?? "";
          for (let i = 0; i < text.length; i++) {
            const range = document.createRange();
            range.setStart(node, i);
            range.setEnd(node, i + 1);
            const top = Math.round(range.getBoundingClientRect().top);
            if (previous && top > previous.top + 2 && !/[-:]/.test(previous.char))
              found.push(`${key.textContent} after "${previous.char}"`);
            previous = { char: text[i] ?? "", top };
          }
        }
        return found;
      }),
    );
    expect(breaks, `${String(width)} px`).toEqual([]);
  }
});

test("the privacy page's table of the browser's storage holds every key the browser holds after a visit", async ({
  page,
}) => {
  // A visit that keeps something under each kind of key: the home and its picture, a conversion, a draft, the API
  // page's language, the theme.
  await page.goto(`/?organism=${data.organism}`);
  await page.waitForTimeout(1500);
  await page.goto(convertUrl(data.symbol));
  await waitForResult(page);
  await page.goto("/batch");
  await page.getByRole("textbox").first().fill("TP53");
  await page.goto("/developers");
  // The language of the requests' code, chosen in its one menu (another than the first, so that it is kept).
  await page
    .getByRole("button", { name: /choose another language$/ })
    .first()
    .click();
  await page.getByRole("group", { name: "The language of the requests' code" }).getByRole("button").nth(1).click();
  // The theme chosen (light, the default, is not kept: from light the press chooses dark), once the page's own tools
  // answer (the frame's are inert until its code runs: its load monitor reads the server then).
  await page.locator(".load-monitor__trigger:not(.load-monitor__trigger--waiting)").waitFor();
  const theme = page.getByRole("button", { name: /mode; switch to/ });
  const before = await theme.getAttribute("aria-label");
  await theme.click();
  await expect(theme).not.toHaveAttribute("aria-label", before ?? "");
  const held = await page.evaluate(() => [
    ...Object.keys(window.localStorage).map((key) => ({ key, where: "local" })),
    ...Object.keys(window.sessionStorage).map((key) => ({ key, where: "session" })),
  ]);
  const ours = held.filter((h) => h.key.startsWith("idtrack"));
  expect(ours.map((h) => h.key)).toEqual(expect.arrayContaining(["idtrack-theme", "idtrack-recent"]));
  await page.goto("/privacy");
  const rows = await page.locator(".doc__table tbody tr").evaluateAll((trs) =>
    trs.map((tr) => ({
      key: (tr.querySelector(".doc__key")?.textContent ?? "").trim(),
      where: (tr.querySelector("td")?.textContent ?? "").trim(),
    })),
  );
  for (const h of ours) {
    const row = rows.find((r) => (r.key.endsWith("…") ? h.key.startsWith(r.key.slice(0, -1)) : r.key === h.key));
    expect(row, h.key).toBeDefined();
    expect(row?.where, h.key).toBe(h.where === "local" ? "localStorage" : "sessionStorage");
  }
});

test("the licences give each group of the data's sources one row, its description once", async ({ page }) => {
  await page.goto("/licences");
  const rows = page
    .getByRole("region", { name: "The sources of the graphs' data and their terms" })
    .locator("tbody tr");
  const described = await rows.evaluateAll((all) => all.map((row) => row.querySelector("td")?.textContent ?? ""));
  expect(described.length).toBeGreaterThan(3);
  expect(new Set(described).size).toBe(described.length);
});

test("the privacy page says what this server does: it counts no visits, and states nothing of its https", async ({
  page,
}) => {
  // The servers of the tests count no visits and do not state how they are reached over https: the section on visitor
  // statistics says so, and the summary speaks of no consent.
  await page.goto("/privacy");
  const statistics = page.getByRole("region", { name: "Visitor statistics", exact: true });
  await expect(statistics.getByText("This server counts no visits")).toBeVisible();
  await expect(page.locator(".doc__summary")).toContainText("this server counts no visits");
  await expect(page.locator(".doc__summary")).not.toContainText("unless");
  await expect(page.locator(".doc__key", { hasText: "idtrack-consent" })).toHaveCount(0);
  await expect(page.getByText("this server does not state which")).toBeVisible();
  // A server that does not state its route: where a visitor's address is kept says both places, as the certificate's
  // sentence does, and never that Caddy's log is the one place.
  await expect(page.getByText("it is kept in Caddy's log above and, where one stands in front of Caddy")).toBeVisible();
  await expect(page.getByText("is the one place it is kept")).toHaveCount(0);
  await expect(page.locator(".doc__table caption")).toHaveText("What the site keeps in your browser");
  // The right to object stands apart (Art. 21(4) GDPR), and the page says what Art. 13(2)(e) and (f) ask.
  await expect(page.getByRole("heading", { level: 3, name: "Your right to object" })).toBeVisible();
  await expect(page.getByText("You are not obliged to provide these data")).toBeVisible();
  await expect(page.getByText(/No decision about you is made by automated means, profiling included/)).toBeVisible();
  await page.goto("/privacy/de");
  const statistik = page.getByRole("region", { name: "Besucherstatistik", exact: true });
  await expect(statistik.getByText("Dieser Server zählt keine Besuche")).toBeVisible();
  await expect(page.locator(".doc__summary")).toContainText("Dieser Server zählt keine Besuche");
  await expect(page.locator(".doc__summary")).not.toContainText("es sei denn");
  await expect(page.getByText("welcher, gibt dieser Server nicht an")).toBeVisible();
});

test("the footer leads to the site's own pages", async ({ page }) => {
  await page.goto("/method");
  const row = page.getByRole("navigation", { name: "About this site" });
  for (const name of ["Legal notice", "Privacy", "Licences", "Accessibility"])
    await expect(row.getByRole("link", { name })).toBeVisible();
  await row.getByRole("link", { name: "Privacy" }).click();
  await expect(page).toHaveURL(/\/privacy$/);
  await expect(page.getByRole("heading", { level: 1, name: "Privacy" })).toBeVisible();
});

test("the licences' texts are served beside the site, each listed package with its own", async ({ page, request }) => {
  await page.goto("/licences");
  const texts = await page
    .locator('.doc a[href^="/licences/"]')
    .evaluateAll((links) => links.map((a) => a.getAttribute("href") ?? ""));
  expect(texts.length).toBeGreaterThan(10);
  for (const href of new Set(texts)) {
    const response = await request.get(href);
    expect(response.status(), href).toBe(200);
    expect(response.headers()["content-type"]).toBe("text/plain; charset=utf-8");
  }
  const ofl = await (await request.get("/licences/fontsource-variable-inter.txt")).text();
  expect(ofl).toContain("SIL Open Font License, Version 1.1");
});

test("an address that is no page: 404, its own heading, the way back", async ({ page }, info) => {
  const response = await page.goto("/no/such/page");
  expect(response?.status()).toBe(404);
  await expect(page.getByRole("heading", { level: 1, name: "No such page" })).toBeVisible();
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", "noindex");
  await expect(page.locator('link[rel="canonical"]')).toHaveCount(0);
  const sections = page.getByRole("navigation", { name: "The pages of IDTrack" }).getByRole("link");
  // The site's four sections as the masthead names them, and nothing more: one row, the names alone.
  await expect(sections).toHaveText(["Convert", "Explore", "Method", "API"]);
  await expect(page.locator(".notfound__sections p")).toHaveCount(0);
  // Set as the masthead sets its sections: plain words of the label's voice, 24 px apart, in one row at every width.
  const looks = await sections.evaluateAll((links) =>
    links.map((a) => {
      const style = getComputedStyle(a);
      return {
        top: Math.round(a.getBoundingClientRect().top),
        size: style.fontSize,
        weight: style.fontWeight,
        line: style.textDecorationLine,
      };
    }),
  );
  expect(new Set(looks.map((l) => l.top)).size).toBe(1);
  for (const look of looks) expect(look).toMatchObject({ size: "13.5px", weight: "520", line: "none" });
  await expectAccessible(page);
  await shot(page, info, "site-404");
});

/** The ids that end, read here from the API's answer: an id whose last active release is before the graph's last,
 *  that no history edge leaves at or after it, and that runs through a fifth of the releases at least. */
function endedOf(body: {
  ids: string[];
  active: number[][][];
  releases: number[];
  edges: number[][];
}): { id: string; last: number }[] {
  const final = body.releases[body.releases.length - 1] ?? 0;
  return body.active.flatMap((runs, i) => {
    const last = Math.max(...runs.map((r) => r[1] ?? 0));
    const first = Math.min(...runs.map((r) => r[0] ?? 0));
    const continued = body.edges.some((e) => e[0] === i && (e[2] ?? 0) >= last);
    // Drawn where it runs through a fifth of the graph's releases at least.
    const through = body.releases.filter((r) => r >= first && r <= last).length;
    return runs.length && last < final && !continued && through >= body.releases.length / 5
      ? [{ id: body.ids[i] ?? "", last }]
      : [];
  });
}

test("an address that leads nowhere: a real thread that ends, named, with its history one press away", async ({
  page,
}) => {
  await page.addInitScript((organism) => {
    window.localStorage.setItem("idtrack-organism", organism);
  }, data.organism);
  const body = (await (await page.request.get(`/api/v1/organisms/${data.organism}/lineages?limit=1500`)).json()) as {
    ids: string[];
    active: number[][][];
    releases: number[];
    edges: number[][];
  };
  const ended = endedOf(body);
  expect(ended.length).toBeGreaterThan(0);
  // The strip is drawn on a 2D canvas: no WebGL context is asked for on the page.
  await page.addInitScript(() => {
    const proto = HTMLCanvasElement.prototype as unknown as Record<string, (...args: unknown[]) => unknown>;
    const ask = proto["getContext"];
    (window as unknown as { webgl: number }).webgl = 0;
    proto["getContext"] = function getContext(this: HTMLCanvasElement, ...args: unknown[]) {
      if (String(args[0]).startsWith("webgl")) (window as unknown as { webgl: number }).webgl++;
      return ask?.apply(this, args);
    };
  });
  const response = await page.goto("/nothing-here?from=a%20b#part");
  expect(response?.status()).toBe(404);
  const plate = page.locator(".notfound__plate");
  await expect(plate.locator("canvas")).toBeVisible({ timeout: 30_000 });
  // The id named is one that ends, and IDTrack's own answer from its last release agrees: nothing continues it.
  const sentence = page.locator(".notfound__head .lede");
  const text = (await sentence.textContent()) ?? "";
  const named = /^Like (\S+), last seen in Ensembl (\d+), the address \/nothing-here\?from=a b ends here\.$/.exec(text);
  expect(named, text).not.toBeNull();
  const [, id = "", last = ""] = named ?? [];
  expect(ended).toContainEqual({ id, last: Number(last) });
  const answer = (await (
    await page.request.get(`/api/v1/organisms/${data.organism}/convert?identifier=${id}&from_release=${last}`)
  ).json()) as { status: string };
  expect(answer.status).toBe("no_conversion");
  // Its id and the way to its history stand in the plate's gutter (above the strip on a phone).
  const history = plate.getByRole("link", { name: /Its history/ });
  await expect(history).toHaveAttribute(
    "href",
    `/convert?organism=${data.organism}&id=${encodeURIComponent(id)}&from=${last}`,
  );
  await expect(plate.locator(".notfound__lane")).toContainText(id);
  await expect(plate.locator("figcaption")).toContainText(`GET /api/v1/organisms/${data.organism}/lineages?limit=1500`);
  // The rule with its row of years, its first and its last year written.
  await expect(plate.locator(".notfound__rule .fig-axis__year")).not.toHaveCount(0);
  expect(await page.evaluate(() => (window as unknown as { webgl: number }).webgl)).toBe(0);
  // At most 50 words of the page's own on its first screen.
  // (What a sighted reader reads: the text kept for screen readers and the drawing's own labels left out, as the
  // counting rule leaves them out.)
  const words = await page.locator("main").evaluate((main) => {
    const copy = main.cloneNode(true) as HTMLElement;
    for (const hidden of copy.querySelectorAll(".visually-hidden, svg")) hidden.remove();
    document.body.append(copy);
    const text = copy.innerText;
    copy.remove();
    return text.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;
  });
  expect(words).toBeLessThanOrEqual(50);
  await expectAccessible(page);
});

test("the 404's thread is drawn at its box's size at every pixel density, once, and resized in place", async ({
  browser,
}, info) => {
  const width = info.project.use.viewport?.width ?? 1440;
  for (const deviceScaleFactor of [2, 3]) {
    const context = await browser.newContext({ viewport: { width, height: 900 }, deviceScaleFactor });
    await context.addInitScript(() => {
      // Count the canvases the page puts in.
      (window as unknown as { canvases: number }).canvases = 0;
      new MutationObserver((changes) => {
        for (const change of changes)
          for (const node of change.addedNodes)
            if (node instanceof HTMLCanvasElement) (window as unknown as { canvases: number }).canvases++;
      }).observe(document, { childList: true, subtree: true });
    });
    const page = await context.newPage();
    await page.goto("/nothing-here");
    const canvas = page.locator(".notfound__plate canvas");
    await expect(canvas).toBeVisible({ timeout: 30_000 });
    const boxes = await page.evaluate(() => {
      const box = (selector: string) => {
        const r = document.querySelector(selector)?.getBoundingClientRect();
        return r ? [Math.round(r.width), Math.round(r.height)] : null;
      };
      const rule = document.querySelector(".notfound__rule .fig-axis__line")?.getBoundingClientRect();
      const plate = document.querySelector(".notfound__plate")?.getBoundingClientRect();
      return {
        canvas: box(".notfound__plate canvas"),
        strip: box(".notfound__strip"),
        // The rule on the plates' one place (`ruleSpan`): from the third column, or edge to edge on a phone.
        rule: rule && plate ? [rule.left - plate.left, plate.right - rule.right] : null,
        plate: plate?.width ?? 0,
      };
    });
    expect(boxes.canvas, `pixel ratio ${String(deviceScaleFactor)}`).toEqual(boxes.strip);
    const column = (boxes.plate - 11 * 24) / 12;
    const gutter = boxes.plate < 641 - 32 ? 0 : 2 * (column + 24);
    expect(boxes.rule?.[0] ?? -1).toBeCloseTo(gutter, 0);
    expect(boxes.rule?.[1] ?? -1).toBeCloseTo(0, 0);
    // A change of width resizes the canvas in place: no canvas is made again.
    const made = await page.evaluate(() => (window as unknown as { canvases: number }).canvases);
    // Narrower windows, down to the site's narrowest (320 px).
    for (const w of width >= 641 ? [width - 120, width - 240] : [360, 320]) {
      await page.setViewportSize({ width: w, height: 900 });
      await page.waitForTimeout(300);
    }
    expect(await page.evaluate(() => (window as unknown as { canvases: number }).canvases)).toBe(made);
    const resized = await page.evaluate(() => {
      const c = document.querySelector(".notfound__plate canvas")?.getBoundingClientRect();
      const s = document.querySelector(".notfound__strip")?.getBoundingClientRect();
      return [Math.round(c?.width ?? 0), Math.round(s?.width ?? -1)];
    });
    expect(resized[0]).toBe(resized[1]);
    await context.close();
  }
});

test("an address that leads nowhere, its graph's lineages refused: the figure of an ended line, no id named", async ({
  page,
}) => {
  await page.route("**/api/v1/organisms/*/lineages?*", (route) =>
    route.fulfill({ status: 503, contentType: "application/json", body: '{"error":{"code":"server_busy"}}' }),
  );
  const response = await page.goto("/nothing-here");
  expect(response?.status()).toBe(404);
  await expect(page.locator(".notfound__figure")).toBeVisible();
  await expect(page.locator(".notfound__head .lede")).toHaveText(
    "The address /nothing-here leads to no page of IDTrack. Like an identifier at its last release, it ends here.",
  );
  await expect(page.locator(".notfound__plate")).toHaveCount(0);
  await expectAccessible(page);
});

test("an address that reads as an identifier: one line offers to convert it, in place of Convert's link", async ({
  page,
}, info) => {
  await page.addInitScript((organism) => {
    window.localStorage.setItem("idtrack-organism", organism);
  }, data.organism);
  const id = "ENSG00000141510.20";
  const response = await page.goto(`/${id}`);
  expect(response?.status()).toBe(404);
  const offer = page.locator(".notfound__offer").getByRole("link");
  await expect(offer).toHaveText(`Convert ${id}`);
  await expect(offer).toHaveAttribute("href", `/convert?organism=${data.organism}&id=${encodeURIComponent(id)}`);
  const sections = page.getByRole("navigation", { name: "The pages of IDTrack" }).getByRole("link");
  await expect(sections).toHaveText(["Explore", "Method", "API"]);
  // Every link of the page carries the organism in view, as the masthead's do.
  for (const link of await sections.all())
    await expect(link).toHaveAttribute("href", new RegExp(`\\?organism=${data.organism}$`));
  await page.goto("/no/such/page");
  await expect(page.locator(".notfound__offer")).toHaveCount(0);
  await page.goto(`/${id}`);
  await expect(page.locator(".notfound__offer")).toBeVisible();
  await expectAccessible(page);
  await shot(page, info, "site-404-identifier");
});

test("on a phone a document's sections are one folded line, and a table is read row by row", async ({ page }, info) => {
  const phone = (page.viewportSize()?.width ?? 0) <= 640;
  await page.goto("/privacy");
  const folded = page.getByRole("navigation", { name: "On this page" });
  await expect(folded).toHaveCount(1);
  if (!phone) {
    await expect(folded.locator("details")).toHaveCount(0);
    return;
  }
  const links = folded.getByRole("link");
  await expect(links.first()).toBeHidden();
  await folded.getByText("On this page").click();
  await expect(links.first()).toBeVisible();
  // The browser's storage: a row is a block, its key and storage on one line, each row at most six lines.
  const rows = await page.locator(".doc__table tbody tr").evaluateAll((all) =>
    all.map((row) => {
      const cells = [...row.children];
      const [key, where] = cells.map((c) => c.getBoundingClientRect());
      // Lines of text: the key's line (its storage beside it), then each full-width cell's.
      const lines = cells
        .slice(2)
        .map((c) => Math.round(c.getBoundingClientRect().height / (parseFloat(getComputedStyle(c).lineHeight) || 20)));
      return {
        key: row.querySelector("th")?.textContent ?? "",
        oneLine: key && where ? Math.abs(key.top - where.top) < 4 : false,
        lines: 1 + lines.reduce((a, b) => a + b, 0),
      };
    }),
  );
  expect(rows.length).toBeGreaterThan(4);
  for (const row of rows) expect(row.oneLine, row.key).toBe(true);
  expect(rows.find((r) => r.key === "idtrack-organism")?.lines ?? 99).toBeLessThanOrEqual(6);
  await expectAccessible(page);
  await shot(page, info, "site-privacy-table");
});

test("the privacy page does not move as its script takes over: its first render is the server's page", async ({
  page,
}) => {
  test.setTimeout(120_000);
  await page.addInitScript(() => {
    (window as unknown as { shift: number }).shift = 0;
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries() as (PerformanceEntry & { value: number; hadRecentInput: boolean })[])
        if (!entry.hadRecentInput) (window as unknown as { shift: number }).shift += entry.value;
    }).observe({ type: "layout-shift", buffered: true });
  });
  for (const path of ["/privacy", "/privacy/de"])
    for (const width of [320, 768, 1024, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(path);
      await expect(page.locator(".doc__summary")).toBeVisible();
      await page.waitForTimeout(1200);
      const shift = await page.evaluate(() => (window as unknown as { shift: number }).shift);
      expect(shift, `${path} at ${String(width)} px`).toBeLessThanOrEqual(0.005);
    }
});

test("the accessibility statement's tests are one line, opening to what each way checks", async ({ page }) => {
  await page.goto("/accessibility");
  const fold = page.locator("#tested").locator("xpath=..").locator("details");
  await expect(fold.locator("summary")).toHaveText("Automatically, by keyboard, at every size, and in reviews");
  // The method stated as it is: no claim of who reviewed.
  await expect(page.locator("#tested").locator("xpath=..")).not.toContainText(/people/);
  await expect(page.getByText(/axe-core/)).toBeHidden();
  await fold.locator("summary").click();
  await expect(page.getByText(/axe-core/)).toBeVisible();
  await expect(page.getByText(/2\.4\.7/)).toHaveCount(0);
  await expectAccessible(page);
});

test("without script every page reaches the site's own pages, and the privacy page says what this server does", async ({
  browser,
}) => {
  const context = await browser.newContext({ javaScriptEnabled: false });
  const page = await context.newPage();
  for (const path of ["/", "/convert", "/method", "/privacy"]) {
    await page.goto(path);
    const row = page.getByRole("navigation", { name: "About this site" });
    for (const name of ["Legal notice", "Privacy", "Licences", "Accessibility"])
      await expect(row.getByRole("link", { name }), path).toBeVisible();
  }
  // The servers of the tests count no visits and do not state their https: the frame says so, as the page does, its
  // summary too (it asks no consent, so it speaks of none).
  await page.goto("/privacy");
  const statistics = page.getByRole("region", { name: "Visitor statistics", exact: true });
  await expect(statistics.getByText("This server counts no visits")).toBeVisible();
  await expect(page.locator(".doc__summary")).toContainText("this server counts no visits");
  await expect(page.locator(".doc__summary")).not.toContainText("unless");
  await expect(page.getByRole("heading", { level: 2, name: "Visitor statistics", exact: true })).toBeVisible();
  await expect(page.getByText("this server does not state which")).toBeVisible();
  await expect(page.locator(".doc__key", { hasText: "idtrack-consent" })).toHaveCount(0);
  // The line shown without script is true under a page drawn whole: these pages and the API need none.
  expect(await page.locator("body > noscript").textContent()).toMatch(
    /^Most pages of IDTrack need JavaScript; the pages about this site and the API do not: \/llms\.txt/,
  );
  // The masthead's monitor says nothing it cannot know.
  await page.goto("/");
  await expect(page.locator(".load-monitor__word").first()).toBeHidden();
  await context.close();
});

test("without script an address that is no page shows its title, its sentence, the figure and the way back", async ({
  browser,
}) => {
  const context = await browser.newContext({ javaScriptEnabled: false });
  const page = await context.newPage();
  const response = await page.goto("/nothing-<here>?x=1&y=a%20b#part");
  expect(response?.status()).toBe(404);
  await expect(page.getByRole("heading", { level: 1, name: "No such page" })).toBeVisible();
  // The address as the visitor reads it, its query too and never its fragment, as the page's script quotes it.
  await expect(page.locator(".notfound__head .lede")).toHaveText(
    "The address /nothing-<here>?x=1&y=a b leads to no page of IDTrack. Like an identifier at its last release, it ends here.",
  );
  await expect(page.locator(".notfound__figure")).toBeVisible();
  await expect(page.getByRole("navigation", { name: "The pages of IDTrack" }).getByRole("link")).toHaveText([
    "Convert",
    "Explore",
    "Method",
    "API",
  ]);
  // Styled as the page is once its script runs: the figure's ended line drawn in ink, the way back one row of links
  // without list markers.
  const stroke = await page.locator(".notfound__ended").evaluate((l) => getComputedStyle(l).stroke);
  expect(stroke).not.toBe("none");
  const items = page.locator(".notfound__sections li");
  expect(await items.evaluateAll((all) => all.map((li) => getComputedStyle(li).listStyleType))).toEqual(
    Array(4).fill("none"),
  );
  const tops = await items.evaluateAll((all) => all.map((li) => Math.round(li.getBoundingClientRect().top)));
  expect(new Set(tops).size).toBe(1);
  await context.close();
});

test("an address that is no page does not move as its script takes over", async ({ page }) => {
  test.setTimeout(120_000);
  await page.addInitScript(() => {
    (window as unknown as { shift: number }).shift = 0;
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries() as (PerformanceEntry & { value: number; hadRecentInput: boolean })[])
        if (!entry.hadRecentInput) (window as unknown as { shift: number }).shift += entry.value;
    }).observe({ type: "layout-shift", buffered: true });
  });
  for (const width of [320, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/nothing-here");
    await expect(page.getByRole("heading", { level: 1, name: "No such page" })).toBeVisible();
    await page.waitForLoadState("networkidle");
    await page.waitForTimeout(1500);
    const shift = await page.evaluate(() => (window as unknown as { shift: number }).shift);
    expect(shift, `/nothing-here at ${String(width)} px`).toBeLessThanOrEqual(0.005);
  }
});

test("the accessibility statement says it meets the standard in part only where it lists what falls short", async ({
  page,
}) => {
  await page.goto("/accessibility");
  const listed = await page.locator("#limits ~ ul li", { hasText: "(WCAG " }).count();
  const summary = page.locator(".doc__summary");
  if (listed === 0) {
    await expect(summary).toContainText("no criterion is known to fail at the date of this statement");
    await expect(page.getByText("in part")).toHaveCount(0);
  } else await expect(summary).toContainText("meets it in part");
});

test("an address with escapes is quoted as it was typed", async ({ page }) => {
  await page.goto("/gr%C3%B6%C3%9Fe");
  await expect(page.locator(".notfound__head .lede")).toContainText("/größe");
});

test("a graph the server does not hold: 404, the same figure, its name as typed", async ({ page }) => {
  const response = await page.goto("/organisms/no_such_organism");
  expect(response?.status()).toBe(404);
  await expect(page.getByRole("heading", { level: 1 })).toContainText("No graph named");
  await page.goto("/organisms/nope");
  await expect(page).toHaveTitle("Not found · nope · IDTrack");
  // The 404's own figure (a real thread that ends, on its plate with its Key, or the motif while it comes), one
  // sentence, and the graphs held as a list of links.
  await expect(page.locator(".notfound__figure-room > *").first()).toBeVisible();
  await expect(page.locator(".page-head .lede")).toHaveCount(1);
  await expect(page.locator(".unknown-organism__graphs a")).not.toHaveCount(0);
  await expectAccessible(page);
});

test("the maintenance page: no script, accessible, in the site's look", async ({ page }, info) => {
  const html = readFileSync(join(import.meta.dirname, "..", "..", "deploy", "maintenance.html"), "utf8");
  await page.route("**/maintenance", (route) =>
    route.fulfill({ status: 503, body: html, contentType: "text/html; charset=utf-8" }),
  );
  const asked: string[] = [];
  page.on("request", (r) => asked.push(r.url()));
  await page.goto("/maintenance");
  await expect(page.getByRole("heading", { level: 1, name: "Back in a moment" })).toBeVisible();
  // It is shown for every failure of the API's checks, so it says what is most often the cause, never that it is.
  await expect(page.getByText(/not answering just now, most often for a restart of about three minutes/)).toBeVisible();
  expect(asked.filter((u) => !u.endsWith("/maintenance"))).toEqual([]);
  // In the site's own faces, written into the page, and its one figure of an ended line, here coming back: four faint
  // lineages, the line in ink, its two caps, its dotted gap and its return.
  const drawn = await page.evaluate(async () => {
    await document.fonts.ready;
    return {
      faces: [...document.fonts].filter((f) => f.status === "loaded").map((f) => f.family),
      lines: document.querySelectorAll("svg.line line").length,
    };
  });
  expect(drawn.faces.sort()).toEqual(["Inter Variable", "Source Serif 4 Variable"]);
  expect(drawn.lines).toBe(9);
  await expectAccessible(page);
  await shot(page, info, "site-maintenance");
});

test("robots.txt, the sitemap and security.txt, with their types", async ({ request, baseURL }) => {
  const origin = new URL(baseURL ?? "http://127.0.0.1").origin;
  const robots = await request.get("/robots.txt");
  expect(robots.headers()["content-type"]).toBe("text/plain; charset=utf-8");
  expect(await robots.text()).toContain(`Sitemap: ${origin}/sitemap.xml`);
  const sitemap = await request.get("/sitemap.xml");
  expect(sitemap.headers()["content-type"]).toBe("application/xml");
  const locs = [...(await sitemap.text()).matchAll(/<loc>(.*?)<\/loc>/g)].map((m) => m[1]);
  for (const p of [
    "/",
    "/legal",
    "/legal/de",
    "/privacy",
    "/licences",
    "/accessibility",
    "/accessibility/de",
    `/organisms/${data.organism}`,
  ])
    expect(locs).toContain(`${origin}${p}`);
  for (const loc of locs) expect((await request.get(loc ?? "")).status(), loc).toBe(200);
  const security = await request.get("/.well-known/security.txt");
  expect(security.headers()["content-type"]).toBe("text/plain; charset=utf-8");
  const text = await security.text();
  expect(text).toMatch(/^Contact: https:\/\/github\.com\/theislab\/idtrack-web\/security\/advisories\/new$/m);
  const expires = Date.parse(/^Expires: (.+)$/m.exec(text)?.[1] ?? "");
  expect(expires - Date.now()).toBeGreaterThan(0);
  expect(expires - Date.now()).toBeLessThan(365 * 24 * 3600 * 1000);
});

test("the web manifest, the icons and the card", async ({ page, request }) => {
  await page.goto("/legal");
  await expect(page.locator('link[rel="manifest"]')).toHaveAttribute("href", "/site.webmanifest");
  await expect(page.locator('link[rel="apple-touch-icon"]')).toHaveAttribute("href", "/apple-touch-icon.png");
  const manifest = await request.get("/site.webmanifest");
  expect(manifest.headers()["content-type"]).toBe("application/manifest+json");
  const icons = ((await manifest.json()) as { icons: { src: string; type: string }[] }).icons;
  for (const path of [...icons.map((i) => i.src), "/apple-touch-icon.png", "/social-card.png"]) {
    const response = await request.get(path);
    expect(response.status(), path).toBe(200);
    expect(response.headers()["content-type"], path).toMatch(/^image\/(png|svg\+xml)/);
  }
});

test("no page asks anything of another site before the visitor's consent", async ({ page, baseURL }) => {
  const origin = new URL(baseURL ?? "http://127.0.0.1").origin;
  const elsewhere = new Set<string>();
  page.on("request", (request) => {
    const url = new URL(request.url());
    if (url.protocol !== "data:" && url.protocol !== "blob:" && url.origin !== origin) elsewhere.add(url.href);
  });
  const paths = [
    "/",
    convertUrl(data.symbol),
    "/batch",
    "/names",
    "/organisms",
    `/organisms/${data.organism}`,
    "/developers",
    "/method",
    ...PAGES.map((p) => p.path),
    "/no/such/page",
  ];
  for (const path of paths) {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible();
    await page.waitForLoadState("networkidle");
  }
  expect([...elsewhere]).toEqual([]);
});

test("the canvas plates print: the 404's ended thread and an organism's strip, in ink on white, in either theme", async ({
  page,
}) => {
  test.setTimeout(90_000);
  /** Whether a plate's canvas holds ink (dark pixels on the white of print). */
  const inked = (selector: string) =>
    page.locator(selector).evaluate((canvas: HTMLCanvasElement) => {
      const context = canvas.getContext("2d");
      if (!context || !canvas.width) return 0;
      const d = context.getImageData(0, 0, canvas.width, canvas.height).data;
      let dark = 0;
      for (let i = 0; i < d.length; i += 4) if ((d[i + 3] ?? 0) > 128 && (d[i] ?? 255) < 128) dark++;
      return dark;
    });
  for (const [address, selector] of [
    ["/nothing-here", ".notfound__plate canvas"],
    [`/organisms/${data.organism}`, ".ostrip canvas"],
  ] as const) {
    await page.emulateMedia({ media: "screen" });
    await page.goto(address);
    await expect(page.locator(selector)).toBeVisible({ timeout: 30_000 });
    await page.waitForTimeout(2000);
    // Print media applied, and the plate read at once: it is drawn again in one pass, never in slices.
    await page.emulateMedia({ media: "print" });
    expect(await inked(selector)).toBeGreaterThan(50);
  }
});
