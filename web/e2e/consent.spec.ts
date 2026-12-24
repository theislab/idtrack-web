// Counting visits, only with consent (lib/analytics.ts, components/shell/Consent.tsx), on a page as a server that
// counts visits sends it: its preloaded `/version` names a measurement id, and its policy is the server's own (kept as
// sent where the server counts visits; where it counts none, its policy with what counting adds: the api's tests pin
// that it adds exactly that, api/tests/test_config.py). Every request to another host is answered here, so nothing
// leaves the machine: Google's tag is a copy recorded once where E2E_GTAG names one, as Google sent it for the site's
// property, every automatic measurement of the property on (else an empty script, and the page's own data layer is
// read), and every hit is recorded and answered empty.
//
// What is shown: nothing is asked of Google before Accept; whatever the tag measures, only the page views the site
// counts leave, each with the page's path and name alone, never a query, an identifier or an answer, and nothing at all
// after Decline; Google's cookies stay on the site's host and another site's cookie of the domain above survives; a
// consent withdrawn in one tab stops every tab; the notice is a bar that covers nothing of the home's hero at any size
// and no focused link, comes right after "Skip to the content", lets Escape leave it, hands the focus to the page after
// an answer, is in the language of the page under it, and is accessible (axe) in both themes.
import { chromium, expect, test, type BrowserContext, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import {
  convertButton,
  convertUrl,
  data,
  expectAccessible,
  goTo,
  listField,
  openWay,
  pressEdit,
  shot,
  standing,
  waitForResult,
} from "./helpers";

/** Google's tag as recorded once (E2E_GTAG: the file of `https://www.googletagmanager.com/gtag/js?id=<the id>`, as
 *  Google sent it for the site's property), unchanged: its page views on a change of the browser's history, its form,
 *  click, download, scroll and engagement events included. */
const TAG = process.env["E2E_GTAG"] ? readFileSync(process.env["E2E_GTAG"], "utf8") : null;
/** The measurement id the recorded tag belongs to (its destination), else a test's own. */
const ID = (TAG && /"vtp_instanceDestinationId":"(G-[A-Z0-9]+)"/.exec(TAG)?.[1]) ?? "G-E2ETEST";
const NEEDS_TAG = "needs E2E_GTAG, a recorded copy of Google's tag";

/** What counting adds to the page's policy (api/idtrack_web_api/guard.py, `page_policy`): Google's script folder, the
 *  collection path it may send to (never an image of its hosts) and its two policies of Trusted Types. */
function counted(policy: string): string {
  if (policy.includes("https://www.googletagmanager.com/gtag/")) return policy;
  return policy
    .replace(/(script-src [^;]*)/, "$1 https://www.googletagmanager.com/gtag/")
    .replace(
      "connect-src 'self'",
      "connect-src 'self' https://*.google-analytics.com/g/collect https://*.analytics.google.com/g/collect",
    )
    .replace("trusted-types idtrack-worker", "trusted-types idtrack-worker idtrack-analytics goog#html");
}

/** One hit as Google would receive it: its event, the page's address (dl), title (dt) and referrer (dr), and every
 *  other parameter. */
interface Hit {
  en?: string;
  dl?: string;
  dt?: string;
  dr?: string;
  [key: string]: string | undefined;
}

/** The context as a counting server's visitor has it: documents carry the id and a counting server's policy, other
 *  hosts are answered here. A page reached under another name of the server (`server`) is fetched from the server's
 *  own address (`source`, which the test runner can resolve). */
async function counting(
  context: BrowserContext,
  server: string,
  hits: Hit[],
  asked: string[],
  source: string = server,
): Promise<void> {
  const host = new URL(server).host;
  await context.route(
    (url) => url.host !== host,
    async (route) => {
      const request = route.request();
      asked.push(request.url());
      if (request.url().includes("/collect")) {
        const query = Object.fromEntries(new URL(request.url()).searchParams);
        const lines = (request.postData() ?? "").split("\n").filter(Boolean);
        if (lines.length === 0) hits.push(query);
        for (const line of lines) hits.push({ ...query, ...Object.fromEntries(new URLSearchParams(line)) });
      }
      if (request.url().startsWith("https://www.googletagmanager.com/gtag/js"))
        return route.fulfill({ status: 200, contentType: "text/javascript", body: TAG ?? "" });
      // A page of another site, where a link leads there.
      if (request.isNavigationRequest())
        return route.fulfill({
          status: 200,
          contentType: "text/html",
          body: "<!doctype html><title>Elsewhere</title>",
        });
      return route.fulfill({ status: 204, body: "" });
    },
  );
  await context.route(
    (url) => url.host === host && !url.pathname.startsWith("/api/") && !/\.[a-z0-9]+$/i.test(url.pathname),
    async (route) => {
      if (route.request().resourceType() !== "document") return route.continue();
      const address = new URL(route.request().url());
      const response = await route.fetch({ url: `${new URL(source).origin}${address.pathname}${address.search}` });
      const headers = { ...response.headers() };
      const policy = headers["content-security-policy"];
      if (policy) headers["content-security-policy"] = counted(policy);
      const body = (await response.text()).replace(
        /analytics_id\\":(null|\\"G-[A-Z0-9]+\\")/,
        `analytics_id\\":\\"${ID}\\"`,
      );
      return route.fulfill({ response, headers, body });
    },
  );
}

const notice = (page: Page) => page.getByRole("region", { name: "Counting visits" });

/** Ask for the notice again ("Cookies" in the footer). */
async function askAgain(page: Page): Promise<void> {
  await (await standing(page.getByRole("button", { name: "Cookies" }))).click();
}

/** The events the page gave its data layer (what the tag would send). */
const events = (page: Page) =>
  page.evaluate(() =>
    ((window as unknown as { dataLayer?: IArguments[] }).dataLayer ?? [])
      .map((a) => Array.from(a as ArrayLike<unknown>))
      .filter((a) => a[0] === "event"),
  );

const flag = (page: Page) =>
  page.evaluate((id) => (window as unknown as Record<string, unknown>)[`ga-disable-${id}`], ID);

test("before an answer nothing is asked of Google, and a Decline keeps it so", async ({ context, page, baseURL }) => {
  const hits: Hit[] = [];
  const asked: string[] = [];
  await counting(context, baseURL ?? "", hits, asked);
  for (const path of ["/", convertUrl(data.symbol), "/organisms", "/privacy"]) {
    await page.goto(path);
    await expect(notice(page)).toBeVisible();
    await page.waitForLoadState("networkidle");
  }
  expect(asked).toEqual([]);
  await notice(page).getByRole("button", { name: "Decline" }).click();
  await expect(notice(page)).toHaveCount(0);
  await page.goto(convertUrl(data.long));
  await page.goto("/organisms");
  await page.waitForLoadState("networkidle");
  expect(asked).toEqual([]);
  expect(await events(page)).toEqual([]);
});

test("after Accept then Decline, a page change sends nothing to Google, and its cookies are gone", async ({
  context,
  page,
  baseURL,
}) => {
  const hits: Hit[] = [];
  const asked: string[] = [];
  await counting(context, baseURL ?? "", hits, asked);
  await page.goto(convertUrl(data.symbol));
  await notice(page).getByRole("button", { name: "Accept" }).click();
  await expect.poll(() => asked.length).toBeGreaterThan(0);
  // The count of a page holds its path and its name, never the identifier converted (in the tab's title).
  await expect.poll(async () => (await events(page)).length).toBeGreaterThan(0);
  expect(JSON.stringify(await events(page))).not.toContain(data.symbol.identifier);
  expect((await events(page))[0]?.[2]).toMatchObject({
    page_location: `${new URL(page.url()).origin}/convert`,
    page_title: "Convert an identifier · IDTrack",
    page_referrer: "",
  });
  await context.addCookies([
    { name: "_ga", value: "GA1.1.1.1", url: page.url() },
    { name: `_ga_${ID.slice(2)}`, value: "GS1.1.1", url: page.url() },
  ]);
  // Withdrawn: the footer asks again (and gives the notice the focus), and the visitor declines.
  await askAgain(page);
  await expect(notice(page).getByRole("button", { name: "Decline" })).toBeFocused();
  await notice(page).getByRole("button", { name: "Decline" }).click();
  expect(await flag(page)).toBe(true);
  const cookies = (await context.cookies()).map((c) => c.name);
  expect(cookies).not.toContain("_ga");
  expect(cookies).not.toContain(`_ga_${ID.slice(2)}`);
  const before = { requests: asked.length, events: (await events(page)).length };
  await openWay(page, "A list");
  await expect(page.getByRole("heading", { level: 1, name: "A list" })).toBeVisible();
  await goTo(page, "Explore", "A gene or name");
  await expect(page.getByRole("heading", { level: 1, name: "A gene or name" })).toBeVisible();
  await page.waitForTimeout(500);
  expect(asked.length).toBe(before.requests);
  expect((await events(page)).length).toBe(before.events);
});

test("a consent withdrawn in one tab stops the others", async ({ context, baseURL }) => {
  const hits: Hit[] = [];
  const asked: string[] = [];
  await counting(context, baseURL ?? "", hits, asked);
  const first = await context.newPage();
  await first.goto(convertUrl(data.symbol));
  await notice(first).getByRole("button", { name: "Accept" }).click();
  const second = await context.newPage();
  await second.goto("/batch");
  await expect.poll(async () => (await events(second)).length).toBe(1);
  expect(await flag(second)).toBe(false);
  // The first tab withdraws: the second stops at once, asks again, and counts no page after.
  await askAgain(first);
  await notice(first).getByRole("button", { name: "Decline" }).click();
  await expect.poll(() => flag(second)).toBe(true);
  await expect(notice(second)).toHaveCount(0);
  await openWay(second, "Several lists");
  await expect(second.getByRole("heading", { level: 1, name: "Several lists" })).toBeVisible();
  await second.waitForTimeout(500);
  expect((await events(second)).length).toBe(1);
});

test("whatever the tag measures, only the site's page views leave, by path and name, and nothing after Decline", async ({
  context,
  page,
  baseURL,
}) => {
  test.skip(!TAG, NEEDS_TAG);
  test.setTimeout(180_000);
  const hits: Hit[] = [];
  const asked: string[] = [];
  await counting(context, baseURL ?? "", hits, asked);
  // The tag takes part of the visits, by chance, for a diagnosis of its own, which it sends as the loading of a script
  // whose address holds the page's: here every visit is one of them.
  await page.addInitScript(() => {
    Math.random = () => 0.999999;
  });
  const origin = new URL(baseURL ?? "").origin;
  // The tag's own ways of seeing the page, which the property has on: a page view at each change of the browser's
  // history (Edit, Back, the sections), a form's start and submission (each form below), an outbound click (Ensembl's
  // page of a gene), scrolling, and the engagement it reports when the tab is hidden.
  await page.goto(convertUrl(data.symbol), { referer: "https://example.org/a/page?with=a-query" });
  await waitForResult(page);
  await notice(page).getByRole("button", { name: "Accept" }).click();
  await expect.poll(() => hits.length).toBeGreaterThan(0);
  // Over an answer the form is folded into one line: Edit unfolds it, and a second identifier is sent.
  await pressEdit(page);
  await page.getByLabel("Identifier", { exact: true }).fill(data.long.identifier);
  await page.getByLabel("Identifier", { exact: true }).press("Enter");
  await expect(page).toHaveURL(new RegExp(data.long.identifier));
  await waitForResult(page);
  await page.goBack();
  await expect(page).toHaveURL(new RegExp(data.symbol.identifier));
  await waitForResult(page);
  // Its gene's page here, and Ensembl's page of the gene from there (answered here).
  await page.locator(".answer-end a").first().click();
  await page.locator('a[href^="https://www.ensembl.org/"]').first().click();
  await expect(page).toHaveURL(/^https:\/\/www\.ensembl\.org\//);
  // Back by its address: a document that Back brings is not one this test can give the id to.
  await page.goto(convertUrl(data.symbol));
  await waitForResult(page);
  await page.mouse.wheel(0, 4000);
  // A list and a name, each sent from its form.
  await openWay(page, "A list");
  await listField(page).fill(data.batch.join("\n"));
  await convertButton(page).click();
  // The list's own page has come: it takes away what is open over the form's.
  await expect(page).toHaveURL(/[?&]list=/);
  await goTo(page, "Explore", "A gene or name");
  await page.getByRole("textbox", { name: "A name or a gene ID" }).fill(data.name);
  await page.getByRole("button", { name: "Look up", exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`name=${data.name}`));
  // A few seconds on the page, then the tab hidden: the tag sends what it holds.
  await page.waitForTimeout(3000);
  const hide = () =>
    page.evaluate(() => {
      Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "hidden" });
      Object.defineProperty(document, "hidden", { configurable: true, get: () => true });
      document.dispatchEvent(new Event("visibilitychange"));
      window.dispatchEvent(new Event("pagehide"));
    });
  await hide();
  await page.waitForTimeout(1500);
  const PAGES = ["convert", `organisms/${data.organism}/genes/:gene`, "batch", "names"];
  const words = [data.symbol.identifier, data.long.identifier, data.name, "?", "→", "example.org/a", "ensembl"];
  expect(hits.length).toBeGreaterThan(1);
  for (const hit of hits) {
    const about = JSON.stringify(hit);
    expect(hit.en, about).toBe("page_view");
    // A gene's page is counted as one, without the gene.
    expect(
      PAGES.map((path) => `${origin}/${path}`),
      about,
    ).toContain(hit.dl);
    expect(hit.dt, about).toMatch(/^(Convert an identifier|A gene|Convert a list|Look up a gene or a name) · IDTrack$/);
    expect(hit.dr ?? "", about).toMatch(/^(https:\/\/example\.org\/)?$/);
    expect(
      Object.keys(hit).filter((key) => /^(ep|epn|up|upn)\./.test(key)),
      about,
    ).toEqual([]);
    for (const value of Object.values(hit)) for (const word of words) expect(value ?? "", about).not.toContain(word);
  }
  expect(new Set(hits.map((h) => h.dl))).toEqual(new Set(PAGES.map((path) => `${origin}/${path}`)));
  // Beside them the tag itself is asked for, and nothing else, by any way.
  const others = asked.filter((url) => !url.includes("/g/collect") && !url.startsWith("https://www.ensembl.org/"));
  expect(new Set(others)).toEqual(new Set([`https://www.googletagmanager.com/gtag/js?id=${ID}`]));
  // Declined (Cookies, then Decline): nothing leaves after, not even what the tag holds.
  await askAgain(page);
  await notice(page).getByRole("button", { name: "Decline" }).click();
  const before = asked.length;
  await goTo(page, "Convert", "One identifier");
  await page.mouse.wheel(0, 2000);
  await hide();
  await page.waitForTimeout(1500);
  expect(asked.slice(before)).toEqual([]);
});

test("the privacy page names the id this server counts with, its cookie and the key of the choice", async ({
  context,
  page,
  baseURL,
}) => {
  const hits: Hit[] = [];
  const asked: string[] = [];
  await counting(context, baseURL ?? "", hits, asked);
  await page.goto("/privacy");
  const statistics = page.locator("section", { has: page.locator("#statistics") });
  await expect(statistics).toContainText(`the stream ${ID}`);
  await expect(statistics).toContainText(`_ga_${ID.slice(2)}`);
  await expect(statistics).not.toContainText("This server counts no visits");
  await expect(page.locator(".doc__summary")).toContainText("unless you accept visitor statistics");
  await expect(page.locator(".doc__key", { hasText: "idtrack-consent" })).toHaveCount(1);
});

test.describe("Google's cookies on the site's host alone", () => {
  // Two names of one server, one a level deeper than the other, both under a domain another site shares.
  const HOSTS = ["idtrack.example.test", "idtrack.unit.example.test"];

  for (const host of HOSTS) {
    test(`on ${host}: another site's cookies of the domain above stay, before and after counting`, async ({
      browserName,
      baseURL,
    }) => {
      test.skip(browserName !== "chromium", "names a host by Chromium's resolver rules");
      const port = new URL(baseURL ?? "").port;
      const server = `http://${host}:${port}`;
      // The names resolve to the server; a page this test fulfils has no network address of its own, so Chromium's
      // checks of requests from it into the local network are off for this browser.
      const browser = await chromium.launch({
        args: ["--host-resolver-rules=MAP *.example.test 127.0.0.1", "--disable-features=LocalNetworkAccessChecks"],
      });
      const context = await browser.newContext({ baseURL: server });
      const hits: Hit[] = [];
      const asked: string[] = [];
      await counting(context, server, hits, asked, baseURL ?? "");
      const theirs = [
        { name: "_ga", value: "GA1.1.their-site", domain: ".example.test", path: "/" },
        { name: `_ga_${ID.slice(2)}`, value: "GS1.1.their-site", domain: ".example.test", path: "/" },
        { name: "their-session", value: "1", domain: ".example.test", path: "/" },
      ];
      await context.addCookies(theirs);
      const page = await context.newPage();
      const kept = async () =>
        (await context.cookies(server))
          .filter((c) => c.domain === ".example.test")
          .map((c) => `${c.name}=${c.value}`)
          .sort();
      const all = theirs.map((c) => `${c.name}=${c.value}`).sort();
      // A visit without an answer, then a Decline: nothing of theirs is touched.
      await page.goto("/convert");
      await expect(notice(page)).toBeVisible();
      expect(await kept()).toEqual(all);
      await notice(page).getByRole("button", { name: "Decline" }).click();
      await page.reload();
      expect(await kept()).toEqual(all);
      if (TAG) {
        // Counted: the tag's cookies are the host's alone; withdrawn: the host's go, theirs stay.
        // The footer stands still once the examples over it have come.
        await expect(page.getByLabel("Identifier", { exact: true })).toBeVisible();
        await page.waitForLoadState("networkidle");
        await askAgain(page);
        await notice(page).getByRole("button", { name: "Accept" }).click();
        await expect
          .poll(async () =>
            (await context.cookies(server))
              .filter((c) => c.domain === host)
              .map((c) => c.name)
              .sort(),
          )
          .toEqual(["_ga", `_ga_${ID.slice(2)}`]);
        expect(await kept()).toEqual(all);
        await askAgain(page);
        expect((await context.cookies(server)).filter((c) => c.domain === host)).toEqual([]);
        expect(await kept()).toEqual(all);
      }
      await browser.close();
    });
  }
});

test.describe("the notice", () => {
  test("never covers the home's question at any size, and on a laptop nothing of its sheet", async ({
    context,
    page,
    baseURL,
  }) => {
    const hits: Hit[] = [];
    const asked: string[] = [];
    await counting(context, baseURL ?? "", hits, asked);
    const sizes: [number, number][] = [
      [320, 568],
      [360, 640],
      [390, 844],
      [768, 1024],
      [1024, 600],
      [1366, 768],
      [1440, 900],
    ];
    for (const [width, height] of sizes) {
      await page.setViewportSize({ width, height });
      await page.goto("/");
      await expect(notice(page)).toBeVisible();
      await expect(page.locator(".rings__disc")).toBeVisible();
      const found = await page.evaluate(() => {
        const box = (selector: string) => document.querySelector(selector)?.getBoundingClientRect() ?? null;
        const bar = box(".consent");
        const parts = [".hero__title", ".hero__lede", ".ask__pair"];
        if (innerWidth >= 768) parts.push(".rings__disc");
        // In a window under 700 px tall the last lines are scrolled to over the bar, whose height the page reserves.
        if (innerWidth >= 768 && innerHeight >= 700) parts.push(".hero__more", ".rings__caption");
        const under = parts.filter((selector) => {
          const b = box(selector);
          return bar && b && b.bottom > bar.top && b.top < bar.bottom && b.right > bar.left && b.left < bar.right;
        });
        return { height: bar ? bar.height : 0, under, bottom: bar?.bottom ?? 0 };
      });
      expect(found.under, `${width}x${height}`).toEqual([]);
      // Docked at the window's foot (to the pixel: a layout may place it a fraction off).
      expect(Math.abs(found.bottom - height), `${width}x${height}`).toBeLessThan(0.5);
      expect(found.height, `${width}x${height}`).toBeLessThanOrEqual(width >= 720 ? 64 : 120);
      // On a phone its sentence and its buttons keep the page's edges, 16 px inside the window's.
      if (width < 720) {
        const edges = await page.evaluate(() => ({
          left: document.querySelector(".consent__text")?.getBoundingClientRect().left ?? 0,
          right: document.querySelector(".consent__actions")?.getBoundingClientRect().right ?? 0,
        }));
        expect(Math.round(edges.left), `${width}x${height}`).toBe(16);
        expect(Math.round(edges.right), `${width}x${height}`).toBe(width - 16);
      }
    }
  });

  test("comes right after the skip link, lets Escape leave it, and hands the focus on; no focused link under it", async ({
    context,
    page,
    baseURL,
  }, info) => {
    const hits: Hit[] = [];
    const asked: string[] = [];
    await counting(context, baseURL ?? "", hits, asked);
    await page.goto("/organisms");
    await expect(notice(page)).toBeVisible();
    await expectAccessible(page);
    await shot(page, info, "consent-explore");
    // Tab: the skip link, then the notice's link and its two answers.
    const names: string[] = [];
    for (let i = 0; i < 4; i++) {
      await page.keyboard.press("Tab");
      names.push(await page.evaluate(() => (document.activeElement?.textContent ?? "").trim()));
    }
    expect(names).toEqual(["Skip to the content", "Details", "Decline", "Accept"]);
    // Escape leaves the notice for the page, answering nothing.
    await page.keyboard.press("Escape");
    await expect(page.locator("main#main")).toBeFocused();
    await expect(notice(page)).toBeVisible();
    // Every link of the footer, reached by the keyboard, stands clear of the notice.
    const footer = page.locator("footer.foot a, footer.foot button");
    const count = await footer.count();
    expect(count).toBeGreaterThan(5);
    for (let i = 0; i < count; i++) {
      const target = footer.nth(i);
      await target.focus();
      const clear = await target.evaluate((element) => {
        const bar = document.querySelector(".consent")?.getBoundingClientRect();
        const box = element.getBoundingClientRect();
        return !bar || box.bottom <= bar.top;
      });
      expect(clear, (await target.textContent()) ?? "").toBe(true);
    }
    // An answer by keyboard: the notice goes, the page keeps the focus, nothing is reserved any more.
    await notice(page).getByRole("button", { name: "Decline" }).focus();
    await page.keyboard.press("Enter");
    await expect(notice(page)).toHaveCount(0);
    await expect(page.locator("main#main")).toBeFocused();
    expect(await page.evaluate(() => document.documentElement.style.getPropertyValue("--consent-h"))).toBe("");
  });

  test("asks in German on a German page, in the same bar, and the footer's way back is German", async ({
    context,
    page,
    baseURL,
  }, info) => {
    const hits: Hit[] = [];
    const asked: string[] = [];
    await counting(context, baseURL ?? "", hits, asked);
    const width = page.viewportSize()?.width ?? 1440;
    for (const path of ["/privacy/de", "/legal/de", "/accessibility/de"]) {
      await page.goto(path);
      const bar = page.getByRole("region", { name: "Besuche zählen" });
      await expect(bar).toBeVisible();
      await expect(bar).toHaveAttribute("lang", "de");
      await expect(bar).toContainText("mit Google Analytics zählen?");
      await expect(bar.getByRole("link", { name: "Details" })).toHaveAttribute("href", "/privacy/de#statistik");
      const sizes = await bar.evaluate((element) => ({
        height: element.getBoundingClientRect().height,
        buttons: [...element.querySelectorAll("button")].map((b) => Math.round(b.getBoundingClientRect().width)),
      }));
      expect(sizes.height, path).toBeLessThanOrEqual(width >= 720 ? 64 : 60);
      expect(new Set(sizes.buttons).size, sizes.buttons.join(", ")).toBe(1);
      await expectAccessible(page);
    }
    await shot(page, info, "consent-german");
    await page.getByRole("region", { name: "Besuche zählen" }).getByRole("button", { name: "Ablehnen" }).click();
    // The footer's way back to the choice is a word of both languages, marked German on a German page, beside the
    // legal notice under its German name.
    await expect(page.locator("footer.foot").getByRole("button", { name: "Cookies" })).toHaveAttribute("lang", "de");
    await expect(page.locator("footer.foot").getByRole("link", { name: "Impressum" })).toHaveAttribute(
      "href",
      "/legal/de",
    );
    // The English pages keep their English words.
    await page.goto("/privacy");
    await expect(page.getByRole("button", { name: "Cookies" })).toHaveAttribute("lang", "en");
    await expect(page.locator("footer.foot").getByRole("link", { name: "Legal notice" })).toHaveAttribute(
      "href",
      "/legal",
    );
  });

  test("is accessible on the home and an answer, in this project's theme and width", async ({
    context,
    page,
    baseURL,
  }, info) => {
    const hits: Hit[] = [];
    const asked: string[] = [];
    await counting(context, baseURL ?? "", hits, asked);
    for (const path of ["/", convertUrl(data.symbol)]) {
      await page.goto(path);
      await expect(notice(page)).toBeVisible();
      await expectAccessible(page);
    }
    await shot(page, info, "consent-answer");
  });
});
