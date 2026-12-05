// The load monitor in the masthead and the API page, against the running server: the monitor's reading, its panel by
// keyboard (focus in, Escape out), the state without an answer; the API page listing every endpoint of the server's
// OpenAPI document as a row that opens to its tabs, the document's recorded request as each example, a request sent
// from its console and answered as the API answers it, the curl line of it, and what the page says of the headers.
import { expect, test, type Page, type TestInfo } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { exampleOrganism } from "../src/lib/apiExamples";
import { data, expectAccessible, isPhone, withoutPreload } from "./helpers";

const folder = resolve(
  process.env["E2E_SCREENSHOTS"] ?? join(import.meta.dirname, "..", "test-results", "screenshots"),
);

/** A screenshot of the state, after checking that the page never scrolls sideways. The API page writes the JSON
 *  spelling of types and values on purpose (`integer | null`, a default `true`), so the check of a programming
 *  language's spelling (helpers.ts) does not apply to it. */
async function plainShot(page: Page, info: TestInfo, name: string, fullPage = true) {
  const widths = await page.evaluate(() => [
    document.documentElement.scrollWidth,
    document.documentElement.clientWidth,
  ]);
  expect(widths[0] ?? 0, "the page scrolls sideways").toBeLessThanOrEqual((widths[1] ?? 0) + 1);
  mkdirSync(folder, { recursive: true });
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: join(folder, `${name}--${info.project.name}.png`), fullPage, animations: "disabled" });
}

interface Status {
  workers_alive: number;
  master: unknown;
}

test("the load monitor: a quiet reading, its panel by keyboard, Escape back", async ({ page }, info) => {
  await page.goto(`/convert?organism=${data.organism}`);
  const trigger = page.locator(".load-monitor__trigger");
  await expect(trigger).toBeVisible();
  await expect(trigger).toContainText(/Server load: (ok|busy|memory high|saturated)/i);
  if (isPhone(info)) {
    // On a phone the trigger is the dot alone at rest, a button: nothing of the readings stands beside it or opens on
    // pointing; the panel holds them.
    await expect(trigger.locator(".load-monitor__rest")).toBeHidden();
    await expect(trigger.locator(".load-dot")).toBeVisible();
  } else {
    // From 1280 px both readings stand at rest, in the quiet ink: CPU against the workers' capacity, the memory.
    const rest = trigger.locator(".load-monitor__readings");
    await expect(rest).toBeVisible();
    await expect(rest).toContainText(/CPU\s*\d+\.\d %/);
    await expect(rest).toContainText(/Memory\s*\d+\.\d\d GiB/);
  }
  await trigger.focus();
  await page.keyboard.press("Enter");
  const panel = page.getByRole("dialog", { name: "Server load" });
  await expect(panel).toBeVisible();
  await expect(trigger).toHaveAttribute("aria-expanded", "true");
  // Focus is on the panel's title, and the processes are the server's own.
  await expect(panel.getByRole("heading", { name: "Server load" })).toBeFocused();
  const status = (await (await page.request.get("/api/v1/status")).json()) as Status;
  // At first view the state, CPU and memory; every process one press away.
  // Every part flat under its heading: the drawer opens nothing further.
  await expect(panel.locator("button[aria-expanded], summary")).toHaveCount(0);
  const rows = panel.getByRole("region", { name: "Processes", exact: true }).locator("tbody tr");
  await expect(rows).toHaveCount(status.workers_alive + (status.master ? 1 : 0));
  await expect(panel.getByRole("link", { name: "GET /api/v1/status" })).toHaveAttribute("href", "/api/v1/status");
  // One term a reading: its exact value and its other figures in its tip; the definitions are rows of "How it is
  // measured", no hint beside a label.
  await expect(panel.getByRole("button", { name: /^Hint/ })).toHaveCount(0);
  await expect(panel.locator(".load-figure .exact")).toHaveCount(2);
  await expect(panel.locator(".load-figure .exact__tip").first()).toContainText(
    /cores used, .* of the \d+ cores available/,
  );
  await expect(panel.locator(".load-panel__state")).toContainText(/^(OK\. No work waits\.|Busy|Memory high|Saturated)/);
  await expectAccessible(page);
  await page.waitForTimeout(400);
  await plainShot(page, info, "40-load-panel", false);
  await page.keyboard.press("Escape");
  await expect(panel).toBeHidden();
  await expect(trigger).toBeFocused();
  await expect(trigger).toHaveAttribute("aria-expanded", "false");
});

test("the load monitor without an answer of /status says so, and never shows a value", async ({ page }, info) => {
  await page.route("**/api/v1/status", (route) => route.abort());
  await page.goto(`/convert?organism=${data.organism}`);
  const trigger = page.locator(".load-monitor__trigger");
  await expect(trigger).toContainText("unreachable");
  await expect(trigger).not.toContainText("GiB");
  await trigger.click();
  const panel = page.getByRole("dialog", { name: "Server load" });
  // The state's line, then one quiet line of the times, no box; the fact is said once.
  await expect(panel.locator(".load-panel__state")).toContainText("Unreachable. No answer from /status.");
  await expect(panel.locator(".load-panel__notice")).toHaveText(
    /^Asked at \d\d:\d\d:\d\d · asks again at \d\d:\d\d:\d\d$/,
  );
  await expect(panel.locator(".notice")).toHaveCount(0);
  await expect(panel).not.toContainText("GiB");
  await expectAccessible(page);
  await plainShot(page, info, "41-load-unreachable", false);
});

/** Boxes that overlap by more than half a pixel, pairwise. */
async function overlaps(page: Page, selector: string): Promise<string[]> {
  return page.evaluate((sel) => {
    const boxes = [...document.querySelectorAll(sel)]
      .map((e) => ({ text: e.textContent, r: e.getBoundingClientRect() }))
      .filter((b) => b.r.width > 0);
    const out: string[] = [];
    for (let i = 0; i < boxes.length; i++)
      for (let j = i + 1; j < boxes.length; j++) {
        const a = boxes[i]?.r;
        const b = boxes[j]?.r;
        if (!a || !b) continue;
        const x = Math.min(a.right, b.right) - Math.max(a.left, b.left);
        const y = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
        if (x > 0.5 && y > 0.5) out.push(`${boxes[i]?.text} / ${boxes[j]?.text}`);
      }
    return out;
  }, selector);
}

test("the load monitor says a reading is late while /status waits, and never shows it as current", async ({ page }) => {
  let hold = false;
  await page.route("**/api/v1/status", async (route) => {
    if (hold) await new Promise((r) => setTimeout(r, 12_000));
    await route.continue().catch(() => undefined);
  });
  await page.goto(`/convert?organism=${data.organism}`);
  const trigger = page.locator(".load-monitor__trigger");
  await expect(trigger).toHaveAccessibleName(
    /Server load: (ok|busy|memory high|saturated)\. CPU .* of the workers' capacity, memory .* GiB/,
  );
  hold = true;
  await trigger.click();
  const panel = page.getByRole("dialog", { name: "Server load" });
  await expect(trigger).toHaveAccessibleName(
    /^Server load: late, no answer from \/status since \d\d:\d\d:\d\d; the last reading, at /,
    {
      timeout: 15_000,
    },
  );
  await expect(panel.locator(".load-panel__notice")).toHaveText(
    /^Asked at \d\d:\d\d:\d\d · the last answer at \d\d:\d\d:\d\d$/,
  );
  // No figure counts up in the masthead while the reading is late.
  await expect(trigger.locator(".load-monitor__word")).toHaveText("late");
});

test("the load monitor waits a refusal's Retry-After, and tells an unreadable answer from none", async ({ page }) => {
  let asked = 0;
  let mode: "refuse" | "garbled" = "refuse";
  await page.route("**/api/v1/status", async (route) => {
    asked += 1;
    if (mode === "refuse")
      await route.fulfill({
        status: 429,
        headers: { "content-type": "application/json", "retry-after": "40", "x-request-id": "t" },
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
    else
      await route.fulfill({
        status: 200,
        headers: { "content-type": "application/json", "x-request-id": "t" },
        body: "{not json",
      });
  });
  await page.goto("/method");
  const trigger = page.locator(".load-monitor__trigger");
  await expect(trigger).toHaveAccessibleName(/^Server load: refused\./);
  await trigger.click();
  const before = asked;
  await page.waitForTimeout(12_000);
  // Open, the panel would ask every 5 s; the refusal named 40 s.
  expect(asked - before).toBe(0);
  await expect(page.getByRole("dialog", { name: "Server load" })).toContainText("Retry-After");
  await page.keyboard.press("Escape");
  mode = "garbled";
  await page.reload();
  await expect(trigger).toHaveAccessibleName(/^Server load: unreadable\./);
});

test("the load panel on a phone: each process a card under its name, the latency's labels apart", async ({
  page,
}, info) => {
  test.skip(!isPhone(info), "the cards and the narrow strip are the phone's");
  await page.route("**/api/v1/status", async (route) => {
    const response = await route.fetch();
    const body = (await response.json()) as { requests: { latency: Record<string, number> } };
    Object.assign(body.requests.latency, { p50_ms: 1.7, p95_ms: 48, p99_ms: 210, max_ms: 640 });
    await route.fulfill({ response, body: JSON.stringify(body) });
  });
  await page.goto(`/convert?organism=${data.organism}`);
  await page.locator(".load-monitor__trigger").click();
  const panel = page.getByRole("dialog", { name: "Server load" });
  await expect(panel.locator(".load-table__process").first()).toBeVisible();
  // The process's name stands on a line of its own, above its first value.
  const placed = await panel.locator(".load-table tbody tr").evaluateAll((rows) =>
    rows.map((row) => {
      const name = row.querySelector("th")?.getBoundingClientRect();
      const first = row.querySelector("td")?.getBoundingClientRect();
      return name && first ? first.top - name.bottom : -1;
    }),
  );
  for (const gap of placed) expect(gap).toBeGreaterThanOrEqual(0);
  await panel.locator(".latency-strip").scrollIntoViewIfNeeded();
  expect(await overlaps(page, ".latency-strip__decade")).toEqual([]);
  expect(await overlaps(page, ".latency-strip__name")).toEqual([]);
});

interface OpenApi {
  paths: Record<string, Record<string, OpenApiOperation>>;
  components?: { responses?: Record<string, OpenApiResponse> };
}

interface OpenApiResponse {
  $ref?: string;
  headers?: Record<string, unknown>;
  "x-error-codes"?: string[];
  content?: Record<string, { example?: unknown }>;
}

interface OpenApiOperation {
  description?: string;
  parameters?: { name: string; example?: unknown }[];
  requestBody?: { content: Record<string, { example?: unknown }> };
  responses: Record<string, OpenApiResponse>;
}

async function openApi(page: Page): Promise<OpenApi> {
  return (await (await page.request.get("/api/v1/openapi.json")).json()) as OpenApi;
}

/** An endpoint's row, opened to its reference (a press on the row). */
async function openEndpoint(page: Page, anchor: string) {
  const endpoint = page.locator(`#${anchor}`);
  const toggle = endpoint.locator(".endpoint__toggle");
  if ((await toggle.getAttribute("aria-expanded")) !== "true") await toggle.click();
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
  return endpoint;
}

/** A row of "Using the API" opened (conventions, reading, programs, errors). */
async function openGuide(page: Page, id: string) {
  const summary = page.locator(`#${id} > .expandable > .expandable__summary`);
  if ((await summary.getAttribute("aria-expanded")) !== "true") await summary.click();
  await expect(summary).toHaveAttribute("aria-expanded", "true");
}

test("the API page: a first request above all, its request on its drawing's line, the rules for reading an answer", async ({
  page,
}, info) => {
  await page.goto("/developers");
  const first = page.locator("#first-request");
  // No code on the first screen: the request is written on the line of its drawing; its code in four languages is
  // the convert endpoint's Try it.
  await expect(first.locator("pre")).toHaveCount(0);
  // Sent from the keyboard (once the page knows what to ask: the button is no longer held inert), the button keeps
  // the focus while it asks and after the answer has come.
  await expect(first.locator(".api-first__run[inert]")).toHaveCount(0);
  const send = first.getByRole("button", { name: "Send it" });
  await send.focus();
  await page.keyboard.press("Enter");
  // A success's status line says what it answers; its status word says the 200.
  await expect(first.getByRole("status")).toContainText(/^status converted, best \S+/);
  await expect(first.getByRole("button", { name: "Send it" })).toBeFocused();
  // Reading an answer: its rules whole, and the recorded answer annotated, flat in the one row opened.
  await openGuide(page, "reading");
  const reading = page.locator("#reading");
  await expect(reading.locator(".api-reading__list li").first()).toBeVisible();
  expect(await reading.locator(".api-reading__list li").count()).toBeGreaterThanOrEqual(5);
  await expect(reading.locator(".api-annotated__row").first()).toBeVisible();
  await expect(reading.locator(".expandable__body").locator("details, button[aria-expanded]")).toHaveCount(0);
  // The conventions are headed parts of their one row; the bounds are the contract's literals as it writes them.
  await openGuide(page, "conventions");
  await expect(page.locator(".api-bounds")).toContainText("rate_per_minute");
  const tall = await page
    .locator(".api-bounds__row")
    .evaluateAll((rows) => rows.map((r) => r.getBoundingClientRect().height).filter((h) => h > 240));
  expect(tall).toEqual([]);
  if (isPhone(info)) {
    // The contents are a bar under the head that scrolls with the page: nothing stays over the rows on a phone, and
    // it says no count the page says elsewhere.
    const bar = page.locator("details.api-contents > summary");
    await expect(bar).toBeVisible();
    await expect(bar).toHaveText("On this page");
    // A fold looks like a fold at every width: every summary the phone shows begins with the chevron.
    const bare = await page
      .locator("summary")
      .filter({ visible: true })
      .evaluateAll((all) =>
        all.filter((s) => !s.firstElementChild?.classList.contains("fold__chevron")).map((s) => s.textContent.trim()),
      );
    expect(bare).toEqual([]);
    await page.evaluate(() => {
      window.scrollBy(0, 2000);
    });
    await expect(bar).not.toBeInViewport();
    // A folded row's summary is whole, never cut with an ellipsis.
    const cut = await page
      .locator(".endpoint:not(.endpoint--open) .endpoint__summary")
      .evaluateAll((all) => all.filter((p) => p.scrollWidth > p.clientWidth + 1).map((p) => p.textContent));
    expect(cut).toEqual([]);
  }
});

interface Step {
  kind: string;
}
interface Answer {
  candidates: { best: boolean; path: number[]; final_path: number[] }[];
  path: { steps: Step[] } | null;
}

/** The graph's first showcase case as the first request asks it; where the graph's showcase holds none (the cut
 *  graph's: its showcase was checked on another graph), a case of this graph is put in its place, so that the first
 *  request has a path to draw. */
async function firstCase(page: Page): Promise<{ identifier: string; from_release?: number | null }> {
  const queries = (await (await page.request.get(`/api/v1/organisms/${data.organism}/showcase/queries`)).json()) as {
    cases: { query: { identifier: string; from_release?: number | null } }[];
  };
  const held = queries.cases[0]?.query;
  if (held) return held;
  const query = {
    identifier: data.backward.identifier,
    from_release: null,
    to_release: data.backward.to ?? null,
    to_database: null,
    explain: true,
  };
  await page.route(`**/api/v1/organisms/${data.organism}/showcase/queries`, async (route) => {
    const response = await route.fetch();
    const body = (await response.json()) as Record<string, unknown>;
    await route.fulfill({
      response,
      body: JSON.stringify({ ...body, cases: [{ query, kind: "split", notes: [] }] }),
    });
  });
  return query;
}

test("the first request's section is busy while Send it waits, and only then", async ({ page }) => {
  await page.goto(`/developers?organism=${data.organism}`);
  const first = page.locator("section#first-request");
  await expect(first).toHaveAttribute("aria-busy", "false");
  let release: () => void = () => undefined;
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(CONVERT_ASKED, async (route) => {
    await held;
    await route.continue();
  });
  await first.getByRole("button", { name: "Send it" }).click();
  await expect(first).toHaveAttribute("aria-busy", "true");
  release();
  await expect(first).toHaveAttribute("aria-busy", "false");
  await expect(first.locator(".api-first__status, .json, pre").first()).toBeVisible();
});

/** What the first screen holds of the page's own content (the masthead and the footer apart), as the first-sight
 *  counting rule counts it: its words (every run between spaces with a letter or a digit), its numbers (the runs that
 *  are a number) and its controls (every visible element a press or the keyboard reaches). */
async function firstScreen(page: Page): Promise<{ words: number; numbers: number; controls: number }> {
  return page.evaluate(() => {
    const root = document.querySelector("main") ?? document.body;
    const seen = (r: DOMRect) => r.width > 0 && r.height > 0 && r.top < innerHeight && r.bottom > 0;
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    let words = 0;
    let numbers = 0;
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const parent = node.parentElement;
      if (!parent || parent.closest(".visually-hidden, svg, header.mast, footer.foot")) continue;
      const style = getComputedStyle(parent);
      if (style.visibility === "hidden" || style.display === "none") continue;
      const range = document.createRange();
      range.selectNodeContents(node);
      if (!seen(range.getBoundingClientRect())) continue;
      const runs = (node.textContent ?? "").split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w));
      words += runs.length;
      numbers += runs.filter((w) => /^[(]?\d[\d,.]*[)]?[,.:;]?$/.test(w)).length;
    }
    const controls = [
      ...root.querySelectorAll("a[href], button, summary, input, select, textarea, [tabindex='0']"),
    ].filter((e) => !e.closest("header.mast, footer.foot") && seen(e.getBoundingClientRect())).length;
    return { words, numbers, controls };
  });
}

test("the page's first screen stays inside its limits on a wide screen and on a phone", async ({ page }, info) => {
  test.skip(!info.project.name.endsWith("light"), "the counts are the same in both themes");
  await page.goto(`/developers?organism=${data.organism}`);
  await expect(page.locator("#first-request .api-first__sentence")).toBeVisible();
  await page.waitForTimeout(500);
  const counts = await firstScreen(page);
  const phone = isPhone(info);
  expect(counts.words).toBeLessThanOrEqual(phone ? 55 : 100);
  expect(counts.numbers).toBeLessThanOrEqual(16);
  expect(counts.controls).toBeLessThanOrEqual(10);
});

test("the first request's answer is drawn: still before it is sent, then in ink beside its JSON, each knot its lines", async ({
  page,
}, info) => {
  const asked = await firstCase(page);
  await page.goto(`/developers?organism=${data.organism}`);
  const first = page.locator("#first-request");
  await expect(first.locator(".api-first__sentence")).toContainText(`Convert ${asked.identifier}`);
  await expect(first.locator(".api-first__sentence")).toContainText("with its path");
  // Before it is sent: the recorded answer of the same request drawn still (where the graph's showcase holds it), its
  // request on the plate's line, its Key first on that line.
  const plate = first.locator("figure.plate");
  const request = plate.locator(".plate__request");
  if (await plate.count()) {
    await expect(plate.locator("svg.pd")).toHaveClass(/pd--context/);
    await expect(plate.locator("figcaption > :first-child")).toHaveClass(/plate__key/);
    await expect(request).toContainText(`identifier=${asked.identifier}`);
  }
  // The page sends exactly the request the plate names (beside it, where that names its release, the same without it:
  // the drawing is the answer of the request named, read at its release).
  const readAt = asked.from_release === undefined || asked.from_release === null ? null : String(asked.from_release);
  const sent = page.waitForResponse(
    (r) =>
      CONVERT_ASKED.test(r.url()) &&
      new URL(r.url()).searchParams.get("identifier") === asked.identifier &&
      new URL(r.url()).searchParams.get("explain") === "true" &&
      (new URL(r.url()).searchParams.get("from_release") ?? null) === readAt,
  );
  await first.getByRole("button", { name: "Send it" }).click();
  const response = await sent;
  // The drawing's knots are the steps of the answer shown: the best candidate's path, then its final path.
  const answer = (await response.json()) as Answer;
  const best = answer.candidates.find((c) => c.best);
  const order = best ? [...best.path, ...best.final_path] : [];
  expect(order.length).toBeGreaterThan(1);
  const drawing = first.locator(".drawn__figure svg.pd");
  await expect(drawing).toHaveClass(/pd--ink/);
  const knots = first.locator(".drawn__figure .pd-knot");
  const held = (await knots.evaluateAll((ks) => ks.map((k) => k.getAttribute("data-steps") ?? ""))).flatMap((s) =>
    s.split(" ").filter(Boolean).map(Number),
  );
  expect(held).toEqual(order.map((_, i) => i));
  // Pointing at a knot shows its reading and marks exactly its step's lines (those lines are its step's object).
  await drawing.scrollIntoViewIfNeeded();
  for (let k = 0; k < (await knots.count()); k++) {
    const step = await knots.nth(k).getAttribute("data-step");
    if (step === null || step === "") continue;
    const marked = Number(step);
    // A step the path takes twice is one object of the JSON, whose lines are its first knot's.
    if (order.indexOf(order[marked] ?? -1) !== marked) continue;
    const box = await knots.nth(k).boundingBox();
    if (!box) throw new Error(`knot ${String(k)} not drawn`);
    if (isPhone(info)) await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
    else await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    const lines = first.locator(".drawn__line[data-marked]");
    await expect(lines.first()).toBeVisible();
    // The lines' numbers stand in the gutter, outside the text.
    const text = (await lines.allInnerTexts()).join("\n").replace(/,\s*$/, "");
    expect(JSON.parse(text)).toEqual(answer.path?.steps[order[marked] ?? -1]);
  }
  // A step's lines pointed at ring its knot.
  if (!isPhone(info)) {
    await first.locator(".drawn__line[data-knot]").first().hover();
    await expect(first.locator(".drawn__figure .pd-ring")).toHaveCount(1);
    await page.mouse.move(0, 0);
    await expect(first.locator(".drawn__figure .pd-ring")).toHaveCount(0);
  }
  // By keyboard the drawing is one tab stop; the arrow keys go along the walk, Escape clears the mark.
  await drawing.focus();
  await page.keyboard.press("Home");
  const withStep = (await knots.evaluateAll((ks) => ks.map((k) => k.getAttribute("data-step") ?? ""))).findIndex(
    (s) => s !== "",
  );
  for (let i = 0; i < withStep; i++) await page.keyboard.press("ArrowRight");
  await expect(first.locator(".drawn__line[data-marked]").first()).toBeInViewport();
  await expect(first.locator(".drawn__note")).toContainText(`of ${String(order.length)}`);
  await page.keyboard.press("Escape");
  await expect(first.locator(".drawn__line[data-marked]")).toHaveCount(0);
  await expectAccessible(page);
});

/** A conversion's request (`GET …/organisms/<organism>/convert?…`), not the endpoints beside it. */
const CONVERT_ASKED = /\/api\/v1\/organisms\/[^/]+\/convert\?/;

/** The masthead's wait, read over a stretch of time: "on" or "off" at each sample. */
async function waitSamples(page: Page, samples: number, every: number): Promise<string[]> {
  const seen: string[] = [];
  for (let i = 0; i < samples; i++) {
    seen.push((await page.locator(".mast__wait").getAttribute("data-wait")) ?? "off");
    await page.waitForTimeout(every);
  }
  return seen;
}

test("the page's wait is its requests': a place held for a document that failed waits for nothing", async ({
  page,
}) => {
  // The document is refused (a fault the page does not ask again by itself); its places say so and hold no wait.
  await page.route("**/api/v1/openapi.json", (route) =>
    route.fulfill({
      status: 500,
      contentType: "application/json",
      body: JSON.stringify({ error: { code: "internal_error", message: "stub", request_id: "r" } }),
    }),
  );
  await page.goto("/developers#conventions");
  const conventions = page.locator("#conventions");
  await expect(conventions).toContainText("The headers could not be read: the request of /api/v1/openapi.json failed");
  await expect(page.locator(".skeleton")).toHaveCount(0);
  expect(await waitSamples(page, 4, 500)).toEqual(["off", "off", "off", "off"]);
  await expectAccessible(page);
});

test("the first request is cancelled when the page is left: the next page shows no wait of it", async ({ page }) => {
  await page.goto(`/developers?organism=${data.organism}`);
  const first = page.locator("#first-request");
  const send = first.getByRole("button", { name: "Send it" });
  await expect(send).not.toHaveAttribute("aria-disabled");
  // The conversions held 8 s: the page leaves before they answer.
  await page.route(CONVERT_ASKED, async (route) => {
    await new Promise((done) => setTimeout(done, 8000));
    await route.continue().catch(() => undefined);
  });
  await send.click();
  await expect(page.locator(".mast__wait")).toHaveAttribute("data-wait", "on");
  // Left as a link of the site leaves it (the masthead's link is in the drawer on a phone): the router's move.
  await page.evaluate(() => {
    window.history.pushState(null, "", "/method");
    window.dispatchEvent(new PopStateEvent("popstate"));
  });
  await expect(page.locator("#first-request")).toHaveCount(0);
  await page.waitForTimeout(1000);
  expect(await waitSamples(page, 3, 500)).toEqual(["off", "off", "off"]);
});

test("the first request says what came where its answer cannot be read, and what to do where none came", async ({
  page,
}) => {
  await page.goto(`/developers?organism=${data.organism}`);
  const first = page.locator("#first-request");
  const send = first.getByRole("button", { name: "Send it" });
  await expect(send).not.toHaveAttribute("aria-disabled");
  // An answer that is not JSON: its status and size, and where to see it as sent.
  await page.route(CONVERT_ASKED, (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: '{"query_id":' }),
  );
  await send.click();
  await expect(first.getByRole("status")).toHaveText("The answer is not JSON (200, 12 bytes); see it as sent below.");
  await expect(first.getByText("The whole answer, as sent")).toBeVisible();
  // No answer at all: said, with the next step.
  await page.unroute(CONVERT_ASKED);
  await page.route(CONVERT_ASKED, (route) => route.abort("connectionrefused"));
  await send.click();
  await expect(first.getByRole("status")).toHaveText("No answer came from the server; press Send it to ask again.");
  // The route lifted, the same press answers.
  await page.unroute(CONVERT_ASKED);
  await send.click();
  await expect(first.getByRole("status")).toContainText(/^status \w+/);
  await expectAccessible(page);
});

test("an opened endpoint is one flat reference: its parts headed, nothing in it folded again", async ({ page }) => {
  await page.goto(`/developers?organism=${data.organism}#get-organisms-organism-convert`);
  const endpoint = page.locator("#get-organisms-organism-convert");
  await expect(endpoint.locator(".endpoint__toggle")).toHaveAttribute("aria-expanded", "true");
  const body = endpoint.locator(".endpoint__body");
  await expect(body.locator(".endpoint__part-title")).toHaveText([
    "About",
    "Try it",
    "Response",
    /^(The recorded answer of this request|A recorded answer)$/,
  ]);
  await expect(body.locator('details, [role="tablist"], button[aria-expanded], .menu__trigger')).toHaveCount(0);
  // Its answer's schema is a link to the page's Schemas, where it is written once, its row opened there.
  const link = body.locator('a[href="#schema-ConversionResult"]').first();
  await link.click();
  await expect(page.locator("#schema-ConversionResult .expandable__summary")).toHaveAttribute("aria-expanded", "true");
  await expect(page.locator("#schema-ConversionResult")).toBeInViewport();
  await expectAccessible(page);
});

test("the API page's contents mark the entry just followed, and open it", async ({ page }, info) => {
  test.skip(isPhone(info), "the contents beside the reference are a wide screen's");
  await page.goto("/developers");
  const document = await openApi(page);
  const count = Object.values(document.paths).reduce((n, item) => n + Object.keys(item).length, 0);
  await expect(page.locator("article.endpoint")).toHaveCount(count); // every endpoint drawn
  const toc = page.getByRole("navigation", { name: "On this page" }).first();
  // At first sight the contents are three entries: Using the API, Endpoints, For programs (the recipes among them).
  await expect(toc.locator(":scope > details > summary, :scope > a")).toHaveText([
    /^Using the API/,
    /^Endpoints/,
    /^For programs/,
  ]);
  // A group's links start where its name's words do, after its chevron.
  await toc.locator(":scope > details > summary", { hasText: "For programs" }).click();
  const starts = await toc.locator(":scope > details > summary, :scope > details > a").evaluateAll((all) =>
    all.map((e) => {
      // The left edge of the entry's first letter.
      const walker = globalThis.document.createTreeWalker(e, NodeFilter.SHOW_TEXT, {
        acceptNode: (n) => (/\S/.test(n.textContent ?? "") ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP),
      });
      const text = walker.nextNode();
      if (!text) return -1;
      const range = globalThis.document.createRange();
      const offset = (text.textContent ?? "").search(/\S/);
      range.setStart(text, offset);
      range.setEnd(text, offset + 1);
      return Math.round(range.getBoundingClientRect().left);
    }),
  );
  expect(new Set(starts).size, `the entries' words start at ${starts.join(", ")}`).toBe(1);
  for (const [name, id, groups] of [
    ["Reading an answer", "reading", ["Using the API"]],
    ["Conversion", "group-conversion", ["Endpoints"]],
    ["Error codes", "errors", ["Using the API"]],
    ["Names", "group-names", ["Endpoints"]],
  ] as const) {
    // A group is folded in the contents until one of its entries is read: opened here.
    for (const group of groups) {
      const details = toc.locator("details", { has: page.locator(":scope > summary", { hasText: group }) }).last();
      if (!(await details.evaluate((d) => (d as HTMLDetailsElement).open)))
        await details.locator(":scope > summary").click();
    }
    const link = toc.locator(`a[href="#${id}"]`);
    await link.click();
    await expect(link, `following ${name}`).toHaveAttribute("aria-current", "location");
    expect(await toc.locator('[aria-current="location"]').count()).toBe(1);
    // What was followed is open (a row of Using the API; a group's section has nothing to open).
    if (!id.startsWith("group-"))
      await expect(page.locator(`#${id} > .expandable > .expandable__summary`)).toHaveAttribute(
        "aria-expanded",
        "true",
      );
    // Every target lands at one offset below the masthead, sections and endpoints alike.
    const top = await page.locator(`#${id}`).evaluate((e) => Math.round(e.getBoundingClientRect().top));
    const masthead = await page.locator(".mast").evaluate((e) => Math.round(e.getBoundingClientRect().bottom));
    expect(top - masthead, name).toBeGreaterThanOrEqual(0);
    expect(top - masthead, name).toBeLessThanOrEqual(24);
  }
  // The last entry: the page ends before Recipes reaches the line, and the entry followed is still the one marked.
  const programs = toc.locator(":scope > details", {
    has: page.locator(":scope > summary", { hasText: "For programs" }),
  });
  if (!(await programs.evaluate((d) => (d as HTMLDetailsElement).open)))
    await programs.locator(":scope > summary").click();
  const recipes = toc.locator('a[href="#recipes"]');
  await recipes.click();
  await expect(recipes).toHaveAttribute("aria-current", "location");
  expect(await toc.locator('[aria-current="location"]').count()).toBe(1);
  // The contents say no count (the counts are the reference's, beside each list).
  await expect(toc.locator(":scope > details > summary .api-toc__count")).toHaveCount(0);
});

test("the contents are one level deep: an endpoint read marks its group's link, and no group holds a group", async ({
  page,
}, info) => {
  test.skip(isPhone(info), "the contents beside the reference are a wide screen's");
  await page.goto("/developers#get-organisms-organism-convert");
  const toc = page.getByRole("navigation", { name: "On this page" }).first();
  const endpoints = toc.locator(":scope > details", {
    has: page.locator(":scope > summary", { hasText: "Endpoints" }),
  });
  await expect(endpoints).toHaveAttribute("open", "");
  // The groups are links to their sections, the one whose endpoint is read marked; no endpoint is listed here.
  await expect(endpoints.locator('a[href="#group-conversion"]')).toHaveAttribute("aria-current", "location");
  await expect(endpoints.locator('[aria-current="location"]')).toHaveCount(1);
  await expect(endpoints.locator('a[href^="#get-"], a[href^="#post-"]')).toHaveCount(0);
  await expect(toc.locator("details details")).toHaveCount(0);
});

test("each endpoint is one row that opens to its reference; an address names one and opens it", async ({
  page,
}, info) => {
  await page.goto("/developers#get-organisms-organism-names-of");
  const named = page.locator("#get-organisms-organism-names-of");
  await expect(named.locator(".endpoint__toggle")).toHaveAttribute("aria-expanded", "true");
  await expect(named).toBeInViewport();
  await expect(named.locator(".endpoint__part-title").first()).toHaveText("About");
  await expect(named.locator(".endpoint__body")).toContainText("gene");
  // Every other row is folded: its method, path, summary, and no console.
  const rows = page.locator("article.endpoint");
  expect(await page.locator(".endpoint__toggle[aria-expanded='true']").count()).toBe(1);
  expect(await page.locator("form.tryit").count()).toBe(1);
  const heights = await rows.evaluateAll((all) =>
    all.filter((a) => !a.classList.contains("endpoint--open")).map((a) => a.getBoundingClientRect().height),
  );
  for (const h of heights) expect(h).toBeLessThan(isPhone(info) ? 130 : 80);
  // A second row opened: on a phone the first folds (one console at a time), on a wide screen both stay.
  await openEndpoint(page, "get-organisms-organism-convert");
  await expect(page.locator("form.tryit")).toHaveCount(isPhone(info) ? 1 : 2);
  await expect(named.locator(".endpoint__toggle")).toHaveAttribute("aria-expanded", isPhone(info) ? "false" : "true");
  await expectAccessible(page);
});

test("an endpoint's row is kept in the address; arriving there opens it, its button focused", async ({ page }) => {
  await page.goto("/developers");
  const anchor = "get-organisms-organism-convert";
  await openEndpoint(page, anchor);
  await expect(page).toHaveURL(new RegExp(`#${anchor}$`));
  await page.reload();
  const again = page.locator(`#${anchor}`);
  await expect(again.locator(".endpoint__toggle")).toHaveAttribute("aria-expanded", "true");
  // The row's own button holds the focus, with no ring drawn around the article.
  await expect(again.locator(".endpoint__toggle")).toBeFocused();
  expect(await again.evaluate((e) => getComputedStyle(e).outlineStyle)).toBe("none");
  expect(await again.locator(".endpoint__toggle").evaluate((e) => getComputedStyle(e).outlineStyle)).toBe("none");
  await expect(again).toBeInViewport();
  // Folded, the row leaves the address.
  await again.locator(".endpoint__toggle").click();
  await expect(page).toHaveURL(/\/developers(\?[^#]*)?$/);
  // A row of Using the API is kept too.
  await openGuide(page, "errors");
  await expect(page).toHaveURL(/#errors$/);
  // A row of Using the API arrives the same way: its summary focused, no ring round it or its row.
  for (const row of ["conventions", "errors"]) {
    await page.goto(`/developers#${row}`);
    const summary = page.locator(`#${row} > .expandable > .expandable__summary`);
    await expect(summary).toHaveAttribute("aria-expanded", "true");
    await expect(summary).toBeFocused();
    for (const element of [summary, page.locator(`#${row}`)])
      expect(await element.evaluate((e) => getComputedStyle(e).outlineStyle), row).toBe("none");
  }
});

test("an endpoint's About: its description whole, its parameters one table, the required first", async ({ page }) => {
  await page.goto("/developers");
  const endpoint = await openEndpoint(page, "get-organisms-organism-convert");
  const document = await openApi(page);
  const operation = document.paths["/api/v1/organisms/{organism}/convert"]?.["get"];
  await expect(endpoint.locator(".endpoint__description")).toContainText(
    (operation?.description ?? "").replace(/`/g, "").slice(-40),
  );
  const parameters = (operation?.parameters ?? []) as { name: string; required?: boolean }[];
  const rows = endpoint.locator("table.params tbody tr");
  await expect(rows).toHaveCount(parameters.length);
  const names = (await rows.locator("th").allInnerTexts()).map((t) => t.replace(/ required$/, "").trim());
  const required = parameters.filter((p) => p.required).map((p) => p.name);
  expect(names.slice(0, required.length).sort()).toEqual([...required].sort());
});

test("an endpoint's Response names its answer's schema, written once in Schemas, and every header of each status", async ({
  page,
}, info) => {
  await page.goto("/developers");
  const document = await openApi(page);
  // An opened endpoint stays bounded without its answer's fields (the longest, convert, measured): at most four
  // screens wide and seven on a phone, where its parameters' table is about half of it.
  const convert = await openEndpoint(page, "get-organisms-organism-convert");
  const tall = await convert.evaluate((e) => e.getBoundingClientRect().height);
  const screens = isPhone(info) ? 7 : 4;
  expect(tall).toBeLessThan(screens * (page.viewportSize()?.height ?? 900));
  const anchor = "post-organisms-organism-convert-batch";
  const endpoint = await openEndpoint(page, anchor);
  // Response names the answer's schema and links it to Schemas; its fields are not written again in the endpoint.
  const response = endpoint.locator(".endpoint__part").filter({ has: page.locator("h4", { hasText: /^Response$/ }) });
  await expect(response.locator(".schema__fields")).toHaveCount(0);
  const schema = response.getByRole("link", { name: "BatchResponse" });
  await expect(schema).toHaveAttribute("href", "#schema-BatchResponse");
  await expect(response).toContainText("fields, in Schemas");
  // Every header the document declares for each of the endpoint's answers is named in its answers.
  const answers = document.paths["/api/v1/organisms/{organism}/convert/batch"]?.["post"]?.responses ?? {};
  const names = new Set<string>();
  for (const given of Object.values(answers)) {
    const answer = given.$ref ? document.components?.responses?.[given.$ref.split("/").pop() ?? ""] : given;
    for (const name of Object.keys(answer?.headers ?? {})) names.add(name);
  }
  expect(names.size).toBeGreaterThan(3);
  const answersList = endpoint.locator(".answers-list");
  for (const name of names)
    await expect(answersList.locator(".api-headers__item", { hasText: name }).first()).toBeVisible();
  // What each says is written once, under Conventions, Headers (linked from the answers).
  await answersList.getByRole("link", { name: "Conventions, Headers" }).click();
  // Conventions, Headers: each header of the document with what it says and which answers carry it.
  const list = page.locator(".api-header-list");
  for (const name of [
    "X-Request-ID",
    "Server-Timing",
    "ETag",
    "Retry-After",
    "Idtrack-Version",
    "Idtrack-Graph-Digest",
  ])
    await expect(list).toContainText(name);
  await expect(page.locator("#conventions")).toContainText("X-Request-ID and Server-Timing on every answer");
  await expectAccessible(page);
});

test("the first request's reading without its release, where it differs, opens in the console", async ({ page }) => {
  // The document's recorded request of convert set to one this server answers, read at the graph's last release (the
  // first request of a graph whose showcase holds no case); the same request without from_release is answered here as
  // a tie, so that the line has something to say.
  await page.route(`**/api/v1/organisms/${data.organism}/showcase/queries`, async (route) => {
    const response = await route.fetch();
    const body = (await response.json()) as Record<string, unknown>;
    await route.fulfill({ response, body: JSON.stringify({ ...body, cases: [] }) });
  });
  const organism = (
    (await (await page.request.get(`/api/v1/organisms/${data.organism}`)).json()) as { releases: number[] }
  ).releases;
  const release = String(organism[organism.length - 1] ?? 115);
  await page.route("**/api/v1/openapi.json", async (route) => {
    const response = await route.fetch();
    const document = (await response.json()) as OpenApi;
    const values: Record<string, unknown> = {
      organism: data.organism,
      identifier: data.symbol.identifier,
      from_release: Number(release),
    };
    for (const p of document.paths["/api/v1/organisms/{organism}/convert"]?.["get"]?.parameters ?? [])
      p.example = values[p.name];
    await route.fulfill({ response, body: JSON.stringify(document) });
  });
  await page.route(/\/api\/v1\/organisms\/[^/]+\/convert\?/, async (route) => {
    const url = new URL(route.request().url());
    const response = await route.fetch();
    if (url.searchParams.has("from_release")) return route.fulfill({ response });
    const body = (await response.json()) as { status: string; candidates: { best: boolean; target: string }[] };
    body.status = "tie";
    body.candidates = [
      { ...body.candidates[0], best: true, target: "ONE" },
      { ...body.candidates[0], best: true, target: "TWO" },
    ];
    await route.fulfill({ response, body: JSON.stringify(body) });
  });
  await page.goto(`/developers?organism=${data.organism}`);
  const first = page.locator("#first-request");
  await expect(first).toContainText(`read at release ${release}`);
  await first.getByRole("button", { name: "Send it" }).click();
  await expect(first.getByRole("status")).toContainText(/^status \S+/);
  const other = first.locator(".api-first__other");
  await expect(other).toHaveText(/^Without from_release: status tie, best ONE, TWO\. Open it in Try it$/);
  await other.getByRole("button", { name: "Open it in Try it" }).click();
  const endpoint = page.locator("#get-organisms-organism-convert");
  await expect(endpoint.locator("#get-organisms-organism-convert-try")).toBeInViewport();
  const form = endpoint.getByRole("form");
  await expect(form.getByLabel(/^identifier/)).toHaveValue(data.symbol.identifier);
  await expect(form.getByLabel(/^from_release/)).toHaveValue("");
  await expect(page).toHaveURL(/#get-organisms-organism-convert$/);
});

test("the API page marks only the allowances as not applied, and strikes nothing through", async ({ page }) => {
  await page.goto("/developers");
  await openGuide(page, "conventions");
  const limits = (await (await page.request.get("/api/v1/limits")).json()) as {
    allowances_enforced: boolean;
    allowance_fields: string[];
  };
  const rows = page.locator(".api-bounds__row");
  await expect(rows.first()).toBeVisible();
  for (const row of await rows.all()) {
    const name = (await row.locator(".api-bounds__head > .mono").first().innerText()).trim();
    const tagged = (await row.locator(".api-bounds__state").count()) > 0;
    expect(tagged, name).toBe(!limits.allowances_enforced && limits.allowance_fields.includes(name));
    const struck = await row.evaluate((e) =>
      [...e.querySelectorAll("*")].some((c) => getComputedStyle(c).textDecorationLine.includes("line-through")),
    );
    expect(struck, name).toBe(false);
  }
});

test("the API page says exactly which answers carry an ETag, and how each code is retried", async ({ page }) => {
  await page.goto("/developers");
  const document = await openApi(page);
  // The document declares each answer's headers: what it says of ETag is what the page says.
  const withoutTag: string[] = [];
  for (const [path, item] of Object.entries(document.paths))
    for (const [method, op] of Object.entries(item))
      if (method === "get" && !("ETag" in (op.responses["200"]?.headers ?? {})))
        withoutTag.push(path.replace(/^\/api\/v1/, "") || "/");
  expect(withoutTag.length).toBeGreaterThan(0);
  await openGuide(page, "conventions");
  const requests = page.getByRole("region", { name: "Requests and answers" });
  for (const path of withoutTag) await expect(requests).toContainText(`GET ${path}`);
  await expect(requests).not.toContainText("every GET answer has an ETag");
  await openGuide(page, "errors");
  const vocabulary = (await (await page.request.get("/api/v1/vocabulary")).json()) as {
    errors: { code: string; retryable: boolean; retry_after: boolean; retry: string }[];
  };
  const table = page.getByRole("region", { name: "Table of error codes" });
  await expect(table.locator("tbody tr")).toHaveCount(vocabulary.errors.length);
  const said = new Map(
    await table
      .locator("tbody tr")
      .evaluateAll((rows) =>
        rows.map((r) => [r.querySelector("td")?.textContent ?? "", r.querySelectorAll("td")[2]?.textContent ?? ""]),
      ),
  );
  // The retry column is the vocabulary's: whether a retry helps, whether the refusal sends Retry-After.
  for (const e of vocabulary.errors)
    expect(said.get(e.code), e.code).toBe(
      !e.retryable
        ? "no: change the request"
        : e.retry_after
          ? "yes, after Retry-After"
          : "yes; no Retry-After is sent",
    );
});

test("the API page shows a table answer's columns and a recorded table", async ({ page }) => {
  await page.goto("/developers");
  const endpoint = await openEndpoint(page, "post-organisms-organism-convert-batch");
  const columns = endpoint.getByRole("region", { name: "The table's columns" });
  // IDTrack's own table's columns (`x-columns` of the document), one row per identifier.
  for (const column of ["query", "read_at", "record_answer", "candidates", "notes"])
    await expect(columns).toContainText(column);
  await expect(endpoint).toContainText("provenance=true");
  const table = endpoint.getByRole("region", { name: /a recorded table: the table$/ });
  // IDTrack's own table: its first column is the query, as typed.
  await expect(table.locator("th").first()).toHaveText("query");
});

test("the first request says why it has no example when the organisms cannot be read", async ({ page }) => {
  await withoutPreload(page);
  await page.route("**/api/v1/organisms", (route) => route.abort());
  await page.goto("/developers");
  const first = page.locator("#first-request");
  await expect(first.getByRole("status")).toContainText("could not be read");
  await expect(first.getByRole("button", { name: "Try again" })).toBeEnabled();
  await expect(first.getByRole("button", { name: "Send it" })).toHaveCount(0);
  await expect(first).not.toContainText("curl");
});

test("the API page lists every endpoint of the server's OpenAPI document", async ({ page }, info) => {
  await page.goto("/developers");
  const document = await openApi(page);
  const expected = Object.entries(document.paths).flatMap(([path, item]) =>
    Object.keys(item).map((method) => ({ method: method.toUpperCase(), path })),
  );
  const articles = page.locator("article.endpoint");
  await expect(articles).toHaveCount(expected.length);
  for (const { method, path } of expected) {
    await expect(page.getByRole("heading", { level: 3, name: `${method} ${path}`, exact: true })).toBeVisible();
  }
  await expect(page.getByText(`${new URL(page.url()).origin}/api/v1`, { exact: true })).toBeVisible();
  const llms = await page.request.get("/llms.txt");
  expect(llms.status()).toBe(200);
  expect(await llms.text()).toContain("# IDTrack web API");
  // The texts for programs and agents, in the contents: a group beside the reference, a row of the bar on a phone.
  if (isPhone(info)) await page.locator("details.api-contents > summary").click();
  else
    await page
      .getByRole("navigation", { name: "On this page" })
      .locator("summary", { hasText: "For programs" })
      .click();
  const contents = page.getByRole("navigation", { name: "On this page" }).filter({ visible: true });
  await expect(contents.getByRole("link", { name: "llms.txt", exact: true })).toHaveAttribute("href", "/llms.txt");
  await expect(contents.getByRole("link", { name: "llms-full.txt" })).toHaveAttribute("href", "/llms-full.txt");
  await expect(contents.getByRole("link", { name: /^openapi\.json/ })).toHaveAttribute("href", "/api/v1/openapi.json");
  await expect(contents.getByRole("link", { name: "The API's index" })).toHaveAttribute("href", "/api/v1");
  if (isPhone(info)) await page.locator("details.api-contents > summary").click();
  // Each endpoint opens to its reference: About, Try it and Response, headed one under another (each folded again
  // after, so that the page stays the length a reader makes it).
  for (const article of await articles.all()) {
    const id = (await article.getAttribute("id")) ?? "";
    await openEndpoint(page, id);
    const parts = await article.locator(".endpoint__part-title").allInnerTexts();
    expect(parts.slice(0, 3), id).toEqual(["About", "Try it", "Response"]);
    await article.locator(".endpoint__toggle").click();
  }
  await openEndpoint(page, "get-organisms-organism-convert");
  await expectAccessible(page);
  await plainShot(page, info, "42-api-page");
});

test("the API page's console sends the example, the document's recorded request, and shows the answer as sent", async ({
  page,
}, info) => {
  await page.goto("/developers");
  const endpoint = await openEndpoint(page, "get-organisms-organism-convert");
  const form = endpoint.getByRole("form");
  // The example: the request the document recorded an answer of, where this server holds its organism; else the
  // first of the page's examples that this server holds.
  const health = (await (await page.request.get("/api/v1/health")).json()) as { organisms: string[] };
  const document = await openApi(page);
  const recorded = Object.fromEntries(
    (document.paths["/api/v1/organisms/{organism}/convert"]?.["get"]?.parameters ?? [])
      .filter((p) => p.example !== undefined)
      .map((p) => [p.name, String(p.example)]),
  );
  const own = health.organisms.includes(recorded["organism"] ?? "");
  const organism = own ? (recorded["organism"] ?? "") : exampleOrganism(health.organisms).organism;
  await expect(form.getByLabel(/^organism/)).toHaveValue(organism);
  const identifier = await form.getByLabel(/^identifier/).inputValue();
  if (own) expect(identifier).toBe(recorded["identifier"]);
  else expect(identifier).not.toBe("");
  // Each field has a hint: the first sentence of its parameter's text.
  await expect(form.locator(".hint__term")).toHaveCount(
    await form.locator(".tryit__field:not(.tryit__field--wide)").count(),
  );
  // The curl line names exactly the request the console sends.
  const curl = await endpoint.getByRole("region", { name: /the request in curl/ }).innerText();
  const url = /'(http[^']+)'/.exec(curl)?.[1] ?? "";
  expect(new URL(url).pathname).toBe(`/api/v1/organisms/${organism}/convert`);
  expect(new URL(url).searchParams.get("identifier")).toBe(identifier);
  if (own)
    for (const [name, value] of Object.entries(recorded))
      if (name !== "organism") expect(new URL(url).searchParams.get(name), name).toBe(value);
  const sent = page.waitForRequest((r) => r.url().includes("/convert?"));
  await form.getByRole("button", { name: "Send GET" }).click();
  expect((await sent).url()).toBe(url);
  const answer = endpoint.getByRole("region", { name: /^The answer of GET [^:]+$/ });
  await expect(answer).toContainText("200");
  await expect(answer).toContainText(/app \d+\.\d+ ms/);
  // The status is said once: in the answer's facts, not again in its heading.
  await expect(endpoint.getByRole("heading", { name: "The answer", exact: true })).toBeFocused();
  const expected = await (await page.request.get(url)).text();
  // JSON stands indented, every value's text kept: the same values as sent (Copy gives it byte for byte).
  const indented = await answer.getByRole("region", { name: /body$/ }).innerText();
  expect(JSON.parse(indented)).toEqual(JSON.parse(expected));
  // The recorded answer says whether it is that request's.
  await expect(endpoint.locator(".endpoint__part-title").last()).toHaveText(
    own ? "The recorded answer of this request" : "A recorded answer",
  );
  await expectAccessible(page);
  await endpoint.scrollIntoViewIfNeeded();
  await plainShot(page, info, "43-api-console");
});

test("the API page's console shows a refusal with its code and meaning", async ({ page }) => {
  await page.goto("/developers");
  const endpoint = await openEndpoint(page, "get-organisms-organism-names-of");
  const form = endpoint.getByRole("form");
  await form.getByLabel(/^gene/).fill("ENSXXXG00000000000.1");
  await form.getByRole("button", { name: "Send GET" }).click();
  const answer = endpoint.getByRole("region", { name: /^The answer of GET [^:]+$/ });
  await expect(answer).toContainText("400");
  await expect(answer).toContainText("unknown_identifier");
  await expect(endpoint.getByRole("region", { name: /the request in curl/ })).toContainText("ENSXXXG00000000000.1");
});

test("the API page's console asks a batch for a table and shows it as one", async ({ page }) => {
  await page.goto("/developers");
  const endpoint = await openEndpoint(page, "post-organisms-organism-convert-batch");
  const form = endpoint.getByRole("form");
  await form.getByLabel(/^format/).selectOption("tsv");
  const curl = await endpoint.getByRole("region", { name: /the request in curl/ }).innerText();
  expect(curl).toContain("Accept: text/tab-separated-values");
  const sent = page.waitForRequest((r) => r.url().includes("/convert/batch"));
  await form.getByRole("button", { name: "Send POST" }).click();
  expect((await sent).headers()["accept"]).toBe("text/tab-separated-values");
  const answer = endpoint.getByRole("region", { name: /^The answer of POST [^:]+$/ });
  await expect(answer).toContainText("200");
  await expect(endpoint.getByRole("heading", { name: "The answer", exact: true })).toBeFocused();
  const table = answer.getByRole("region", { name: /the table$/ });
  // IDTrack's own table: its first column is the query, as typed.
  await expect(table.locator("th").first()).toHaveText("query");
  await expectAccessible(page);
});

test("every endpoint shows a recorded answer of the API, its numbers as written", async ({ page }) => {
  await page.goto("/developers");
  // The recorded answer's text as the document writes it: its query and its first float (a score of Ensembl's mapping
  // in its rows of evidence), digit for digit (`1.0` stays `1.0`).
  const text = await (await page.request.get("/api/v1/openapi.json")).text();
  const recorded = (JSON.parse(text) as OpenApi).paths["/api/v1/organisms/{organism}/convert"]?.["get"]?.responses[
    "200"
  ]?.content?.["application/json"]?.example as { query_id: string } | undefined;
  const query = JSON.stringify(recorded?.query_id ?? "");
  // The first float after the recorded answer's query, as the document's text writes it (a value of its own, never
  // the digits inside a string).
  const after = text.slice(text.indexOf(`"query_id": ${query}`) + 1 || text.indexOf(`"query_id":${query}`) + 1);
  const score = /[[,:]\s*(-?\d+\.\d+(?:[eE][-+]?\d+)?)\s*[,\]}]/.exec(after)?.[1] ?? "";
  expect(query).not.toBe("");
  expect(score).not.toBe("");
  const endpoint = await openEndpoint(page, "get-organisms-organism-convert");
  const body = endpoint.getByRole("region", { name: /a recorded answer$/ });
  await expect(body).toContainText(`"query_id": ${query}`);
  await expect(body).toContainText(score);
  await expect(endpoint.locator(".endpoint__recorded")).toContainText("Recorded: a real answer");
});

test("the API page at 320 px: no sideways scroll with a console open", async ({ page }, info) => {
  test.skip(!isPhone(info), "a phone's width, made narrower");
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto("/developers");
  await openEndpoint(page, "post-organisms-organism-convert-batch");
  await openEndpoint(page, "get-organisms-organism-convert");
  const [scroll, client] = await page.evaluate(() => [
    document.documentElement.scrollWidth,
    document.documentElement.clientWidth,
  ]);
  expect(scroll, "the page scrolls sideways").toBeLessThanOrEqual(client);
});

test("the strict security policy of every page causes no violation", async ({ page }) => {
  const violations: string[] = [];
  await page.exposeFunction("reportViolation", (text: string) => violations.push(text));
  await page.addInitScript(() => {
    document.addEventListener("securitypolicyviolation", (event) => {
      (window as unknown as { reportViolation: (t: string) => void }).reportViolation(
        `${event.violatedDirective} ${event.blockedURI}`,
      );
    });
  });
  for (const path of ["/", "/batch", "/names", "/organisms", "/method", "/developers", "/no/such/page"]) {
    const response = await page.goto(path);
    expect(response?.headers()["content-security-policy"]).toContain("script-src 'self'");
    await page.waitForLoadState("networkidle");
    await page.reload();
    await page.waitForLoadState("networkidle");
  }
  expect(violations).toEqual([]);
});
