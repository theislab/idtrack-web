// The shell's behaviour, rule by rule: never a white page (a part whose code does not arrive, an answer of another
// form), focus and one status sentence after every request and route change, state that survives an organism switch,
// a link away and Back, deep links with bad values answered with a way on, no request the page makes twice, and a page
// turn that pictures the page it leads to. The palette's words, count and examples, the theme's crossfade, plain scrims
// and the favicon, the masthead's wait, one radius for the floating surfaces and their exit. The masthead's row, its card and the footer: masthead.spec.ts.
import { expect, test, type Page } from "@playwright/test";
import {
  appDrawn,
  chooseOrganism,
  convertButton,
  convertUrl,
  countedServer,
  data,
  examplesHere,
  expectAccessible,
  isPhone,
  openServerLoad,
  goTo,
  openKeys,
  openWay,
  organismsOf,
  pressEdit,
  putOnClipboard,
  shot,
  waitForResult,
  withoutFocusOnPress,
  withoutPreload,
} from "./helpers";

/** The page is never white: the masthead and a heading are drawn, and no error escaped to the window. */
async function expectDrawn(page: Page, errors: string[]): Promise<void> {
  await expect(page.locator("header.mast")).toBeVisible();
  expect(await page.locator("#root").evaluate((root) => root.children.length)).toBeGreaterThan(0);
  expect(errors, errors.join("\n")).toEqual([]);
}

function collectErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on("pageerror", (error) => {
    // A part whose code did not arrive is caught by its boundary; React still reports it to the window once. A size that
    // changes again within a frame is told in the next one, which a browser says as an error where nothing threw.
    if (!/dynamically imported module|preload CSS|^ResizeObserver loop/.test(error.message)) errors.push(error.message);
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
    // A page that hears from the server loads its part by itself: here the press alone does it.
    await page.route(/\/api\/v1\/(health|status)$/, (route) => route.abort());
    await page.goto(`/convert?organism=${data.organism}`);
    await appDrawn(page);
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
    await expect(page.getByRole("heading", { level: 1, name: /^A list$/ })).toBeVisible();
  });

  test("offline, a page not yet loaded says so and loads by itself when the connection returns", async ({
    page,
    context,
  }, info) => {
    const errors = collectErrors(page);
    await page.goto(`/convert?organism=${data.organism}`);
    await appDrawn(page);
    await context.setOffline(true);
    await openWay(page, "A list");
    await expect(page.getByRole("heading", { name: /not loaded: the browser is offline/ })).toBeVisible();
    await expectDrawn(page, errors);
    await shot(page, info, "s2-offline-page");
    await context.setOffline(false);
    await expect(page.getByRole("heading", { level: 1, name: /^A list$/ })).toBeVisible();
  });

  test("offline, a conversion says the browser is offline and is asked again when it is back", async ({
    page,
    context,
  }) => {
    await page.goto(`/convert?organism=${data.organism}`);
    await appDrawn(page);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await context.setOffline(true);
    await page.getByRole("textbox", { name: "Identifier", exact: true }).fill(data.symbol.identifier);
    await page.getByRole("textbox", { name: "Identifier", exact: true }).press("Enter");
    await expect(page.getByRole("heading", { name: "This browser is offline" })).toBeVisible();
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
  test("a conversion folds the form, focuses its answer's sentence, which a screen reader then reads", async ({
    page,
  }) => {
    await page.goto(`/convert?organism=${data.organism}`);
    await appDrawn(page);
    const field = page.getByRole("textbox", { name: "Identifier", exact: true });
    await field.fill(data.symbol.identifier);
    await field.press("Enter");
    await waitForResult(page);
    await expect.poll(async () => (await focused(page)).tag).toBe("H1");
    // The form is folded into the line over the answer; Edit unfolds it, its field holding what was sent.
    await pressEdit(page);
    await expect(field).toHaveValue(data.symbol.identifier);
    await expect(field).toBeFocused();
    await expect(page.locator(".result-area")).not.toHaveAttribute("aria-live", /.+/);
    await expect(page).toHaveTitle(new RegExp(`^${data.symbol.identifier}.* · Convert an identifier · IDTrack$`));
  });

  test("a route change moves the focus to the new page's heading", async ({ page }) => {
    await page.goto(`/convert?organism=${data.organism}`);
    await appDrawn(page);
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
    await appDrawn(page);
    await page.getByRole("textbox", { name: "Identifier", exact: true }).fill(data.symbol.identifier);
    const convert = convertButton(page);
    await convert.click();
    await expect(page.locator(".result-area")).toHaveAttribute("aria-busy", "true");
    // While it is on its way the form is folded: unfolded, Convert asks nothing more and folds it again.
    await pressEdit(page);
    await convert.click();
    await expect(convert).toHaveCount(0);
    release();
    await waitForResult(page);
    expect(asked).toBe(1);
  });
});

test.describe("state that survives", () => {
  test("what was typed is kept across an organism switch", async ({ page }) => {
    await page.goto(`/convert?organism=${data.organism}`);
    await appDrawn(page);
    const organisms = await organismsOf(page.request);
    test.skip(organisms.length < 2, "the server holds one organism");
    await page.getByRole("textbox", { name: "Identifier", exact: true }).fill("BRCA2");
    const other = organisms.find((o) => o !== data.organism) ?? "";
    await chooseOrganism(page, other);
    await expect(page).toHaveURL(new RegExp(`organism=${other}`));
    await expect(page.getByRole("textbox", { name: "Identifier", exact: true })).toHaveValue("BRCA2");
    await chooseOrganism(page, data.organism);
    await expect(page.getByRole("textbox", { name: "Identifier", exact: true })).toHaveValue("BRCA2");
  });

  test("a pasted column in the Convert field is offered to the page of lists, which converts it on arrival", async ({
    page,
  }, info) => {
    await page.goto(`/convert?organism=${data.organism}`);
    await appDrawn(page);
    await putOnClipboard(page, data.batch.slice(0, 3).join("\n"));
    const field = page.getByRole("textbox", { name: "Identifier", exact: true });
    await field.focus();
    await page.keyboard.press("ControlOrMeta+V");
    await expect(page.getByText("You pasted 3 lines, and this field takes one.")).toBeVisible();
    await expect(field).toHaveValue("");
    await expectAccessible(page);
    await shot(page, info, "s4-pasted-column");
    await page.getByRole("button", { name: "Convert the 3 as a list" }).click();
    await expect(page.locator('[data-view="all"]')).toContainText("3");
    await expect(page.locator(".list-progress")).toBeHidden();
    // Once: a reload shows the answer kept in the browser, and asks nothing again.
    let asked = 0;
    await page.route("**/convert/batch?format=json", (route) => {
      asked += 1;
      return route.continue();
    });
    await page.reload();
    await expect(page.locator('[data-view="all"]')).toContainText("3");
    expect(asked).toBe(0);
  });
});

test.describe("addresses", () => {
  test("a release out of bounds in a deep link is refused with a way on", async ({ page }, info) => {
    await page.goto(convertUrl({ identifier: data.symbol.identifier, to: 0 }));
    const alert = page.getByRole("alert");
    await expect(page.locator(".field__error")).toContainText("0 is no release of this data. This site has");
    await expectAccessible(page);
    await shot(page, info, "s5-refusal-way-on");
    await alert.getByRole("button", { name: "Convert without the target release" }).click();
    await waitForResult(page);
    await expect(page).not.toHaveURL(/to=0\b/);
  });

  test("a word that the page does not know is said with those it takes, also over an answer", async ({
    page,
  }, info) => {
    await page.goto("/convert?q=TAZ");
    const line = page.getByText("This page does not know q in its address. It takes organism, id,");
    await expect(line).toBeVisible();
    const said = await line.boundingBox();
    const keys = await page.locator(".ways-head").boundingBox();
    expect((said?.y ?? 0) + (said?.height ?? 0), "the line ends over the keys").toBeLessThan(keys?.y ?? 0);
    await expectAccessible(page);
    await shot(page, info, "s6-unknown-word");
    await page.goto(`${convertUrl({ identifier: data.symbol.identifier })}&q=TAZ`);
    await waitForResult(page);
    await expect(page).toHaveURL(/graph=.*&q=TAZ/);
    await expect(line).toBeVisible();
    await page.goto("/docs/api/reference/convert?id=TAZ");
    await expect(
      page.getByText("This page does not know id in its address. It takes organism, identifier,"),
    ).toBeVisible();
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
    // Refused until the page has said so: a browser may ask an address of the page's `Link` header and then ask it
    // again for the page (WebKit), so the first request need not be the page's own.
    let refusing = true;
    await page.route("**/api/v1/organisms/*/convert?*", async (route) => {
      if (refusing) {
        await route.fulfill({
          status: 429,
          contentType: "application/json",
          headers: { "Retry-After": "4", "X-Request-ID": "e2e" },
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
    refusing = false;
    await waitForResult(page);
  });

  test("an answer opened by its address reaches the server once, as does what every page needs first", async ({
    page,
    baseURL,
  }) => {
    // Counted where they arrive: a browser may tell its page of one request and send two.
    const server = await countedServer(baseURL ?? "");
    try {
      await page.goto(server.address + convertUrl(data.symbol));
      await waitForResult(page);
      await page.waitForLoadState("networkidle");
      const arrived = (part: string) => server.arrived.filter((path) => path.includes(part));
      expect(arrived(`/api/v1/organisms/${data.organism}/convert?`)).toHaveLength(1);
      expect(arrived("/assets/vocabulary-")).toHaveLength(1);
      expect(server.arrived.filter((path, i) => server.arrived.indexOf(path) !== i)).toEqual([]);
    } finally {
      await server.close();
    }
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
    // Asked once: the page's code takes over what the page itself asked before the code came.
    const conversions = () => asked.filter((a) => a.includes("/convert?"));
    expect(conversions()).toHaveLength(1);
    await openWay(page, "A list");
    await expect(page.getByRole("heading", { level: 1, name: /^A list$/ })).toBeVisible();
    await page.goBack();
    await waitForResult(page);
    // Written into the page by the server: never asked.
    for (const path of ["/api/v1/organisms", "/api/v1/version", "/api/v1/vocabulary", "/api/v1/limits"]) {
      expect(
        asked.filter((a) => a === path),
        path,
      ).toHaveLength(0);
    }
    expect(conversions()).toHaveLength(1);
  });

  test("a return to the Convert page asks nothing of its figures again", async ({ page }) => {
    await page.goto(`/convert?organism=${data.organism}`);
    await expect(page.locator("footer.foot")).toBeVisible(); // the app, not the page's frame
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await page.waitForLoadState("networkidle");
    const asked: string[] = [];
    page.on("request", (request) => {
      const url = new URL(request.url());
      if (/\/(convert|convert\/batch)$/.test(url.pathname)) asked.push(url.pathname + url.search);
    });
    const tabs = page.getByRole("navigation", { name: "Convert" });
    await tabs.getByRole("link", { name: "A list" }).click();
    await expect(page.getByRole("heading", { level: 1, name: /^A list$/ })).toBeVisible();
    await tabs.getByRole("link", { name: "One identifier" }).click();
    await expect(page.getByRole("heading", { level: 1, name: /^One identifier$/ })).toBeVisible();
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
  await page.goto(`/names?organism=${data.organism}`);
  const link = page.locator(`.ways-head a[href^="/organisms/${data.organism}"]`);
  await expect(link).toBeVisible({ timeout: 60_000 });
  await link.click();
  await expect(page).toHaveURL(new RegExp(`/organisms/${data.organism}`));
  await page.waitForTimeout(1500);
  const turns = await page.evaluate(() => (window as unknown as { turns: { loading: boolean }[] }).turns);
  expect(turns.filter((t) => t.loading)).toEqual([]);
});

test("the first visit of each page whose code comes on demand moves the focus to its heading", async ({
  browser,
}, info) => {
  test.skip(!info.project.name.startsWith("desktop"), "the sections are in the masthead's row from 768 px");
  // Each in a context of its own: the page's code and stylesheet are fetched for the first time (a cold load).
  const targets: [string, string, RegExp][] = [
    ["masthead", "Docs", /^\/docs$/],
    ["masthead", "API", /^\/docs\/api/],
    ["masthead", "About", /^\/about$/],
    ["masthead's Explore", "A gene or name", /^\/names/],
    ["masthead's Explore", "How IDs change", /^\/organisms$/],
    ["Convert", "A list", /^\/batch/],
    ["Convert", "Several lists", /^\/join/],
    ["footer", "Legal notice", /^\/legal$/],
    ["footer", "Privacy", /^\/privacy$/],
    ["footer", "Licences", /^\/licences$/],
    ["footer", "Accessibility", /^\/accessibility$/],
  ];
  for (const [where, name, path] of targets) {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await context.newPage();
    await page.goto(`/convert?organism=${data.organism}`);
    await appDrawn(page);
    const nav =
      where === "masthead"
        ? page.locator("header.mast")
        : where === "masthead's Explore"
          ? await openKeys(page, "Explore")
          : where === "footer"
            ? page.getByRole("navigation", { name: "About this site", exact: true })
            : page.locator(".ways-head");
    await nav.getByRole("link", { name, exact: true }).focus();
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL((url) => path.test(url.pathname));
    await expect(page.locator("main h1"), `${name}: the focus on the new page's heading`).toBeFocused();
    await context.close();
  }
});

test.describe("the masthead's tools", () => {
  test("the palette finds by every word, offers every task, and says how many match", async ({ page }, info) => {
    test.skip(isPhone(info), "a keyboard's shortcut");
    await page.goto(`/convert?organism=${data.organism}`);
    await page.waitForLoadState("networkidle");
    await page.locator(".mast__palette").click();
    const field = page.getByRole("combobox", { name: /^Search/ });
    const first = page.locator(".palette__option").first();
    const found: [string, RegExp][] = [
      ["limits", /^Limits/],
      ["download", /^What can I take away\?/],
      ["one identifier", /^Convert an identifier/],
      ["two lists", /^Join several listsConvert/],
    ];
    // A page and an organism the server holds beside the one in view, by its common name.
    if ((await organismsOf(page.request)).includes("sus_scrofa"))
      found.push(["names pig", /^Look up a gene or a name.*in Sus scrofa/]);
    for (const [query, label] of found) {
      await field.fill(query);
      await expect(first, query).toHaveText(label);
    }
    // The count, said in the dialog once typing pauses.
    const status = page.locator("dialog.palette [role=status]");
    await expect(status).toHaveText(/^\d+ results?$/);
    // Where nothing is found that is said, over the pages of the documentation.
    await field.fill("zzzzqqq and qqqqzzz");
    await expect(status).toHaveText("Nothing found. The pages of the documentation follow.");
    await expect(page.locator(".palette__group")).toHaveText(["Nothing found for “zzzzqqq and qqqqzzz”."]);
    await expect(first).toHaveText("Docs");
  });

  test("an entry that names a place leads to it: the page scrolled there and the focus on it", async ({
    page,
  }, info) => {
    test.skip(isPhone(info), "a keyboard's shortcut");
    await page.goto(`/convert?organism=${data.organism}`);
    await page.waitForLoadState("networkidle");
    for (const [query, hash] of [
      ["how do I cite it?", "#cite"],
      ["what this server takes", "#server"],
    ] as const) {
      await page.locator(".mast__palette").click();
      await page.getByRole("combobox", { name: /^Search/ }).fill(query);
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL((url) => url.hash === hash);
      await expect(page.locator(hash)).toBeFocused();
      await expect(page.locator(hash)).toBeInViewport();
    }
    // Closed without a choice, the focus goes back to the button that opened it.
    await page.locator(".mast__palette").click();
    await page.keyboard.press("Escape");
    await expect(page.locator(".mast__palette")).toBeFocused();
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
      await page.locator(".mast__theme").click();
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
    expect(a).not.toBeNull();
    await expect.poll(async () => (await place())?.x, { timeout: 1000 }).not.toBe(a?.x);
    // The column's left edge, where the mark stands.
    expect(a?.left).toBe((await page.locator(".mast__brand").boundingBox())?.x);
    // Gone with the answer: it fades (160 ms) and is taken away (the frames of a slow host aside, within a second).
    await answer;
    const answered = Date.now();
    await expect(wait).toHaveAttribute("data-wait", "off", { timeout: 5000 });
    expect(Date.now() - answered).toBeLessThan(1000);
    await waitForResult(page);
    await expect(wait).toHaveAttribute("data-wait", "off");
    expect(await page.locator(".mast__wait-pen").count()).toBe(0);
    // A page whose code and answers are held answers within 150 ms: no wait is shown (the sections are in the
    // masthead's row from 768 px).
    if (isPhone(info)) return;
    await page.unroute("**/api/v1/organisms/*/convert?*");
    const turns: [() => Promise<void>, RegExp][] = [
      [() => goTo(page, "Explore", "How IDs change"), /\/organisms\?/],
      [() => page.locator(".mast__nav").getByRole("link", { name: "API" }).click(), /\/docs\/api/],
      [() => goTo(page, "Convert", "A list"), /\/batch/],
    ];
    // Each page has come before the next is asked for: one that comes takes away the keys that are open.
    const turned = async ([turn, to]: (typeof turns)[number]) => {
      await turn();
      await expect(page).toHaveURL(to);
      await expect(page.locator("main h1")).toBeFocused();
      await page.waitForLoadState("networkidle");
    };
    for (const turn of turns) await turned(turn);
    await watchWait(page);
    for (let i = 0; i < 4; i++) for (const turn of turns) await turned(turn);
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

test.describe("the palette's entries", () => {
  test("names each page with its section, offers a typed year's releases and the API's examples by language", async ({
    page,
  }, info) => {
    test.skip(isPhone(info), "a keyboard's shortcut");
    await page.goto(`/convert?organism=${data.organism}`);
    await page.waitForLoadState("networkidle");
    await page.locator(".mast__palette").click();
    const field = page.getByRole("combobox", { name: /^Search/ });
    const pages = page.locator(".palette__option", { has: page.locator(".palette__label") });
    for (const [label, section] of [
      ["Join several lists", "Convert"],
      ["Look up a gene or a name", "Explore"],
      ["How gene IDs change", "Explore"],
    ] as const) {
      const row = pages.filter({ has: page.locator(".palette__label", { hasText: new RegExp(`^${label}$`) }) });
      await expect(row.first().locator(".palette__detail")).toHaveText(section);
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
    await field.fill("r");
    await expect(pages.filter({ hasText: /^The API’s examples in R/ })).toBeVisible();
  });
});

test.describe("the palette's examples", () => {
  test("each example of the graph is an entry by its label, its identifier beside it; an example's identifier typed finds it", async ({
    page,
  }, info) => {
    test.skip(isPhone(info), "a keyboard's shortcut");
    const examples = (await examplesHere(page)).explore;
    test.skip(examples.length === 0, "a graph without examples");
    await page.goto(`/convert?organism=${data.organism}`);
    await page.waitForLoadState("networkidle");
    await page.locator(".mast__palette").click();
    const rows = page.locator(".palette__option");
    const field = page.getByRole("combobox", { name: /^Search/ });
    for (const example of examples) {
      const row = rows.filter({ hasText: example.label }).filter({ hasText: `an example: ${example.identifier}` });
      await field.fill(example.label);
      await expect(row, example.label).toHaveCount(1);
      await field.fill(example.identifier);
      await expect(row, example.identifier).toHaveCount(1);
    }
    await expectAccessible(page);
  });
});

test.describe("floating surfaces", () => {
  test("one radius (8 px) for the palette, a menu's list and the panel of an (i), which leaves by its 160 ms exit", async ({
    page,
  }, info) => {
    test.skip(isPhone(info), "a sheet from the bottom on a phone");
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
    expect(await radius(".palette__sheet")).toBe("8px");
    await page.keyboard.press("Escape");
    await expect(page.locator("dialog.palette")).toHaveCount(0);
    // A menu's list.
    const menu = page.locator('main .menu__trigger:visible:not([aria-haspopup="dialog"])').first();
    await menu.click();
    await expect(page.locator("dialog.menu")).toBeVisible();
    expect(await radius("dialog.menu")).toBe("8px");
    await page.keyboard.press("Escape");
    // The panel of an (i).
    await page.locator("main .info:visible").first().click();
    await expect(page.locator("dialog.info-panel")).toBeVisible();
    expect(await radius("dialog.info-panel")).toBe("8px");
    await page.keyboard.press("Escape");
    // Its close (once its arrival has run), pressed and read in one turn of the page: an exit of 160 ms runs on it
    // before it leaves.
    await page.locator("main .info:visible").first().click();
    const panel = page.locator("dialog.info-panel");
    await expect.poll(() => panel.evaluate((e) => e.getAnimations().length)).toBe(0);
    const exit = await panel.evaluate(
      (dialog) =>
        new Promise<number[]>((resolve) => {
          dialog.querySelector<HTMLButtonElement>(".close")?.click();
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
    await expect(panel).toHaveCount(0);
  });
});

test("a press that gives no focus, as Safari's on a Mac: a menu closes on its second, a card gives its button the focus back", async ({
  page,
}, info) => {
  test.skip(!info.project.name.startsWith("desktop"), "a mouse's press");
  await withoutFocusOnPress(page);
  await page.goto(`/organisms/${data.organism}`);
  await appDrawn(page);
  const picture = page.getByRole("button", { name: "Picture" }).first();
  await picture.click();
  await expect(picture).toHaveAttribute("aria-expanded", "true");
  await picture.click();
  await expect(picture).toHaveAttribute("aria-expanded", "false");
  const load = page.locator("footer.foot").getByRole("button", { name: "Server load" });
  const panel = await openServerLoad(page);
  await page.keyboard.press("Escape");
  await expect(panel).toBeHidden();
  await expect(load).toBeFocused();
});
