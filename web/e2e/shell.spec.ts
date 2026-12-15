// The shell's behaviour, rule by rule: never a white page (a part whose code does not arrive, an answer of another
// form), focus and one status sentence after every request and route change, state that survives an organism switch,
// a link away and Back, deep links with bad values answered with a way on, no request the page makes twice, and a page
// turn that pictures the page it leads to. The masthead's tools: one cluster in one place on every page, the
// organism's name whole, the organisms' sheet inside a phone's edges, the load monitor's subject, shapes, pill and
// readout, the palette's words and count, the theme's crossfade, plain scrims and the favicon. The masthead's wait, the
// organism chosen in the masthead alone, the footer's one row, the palette's threads and the load drawer's traces; one
// radius for the floating surfaces and the drawers' exit.
import { expect, test, type Page } from "@playwright/test";
import { convertUrl, data, expectAccessible, isPhone, pressEdit, shot, waitForResult, withoutPreload } from "./helpers";
import type { ConversionResult } from "../src/api/types";
import { lineageOf } from "../src/lib/path/lineage";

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
    await expect(page.getByRole("heading", { level: 1, name: /Names, release by release/ })).toBeVisible();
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
    await pressEdit(page);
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
    await pressEdit(page);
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
    await page.getByLabel("To release", { exact: true }).fill("");
    await page.getByRole("button", { name: /^Convert \d/ }).click();
    await expect(page.getByRole("button", { name: /^The list: change it, or download and cite/ })).toBeVisible();
    await expect.poll(async () => (await focused(page)).tag).toMatch(/^H[23]$/);
    await expect(page.getByRole("status").filter({ hasText: "The batch of" }).first()).toContainText(
      `The batch of ${data.batch.length} identifiers is answered`,
    );
    await page.getByRole("navigation", { name: "Convert" }).getByRole("link", { name: "Names" }).click();
    await expect(page.getByRole("heading", { level: 1, name: /Names, release by release/ })).toBeVisible();
    await page.goBack();
    await expect(page.getByLabel("Identifiers", { exact: true })).toHaveValue(data.batch.join("\n"));
    await expect(page.getByRole("button", { name: /^The list: change it, or download and cite/ })).toBeVisible();
    // The answer is kept for the session a second after it came, when the browser is idle (lib/batchRun.ts, `keep`):
    // the reload follows once it is kept.
    await expect
      .poll(() =>
        page.evaluate(() => Object.keys(sessionStorage).some((k) => k.startsWith("idtrack:draft:batch.result."))),
      )
      .toBe(true);
    await page.reload();
    await expect(page.getByLabel("Identifiers", { exact: true })).toHaveValue(data.batch.join("\n"));
    await expect(page.getByRole("button", { name: /^The list: change it, or download and cite/ })).toBeVisible();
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
    await expect(page.getByRole("heading", { level: 1, name: /Names, release by release/ })).toBeVisible();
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

test("a page turn pictures the page it leads to, never the stand-in of a page whose code is on its way", async ({
  page,
}, info) => {
  test.skip(!info.project.name.startsWith("desktop"), "the same on every window");
  // What the document holds when each transition's update has run: the page the transition pictures as the new one.
  await page.addInitScript(() => {
    const seen: { loading: boolean }[] = [];
    (window as unknown as { turns: typeof seen }).turns = seen;
    const start = document.startViewTransition.bind(document);
    document.startViewTransition = ((update: () => void) =>
      start(() => {
        update();
        seen.push({ loading: document.body.innerText.includes("Loading the page") });
      })) as typeof document.startViewTransition;
  });
  await page.goto(`/organisms?tab=graphs&organism=${data.organism}`);
  // The graph's name is the link to its page (a band takes no press).
  const band = page.locator(`.gfield__names li[data-organism="${data.organism}"] a.gfield__name`);
  await expect(band).toBeVisible({ timeout: 60_000 });
  await band.click();
  await expect(page).toHaveURL(new RegExp(`/organisms/${data.organism}`));
  await page.waitForTimeout(1500);
  const turns = await page.evaluate(() => (window as unknown as { turns: { loading: boolean }[] }).turns);
  expect(turns.filter((t) => t.loading)).toEqual([]);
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
  test("the masthead holds the four sections and no link to the documentation; the organism menu stands beside search, its sibling", async ({
    page,
  }, info) => {
    test.skip(!info.project.name.endsWith("light"), "the look is the same in both themes");
    await page.goto(`/convert?organism=${data.organism}`);
    const mast = page.locator("header.mast");
    await expect(mast.getByRole("link", { name: /Docs|documentation/i })).toHaveCount(0);
    await expect(page.locator("footer.foot").getByRole("link", { name: /^Docs/ })).toHaveCount(1);
    if (isPhone(info)) {
      await page.getByRole("button", { name: "Sections" }).click();
      const drawer = page.getByRole("dialog", { name: "IDTrack" });
      await expect(drawer.getByRole("link")).toHaveText(["Convert", "Explore", "Method", "API"]);
      await page.keyboard.press("Escape");
    } else await expect(mast.locator(".mast__nav .mast__link")).toHaveText(["Convert", "Explore", "Method", "API"]);
    // The chip directly left of search, in its pill: the same height, hairline, radius, ground and ink at rest.
    const look = await page.evaluate(() => {
      const chip = document.querySelector(".org-chip__button");
      const search = document.querySelector(".mast__palette");
      if (!chip || !search) return null;
      const of = (e: Element) => {
        const s = getComputedStyle(e);
        return [s.height, s.borderTopWidth, s.borderTopColor, s.borderTopLeftRadius, s.backgroundColor, s.color].join(
          " ",
        );
      };
      const tools = [...document.querySelectorAll(".mast__tools > *")].filter((e) => e.getBoundingClientRect().width);
      const at = tools.findIndex((t) => t.contains(chip));
      return {
        chip: of(chip),
        search: of(search),
        next: tools[at + 1]?.contains(search) ?? false,
        carets: (chip.textContent.match(/▾/g) ?? []).length,
      };
    });
    expect(look?.next).toBe(true);
    expect(look?.carets).toBe(1);
    if (!isPhone(info)) expect(look?.chip).toBe(look?.search);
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
      for (const path of [
        "/",
        "/convert",
        "/batch",
        "/names",
        "/organisms",
        `/organisms/${data.organism}`,
        "/method",
        "/developers",
      ]) {
        await page.goto(`${path}?organism=${data.organism}`);
        await page.locator(".load-monitor__trigger:not(.load-monitor__trigger--waiting)").waitFor();
        // The chip, the monitor, search and the theme keep their places on every page.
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
    // The readings name their subject at rest on a wide screen; narrower, pointing opens nothing (the panel holds them).
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`/convert?organism=${data.organism}`);
    // The subject, then the readings (a state's word stands between them while the server is not ok, as under the
    // tests' own load).
    await expect(page.locator(".load-monitor__subject")).toBeVisible();
    await expect(page.locator(".load-monitor__subject")).toHaveText("Server");
    await expect(page.locator(".load-monitor__readings")).toBeVisible();
    await expect(page.locator(".load-monitor__readings")).toContainText(/^CPU/);
    await page.setViewportSize({ width: 1100, height: 900 });
    const box = await page.locator(".load-monitor").boundingBox();
    await page.locator(".load-monitor__trigger").hover();
    await page.waitForTimeout(400);
    expect(await page.locator(".load-monitor").boundingBox()).toEqual(box);
    await expect(page.getByRole("dialog", { name: "Server load" })).toHaveCount(0);
    await expect(page.locator(".load-monitor__trigger")).toHaveAttribute("aria-haspopup", "dialog");
  });

  test("on a phone the load drawer keeps to its words: each chart's caption is read, not shown", async ({
    page,
  }, info) => {
    test.skip(!isPhone(info), "a phone's drawer");
    await page.goto(`/convert?organism=${data.organism}`);
    await page.locator(".load-monitor__trigger").click();
    const panel = page.getByRole("dialog", { name: "Server load" });
    await expect(panel.locator(".load-caption").first()).toHaveText(
      /, the last (minute|\d+ minutes|\d+ hours)(; dashed, [^.]+)?\.$/,
    );
    const shown = await panel
      .locator(".load-caption")
      .evaluateAll((captions) =>
        captions.map((c) => c.getBoundingClientRect().width * c.getBoundingClientRect().height),
      );
    expect(shown.every((area) => area <= 1)).toBe(true);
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
    // The key: every state's dot a shape of its own, never told apart by colour alone (flat in the drawer, which opens
    // nothing further).
    await expect(panel.getByRole("heading", { name: "How the state is judged" })).toBeAttached();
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

  test("the palette finds by every word, offers the missing tasks, and says how many match", async ({ page }, info) => {
    test.skip(isPhone(info), "a keyboard's shortcut");
    await page.goto(`/convert?organism=${data.organism}`);
    await page.waitForLoadState("networkidle");
    await page.locator(".mast__palette").click();
    const field = page.getByRole("combobox", { name: /^Search/ });
    const first = page.locator(".palette__option").first();
    const found: [string, RegExp][] = [
      ["truth", /^What each family is judged against/],
      ["download", /^Download a list's table/],
      ["one identifier", /^ConvertConvert an identifier/],
      ["accuracy pig", /^Accuracy: each benchmark family whole.*in Sus scrofa/],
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

test.describe("the masthead's wait", () => {
  /** Count every time the wait shows (a watch on its state), from now on. */
  const watchWait = (page: Page) =>
    page.evaluate(() => {
      const w = window as Window & { waitShown?: number };
      w.waitShown = 0;
      new MutationObserver(() => {
        if (document.querySelector('.mast__wait[data-wait="on"]')) w.waitShown = (w.waitShown ?? 0) + 1;
      }).observe(document.body, { subtree: true, attributes: true, attributeFilter: ["data-wait"] });
    });
  const waitShown = (page: Page) => page.evaluate(() => (window as Window & { waitShown?: number }).waitShown ?? 0);

  test("the pen travels the hairline while a conversion is on its way and is gone with its answer", async ({
    page,
  }, info) => {
    test.skip(!info.project.name.endsWith("light"), "the motion is the same in both themes");
    await page.goto(`/convert?organism=${data.organism}`);
    await page.waitForLoadState("networkidle");
    await page.route("**/api/v1/organisms/*/convert?*", async (route) => {
      await new Promise((r) => setTimeout(r, 1500));
      await route.continue();
    });
    const answer = page.waitForResponse((r) => r.url().includes("/convert?"));
    const field = page.getByRole("textbox", { name: /Identifier/ }).first();
    await field.fill(data.symbol.identifier);
    await field.press("Enter");
    const wait = page.locator(".mast__wait");
    await expect(wait).toHaveAttribute("data-wait", "on", { timeout: 1000 });
    // The pen moves along the column, inside it.
    const place = () =>
      page.evaluate(() => {
        const pen = document.querySelector(".mast__wait-pen")?.getBoundingClientRect();
        const track = document.querySelector(".mast__wait-track")?.getBoundingClientRect();
        return pen && track ? { x: pen.x, left: track.left, right: track.right } : null;
      });
    const a = await place();
    await page.waitForTimeout(200);
    const b = await place();
    expect(a).not.toBeNull();
    expect(b?.x).not.toBe(a?.x);
    // The column's left edge, where the mark stands.
    expect(b?.left).toBe((await page.locator(".mast__brand").boundingBox())?.x);
    // Gone with the answer: it fades (160 ms) and is taken away (the frames of a slow host aside, within a second).
    await answer;
    const answered = Date.now();
    await expect(wait).toHaveAttribute("data-wait", "off", { timeout: 5000 });
    expect(Date.now() - answered).toBeLessThan(1000);
    await waitForResult(page);
    await expect(wait).toHaveAttribute("data-wait", "off");
    expect(await page.locator(".mast__wait-pen").count()).toBe(0);
    // A page whose code and answers are held answers within 150 ms: no wait is shown (the sections are in the
    // masthead's row from 1024 px).
    if (isPhone(info)) return;
    await page.unroute("**/api/v1/organisms/*/convert?*");
    for (const s of ["Explore", "Method", "API", "Convert"]) {
      await page.locator(".mast__nav .mast__link", { hasText: s }).click();
      await page.waitForLoadState("networkidle");
    }
    await watchWait(page);
    for (let i = 0; i < 12; i++) {
      await page
        .locator(".mast__nav .mast__link", { hasText: ["Explore", "Method", "API", "Convert"][i % 4] ?? "Convert" })
        .click();
      await page.waitForLoadState("networkidle");
    }
    expect(await waitShown(page)).toBe(0);
  });

  test("the pen's travel never widens the page, from 320 to 768 px", async ({ browser }, info) => {
    test.skip(info.project.name !== "desktop-light", "one run over the widths");
    for (const width of [320, 390, 412, 640, 768]) {
      const context = await browser.newContext({ viewport: { width, height: 800 } });
      const page = await context.newPage();
      await page.goto(`/convert?organism=${data.organism}`);
      await page.waitForLoadState("networkidle");
      await page.route("**/api/v1/organisms/*/convert?*", async (route) => {
        await new Promise((r) => setTimeout(r, 1800));
        await route.continue();
      });
      const field = page.getByRole("textbox", { name: /Identifier/ }).first();
      await field.fill(data.symbol.identifier);
      await field.press("Enter");
      await expect(page.locator(".mast__wait")).toHaveAttribute("data-wait", "on", { timeout: 1000 });
      // Sampled over more than one pass of the pen (a pass is the column's width at 900 px a second).
      let most = 0;
      for (let i = 0; i < 12; i++) {
        most = Math.max(
          most,
          await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth),
        );
        await page.waitForTimeout(80);
      }
      expect(most, `sideways scroll at ${String(width)} px while the pen travels`).toBe(0);
      await context.close();
    }
  });

  test("under reduced motion the wait is a still rule of ink over the column", async ({ browser }) => {
    const context = await browser.newContext({ reducedMotion: "reduce", viewport: { width: 1440, height: 900 } });
    const page = await context.newPage();
    await page.goto(`/convert?organism=${data.organism}`);
    await page.waitForLoadState("networkidle");
    await page.route("**/api/v1/organisms/*/convert?*", async (route) => {
      await new Promise((r) => setTimeout(r, 1200));
      await route.continue();
    });
    const field = page.getByRole("textbox", { name: /Identifier/ }).first();
    await field.fill(data.symbol.identifier);
    await field.press("Enter");
    await expect(page.locator(".mast__wait")).toHaveAttribute("data-wait", "on", { timeout: 1000 });
    const look = await page.evaluate(() => {
      const wait = document.querySelector(".mast__wait");
      const track = document.querySelector(".mast__wait-track");
      const pen = document.querySelector(".mast__wait-pen");
      const ink = getComputedStyle(document.body).color;
      return {
        opacity: wait ? getComputedStyle(wait).opacity : null,
        rule: track ? getComputedStyle(track).backgroundColor : null,
        ink,
        pen: pen ? getComputedStyle(pen).display : "none",
        moving: document.getAnimations().filter((x) => (x as CSSAnimation).animationName === "mast-wait-pass").length,
      };
    });
    expect(look).toEqual({ opacity: "1", rule: look.ink, ink: look.ink, pen: "none", moving: 0 });
    await context.close();
  });
});

test.describe("the organism in view, in the masthead alone", () => {
  test("its chip stands on every page that works in one graph, at one place, and on no document nor the 404", async ({
    page,
  }, info) => {
    test.skip(!info.project.name.startsWith("desktop-light"), "once");
    const at: Record<string, number> = {};
    for (const path of [
      "/",
      "/convert",
      "/batch",
      "/names",
      "/organisms",
      `/organisms/${data.organism}`,
      "/method",
      "/developers",
    ]) {
      await page.goto(`${path}?organism=${data.organism}`);
      const chip = page.locator(".org-chip__button");
      await expect(chip, path).toBeVisible();
      await expect(chip).toHaveAccessibleName(/the organism in view/);
      // A menu: a box in the masthead's hairline, ending in ▾, the one caret.
      const look = await chip.evaluate((e) => ({
        border: getComputedStyle(e).borderTopWidth,
        carets: (e.textContent.match(/▾/g) ?? []).length,
        svg: e.querySelectorAll("svg").length,
      }));
      expect(look, path).toEqual({ border: "1px", carets: 1, svg: 0 });
      if (path !== "/") at[path] = Math.round((await chip.boundingBox())?.x ?? -1);
    }
    for (const path of ["/legal", "/privacy", "/licences", "/accessibility", "/no/such/page"]) {
      await page.goto(path);
      await expect(page.locator("main h1").first()).toBeVisible();
      await expect(page.locator(".org-chip__button"), path).toHaveCount(0);
    }
    // The pages compared at one reading of the server (the monitor's width depends on its state's word).
    expect(new Set(Object.values(at)).size, JSON.stringify(at)).toBeLessThanOrEqual(2);
  });

  test("chosen on a graph's page it opens the other graph's page; chosen on Method it sets the accuracy's organism", async ({
    page,
  }, info) => {
    test.skip(!info.project.name.startsWith("desktop-light"), "once");
    const organisms = (
      (await (await page.request.get("/api/v1/organisms")).json()) as { organisms: { organism: string }[] }
    ).organisms.map((o) => o.organism);
    test.skip(organisms.length < 2, "a server of one graph");
    const other = organisms.find((o) => o !== data.organism) ?? data.organism;
    const pick = async (organism: string) => {
      await page.locator(".org-chip__button").click();
      await page
        .locator(".org-chip__option", {
          has: page.locator(".org-chip__binomial", { hasText: organismLabel(organism) }),
        })
        .click();
    };
    await page.goto(`/organisms/${data.organism}?tab=history`);
    await pick(other);
    await expect(page).toHaveURL(
      (url) => url.pathname === `/organisms/${other}` && url.searchParams.get("tab") === "history",
    );
    await expect(page.locator(".org-chip__button")).toHaveAccessibleName(new RegExp(organismLabel(other)));
    // Method: the page's view is kept, and the accuracy is read in the organism chosen.
    await page.goto(`/method?organism=${data.organism}&accuracy=organism`);
    await pick(other);
    await expect(page).toHaveURL(
      (url) => url.searchParams.get("organism") === other && url.searchParams.get("accuracy") === "organism",
    );
    // The accuracy names the organism chosen (in its words or in a name given to a screen reader).
    const common = ((await page.locator(".org-chip__button").getAttribute("aria-label")) ?? "").split(":")[0] ?? "";
    const named = await page
      .locator("#accuracy")
      .evaluate((a) =>
        [a.textContent, ...[...a.querySelectorAll("[aria-label]")].map((e) => e.getAttribute("aria-label"))].join(" "),
      );
    expect(common.length).toBeGreaterThan(2);
    expect(named.toLowerCase()).toContain(common.toLowerCase());
    expect(named).toContain(organismLabel(other));
  });
});

/** An organism's binomial as the page writes it (`mus_musculus` -> `Mus musculus`). */
function organismLabel(organism: string): string {
  const name = organism.replace(/_/g, " ");
  return name.charAt(0).toUpperCase() + name.slice(1);
}

test.describe("the footer", () => {
  test("is one quiet row of single words; the version's fold holds the rest, every link kept", async ({
    page,
  }, info) => {
    await page.goto(`/legal`);
    const footer = page.locator("footer.foot");
    await expect(footer.locator(".foot__brand")).toContainText(/IDTrack\s*\d+\.\d+/);
    // At rest: the mark, IDTrack and its version, and the links as single words; no sentence.
    const words = await footer.locator("a, button").evaluateAll((links) =>
      links
        .filter((a) => a.getBoundingClientRect().width > 0)
        .map((a) =>
          [...a.childNodes]
            .filter((n) => !(n instanceof Element && n.classList.contains("visually-hidden")))
            .map((n) => n.textContent)
            .join("")
            .trim(),
        ),
    );
    // A link that leaves the site ends in ↗.
    expect(words.slice(1)).toEqual([
      "Docs\u00a0↗",
      "PyPI\u00a0↗",
      "GitHub\u00a0↗",
      "API",
      "Legal",
      "Privacy",
      "Licences",
      "Accessibility",
    ]);
    await expect(footer).not.toContainText(/Developed|Sources|BSD|Ensembl|credits|llms/);
    const hrefs = Object.fromEntries(
      await footer.locator("a").evaluateAll((links) =>
        links.map((a) => [
          [...a.childNodes]
            .filter((n) => !(n instanceof Element && n.classList.contains("visually-hidden")))
            .map((n) => n.textContent)
            .join("")
            .trim()
            .replace(/\s*↗$/, ""),
          a.getAttribute("href") ?? "",
        ]),
      ),
    );
    expect(hrefs["Docs"]).toMatch(/^https:\/\/idtrack\.readthedocs\.io/);
    expect(hrefs["PyPI"]).toBe("https://pypi.org/project/idtrack/");
    expect(hrefs["GitHub"]).toBe("https://github.com/theislab/idtrack");
    expect(hrefs["API"]).toMatch(/^\/developers/);
    // One row of at most 48 px on a screen; two short lines on a phone, never wider than the window.
    const shape = await footer.evaluate((f) => {
      const tops = [...f.querySelectorAll(".foot__brand, .foot a, .foot button")]
        .map((e) => e.getBoundingClientRect())
        .filter((r) => r.width > 0)
        .map((r) => Math.round(r.top + r.height / 2));
      const lines = tops.filter((t, i) => tops.findIndex((u) => Math.abs(u - t) <= 4) === i).length;
      return {
        height: f.getBoundingClientRect().height,
        lines,
        sideways: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      };
    });
    expect(shape.sideways).toBe(0);
    if (isPhone(info)) expect(shape.lines).toBeLessThanOrEqual(2);
    else {
      expect(shape.lines).toBe(1);
      expect(shape.height).toBeLessThanOrEqual(48);
    }
    // The version is a fold: pointing opens nothing; a press opens, in place under the row, the build, the data, the
    // licence, who develops IDTrack with its credits, llms.txt, and the two repositories for reference, flat.
    const version = footer.getByRole("button", { name: /^IDTrack \d/ });
    await expect(version).toHaveAttribute("aria-expanded", "false");
    const card = footer.locator(".foot__open");
    if (!isPhone(info)) {
      await version.hover();
      await page.waitForTimeout(500);
      await expect(card).toBeHidden();
    }
    await version.click();
    await expect(version).toHaveAttribute("aria-expanded", "true");
    await expect(card).toBeVisible();
    await expect(card.locator("button, details, [aria-expanded]")).toHaveCount(0);
    await expect(card).toContainText(/IDTrack\s*\d+\.\d+\S*, commit [0-9a-f]{7}/);
    await expect(card).toContainText(/Graphs\s*Ensembl \d+/);
    await expect(card).toContainText(/API\s*\d+\.\d+/);
    await expect(card).toContainText("BSD 3-Clause");
    await expect(card).toContainText("the Theis Lab, Institute of Computational Biology, Helmholtz Munich");
    const inCard = Object.fromEntries(
      await card.locator("a").evaluateAll((links) =>
        links.map((a) => [
          [...a.childNodes]
            .filter((n) => !(n instanceof Element && n.classList.contains("visually-hidden")))
            .map((n) => n.textContent)
            .join("")
            .trim()
            .replace(/\s*↗$/, ""),
          a.getAttribute("href") ?? "",
        ]),
      ),
    );
    expect(Object.keys(inCard)).toEqual(["credits", "this site", "the benchmarks", "llms.txt"]);
    expect(inCard["this site"]).toBe("https://github.com/theislab/idtrack-web");
    expect(inCard["the benchmarks"]).toBe("https://github.com/theislab/idtrack-reproducibility");
    expect(inCard["llms.txt"]).toBe("/llms.txt");
    expect(inCard["credits"]).toMatch(/authors\.html#institutional-support$/);
    await expectAccessible(page);
    await version.click();
    await expect(card).toBeHidden();
  });
});

test.describe("the organism's chip", () => {
  test("names every organism whole on a phone, and stands on no address that names no graph", async ({
    page,
  }, info) => {
    test.skip(info.project.name !== "phone-light", "the widths are set here");
    const organisms = (
      (await (await page.request.get("/api/v1/organisms")).json()) as { organisms: { organism: string }[] }
    ).organisms.map((o) => o.organism);
    for (const organism of organisms)
      for (const width of [320, 360, 390, 412]) {
        await page.setViewportSize({ width, height: 700 });
        await page.goto(`/convert?organism=${organism}`);
        const name = page.locator(".org-chip__name");
        await expect(name).toBeVisible();
        const fit = await name.evaluate((e) => ({
          cut: e.scrollWidth - e.clientWidth,
          right: e.closest(".mast__tools")?.getBoundingClientRect().right ?? 0,
          text: e.textContent,
        }));
        expect(fit.cut, `${organism} at ${String(width)} px: "${fit.text}" whole`).toBeLessThanOrEqual(0);
        expect(fit.right).toBeLessThanOrEqual(width - 15.5);
        expect(fit.text).not.toContain("…");
      }
    await page.goto("/organisms/nothing");
    await expect(page.getByRole("heading", { level: 1 })).toContainText("nothing");
    await expect(page.locator(".org-chip")).toHaveCount(0);
    await page.goto(`/organisms/${data.organism}`);
    await expect(page.locator(".org-chip__button")).toBeVisible();
  });
});

test.describe("the palette's entries", () => {
  test("names the pages as the masthead does, offers a typed year's releases and each endpoint's examples by language", async ({
    page,
  }, info) => {
    test.skip(isPhone(info), "a keyboard's shortcut");
    await page.goto(`/convert?organism=${data.organism}`);
    await page.waitForLoadState("networkidle");
    await page.locator(".mast__palette").click();
    const field = page.getByRole("combobox", { name: /^Search/ });
    const pages = page.locator(".palette__option", { has: page.locator(".palette__label") });
    for (const [label, title] of [
      ["Names", "Names, release by release"],
      ["Explore", "Stories from Ensembl's history"],
      ["Method", "How IDTrack answers, and how often it is right"],
      ["API", "IDTrack over HTTP"],
    ] as const) {
      const row = pages.filter({ has: page.locator(".palette__label", { hasText: new RegExp(`^${label}$`) }) });
      await expect(row.first().locator(".palette__detail")).toHaveText(title);
    }
    // A typed year that is no release: that year's releases, each opening Convert with it in its field.
    const dates = (await (await page.request.get("/api/v1/releases")).json()) as {
      releases: { release: number; year: number }[];
    };
    const graph = (
      (await (await page.request.get("/api/v1/organisms")).json()) as {
        organisms: { organism: string; releases: number[] }[];
      }
    ).organisms.find((o) => o.organism === data.organism);
    const year = dates.releases.find((d) => graph?.releases.includes(d.release))?.year;
    if (year !== undefined) {
      const releases = dates.releases.filter((d) => d.year === year && graph?.releases.includes(d.release));
      await field.fill(String(year));
      await expect(page.locator(".palette__group").first()).toHaveText(
        `Releases of ${String(year)}: ${releases.map((d) => d.release).join(", ")}`,
      );
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(
        new RegExp(`/convert\\?organism=${data.organism}&from=${String(releases[0]?.release)}$`),
      );
      await page.locator(".mast__palette").click();
    }
    await field.fill("R example convert");
    await expect(
      page
        .locator(".palette__option", { hasText: /^Examples in R: (GET|POST) \/organisms\/\{?organism\}?\/convert/ })
        .first(),
    ).toBeVisible();
  });
});

test.describe("the palette's threads", () => {
  test("each case of the graph carries its thread at the right of its row; a case's id typed shows it", async ({
    page,
  }, info) => {
    test.skip(isPhone(info), "a keyboard's shortcut");
    const showcase = (await (await page.request.get(`/api/v1/organisms/${data.organism}/showcase`)).json()) as {
      cases: { query: { identifier: string }; result: { path: { nodes: { id: string }[] } | null } }[];
    };
    test.skip(showcase.cases.length === 0, "a graph whose showcase holds no case");
    await page.goto(`/convert?organism=${data.organism}`);
    await page.waitForLoadState("networkidle");
    await page.locator(".mast__palette").click();
    const rows = page.locator(".palette__option", { has: page.locator(".palette__thread") });
    await expect(rows).toHaveCount(showcase.cases.length);
    await expect(rows.locator("svg.sketch").first()).toBeVisible();
    // Each thread is its own case's: its lanes are stable ids of its answer's path, 96 (or, for a longer walk, 160) by
    // 20 px; a case without a path (a retired gene) draws its gene's life, 96 by 20 px: the ring read (where it is read
    // at a release) and the empty square asked.
    for (const [i, c] of showcase.cases.entries()) {
      const row = rows.nth(i);
      await expect(row.locator(".palette__detail")).toHaveText(c.query.identifier);
      const sketch = row.locator("svg.sketch");
      // No case leaves its place empty: a walk too long for 96 px has 160.
      await expect(sketch).toHaveCount(1);
      const result = c.result as unknown as ConversionResult;
      const lineage = lineageOf(result);
      const [width, height] = await sketch.evaluate((s) => [
        Number(s.getAttribute("width")),
        Number(s.getAttribute("height")),
      ]);
      expect(lineage ? [96, 160] : [96]).toContain(width);
      // New versions a miniature leaves out are counted on a line under it ("+3 new versions"), which adds its height.
      const more = sketch.locator("text", { hasText: /^\+\d+ new versions?$/ });
      const counted = (await more.count()) ? Number(/\d+/.exec((await more.first().textContent()) ?? "")?.[0] ?? 0) : 0;
      if (counted) expect(height).toBeGreaterThan(20);
      else expect(height).toBe(20);
      await expect(sketch.locator(".pd-knot")).toHaveCount(
        lineage ? lineage.knots.length - counted : result.read_at === null ? 1 : 2,
      );
    }
    // A case's identifier typed: its row and its thread.
    const first = showcase.cases[0];
    if (first) {
      await page.getByRole("combobox", { name: /^Search/ }).fill(first.query.identifier);
      await expect(
        page.locator(".palette__option", { hasText: first.query.identifier }).locator(".palette__thread svg.sketch"),
      ).toHaveCount(1);
    }
    await expectAccessible(page);
  });
});

test.describe("the load drawer's charts", () => {
  test("are traces: a hairline and no fill, the latest reading a dot, the state's ink only when not ok", async ({
    page,
  }) => {
    await page.goto(`/convert?organism=${data.organism}`);
    await page.locator(".load-monitor__trigger:not(.load-monitor__trigger--waiting)").waitFor();
    await page.locator(".load-monitor__trigger").click();
    const panel = page.getByRole("dialog", { name: "Server load" });
    await expect(panel.locator(".load-chart__line").first()).toBeVisible();
    const look = await panel.evaluate((p) => {
      const line = p.querySelector(".load-chart__line");
      const latest = p.querySelector(".load-chart__latest");
      const state = p.querySelector(".load-panel__state");
      const s = state ? getComputedStyle(state) : null;
      return {
        width: line ? getComputedStyle(line).strokeWidth : null,
        fill: line ? getComputedStyle(line).fill : null,
        areas: p.querySelectorAll(".load-chart__area").length,
        latest: latest ? latest.getAttribute("r") : null,
        stateBox: s ? [s.borderTopWidth, s.backgroundColor] : null,
        transitions: [...p.querySelectorAll(".load-chart *")].filter(
          (e) => getComputedStyle(e).transitionDuration !== "0s",
        ).length,
      };
    });
    expect(look).toEqual({
      width: "1px",
      fill: "none",
      areas: 0,
      latest: "1.5",
      stateBox: ["0px", "rgba(0, 0, 0, 0)"],
      transitions: 0,
    });
    await expectAccessible(page);
  });
});

test.describe("floating surfaces", () => {
  test("one radius (12 px) for the palette, a menu's list and a hint's note; the load drawer 640 px wide, square on its docked edge, and leaving by its 160 ms exit", async ({
    page,
  }, info) => {
    test.skip(isPhone(info), "the drawer's docked edge and width: a wide screen");
    await page.goto(convertUrl(data.long));
    await waitForResult(page);
    const radius = (selector: string) =>
      page
        .locator(selector)
        .first()
        .evaluate((e) => getComputedStyle(e).borderTopLeftRadius);
    // The palette.
    await page.locator(".mast__palette").click();
    await expect(page.locator(".palette__sheet")).toBeVisible();
    expect(await radius(".palette__sheet")).toBe("12px");
    await page.keyboard.press("Escape");
    await expect(page.locator("dialog.palette")).toHaveCount(0);
    // A menu's list.
    const menu = page.locator('main .menu__trigger:visible:not([aria-haspopup="dialog"])').first();
    await menu.click();
    await expect(page.locator(".menu__card").first()).toBeVisible();
    expect(await radius(".menu__card")).toBe("12px");
    await page.keyboard.press("Escape");
    // A hint's note.
    const hint = page.locator("main .hint__term:visible").first();
    if (await hint.count()) {
      await hint.focus();
      await expect(page.locator(".hint-note")).toBeVisible();
      expect(await radius(".hint-note")).toBe("12px");
      await page.keyboard.press("Escape");
    }
    // The load drawer: docked at the right, 640 px wide, square where it meets the window's edge.
    await page.locator(".load-monitor__trigger").click();
    const sheet = page.locator("dialog.drawer[open] .drawer__sheet");
    await expect(sheet).toBeVisible();
    const box = await sheet.boundingBox();
    expect(Math.round(box?.width ?? 0)).toBe(640);
    expect(await sheet.evaluate((e) => getComputedStyle(e).borderTopRightRadius)).toBe("0px");
    // Its close (once its arrival has run): an exit of 160 ms runs on the dialog before it leaves.
    await expect
      .poll(() =>
        page
          .locator("dialog.drawer[open]")
          .first()
          .evaluate((e) => e.getAnimations().length),
      )
      .toBe(0);
    // Pressed and read in one turn of the page, so that the exit is caught while it runs.
    const exit = await page
      .locator("dialog.drawer[open]")
      .first()
      .evaluate(
        (dialog) =>
          new Promise<number[]>((resolve) => {
            dialog.querySelector<HTMLButtonElement>('button[aria-label="Close the server load"]')?.click();
            requestAnimationFrame(() => {
              resolve(
                dialog.getAnimations().map((a) => {
                  const duration = a.effect?.getTiming().duration;
                  return typeof duration === "number" ? duration : 0;
                }),
              );
            });
          }),
      );
    expect(exit).toContain(160);
    await expect(page.locator("dialog.drawer[open]")).toHaveCount(0);
  });
});
