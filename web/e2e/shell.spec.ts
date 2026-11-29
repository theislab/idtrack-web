// The shell's behaviour, rule by rule: never a white page (a part whose code does not arrive, an answer of another
// form), focus and one status sentence after every request and route change, state that survives an organism switch,
// a link away and Back, deep links with bad values answered with a way on, and no request the page makes twice. The
// masthead's tools: one cluster in one place on every page, the organism's name whole, the picture menu inside a
// phone's edges, the load monitor's subject, shapes, pill and readout, the palette's words and count, the theme's
// crossfade, plain scrims and the favicon.
import { expect, test, type Page } from "@playwright/test";
import { convertUrl, data, expectAccessible, isPhone, shot, waitForResult, withoutPreload } from "./helpers";

/** The page is never white: the masthead and a heading are drawn, and no error escaped to the window. */
async function expectDrawn(page: Page, errors: string[]): Promise<void> {
  await expect(page.locator("header.mast")).toBeVisible();
  expect(await page.locator("#root").evaluate((root) => root.children.length)).toBeGreaterThan(0);
  expect(errors, errors.join("\n")).toEqual([]);
}

function collectErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on("pageerror", (error) => {
    // A part whose code did not arrive is caught by its boundary; React still reports it to the window once.
    if (!/dynamically imported module|preload CSS/.test(error.message)) errors.push(error.message);
  });
  return errors;
}

/** The name of the focused element's tag and its text, for an assertion about where the focus is. */
const focused = (page: Page) =>
  page.evaluate(() => {
    const element = document.activeElement;
    return { tag: element?.tagName ?? "", text: (element?.textContent ?? "").trim().slice(0, 120) };
  });

test.describe("never a white page", () => {
  test("a page whose code does not arrive is stated in place, with a way on, and loads when it can", async ({
    page,
  }, info) => {
    const errors = collectErrors(page);
    let missing = true;
    await page.route("**/assets/BatchPage-*.js", (route) =>
      missing
        ? route.fulfill({ status: 404, contentType: "application/json", body: '{"error":{"code":"not_found"}}' })
        : route.continue(),
    );
    await page.goto(`/convert?organism=${data.organism}`);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await page.getByRole("navigation", { name: "Convert" }).getByRole("link", { name: "A list" }).click();
    // The page reloads once to fetch the site's current code; the part is missing again, so it is stated.
    const alert = page.getByRole("alert");
    await expect(alert.getByRole("heading", { name: "This page could not be loaded" })).toBeVisible();
    await expect(alert.getByRole("button", { name: "Reload the page" })).toBeVisible();
    await expectDrawn(page, errors);
    await expectAccessible(page);
    await shot(page, info, "s1-chunk-missing");
    missing = false;
    await alert.getByRole("button", { name: "Try again" }).click();
    await expect(page.getByRole("heading", { level: 1, name: /Convert a list/ })).toBeVisible();
  });

  test("offline, a page not yet loaded says so and loads by itself when the connection returns", async ({
    page,
    context,
  }, info) => {
    const errors = collectErrors(page);
    await page.goto(`/convert?organism=${data.organism}`);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await context.setOffline(true);
    await page.getByRole("navigation", { name: "Convert" }).getByRole("link", { name: "Names" }).click();
    await expect(page.getByRole("heading", { name: /not loaded: the browser is offline/ })).toBeVisible();
    await expectDrawn(page, errors);
    await shot(page, info, "s2-offline-page");
    await context.setOffline(false);
    await expect(page.getByRole("heading", { level: 1, name: /What a name names/ })).toBeVisible();
  });

  test("offline, a conversion says the browser is offline and is asked again when it is back", async ({
    page,
    context,
  }) => {
    await page.goto(`/convert?organism=${data.organism}`);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await context.setOffline(true);
    await page.getByRole("textbox", { name: "Identifier", exact: true }).fill(data.symbol.identifier);
    await page.getByRole("textbox", { name: "Identifier", exact: true }).press("Enter");
    await expect(page.getByRole("heading", { name: "The browser is offline" })).toBeVisible();
    await context.setOffline(false);
    await waitForResult(page);
  });

  test("an answer of another form is an answer the page cannot read, never a crash", async ({ page }, info) => {
    const errors = collectErrors(page);
    await page.route("**/api/v1/organisms/*/convert?*", (route) =>
      route.fulfill({
        status: 200,
        contentType: "application/json",
        headers: { "X-Request-ID": "e2e-shape" },
        body: '{"status":"converted"}',
      }),
    );
    await page.goto(convertUrl(data.symbol));
    const alert = page.getByRole("alert");
    await expect(alert.getByRole("heading", { name: "An answer the page cannot read" })).toBeVisible();
    await expect(alert).toContainText("is not of the form its document gives");
    await expect(alert).toContainText("e2e-shape");
    await expectDrawn(page, errors);
    await shot(page, info, "s3-answer-of-another-form");
  });

  test("a list of organisms of another form is stated, with a way to ask again", async ({ page }) => {
    await withoutPreload(page); // the page's first answers asked, not written into it
    const errors = collectErrors(page);
    let broken = true;
    await page.route("**/api/v1/organisms", (route) =>
      broken
        ? route.fulfill({ status: 200, contentType: "application/json", body: '{"organisms": null}' })
        : route.continue(),
    );
    await page.goto("/");
    await expect(page.getByRole("heading", { name: "An answer the page cannot read" })).toBeVisible();
    await expectDrawn(page, errors);
    broken = false;
    await page.getByRole("button", { name: "Try again" }).click();
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  });
});

test.describe("focus and one sentence per outcome", () => {
  test("a conversion folds the form into its answer's query, focuses its answer and says it in one sentence", async ({
    page,
  }) => {
    await page.goto(`/convert?organism=${data.organism}`);
    const field = page.getByRole("textbox", { name: "Identifier", exact: true });
    await field.fill(data.symbol.identifier);
    const answered = page.waitForResponse(
      (r) => r.url().includes("/convert?") && r.url().includes(`identifier=${data.symbol.identifier}&`),
    );
    await field.press("Enter");
    const response = await answered;
    await waitForResult(page);
    await expect.poll(async () => (await focused(page)).tag).toBe("H2");
    // The answer's server time is its own response's Server-Timing header, as sent.
    const app = /app;dur=([^,;]+)/.exec(response.headers()["server-timing"] ?? "")?.[1];
    expect(app, "the answer carries Server-Timing").toBeTruthy();
    await page.getByRole("tab", { name: "Record" }).click();
    await expect(page.locator(".answer__facts")).toContainText(`${app ?? "-"} ms`);
    // The form is folded into the verdict's query; Edit unfolds it, its field holding what was sent.
    await expect(page.locator(".answer__query-id")).toHaveText(data.symbol.identifier);
    await page.getByRole("button", { name: "Edit the conversion" }).click();
    await expect(field).toHaveValue(data.symbol.identifier);
    await expect(field).toBeFocused();
    await expect(page.locator(".result-area")).not.toHaveAttribute("aria-live", /.+/);
    await expect(page.getByRole("status").filter({ hasText: data.symbol.identifier }).first()).toContainText(
      `: ${data.symbol.identifier}`,
    );
    await expect(page).toHaveTitle(new RegExp(`^${data.symbol.identifier}.* · Convert · IDTrack$`));
  });

  test("a route change moves the focus to the new page's heading", async ({ page }) => {
    await page.goto(`/convert?organism=${data.organism}`);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    const batch = page.getByRole("navigation", { name: "Convert" }).getByRole("link", { name: "A list" });
    await batch.focus();
    await page.keyboard.press("Enter");
    await expect.poll(async () => (await focused(page)).tag).toBe("H1");
    await expect(page).toHaveTitle("Convert a list · IDTrack");
  });

  test("a pressed Convert while its conversion is on its way asks nothing more", async ({ page }) => {
    let asked = 0;
    let release: () => void = () => undefined;
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    await page.route(`**/api/v1/organisms/*/convert?identifier=${data.symbol.identifier}&*`, async (route) => {
      asked += 1;
      await held;
      await route.continue();
    });
    await page.goto(`/convert?organism=${data.organism}`);
    await page.getByRole("textbox", { name: "Identifier", exact: true }).fill(data.symbol.identifier);
    const convert = page.getByRole("button", { name: "Convert", exact: true });
    await convert.click();
    await expect(page.locator(".result-area")).toHaveAttribute("aria-busy", "true");
    // While it is on its way the form is folded into the waiting verdict's query: unfolded, Convert asks nothing more.
    await page.getByRole("button", { name: "Edit the conversion" }).click();
    await convert.click();
    await convert.click();
    release();
    await waitForResult(page);
    expect(asked).toBe(1);
  });
});

test.describe("state that survives", () => {
  test("what was typed is kept across an organism switch", async ({ page }) => {
    await page.goto(`/convert?organism=${data.organism}`);
    const organisms = (
      (await (await page.request.get("/api/v1/organisms")).json()) as { organisms: { organism: string }[] }
    ).organisms.map((o) => o.organism);
    test.skip(organisms.length < 2, "the server holds one organism");
    const choose = async (organism: string) => {
      await page.locator(".org-chip__button").click();
      await page
        .locator(".org-chip__option", { hasText: organism.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase()) })
        .click();
    };
    await page.getByRole("textbox", { name: "Identifier", exact: true }).fill("BRCA2");
    const other = organisms.find((o) => o !== data.organism) ?? "";
    await choose(other);
    await expect(page).toHaveURL(new RegExp(`organism=${other}`));
    await expect(page.getByRole("textbox", { name: "Identifier", exact: true })).toHaveValue("BRCA2");
    await choose(data.organism);
    await expect(page.getByRole("textbox", { name: "Identifier", exact: true })).toHaveValue("BRCA2");
  });

  test("a converted batch, its list and its setting are kept after a link away and Back, and after a reload", async ({
    page,
  }) => {
    await page.goto(`/batch?organism=${data.organism}`);
    const list = page.getByLabel("Identifiers", { exact: true });
    await list.fill(data.batch.join("\n"));
    await page.getByRole("button", { name: /^Settings / }).click();
    await page.getByLabel("To release").fill("");
    await page.getByRole("button", { name: /^Convert \d/ }).click();
    await expect(page.getByRole("button", { name: "Download and cite" })).toBeVisible();
    await expect.poll(async () => (await focused(page)).tag).toMatch(/^H[23]$/);
    await expect(page.getByRole("status").filter({ hasText: "The batch of" }).first()).toContainText(
      `The batch of ${data.batch.length} identifiers is answered`,
    );
    await page.getByRole("navigation", { name: "Convert" }).getByRole("link", { name: "Names" }).click();
    await expect(page.getByRole("heading", { level: 1, name: /What a name names/ })).toBeVisible();
    await page.goBack();
    await expect(page.getByLabel("Identifiers", { exact: true })).toHaveValue(data.batch.join("\n"));
    await expect(page.getByRole("button", { name: "Download and cite" })).toBeVisible();
    await page.reload();
    await expect(page.getByLabel("Identifiers", { exact: true })).toHaveValue(data.batch.join("\n"));
    await expect(page.getByRole("button", { name: "Download and cite" })).toBeVisible();
  });

  test("a pasted column in the Convert field is offered to A list, which converts it on arrival", async ({
    page,
  }, info) => {
    await page.goto(`/convert?organism=${data.organism}`);
    const field = page.getByRole("textbox", { name: "Identifier", exact: true });
    await field.focus();
    await page.evaluate((text) => {
      const target = document.activeElement as HTMLInputElement;
      const transfer = new DataTransfer();
      transfer.setData("text", text);
      target.dispatchEvent(new ClipboardEvent("paste", { clipboardData: transfer, bubbles: true, cancelable: true }));
    }, data.batch.slice(0, 3).join("\n"));
    await expect(page.getByText("You pasted 3 lines.")).toBeVisible();
    await expect(field).toHaveValue("");
    await expectAccessible(page);
    await shot(page, info, "s4-pasted-column");
    await page.getByRole("button", { name: "Convert the 3 as a list" }).click();
    await expect(page.getByRole("heading", { level: 1, name: /Convert a list/ })).toBeVisible();
    await expect(page.getByLabel("Identifiers", { exact: true })).toHaveValue(data.batch.slice(0, 3).join("\n"));
    await expect(page.locator("#batch-summary")).toContainText("3 identifiers");
    // Once: a reload shows the answer kept for the session (written once its first frame is drawn), and asks nothing
    // again.
    await expect
      .poll(() =>
        page.evaluate(
          (key) => Object.keys(sessionStorage).some((k) => k.endsWith(key)),
          `batch.result.${data.organism}`,
        ),
      )
      .toBe(true);
    let asked = 0;
    await page.route("**/convert/batch?format=json", (route) => {
      // The list's own asks (the answer then asks the names beside its genes, which is no ask of the list).
      const body = route.request().postDataJSON() as { identifiers: string[] };
      if (body.identifiers.join("\n") === data.batch.slice(0, 3).join("\n")) asked += 1;
      return route.continue();
    });
    await page.reload();
    await expect(page.locator("#batch-summary")).toContainText("3 identifiers");
    expect(asked).toBe(0);
  });
});

test.describe("addresses", () => {
  test("a release out of bounds in a deep link is refused with a way on", async ({ page }, info) => {
    await page.goto(convertUrl({ identifier: data.symbol.identifier, to: 0 }));
    const alert = page.getByRole("alert");
    await expect(alert).toContainText("to_release");
    await expectAccessible(page);
    await shot(page, info, "s5-refusal-way-on");
    await alert.getByRole("button", { name: "Convert without the to release" }).click();
    await waitForResult(page);
    await expect(page).not.toHaveURL(/to=/);
  });

  test("an address that is no page is said at once, with a heading, before the organisms arrive", async ({
    page,
  }, info) => {
    await page.route("**/api/v1/organisms", async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 3000));
      await route.continue();
    });
    await page.goto("/organisms/sus_scrofa/extra");
    await expect(page.getByRole("heading", { level: 1, name: "No such page" })).toBeVisible({ timeout: 2000 });
    await expect(page).toHaveTitle("Not found · IDTrack");
    await expect(page.getByRole("navigation", { name: "Main" }).locator('[aria-current="page"]')).toHaveCount(0);
    await expectAccessible(page);
    await shot(page, info, "s6-no-such-page");
  });

  test("a trailing slash names the same page", async ({ page }) => {
    await page.goto("/organisms/");
    await expect(page).toHaveURL(/\/organisms$/);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  });
});

test.describe("the page never asks twice", () => {
  test("a refusal that names its wait counts it down and is asked again by itself after it", async ({ page }) => {
    let refused = 0;
    await page.route("**/api/v1/organisms/*/convert?*", async (route) => {
      if (refused === 0) {
        refused += 1;
        await route.fulfill({
          status: 429,
          contentType: "application/json",
          headers: { "Retry-After": "2", "X-Request-ID": "e2e" },
          body: JSON.stringify({
            error: {
              code: "rate_limited",
              message: "Too many requests.",
              argument: null,
              allowed: null,
              details: null,
              request_id: "e2e",
            },
          }),
        });
      } else await route.continue();
    });
    await page.goto(convertUrl(data.symbol));
    await expect(page.getByRole("button", { name: /Try again in \d s/ })).toBeDisabled();
    await waitForResult(page);
  });

  test("the shell's reads come written into the page, and a return to an answer asks nothing", async ({ page }) => {
    const asked: string[] = [];
    page.on("request", (request) => {
      const url = new URL(request.url());
      if (url.pathname.startsWith("/api/v1/") && !url.pathname.endsWith("/status"))
        asked.push(url.pathname + url.search);
    });
    await page.goto(convertUrl(data.symbol));
    await waitForResult(page);
    await page.getByRole("navigation", { name: "Convert" }).getByRole("link", { name: "Names" }).click();
    await expect(page.getByRole("heading", { level: 1, name: /What a name names/ })).toBeVisible();
    await page.goBack();
    await waitForResult(page);
    // Written into the page by the server: never asked.
    for (const path of ["/api/v1/organisms", "/api/v1/version", "/api/v1/vocabulary", "/api/v1/limits"]) {
      expect(
        asked.filter((a) => a === path),
        path,
      ).toHaveLength(0);
    }
    expect(asked.filter((a) => a.includes("/convert?"))).toHaveLength(1);
  });

  test("a return to the Convert page asks nothing of its figures again", async ({ page }) => {
    await page.goto(`/convert?organism=${data.organism}`);
    await expect(page.locator("footer.foot")).toBeVisible(); // the app, not the page's frame
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await page.waitForLoadState("networkidle");
    const asked: string[] = [];
    page.on("request", (request) => {
      const url = new URL(request.url());
      if (/\/(convert|convert\/batch|showcase)$/.test(url.pathname)) asked.push(url.pathname + url.search);
    });
    const tabs = page.getByRole("navigation", { name: "Convert" });
    await tabs.getByRole("link", { name: "A list" }).click();
    await expect(page.getByRole("heading", { level: 1, name: /Convert a list/ })).toBeVisible();
    await tabs.getByRole("link", { name: "One identifier" }).click();
    await expect(page.getByRole("heading", { level: 1, name: /^Convert an identifier$/ })).toBeVisible();
    await page.waitForLoadState("networkidle");
    expect(asked).toEqual([]);
  });
});

test("the first visit of each page whose code comes on demand moves the focus to its heading", async ({
  browser,
}, info) => {
  test.skip(!info.project.name.startsWith("desktop"), "the sections are in the masthead's row from 1024 px");
  // Each in a context of its own: the page's code and stylesheet are fetched for the first time (a cold load).
  const targets: [string, string, RegExp][] = [
    ["masthead", "Explore", /^\/organisms/],
    ["masthead", "Method", /^\/method/],
    ["masthead", "API", /^\/developers/],
    ["Convert", "A list", /^\/batch/],
    ["Convert", "Names", /^\/names/],
    ["footer", "Legal notice", /^\/legal$/],
    ["footer", "Privacy", /^\/privacy$/],
    ["footer", "Licences", /^\/licences$/],
    ["footer", "Accessibility", /^\/accessibility$/],
  ];
  for (const [where, name, path] of targets) {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await context.newPage();
    await page.goto(`/convert?organism=${data.organism}`);
    await expect(page.locator("footer.foot")).toBeVisible();
    const nav =
      where === "masthead"
        ? page.locator("header.mast")
        : where === "footer"
          ? page.getByRole("navigation", { name: "About this site" })
          : page.getByRole("navigation", { name: "Convert" });
    await nav.getByRole("link", { name, exact: true }).focus();
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL((url) => path.test(url.pathname));
    await expect(page.locator("main h1"), `${name}: the focus on the new page's heading`).toBeFocused();
    await context.close();
  }
});

test.describe("the masthead's tools", () => {
  test("on a phone the picture menu opens whole inside the page's 16 px edges, the picture shown checked", async ({
    browser,
  }, info) => {
    test.skip(!info.project.name.endsWith("light"), "the widths are set here; once per engine");
    for (const width of [360, 375, 390, 414]) {
      const context = await browser.newContext({ viewport: { width, height: 760 }, hasTouch: true });
      const page = await context.newPage();
      await page.goto(`/?organism=${data.organism}`);
      await page.getByRole("button", { name: /^Home page picture/ }).click();
      const menu = page.getByRole("menu", { name: "Home page picture" });
      await expect(menu).toBeVisible();
      await page.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished.catch(() => undefined))));
      const box = await menu.boundingBox();
      expect(box?.x ?? 0, `${width} px: the menu's left edge`).toBeGreaterThanOrEqual(15.5);
      expect((box?.x ?? 0) + (box?.width ?? 0), `${width} px: the menu's right edge`).toBeLessThanOrEqual(width - 15.5);
      const check = await menu.locator('[aria-checked="true"] .hero-menu__check svg').boundingBox();
      expect(check?.x ?? -1, `${width} px: the check on the picture shown`).toBeGreaterThanOrEqual(15.5);
      await expect(menu.locator('[aria-checked="true"] .hero-menu__check svg')).toBeInViewport({ ratio: 1 });
      await context.close();
    }
  });

  test("one cluster of tools in one place on every page, the organism named whole, the server's subject said", async ({
    page,
  }, info) => {
    test.skip(!info.project.name.startsWith("desktop-light"), "the widths are set here");
    const organisms = (
      (await (await page.request.get("/api/v1/organisms")).json()) as { organisms: { organism: string }[] }
    ).organisms.map((o) => o.organism);
    const places = (sel: string) =>
      page.evaluate((s) => {
        const r = document.querySelector(s)?.getBoundingClientRect();
        return r?.width ? Math.round(r.left) : null;
      }, sel);
    // The load monitor says the server's state in a word where it is not ok (busy, late, memory high), and the word
    // takes room in the cluster: every page is measured with one reading of the server, answered at once, so that the
    // pages are compared at one state.
    const status = await page.request.get("/api/v1/status");
    const reading = { body: await status.body(), headers: status.headers() };
    await page.route("**/api/v1/status", (route) =>
      route.fulfill({
        status: 200,
        contentType: "application/json",
        headers: { "x-request-id": reading.headers["x-request-id"] ?? "status" },
        body: reading.body,
      }),
    );
    const wrong: string[] = [];
    for (const width of [1440, 1280, 1100, 1024, 900]) {
      await page.setViewportSize({ width, height: 800 });
      const seen: Record<string, string> = {};
      for (const path of ["/", "/convert", "/batch", "/names", "/method"]) {
        await page.goto(`${path}?organism=${data.organism}`);
        await page.locator(".load-monitor__trigger:not(.load-monitor__trigger--waiting)").waitFor();
        // The home's picture stands first: the chip, the monitor, search and the theme keep their places.
        const at = [];
        for (const sel of [".org-chip__button", ".load-monitor__trigger", ".mast__palette", ".theme-button"])
          at.push(await places(sel));
        for (const [i, sel] of ["chip", "monitor", "search", "theme"].entries()) {
          const x = at[i];
          if (x === null || x === undefined) continue;
          seen[sel] ??= `${String(x)} on ${path}`;
          if (!seen[sel].startsWith(`${String(x)} `))
            wrong.push(`${width} px: the ${sel} at ${x} on ${path}, ${seen[sel]}`);
        }
        if (path === "/") {
          const picture = await places(".hero-menu__button");
          if (picture === null || (at[0] ?? 0) < picture) wrong.push(`${width} px: the picture's button is not first`);
        }
      }
    }
    expect(wrong).toEqual([]);
    // The organism's common name stands whole from 641 px, on the home and Convert, for every organism served.
    for (const organism of organisms)
      for (const path of ["/", "/convert"]) {
        await page.goto(`${path}?organism=${organism}`);
        await expect(page.locator(".org-chip__button")).toBeVisible();
        for (let width = 641; width <= 1281; width += 40) {
          await page.setViewportSize({ width, height: 800 });
          const clipped = await page.locator(".org-chip__name").evaluate((e) => e.scrollWidth - e.clientWidth);
          expect(clipped, `${organism} on ${path} at ${width} px: the name whole`).toBeLessThanOrEqual(0);
        }
      }
    // The readings name their subject at rest on a wide screen and in the pill narrower.
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`/convert?organism=${data.organism}`);
    await expect(page.locator(".load-monitor__rest")).toContainText(/^Server\s*CPU/);
    await page.setViewportSize({ width: 1100, height: 900 });
    await page.locator(".load-monitor__trigger").hover();
    await expect(page.locator(".load-monitor__shown")).toContainText(/^Server/);
  });

  test("the load pill opens under the masthead's row and covers none of it", async ({ page }, info) => {
    test.skip(!info.project.name.startsWith("desktop-light"), "the widths are set here");
    // The server's reading as it is, and the same with the longest state's word in the pill (memory near its bound).
    const status = await page.request.get("/api/v1/status");
    const body = (await status.json()) as { memory: { pss_bytes: number | null; limit_bytes: number | null } };
    const high = { ...body, memory: { ...body.memory, pss_bytes: body.memory.limit_bytes } };
    const readings = body.memory.limit_bytes === null ? [body] : [body, high];
    const cases = [320, 390, 900, 1100].flatMap((width) => readings.map((reading) => ({ width, reading })));
    for (const { width, reading } of cases) {
      await page.unroute("**/api/v1/status");
      await page.route("**/api/v1/status", (route) =>
        route.fulfill({
          status: 200,
          contentType: "application/json",
          headers: { "x-request-id": status.headers()["x-request-id"] ?? "status" },
          body: JSON.stringify(reading),
        }),
      );
      await page.setViewportSize({ width, height: 800 });
      await page.goto(`/convert?organism=${data.organism}`);
      const trigger = page.locator(".load-monitor__trigger:not(.load-monitor__trigger--waiting)");
      await trigger.focus();
      await page.keyboard.press("Shift+Tab");
      await page.keyboard.press("Tab");
      const pill = page.locator(".load-monitor__shown");
      await expect(pill).toHaveCSS("opacity", "1");
      const m = await pill.evaluate((element) => {
        const r = element.getBoundingClientRect();
        const row = document.querySelector(".mast__inner")?.getBoundingClientRect();
        const covered = [...document.querySelectorAll(".mast__inner a, .mast__inner button")]
          .filter((e) => !element.closest("button")?.contains(e))
          .map((e) => ({ e, q: e.getBoundingClientRect() }))
          .filter(({ q }) => q.width && q.left < r.right && r.left < q.right && q.top < r.bottom && r.top < q.bottom)
          .map(({ e }) => e.textContent);
        return { top: r.top, left: r.left, right: r.right, row: row?.bottom ?? 0, covered };
      });
      expect(m.top, `${width} px: under the row`).toBeGreaterThanOrEqual(m.row);
      expect(m.covered, `${width} px`).toEqual([]);
      expect(m.left, `${width} px: inside the window`).toBeGreaterThanOrEqual(15.5);
      expect(m.right, `${width} px: inside the window`).toBeLessThanOrEqual(width - 15.5);
    }
  });

  test("the monitor reads CPU full from 100 %, each state a shape of its own, a chart's readout only while pointed", async ({
    page,
  }, info) => {
    test.skip(isPhone(info), "the readings at rest are a wide screen's");
    await page.route("**/api/v1/status", async (route) => {
      const response = await route.fetch();
      const body = (await response.json()) as { workers_alive: number; cpu: { cores_used: number | null } };
      body.cpu.cores_used = body.workers_alive * 1.04;
      await route.fulfill({ response, body: JSON.stringify(body) });
    });
    await page.goto(`/convert?organism=${data.organism}`);
    const trigger = page.locator(".load-monitor__trigger");
    await expect(page.locator(".load-monitor__rest")).toContainText(/CPU\s*full/);
    await expect(trigger).toHaveAccessibleName(/CPU full \(104\.0 %\) of the workers' capacity/);
    await trigger.click();
    const panel = page.getByRole("dialog", { name: "Server load" });
    await expect(panel).toContainText(/104\.0\s*%/);
    // The readout under a chart is empty at rest (the value stands above it) and tells the sample pointed at.
    const readout = panel.locator(".load-chart__readout").first();
    await expect(readout).toHaveText("");
    await panel.locator(".load-chart__frame").first().hover();
    await expect(readout).toHaveText(/\d\d:\d\d:\d\d/);
    await panel.locator(".load-chart__frame").first().focus();
    await page.mouse.move(0, 0);
    await expect(readout).toHaveText(/\d\d:\d\d:\d\d/);
    // The key: every state's dot a shape of its own, never told apart by colour alone.
    await panel.getByRole("button", { name: "How the state is judged" }).click();
    const shapes = await panel.locator(".load-key .load-dot").evaluateAll((dots) =>
      dots.map((d) => {
        const s = getComputedStyle(d);
        return [
          s.width,
          s.borderRadius,
          s.backgroundImage.replace(/rgb\([^)]*\)/g, "c"),
          s.boxShadow.replace(/rgba?\([^)]*\)/g, "c"),
          s.mask,
          s.transform,
        ].join(" | ");
      }),
    );
    expect(shapes).toHaveLength(9);
    expect(new Set(shapes).size, shapes.join("\n")).toBe(9);
  });

  test("a reading that is not current is quiet in the masthead and the panel alike, unanswered too", async ({
    page,
  }, info) => {
    test.skip(!info.project.name.startsWith("desktop"), "the readings at rest are a wide screen's");
    let asked = 0;
    await page.route("**/api/v1/status", async (route) => {
      asked += 1;
      if (asked > 1) await route.abort();
      else await route.continue();
    });
    await page.clock.install();
    await page.goto(`/convert?organism=${data.organism}`);
    // Its first reading answered, whatever the server's state (a loaded server is busy or saturated).
    await page
      .locator(".load-monitor__trigger:not(.load-monitor__trigger--waiting):not(.load-monitor__trigger--unreachable)")
      .waitFor();
    await page.clock.runFor(16_000);
    const trigger = page.locator(".load-monitor__trigger--unreachable");
    await expect(trigger).toBeVisible();
    // The last values stay, in the quiet ink of the labels, in the masthead and in the panel.
    await expect(trigger.locator(".load-monitor__readings")).toContainText("GiB");
    await trigger.click();
    const panel = page.getByRole("dialog", { name: "Server load" });
    const quiet = await trigger
      .locator(".load-monitor__label")
      .first()
      .evaluate((e) => getComputedStyle(e).color);
    for (const value of [
      trigger.locator(".load-monitor__value").first(),
      panel.locator(".load-figure .exact--strong .mono").first(),
    ])
      await expect(value).toHaveCSS("color", quiet);
  });

  test("the palette finds by every word, offers the pictures and the missing tasks, and says how many match", async ({
    page,
  }, info) => {
    test.skip(isPhone(info), "a keyboard's shortcut");
    await page.goto(`/convert?organism=${data.organism}`);
    await page.waitForLoadState("networkidle");
    await page.locator(".mast__palette").click();
    const field = page.getByRole("combobox", { name: /^Search/ });
    const first = page.locator(".palette__option").first();
    const found: [string, RegExp][] = [
      ["truth", /^What each family is judged against/],
      ["download", /^Download a list's table/],
      ["picture", /^Home page picture: /],
      ["examples", /^Convert an identifier/],
      ["accuracy pig", /^Accuracy for one organism.*in Sus scrofa/],
    ];
    for (const [query, label] of found) {
      await field.fill(query);
      await expect(first, query).toHaveText(label);
    }
    // The count, said in the dialog once typing pauses.
    const status = page.locator("dialog.palette [role=status]");
    await expect(status).toHaveText(/^\d+ results?$/);
    await field.fill("zzzzqqq");
    await expect(status).toHaveText(/^\d+ results?$|^Nothing matches\.$/);
    // A picture chosen from anywhere is shown on the home.
    await field.fill("picture rings");
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL((url) => url.pathname === "/");
    await expect(page.locator(".hero2__field")).toHaveAttribute("data-picture", "rings");
  });

  test("the scrims are plain, the theme crossfades where motion is allowed, and /favicon.ico is an icon", async ({
    page,
  }, info) => {
    test.skip(!info.project.name.startsWith("desktop-light"), "once");
    await page.goto(`/convert?organism=${data.organism}`);
    await page.waitForLoadState("networkidle");
    await page.locator(".mast__palette").click();
    const filter = await page
      .locator("dialog.palette")
      .evaluate((d) => getComputedStyle(d, "::backdrop").backdropFilter);
    expect(filter).toBe("none");
    await page.keyboard.press("Escape");
    await expect(page.locator("dialog.palette")).toHaveCount(0);
    // A view transition carries the change of theme; under reduced motion none does.
    const transitions = async () => {
      await page.evaluate(() => {
        const doc = document as unknown as { startViewTransition?: (u: () => void) => unknown; seen?: number };
        const own = doc.startViewTransition?.bind(document);
        doc.seen = 0;
        if (own)
          doc.startViewTransition = (update: () => void) => {
            doc.seen = (doc.seen ?? 0) + 1;
            return own(update);
          };
      });
      await page.locator(".theme-button").click();
      return page.evaluate(() => (document as Document & { seen?: number }).seen ?? 0);
    };
    expect(await transitions()).toBe(1);
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    await page.emulateMedia({ reducedMotion: "reduce" });
    expect(await transitions()).toBe(0);
    await expect(page.locator("html")).toHaveAttribute("data-theme", "system");
    const icon = await page.request.get("/favicon.ico", { headers: { accept: "image/*" } });
    expect(icon.status()).toBe(200);
    expect(icon.headers()["content-type"]).toMatch(/^image\//);
  });
});
