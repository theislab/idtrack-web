// The site on a poor line, as a person on a train meets it: a line that goes and comes back, one that dies without a
// word, a share of the server that is used up. Every question says what is so and is asked again by itself, as it says.
import { expect, test, type Locator, type Page, type Route } from "@playwright/test";
import { PART_SILENT_MS } from "../src/lib/chunks";
import {
  appDrawn,
  convertButton,
  convertUrl,
  data,
  examplesHere,
  expectAccessible,
  isPhone,
  listField,
  waitForResult,
} from "./helpers";

test.afterEach(({ page }) => page.unrouteAll({ behavior: "ignoreErrors" }));

const progress = (page: Page) => page.locator(".list-progress__words");
const finished = (page: Page) => expect(page.locator(".list-progress")).toBeHidden({ timeout: 60_000 });
/** Names enough for two parts of a list. */
const many = Array.from({ length: 300 }, (_, i) => `NOGENE${String(i)}`);

/** Answer the requests of `glob` as `how` says of each, counted from 1. */
async function asked(page: Page, glob: string | RegExp, how: (route: Route, nth: number) => Promise<void>) {
  const counted = { times: 0 };
  await page.route(glob, (route) => how(route, ++counted.times));
  return counted;
}
/** An answer that never comes. */
const never = () => new Promise<void>(() => undefined);

test("a join pressed for offline waits, and is made as the line comes back", async ({ page, context }) => {
  await page.goto(`/join?organism=${data.organism}`);
  await appDrawn(page);
  test.skip((await examplesHere(page)).pair === null, "the graph has no example of two lists");
  await page.getByRole("button", { name: "Use these lists" }).click();
  await context.setOffline(true);
  await page.getByRole("button", { name: "Join the lists" }).click();
  const alert = page.getByRole("alert");
  await expect(alert.getByRole("heading", { name: "This browser is offline" })).toBeFocused();
  await expect(alert).toContainText("asked again when the connection returns");
  await context.setOffline(false);
  await expect(page.locator("#join-summary")).toBeFocused({ timeout: 30_000 });
});

test("a list pasted offline is dated and converted as the line comes back", async ({ page, context }) => {
  await page.goto(`/batch?organism=${data.organism}`);
  await appDrawn(page);
  // The field is there before the page's code: the line goes once that has come.
  await expect(convertButton(page)).toBeEnabled();
  await context.setOffline(true);
  await listField(page).fill(data.batch.join("\n"));
  await expect(page.locator(".list-date__words")).toHaveText(
    "This browser is offline. When it was written is asked again when the connection returns.",
  );
  await convertButton(page).click();
  await expect(page.getByRole("button", { name: "Waiting for the connection…" })).toBeVisible();
  await context.setOffline(false);
  await expect(page.locator(".list-result")).toBeVisible({ timeout: 15_000 });
  await finished(page);
});

test("a list whose line goes says that its answers are kept, and goes on by itself", async ({ page, context }) => {
  await page.goto(`/batch?organism=${data.organism}`);
  await appDrawn(page);
  await listField(page).fill(many.join("\n"));
  await asked(page, "**/convert/batch?format=json", async (route, nth) => {
    if (nth === 2) await context.setOffline(true);
    if (nth === 2) await route.abort("internetdisconnected");
    else await route.continue();
  });
  await convertButton(page).click();
  await expect(progress(page)).toHaveText(
    "This browser is offline. 200 of 300 are answered and kept; the rest is asked again when the connection returns.",
    { timeout: 15_000 },
  );
  await expect(page.getByRole("button", { name: "Ask now" })).toHaveCount(0);
  await context.setOffline(false);
  await finished(page);
});

test("the first answers of a list are kept at once: a page that is let go finds them again", async ({ page }) => {
  const batches = await asked(page, "**/convert/batch?format=json", (route, nth) =>
    nth === 2 ? never() : route.continue(),
  );
  await page.goto(`/batch?organism=${data.organism}`);
  await appDrawn(page);
  await listField(page).fill(many.join("\n"));
  await convertButton(page).click();
  await expect(progress(page)).toHaveText("200 of 300 answered");
  await page.waitForTimeout(300);
  await page.reload();
  // The two before, and one for the rest.
  await expect.poll(() => batches.times).toBe(3);
  await finished(page);
  await expect(page.locator(".list-row")).not.toHaveCount(0);
  expect(batches.times).toBe(3);
});

test("a part of a list that nothing is heard of is said, then asked again as it was", async ({ page }) => {
  await page.clock.install();
  const sizes: number[] = [];
  await page.goto(`/batch?organism=${data.organism}`);
  await asked(page, "**/convert/batch?format=json", (route, nth) => {
    sizes.push((route.request().postDataJSON() as { identifiers: string[] }).identifiers.length);
    return nth === 2 ? never() : route.continue();
  });
  await listField(page).fill(many.join("\n"));
  await convertButton(page).click();
  await expect(progress(page)).toContainText("200 of 300 answered");
  await expect.poll(() => sizes.length).toBe(2);
  await page.clock.fastForward(9000);
  await expect(progress(page)).toHaveText(
    "200 of 300 answered. No answer has come yet. If none comes, it is asked again by itself.",
  );
  await page.clock.fastForward(35_000);
  await finished(page);
  expect(sizes).toEqual([200, 100, 100]);
});

test("a conversion that nothing is heard of blames no name, and is asked again by itself", async ({ page }) => {
  await page.clock.install();
  await page.route("**/api/v1/status*", never);
  // Silent for every ask of the page as it opens: WebKit asks for what the page fetches ahead a second time.
  let silent = true;
  let answered = 0;
  await page.route("**/api/v1/organisms/*/convert?*", (route) => {
    if (silent) return never();
    answered += 1;
    return route.continue();
  });
  await page.goto(convertUrl(data.symbol));
  const line = page.locator(".answer__waiting");
  await expect(line).toContainText("This takes longer than usual.");
  await page.clock.fastForward(9000);
  await expect(line).toContainText("No answer has come yet. If none comes, it is asked again by itself.");
  silent = false;
  await page.clock.fastForward(36_000);
  await expect(page.getByRole("heading", { name: "The server does not answer" })).toBeVisible();
  await page.clock.fastForward(6000);
  await waitForResult(page);
  expect(answered).toBe(1);
});

test("the visitor's own share used up is told as that, and the list goes on when it is there again", async ({
  page,
}) => {
  await asked(page, "**/convert/batch?format=json", async (route, nth) => {
    if (nth !== 2) await route.continue();
    else
      await route.fulfill({
        status: 429,
        headers: { "Retry-After": "3", "X-Request-ID": "e2e" },
        json: { error: { code: "rate_limited", message: "Wait.", allowance: "search_seconds", request_id: "e2e" } },
      });
  });
  await page.goto(`/batch?organism=${data.organism}`);
  await appDrawn(page);
  await listField(page).fill(many.join("\n"));
  await convertButton(page).click();
  await expect(progress(page)).toContainText(
    /^Your share of the server’s search time is used up\. 200 of 300 are answered and kept; the rest goes on in \d s/,
  );
  await expect(page.getByRole("button", { name: "Ask now" })).toHaveCount(0);
  await finished(page);
});

test("a name asked while a list uses the visitor's share waits quietly, and says what for", async ({ page }) => {
  const used = {
    status: 429,
    headers: { "Retry-After": "4", "X-Request-ID": "e2e" },
    json: { error: { code: "rate_limited", message: "Wait.", allowance: "search_seconds", request_id: "e2e" } },
  };
  await asked(page, "**/convert/batch?format=json", (route, nth) =>
    nth === 1 ? route.continue() : route.fulfill({ ...used, headers: { ...used.headers, "Retry-After": "60" } }),
  );
  await asked(page, /\/convert\?/, (route, nth) => (nth === 1 ? route.fulfill(used) : route.continue()));
  await page.goto(`/batch?organism=${data.organism}`);
  await appDrawn(page);
  await listField(page).fill(many.join("\n"));
  await convertButton(page).click();
  await expect(progress(page)).toContainText("is used up");
  await page.getByRole("link", { name: /^One identifier/ }).click();
  await page.locator('.convert-form input[name="id"]').fill(data.symbol.identifier);
  await convertButton(page).click();
  const waits = page.getByText(/^Your list is using your share of the server; this is asked again in \d s/);
  await expect(waits).toBeVisible();
  await expect(page.getByRole("alert")).toHaveCount(0);
  await expectAccessible(page);
  await waitForResult(page);
  await expect(waits).toHaveCount(0);
});

test.describe("Convert before the page's code is there", () => {
  const field = (page: Page) => page.locator('.convert-form input[name="id"]');

  test("asks by itself, in the organism of its address", async ({ page }) => {
    await page.route("**/assets/*.js", never);
    await page.goto(`/convert?organism=${data.organism}`, { waitUntil: "commit" });
    await field(page).fill(data.symbol.identifier);
    await field(page).press("Enter");
    // The address alone: the page never loads whole here.
    await page.waitForURL(
      (url) =>
        url.searchParams.get("id") === data.symbol.identifier && url.searchParams.get("organism") === data.organism,
      { waitUntil: "commit" },
    );
    await expect(page.locator(".answer__head")).toContainText(data.symbol.identifier);
  });

  test("the code waits for no face that does not come", async ({ page }) => {
    await page.route("**/*.woff2", never);
    await page.goto(`/convert?organism=${data.organism}`, { waitUntil: "commit" });
    await appDrawn(page);
    await expect(field(page)).toBeEditable();
  });

  test("keeps what is typed, its caret and its place as the code arrives", async ({ page }) => {
    let release: () => void = () => undefined;
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    await page.route("**/assets/*.js", async (route) => {
      await held;
      await route.continue();
    });
    await page.goto(`/convert?organism=${data.organism}`, { waitUntil: "commit" });
    await field(page).click();
    await page.keyboard.type("ABCD");
    await page.keyboard.press("ArrowLeft");
    const place = () => field(page).evaluate((e) => [e.getBoundingClientRect().x, e.getBoundingClientRect().y]);
    const before = await place();
    release();
    await expect(page.locator(".more-settings")).toBeVisible({ timeout: 60_000 });
    await expect(field(page)).toBeFocused();
    await expect(field(page)).toHaveValue("ABCD");
    expect(await field(page).evaluate((e: HTMLInputElement) => e.selectionStart)).toBe(3);
    expect(await place()).toEqual(before);
  });
});

test.describe("a press before the page's code is there", () => {
  /** A page whose code waits until it is let go. */
  async function heldBack(page: Page, address: string): Promise<() => void> {
    let release: () => void = () => undefined;
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    await page.route("**/assets/*.js", async (route) => {
      await held;
      await route.continue();
    });
    await page.goto(address, { waitUntil: "commit" });
    await expect(page.locator(".mast__tools")).toBeVisible();
    return release;
  }
  /** Where a finger would press: the test's own press waits for more than a person does. */
  async function middleOf(control: Locator): Promise<[number, number]> {
    await expect(control).toBeVisible();
    const box = await control.boundingBox();
    return [(box?.x ?? 0) + (box?.width ?? 0) / 2, (box?.y ?? 0) + (box?.height ?? 0) / 2];
  }
  const search = (page: Page) => page.getByRole("button", { name: /^Search/ });

  test("is seen to wait, and is done once the page stands", async ({ page }, info) => {
    const release = await heldBack(page, "/about");
    const pressed = isPhone(info) ? page.getByRole("button", { name: "Menu", exact: true }) : search(page);
    await page.mouse.click(...(await middleOf(pressed)));
    await expect(pressed).toHaveCSS("cursor", "progress");
    release();
    await appDrawn(page);
    // What each opens: the menu's rows, and the search with its field ready.
    if (isPhone(info)) await expect(pressed).toHaveAttribute("aria-expanded", "true");
    else await expect(page.getByRole("dialog").getByRole("combobox")).toBeFocused();
    await expect(page.locator("[data-pressed]")).toHaveCount(0);
  });

  test("on the theme's button goes on from the theme that was chosen before", async ({ page }, info) => {
    test.skip(isPhone(info), "on a phone the theme is a row of the menu");
    await page.addInitScript(() => {
      if (!window.sessionStorage.getItem("once")) window.localStorage.setItem("idtrack-theme", "dark");
      window.sessionStorage.setItem("once", "yes");
    });
    const release = await heldBack(page, "/about");
    await page.mouse.click(...(await middleOf(page.getByRole("button", { name: "Light or dark" }))));
    release();
    await appDrawn(page);
    // After dark comes the system's; after light, dark would.
    await expect(page.locator("html")).toHaveAttribute("data-theme", "system");
  });

  test("the control that the keyboard stands on is the page's own afterwards", async ({ page }) => {
    const release = await heldBack(page, "/about");
    await search(page).focus();
    release();
    await appDrawn(page);
    await expect(search(page)).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page.getByRole("dialog").getByRole("combobox")).toBeFocused();
  });

  test("gives way to the next one, and one that has ended elsewhere is not done", async ({ page }) => {
    const release = await heldBack(page, "/about");
    await page.mouse.click(...(await middleOf(search(page))));
    await page.mouse.click(...(await middleOf(page.getByRole("heading", { level: 1 }))));
    release();
    await appDrawn(page);
    await expect(page.getByRole("dialog")).toHaveCount(0);
  });

  test("under way as the page replaces what was sent is done where it ends", async ({ page }) => {
    const release = await heldBack(page, "/legal");
    await page.mouse.move(...(await middleOf(page.getByRole("link", { name: "Deutsch" }))));
    await page.mouse.down();
    release();
    await appDrawn(page);
    await expect(page).toHaveURL(/\/legal$/);
    await page.mouse.up();
    await expect(page).toHaveURL(/\/legal\/de$/);
    await expect(page.locator("html")).toHaveAttribute("lang", "de");
  });

  test("on the masthead that ends in the moment of that is done too", async ({ page }, info) => {
    // The press ends before the browser has drawn the page that came: Safari does not know yet what stands there.
    await page.addInitScript(() => {
      let at: PointerEventInit | null = null;
      addEventListener("pointerdown", ({ clientX, clientY }) => (at = { clientX, clientY, bubbles: true }), true);
      new MutationObserver((changes) => {
        const came = changes.some(({ addedNodes }) =>
          [...addedNodes].some((node) => node instanceof Element && node.matches("#root > header")),
        );
        const ends = at;
        if (!came || !ends) return;
        at = null;
        queueMicrotask(() => document.getElementById("root")?.dispatchEvent(new PointerEvent("pointerup", ends)));
      }).observe(document, { childList: true, subtree: true });
    });
    const release = await heldBack(page, `/convert?organism=${data.organism}`);
    const pressed = isPhone(info) ? page.getByRole("button", { name: "Menu", exact: true }) : search(page);
    await page.mouse.move(...(await middleOf(pressed)));
    await page.mouse.down();
    release();
    if (isPhone(info)) await expect(pressed).toHaveAttribute("aria-expanded", "true");
    else await expect(page.getByRole("dialog").getByRole("combobox")).toBeFocused();
  });
});

test("a page of text stands as it will stay from the moment its faces are there, before its code", async ({ page }) => {
  let release: () => void = () => undefined;
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route("**/assets/*.js", async (route) => {
    await held;
    await route.continue();
  });
  await page.goto(`/docs/answers?organism=${data.organism}`, { waitUntil: "commit" });
  const identifiers = page.locator("main p :is(.mono, code)");
  await expect(identifiers.first()).toBeVisible();
  // The faces are there (`fonts.ready` waits for the held code too in some browsers).
  await page.waitForFunction(() => {
    const faces = [...document.fonts].map(({ status }) => status);
    return faces.filter((status) => status === "loaded").length >= 3 && !faces.includes("loading");
  });
  const widths = () => identifiers.evaluateAll((all) => all.map((e) => Math.round(e.getBoundingClientRect().width)));
  const before = await widths();
  expect(before.length).toBeGreaterThan(3);
  release();
  await page.waitForLoadState("networkidle");
  // The page's own drawing stands there, and an identifier in its text is as wide as it was.
  await expect(page.locator("main h1")).toBeVisible();
  expect(await widths()).toEqual(before);
});

test.describe("code of which nothing is heard", () => {
  /** The first request of a file never answered, as on a line that died without a word; a new page's is. */
  const silentOnce = (page: Page, glob: string) =>
    asked(page, glob, (route, nth) => (nth === 1 ? never() : route.continue()));

  test("is named as what is missing, and the answer is drawn by a new page once the server answers", async ({
    page,
  }) => {
    await page.clock.install();
    await silentOnce(page, "**/assets/AnswerView*.js");
    await page.goto(`/convert?organism=${data.organism}`);
    // Before the app has taken the page over, Enter sends the form as a page of its own.
    await appDrawn(page);
    await page.locator('.convert-form input[name="id"]').fill(data.symbol.identifier);
    await page.keyboard.press("Enter");
    await expect(page.locator(".answer__waiting")).toContainText("The answer has not come whole yet.", {
      timeout: 15_000,
    });
    await page.clock.fastForward(PART_SILENT_MS);
    await waitForResult(page);
    await expect(page).toHaveURL(new RegExp(`id=${data.symbol.identifier}`));
  });

  test("a list pasted into the first page is there after it", async ({ page }) => {
    await page.clock.install();
    await silentOnce(page, "**/assets/BatchPage*.js");
    await page.goto(`/batch?organism=${data.organism}`, { waitUntil: "commit" });
    const text = data.batch.slice(0, 5).join("\n");
    await listField(page).fill(text);
    // The page's entry runs: it waits for the page's code.
    await page.waitForLoadState("networkidle");
    await page.clock.fastForward(PART_SILENT_MS);
    await expect(convertButton(page)).toBeEnabled({ timeout: 30_000 });
    await expect(listField(page)).toHaveValue(text);
  });
});

test.describe("a list pasted before the page's code is there", () => {
  for (const { path, fields } of [
    { path: "/batch", fields: ["list"] },
    { path: "/join", fields: ["join.a", "join.b"] },
  ])
    test(`${path}: the field is there at once, stays where it is, and what it holds is the page's`, async ({
      page,
    }) => {
      let release: () => void = () => undefined;
      const held = new Promise<void>((resolve) => {
        release = resolve;
      });
      await page.route("**/assets/*.js", async (route) => {
        await held;
        await route.continue();
      });
      await page.goto(`${path}?organism=${data.organism}`, { waitUntil: "commit" });
      const field = (name: string) => page.locator(`textarea[name="${name}"]`);
      const text = data.batch.slice(0, 5).join("\n");
      for (const name of fields) await field(name).fill(`${name === "join.b" ? "NOGENE1\n" : ""}${text}`);
      // The caret stands inside the first line.
      const [first = ""] = fields;
      await field(first).evaluate((e: HTMLTextAreaElement) => {
        e.focus();
        e.setSelectionRange(2, 2);
      });
      const placeOf = (name: string) =>
        field(name).evaluate((e) => {
          const { x, y, width } = e.getBoundingClientRect();
          return [x, y + window.scrollY, width].map(Math.round);
        });
      const before = await placeOf(first);
      await expect(page.locator("main form button").last()).toBeDisabled();
      release();
      await expect(page.locator("main form button[type=submit]")).toBeEnabled({ timeout: 60_000 });
      for (const name of fields)
        await expect(field(name)).toHaveValue(`${name === "join.b" ? "NOGENE1\n" : ""}${text}`);
      await expect(field(first)).toBeFocused();
      expect(await field(first).evaluate((e: HTMLTextAreaElement) => e.selectionStart)).toBe(2);
      expect(await placeOf(first)).toEqual(before);
      // It is read as typed: its names are counted.
      await expect(page.locator(".list-read").first()).toContainText("5 ");
      // Its date is found, or not, and the words of that have their room.
      await page.waitForLoadState("networkidle");
      await expect(page.getByText("Finding when")).toHaveCount(0);
      expect(await placeOf(first)).toEqual(before);
    });

  test("takes the place of an earlier list that comes back into the field as the code arrives", async ({ page }) => {
    await page.goto(`/batch?organism=${data.organism}`);
    await appDrawn(page);
    await listField(page).fill("NOGENE1\nNOGENE2");
    await expect(page.locator(".list-read").first()).toContainText("2 ");
    let release: () => void = () => undefined;
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    await page.route("**/assets/*.js", async (route) => {
      await held;
      await route.continue();
    });
    await page.goto(`/batch?organism=${data.organism}`, { waitUntil: "commit" });
    // The reader stands in an empty field.
    await expect(listField(page)).toHaveValue("");
    await listField(page).focus();
    release();
    await expect(listField(page)).toHaveValue("NOGENE1\nNOGENE2", { timeout: 60_000 });
    await expect(listField(page)).toBeFocused();
    await page.keyboard.insertText(data.batch.slice(0, 5).join("\n"));
    await expect(listField(page)).toHaveValue(data.batch.slice(0, 5).join("\n"));
  });

  test("is kept, as the page says, however long the line is gone before the code comes", async ({ page, context }) => {
    await page.clock.install();
    let gone: () => void = () => undefined;
    const line = new Promise<void>((resolve) => {
      gone = resolve;
    });
    await page.route("**/assets/BatchPage*.js", async (route) => {
      await line;
      await route.abort("internetdisconnected");
    });
    await page.goto(`/batch?organism=${data.organism}`, { waitUntil: "commit" });
    const text = data.batch.slice(0, 5).join("\n");
    await listField(page).fill(text);
    await context.setOffline(true);
    gone();
    await expect(page.getByRole("alert")).toContainText("what you typed is kept", { timeout: 60_000 });
    await page.clock.fastForward(120_000);
    await page.unrouteAll({ behavior: "ignoreErrors" });
    await context.setOffline(false);
    await expect(convertButton(page)).toBeEnabled({ timeout: 60_000 });
    await expect(listField(page)).toHaveValue(text);
  });

  test("the address of a list says that it is opened, and shows no empty form first", async ({ page }) => {
    await page.route("**/assets/*.js", never);
    await page.goto(`/batch?organism=${data.organism}&list=abc`, { waitUntil: "commit" });
    await expect(page.locator("main")).toContainText("Opening the list this browser keeps…");
    await expect(page.locator("textarea")).toHaveCount(0);
  });
});
