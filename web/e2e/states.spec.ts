// Every designed state: loading, the api's refusals (each with what to change), the api unreachable, unknown places.
import { expect, test, type Page } from "@playwright/test";
import {
  appDrawn,
  choiceOf,
  convertButton,
  convertUrl,
  data,
  expectAccessible,
  isPhone,
  shot,
  waitForResult,
  withoutPreload,
} from "./helpers";

test("loading holds the answer's rooms under what was asked", async ({ page }, info) => {
  let release: () => void = () => undefined;
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route("**/api/v1/organisms/*/convert?*", async (route) => {
    await held;
    await route.continue();
  });
  await page.goto(convertUrl(data.symbol));
  await expect(page.getByRole("heading", { level: 1 })).toContainText(data.symbol.identifier);
  await expect(page.locator(".answer--waiting .rule__head")).toBeVisible();
  await expect(page.locator(".answer--waiting .rule__head")).toContainText(/asked at \d+/);
  await expect(page.locator(".result-area")).toHaveAttribute("aria-busy", "true");
  await shot(page, info, "11-loading");
  release();
  await waitForResult(page);
});

test("every plate waits with its rule in place: it stands still when the marks come", async ({ page }) => {
  await page.addInitScript(() => {
    const shifts: number[] = [];
    (window as unknown as { __shifts: number[] }).__shifts = shifts;
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries() as (PerformanceEntry & { value: number; hadRecentInput: boolean })[])
        if (!entry.hadRecentInput) shifts.push(entry.value);
    }).observe({ type: "layout-shift", buffered: true });
  });
  // Where the first rule in view stands, and the height of an answer's head, whose sentence may take a line more.
  const standing = () =>
    page.evaluate(() => {
      const box = [...document.querySelectorAll(".rule__svg")]
        .map((rule) => rule.getBoundingClientRect())
        .find(({ width }) => width > 0);
      const head = document.querySelector(".answer__head");
      return { x: box?.x, y: (box?.y ?? 0) + window.scrollY, head: head?.getBoundingClientRect().height ?? 0 };
    });
  const organism = `/organisms/${data.organism}`;
  const pages = [
    { path: convertUrl(data.symbol), of: "convert?" },
    { path: `/names?organism=${data.organism}&name=${encodeURIComponent(data.name)}`, of: "genes-named?" },
    ...(data.gene ? [{ path: `${organism}/genes/${data.gene.identifier}`, of: "genes/" }] : []),
    { path: organism, of: "history" },
  ];
  for (const { path, of } of pages) {
    let release: () => void = () => undefined;
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    await page.route(`**/api/v1/organisms/*/${of.replace("?", "\\?")}*`, async (route) => {
      await held;
      await route.continue();
    });
    await page.goto(path);
    const busy = page.locator("figure[aria-busy] .rule__svg text").first();
    await expect(busy, path).toBeVisible();
    // The typefaces that are still on their way when the plate waits move its page by a pixel as they come.
    await page.evaluate(() => document.fonts.ready.then(() => undefined));
    const waiting = await standing();
    release();
    await expect(page.locator("figure[aria-busy]"), path).toHaveCount(0);
    await page.waitForTimeout(400);
    const drawn = await standing();
    expect(drawn.x, path).toBe(waiting.x);
    expect(Math.abs(drawn.y - drawn.head - (waiting.y - waiting.head)), path).toBeLessThan(1);
    const shift = await page.evaluate(() =>
      (window as unknown as { __shifts: number[] }).__shifts.reduce((a, b) => a + b, 0),
    );
    expect(shift, path).toBeLessThanOrEqual(0.01);
    await page.unrouteAll({ behavior: "ignoreErrors" });
  }
});

test("a refusal takes the rule away: nothing of it is left under what is said", async ({ page }) => {
  await page.goto(convertUrl({ identifier: data.symbol.identifier, to: 999 }));
  await expect(page.getByRole("alert")).toContainText("unknown_release");
  await expect(page.locator(".rule")).toHaveCount(0);
});

/** Lose the page's code for its first `lost` loads: every request for it, of which an engine makes more than one a load.
 *  Returns the loads as they come. */
async function loseCode(page: Page, lost: number): Promise<string[]> {
  let losing = false;
  const loads: string[] = [];
  page.on("request", (request) => {
    if (!request.isNavigationRequest()) return;
    loads.push(request.url());
    losing = loads.length <= lost;
  });
  await page.route(/\/assets\/index-[^/]*\.js$/, (route) =>
    losing ? route.abort("connectionreset") : route.continue(),
  );
  return loads;
}

test("a page whose code does not arrive loads itself once more, and says nothing where it then comes", async ({
  page,
}) => {
  // Lost with its first load, and with what asks for it before the second.
  const loads = await loseCode(page, 1);
  await page.goto("/about");
  await expect(page.locator(".mast")).toBeVisible();
  await expect.poll(() => loads.length).toBe(2);
  // The second load brings it: the page answers a press.
  await appDrawn(page);
  await page.getByRole("link", { name: "IDTrack, home" }).click();
  await expect(page.locator(".hero")).toBeVisible();
  expect(loads).toHaveLength(2);
  await expect(page.getByText("This page’s code did not arrive")).toHaveCount(0);
});

test("a page whose code does not arrive twice says so above what the server wrote", async ({ page }, info) => {
  const loads = await loseCode(page, 2);
  await page.goto("/about");
  await expect(page.getByRole("alert")).toContainText("This page’s code did not arrive");
  expect(loads).toHaveLength(2);
  await expect(page.locator("main h1")).toBeVisible();
  await expectAccessible(page);
  await shot(page, info, "13-code-lost");
  // Asked again by a press.
  await page.getByRole("button", { name: "Load the page again" }).click();
  await appDrawn(page);
  await expect(page.getByText("This page’s code did not arrive")).toHaveCount(0);
  await expect(page.locator("main h1")).toBeVisible();
});

test("an unknown release: the api's message, the accepted values, what to change", async ({ page }, info) => {
  await page.goto(convertUrl({ identifier: data.symbol.identifier, to: 999 }));
  const alert = page.getByRole("alert");
  await expect(alert).toContainText("unknown_release");
  // The code's title is the api's own (`/vocabulary`), the message says what to change for this request.
  const vocabulary = (await (await page.request.get("/api/v1/vocabulary")).json()) as {
    errors: { code: string; title: string }[];
  };
  const meaning = vocabulary.errors.find((e) => e.code === "unknown_release")?.title ?? "-";
  await expect(alert.locator(".notice__title")).toHaveText(meaning);
  // The accepted values once, beside the choice; the api's message on request.
  await expect(page.locator(".field__error")).toContainText("999 is no release of this data. This site has");
  await expect(alert).not.toContainText("Accepted for");
  await expectAccessible(page);
  await shot(page, info, "12-error-unknown-release");
});

test("a release that is not a number is said in the graph's terms, and nothing is asked", async ({ page }) => {
  const asked: string[] = [];
  page.on("request", (request) => {
    if (request.url().includes("/api/v1/") && request.url().includes("/convert")) asked.push(request.url());
  });
  await page.goto(`/convert?organism=${data.organism}&id=${data.symbol.identifier}&to=abc`);
  const alert = page.getByRole("alert").filter({ hasText: "Not a release: abc" });
  await expect(alert).toContainText("A release is a whole number.");
  await expect(page.getByRole("button", { name: "Convert without the target release" })).toBeVisible();
  expect(asked).toEqual([]);
  await expect(choiceOf(page, "Convert to")).toContainText("abc");
  await expect(page.getByText(/^abc is no release of this data\./)).toBeVisible();
});

test("an unknown database", async ({ page }) => {
  await page.goto(convertUrl({ identifier: data.symbol.identifier, db: "NoSuchDatabase" }));
  await expect(page.getByRole("alert")).toContainText("unknown_database");
});

test("an empty identifier is caught before asking", async ({ page }) => {
  await page.goto(`/convert?organism=${data.organism}`);
  await appDrawn(page);
  await convertButton(page).click();
  await expect(page.getByText("Enter an identifier to convert.")).toBeVisible();
  await expect(page.getByLabel("Identifier", { exact: true })).toHaveAttribute("aria-invalid", "true");
});

test("the api unreachable, then back", async ({ page }, info) => {
  await withoutPreload(page); // the page's first answers asked, not written into it
  let down = true;
  await page.route("**/api/v1/organisms", async (route) => {
    if (down) await route.abort("connectionrefused");
    else await route.continue();
  });
  await page.goto("/");
  const alert = page.getByRole("alert");
  await expect(alert).toContainText("The server does not answer");
  await expect(alert).toContainText("asked again in");
  await expectAccessible(page);
  await shot(page, info, "13-api-unreachable");
  down = false;
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
});

test("a conversion asked again by itself leaves the notice and the focus, which then goes to the answer", async ({
  page,
}) => {
  let down = true;
  let asked = 0;
  await page.route("**/api/v1/organisms/*/convert?*", async (route) => {
    if (!down) return route.continue();
    asked += 1;
    await route.abort("connectionrefused");
  });
  await page.goto(convertUrl(data.symbol));
  const notice = page.getByRole("alert");
  const again = notice.getByRole("button", { name: "Try again" });
  await again.focus();
  const first = asked;
  await expect.poll(() => asked, { timeout: 20_000 }).toBeGreaterThan(first);
  await expect(notice).toContainText(/It is asked again in \d+ s/);
  await expect(again).toBeFocused();
  down = false;
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
  await waitForResult(page);
  await expect(page.locator("[data-result] h1")).toBeFocused();
});

test("a gateway answering for a down api", async ({ page }) => {
  await page.route("**/api/v1/organisms/*/convert?*", (route) =>
    route.fulfill({ status: 502, contentType: "text/html", body: "<html>Bad Gateway</html>" }),
  );
  await page.goto(convertUrl(data.symbol));
  const notice = page.getByRole("alert");
  await expect(notice.getByRole("heading", { name: "The server does not answer" })).toBeVisible();
  await expect(notice).toContainText("It is most often starting again, and loads its graphs first.");
});

test("a release that the data do not hold: the form stands open from the first, and nothing moves", async ({
  page,
}) => {
  await page.addInitScript(() => {
    const shifts: number[] = [];
    (window as unknown as { __shifts: number[] }).__shifts = shifts;
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries() as (PerformanceEntry & { value: number })[]) shifts.push(entry.value);
    }).observe({ type: "layout-shift", buffered: true });
  });
  for (const [name, release] of [
    ["from", "1"],
    ["to", "999"],
  ] as const) {
    const address = new URL(convertUrl(data.symbol), "http://site");
    address.searchParams.set(name, release);
    await page.goto(address.pathname + address.search);
    await expect(page.getByRole("alert").filter({ hasText: "unknown_release" })).toBeVisible();
    await expect(page.locator("form .field__error")).toContainText(`${release} is no release of this data`);
    await page.waitForTimeout(300);
    const shift = await page.evaluate(() =>
      (window as unknown as { __shifts: number[] }).__shifts.reduce((a, b) => a + b, 0),
    );
    expect(shift, name).toBeLessThanOrEqual(0.01);
  }
});

test("rate limited: wait and try again", async ({ page }, info) => {
  await page.route("**/api/v1/organisms/*/convert?*", (route) =>
    route.fulfill({
      status: 429,
      contentType: "application/json",
      headers: { "Retry-After": "12", "X-Request-ID": "e2e" },
      body: JSON.stringify({
        error: {
          code: "rate_limited",
          message: "Too many requests from this client; retry after 12 s.",
          argument: null,
          allowed: null,
          details: null,
          request_id: "e2e",
        },
      }),
    }),
  );
  await page.goto(convertUrl(data.symbol));
  const alert = page.getByRole("alert");
  await expect(alert).toContainText("rate_limited");
  // The wait the api names is counted down, on the button too, which is pressed only when it is over.
  await expect(alert).toContainText(/It is asked again in 1[0-2] s/);
  await expect(alert.getByRole("button", { name: /Try again in 1[0-2] s/ })).toBeDisabled();
  await shot(page, info, "14-error-rate-limited");
});

test("an organism the server does not hold", async ({ page }, info) => {
  // Nothing is asked of another organism's data until the reader asks it, and the address stays as it was given.
  const asked: string[] = [];
  page.on("request", (request) => asked.push(request.url()));
  // The page's title stands from the first drawing to the last: the frame gives way to the answer, not to a page that
  // is still loading.
  await page.addInitScript(() => {
    let titled = false;
    new MutationObserver(() => {
      const now = document.querySelector("h1") !== null;
      if (titled && !now) document.documentElement.dataset["untitled"] = "";
      titled ||= now;
    }).observe(document, { subtree: true, childList: true });
  });
  for (const path of [
    "/convert?organism=unicorn&id=TP53",
    "/names?organism=unicorn&name=TP53",
    "/batch?organism=unicorn",
    "/join?organism=unicorn",
  ]) {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("No organism is called unicorn here.");
    expect(page.url()).toMatch(/organism=unicorn/);
    await expect(page.locator("html")).not.toHaveAttribute("data-untitled");
  }
  expect(
    asked.filter((url) => /\/(?:convert|genes-named)\?.*(?:identifier|name)=/.test(url) && url.includes("/api/")),
  ).toEqual([]);
  await page.goto("/convert?organism=unicorn&id=TP53");
  await expectAccessible(page);
  await page.getByRole("link", { name: /^Look up TP53 in the / }).click();
  await expect(page).not.toHaveURL(/unicorn/);
  await page.goto("/organisms/unicorn");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("unicorn");
  await expect(page).toHaveTitle(/^Not found/);
  await shot(page, info, "15-unknown-organism");
});

test("a page that does not exist", async ({ page }, info) => {
  await page.goto("/no/such/page");
  await expect(page.getByText("No such page")).toBeVisible();
  await expectAccessible(page);
  await shot(page, info, "16-not-found-page");
});

test.describe("the theme", () => {
  // A first visit: nothing chosen yet, whatever the project chooses.
  test.use({ storageState: { cookies: [], origins: [] } });

  test("the theme is light by default, one button goes round the three, and the choice is kept", async ({
    page,
  }, info) => {
    test.skip(isPhone(info), "a phone's theme is in the card of the sections (masthead.spec.ts)");
    await page.goto("/names");
    await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
    const button = page.locator(".mast__theme");
    await expect(button).toHaveAccessibleName("Light mode; switch to dark");
    await button.click();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    await page.reload();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    await expect(button).toHaveAccessibleName("Dark mode; switch to the system’s setting");
    await button.click();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "system");
    await button.click();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  });
});
