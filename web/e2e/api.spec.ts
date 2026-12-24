// The card of the server's load, against the running server: by keyboard (focus in, Escape out), and the state without
// an answer. The API's pages: every request of the guide answered as the guide says, a request sent in place; the
// reference whole without script; every endpoint's page sending the request it shows; and the search's ways to them.
import { expect, test, type Page, type TestInfo } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import ENDPOINTS from "../src/generated/endpoints.json" with { type: "json" };
import type { Sample } from "../scripts/docs/build";
import { programCode } from "../src/lib/api/code";
import { cutAnswer } from "../src/lib/api/cut";
import { slugOf } from "../src/lib/api/places";
import { sentBody, urlOf } from "../src/lib/api/request";
import { readTsv } from "../src/lib/api/tsv";
import type { DocPage } from "../src/lib/docs/types";
import {
  appDrawn,
  data,
  expectAccessible,
  isPhone,
  openServerLoad,
  organismsOf,
  pageDrawn,
  wholePicture,
  WITHOUT_SCRIPT,
} from "./helpers";

const generated = join(import.meta.dirname, "..", "src", "generated", "docs");
const read = (name: string) => JSON.parse(readFileSync(join(generated, name), "utf8")) as unknown;
const guide = read("api.json") as DocPage;
const referenceText = read("reference.json") as DocPage;
const { samples } = read("facts.json") as { samples: Sample[] };

const folder = resolve(
  process.env["E2E_SCREENSHOTS"] ?? join(import.meta.dirname, "..", "test-results", "screenshots"),
);

/** A screenshot of the state, after checking that the page never scrolls sideways. The API's pages write the JSON
 *  spelling of values on purpose (a default `true`), so the check of a programming language's spelling (helpers.ts) does
 *  not apply to them. */
async function plainShot(page: Page, info: TestInfo, name: string, fullPage = true) {
  const widths = await page.evaluate(() => [
    document.documentElement.scrollWidth,
    document.documentElement.clientWidth,
  ]);
  expect(widths[0] ?? 0, "the page scrolls sideways").toBeLessThanOrEqual((widths[1] ?? 0) + 1);
  mkdirSync(folder, { recursive: true });
  await page.evaluate(() => document.fonts.ready);
  const path = join(folder, `${name}--${info.project.name}.png`);
  if (fullPage) await wholePicture(page, path);
  else await page.screenshot({ path, animations: "disabled" });
}

test("the server's load: its card by keyboard from the foot of the page, Escape back", async ({ page }, info) => {
  await page.goto(`/convert?organism=${data.organism}`);
  await appDrawn(page);
  const trigger = page.locator("footer.foot").getByRole("button", { name: "Server load" });
  await trigger.focus();
  await page.keyboard.press("Enter");
  const card = page.getByRole("dialog", { name: "Server load" });
  await expect(card).toBeFocused();
  // Two sentences: how the server does, and how long an answer takes now.
  await expect(card.locator(".info-panel__text p")).toHaveText([
    /^(OK\. No work waits\.|Busy\.|Memory high\.|Saturated\.)/,
    /^(Half of the last .+ requests were|The last request was) answered within .+\s(ms|s)/,
  ]);
  await expect(card.getByRole("link")).toHaveAttribute("href", "/api/v1/status");
  await expectAccessible(page);
  await page.waitForTimeout(400);
  await plainShot(page, info, "40-server-load", false);
  await page.keyboard.press("Escape");
  await expect(card).toBeHidden();
  await expect(trigger).toBeFocused();
});

test("the server's load without an answer of /status says so, and shows no number", async ({ page }, info) => {
  await page.route("**/api/v1/status", (route) => route.abort());
  await page.goto(`/convert?organism=${data.organism}`);
  const card = await openServerLoad(page);
  await expect(card.locator(".info-panel__text p")).toHaveText([
    "Unreachable. No answer from /status.",
    /^Asked at \d\d:\d\d:\d\d · asks again at \d\d:\d\d:\d\d$/,
  ]);
  await expectAccessible(page);
  await plainShot(page, info, "41-load-unreachable", false);
});

test("the server's load says a reading is late while /status waits, and never shows it as current", async ({
  page,
}) => {
  let hold = false;
  await page.route("**/api/v1/status", async (route) => {
    if (hold) await new Promise((r) => setTimeout(r, 12_000));
    await route.continue().catch(() => undefined);
  });
  await page.goto(`/convert?organism=${data.organism}`);
  const said = (await openServerLoad(page)).locator(".info-panel__text p");
  await expect(said.first()).toHaveText(/^(OK|Busy|Memory high|Saturated)/);
  hold = true;
  await expect(said).toHaveText([/^Late/, /^Asked at \d\d:\d\d:\d\d · the last answer at \d\d:\d\d:\d\d$/], {
    timeout: 20_000,
  });
});

test("the server's load waits a refusal's Retry-After, and tells an unreadable answer from none", async ({ page }) => {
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
  await page.goto("/names");
  const card = await openServerLoad(page);
  await expect(card).toContainText("Refused.");
  const before = asked;
  await page.waitForTimeout(12_000);
  // Open, the card would ask every 5 s; the refusal named 40 s.
  expect(asked - before).toBe(0);
  await expect(card).toContainText("asks again at");
  await page.keyboard.press("Escape");
  mode = "garbled";
  await page.reload();
  await openServerLoad(page);
  await expect(card).toContainText("Unreadable.");
});

/** Whether the server holds the graph the guide's requests ask. */
async function human(page: Page): Promise<boolean> {
  const answer = (await (await page.request.get("/api/v1/organisms")).json()) as { organisms: { organism: string }[] };
  return answer.organisms.some((o) => o.organism === "homo_sapiens");
}

test("the guide and the reference: every request is answered as its text says, and each page is whole and accessible", async ({
  page,
}, info) => {
  await page.goto("/docs/api");
  await expect(page.getByRole("heading", { level: 1, name: "The API" })).toBeVisible();
  await expect(page.locator(".api-address__base code")).toHaveText(new URL("/api/v1", page.url()).href);
  const drawn = [guide, referenceText].map((text) =>
    text.sections.flatMap((s) => s.blocks).flatMap((b) => (b.kind === "request" ? [b] : [])),
  );
  await expect(page.locator(".sample__answer")).toHaveCount(drawn[0]?.length ?? 0);
  await expectAccessible(page);
  await plainShot(page, info, "50-api-guide");
  await page.goto("/docs/api/reference");
  await expect(page.locator(".sample__answer")).toHaveCount(drawn[1]?.length ?? 0);
  await expectAccessible(page);
  test.skip(!(await human(page)), "the guide's requests are of human data");
  const shown = drawn.flat();
  expect(shown.length).toBe(samples.length);
  // What lists every organism says more where the server holds others beside the human.
  const alone = (await organismsOf(page.request)).length === 1;
  for (const [i, { request, shows }] of samples.entries()) {
    if (!alone && !request.path.includes("{organism}")) continue;
    const body = sentBody(request);
    const answer = await page.request.fetch(urlOf("", request), {
      method: request.method,
      ...(body ? { data: body.text, headers: { "Content-Type": body.type } } : {}),
    });
    const type = answer.headers()["content-type"] ?? "";
    expect(cutAnswer({ type, text: await answer.text() }, shows), request.path).toEqual(shown[i]?.shown);
  }
});

test("the guide: the lines for a longer list run as they are copied", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop-light", "one server");
  test.skip(!(await human(page)), "the guide's requests are of human data");
  await page.goto("/docs/api#programs");
  const folder = mkdtempSync(join(tmpdir(), "api-programs-"));
  try {
    writeFileSync(join(folder, "genes.txt"), "# my genes\nGNB2L1\nSEPT2\n");
    const { list, pipeline } = programCode(new URL(page.url()).origin);
    for (const text of [list[0]?.text, pipeline[0]?.text]) {
      await expect(page.locator(".sample pre").filter({ hasText: text ?? "" })).toHaveCount(1);
      execFileSync("bash", ["-e", "-c", text ?? ""], { cwd: folder, stdio: "pipe" });
    }
    const { columns, rows } = readTsv(readFileSync(join(folder, "converted.tsv"), "utf8"));
    expect(columns).toContain("target");
    expect(rows.map((row) => row[columns.indexOf("query")])).toEqual(["# my genes", "GNB2L1", "SEPT2"]);
    expect(statSync(join(folder, "bin", "idtrack_list.py")).mode & 0o100).toBeTruthy();
    expect(readFileSync(join(folder, "idtrack_list.nf"), "utf8")).toContain("process IDTRACK_LIST");
  } finally {
    rmSync(folder, { recursive: true });
  }
});

test("the guide: Send puts the whole answer in place, and the language chosen holds for every sample", async ({
  page,
}) => {
  test.skip(!(await human(page)), "the guide's requests are of human data");
  await page.goto("/docs/api");
  const first = page.locator(".sample").first();
  await expect(first).not.toContainText("query_id");
  await appDrawn(page);
  await first.getByRole("button", { name: "Send" }).click();
  await expect(first.locator(".sample__answer")).toContainText("200 OK");
  await expect(first.locator(".sample__answer")).toContainText('"query_id": "GNB2L1"');
  await first.getByRole("radio", { name: "Python" }).click();
  await expect(page.locator(".sample").nth(2).getByRole("radio", { name: "Python" })).toHaveAttribute(
    "aria-checked",
    "true",
  );
  await first.getByRole("link", { name: "Change this request" }).click();
  await expect(page).toHaveURL(/\/docs\/api\/reference\/convert\?.*identifier=GNB2L1/);
  await expect(page.getByLabel(/^from_release/)).toHaveValue("84");
  await expect(page.locator(".code pre").first()).toContainText("import requests");
});

test.describe("the reference as the server sends it", () => {
  test.use(WITHOUT_SCRIPT);
  test("holds every endpoint, parameter and error without script", async ({ page }) => {
    const document = (await (await page.request.get("/api/v1/openapi.json")).json()) as {
      paths: Record<string, Record<string, { operationId: string; parameters?: { name: string }[] }>>;
    };
    await page.goto("/docs/api/reference#error-unknown-release");
    await expect(page.locator("#error-unknown-release")).toBeInViewport();
    await page.goto("/docs/api/fields");
    const said = (await page.locator("main").textContent()) ?? "";
    for (const [path, methods] of Object.entries(document.paths))
      for (const [method, operation] of Object.entries(methods)) {
        expect(said).toContain(`${method.toUpperCase()} ${path}`);
        const section = page.locator(`section[aria-labelledby="${slugOf(operation.operationId)}"]`);
        for (const p of operation.parameters ?? []) await expect(section).toContainText(p.name);
      }
    // The code of a page as sent asks the server that sent it.
    await page.goto("/docs/api/reference/convert");
    await expect(page.locator(".code pre").first()).toContainText(new URL("/api/v1/", page.url()).href);
  });
});

test("the page of every field lays out a section as it comes near, and a press on its name leads to it", async ({
  page,
}, info) => {
  await page.goto("/docs/api/fields");
  await pageDrawn(page);
  const far = page.locator(".endpoint-entry").nth(-6);
  const inside = far.locator(".fields").first();
  const laidOut = () => inside.evaluate((e) => e.checkVisibility({ contentVisibilityAuto: true }));
  // A browser that keeps nothing in its place while a section above it grows lays the whole page out.
  expect(await laidOut()).toBe(await page.evaluate(() => !CSS.supports("overflow-anchor", "auto")));
  const id = (await far.getAttribute("aria-labelledby")) ?? "";
  // On a phone the names of the sections are one folded line.
  if (isPhone(info)) await page.locator(".docs-line summary").click();
  await page.locator(`nav a[href="#${id}"]:visible, nav a[href$="/fields#${id}"]:visible`).first().click();
  await expect(far.getByRole("heading").first()).toBeInViewport();
  await expect.poll(laidOut).toBe(true);
  await expect(page.locator(`nav a[href$="#${id}"][aria-current]`)).not.toHaveCount(0);
});

test("an endpoint's page is filled in from its address, sends what it shows and becomes a link to it", async ({
  page,
}, info) => {
  const { identifier } = data.symbol;
  await page.goto(`/docs/api/reference/convert?organism=${data.organism}&identifier=${identifier}`);
  await expect(page.getByLabel(/^identifier/)).toHaveValue(identifier);
  await page.getByLabel(/^explain/).selectOption("true");
  await expect(page.locator(".code pre").first()).toContainText("explain=true");
  const asked = page.waitForRequest((r) => r.url().includes("/convert?"));
  await page.getByRole("button", { name: "Send" }).click();
  expect(new URL((await asked).url()).searchParams.get("explain")).toBe("true");
  await expect(page.locator(".sample__answer")).toContainText("200 OK");
  await expect(page).toHaveURL(/explain=true/);
  await expect(page.getByLabel(/^explain/)).toHaveValue("true");
  await expectAccessible(page);
  await plainShot(page, info, "51-api-endpoint");
  // An error is an answer too, in the API's words.
  await page.getByLabel(/^from_release/).fill("2018");
  await page.getByRole("button", { name: "Send" }).click();
  await expect(page.locator(".sample__answer")).toContainText("400 Bad Request");
  await expect(page.locator(".sample__answer")).toContainText("unknown_release");
});

test("every endpoint's page sends the request it opens with, and is answered", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop-light", "one server");
  test.skip(!(await human(page)), "the recorded requests are of human data");
  test.setTimeout(120_000);
  for (const { slug, title } of ENDPOINTS) {
    await page.goto(`/docs/api/reference/${slug}`);
    await expect(page.getByRole("heading", { level: 1, name: title, exact: true })).toBeVisible();
    await expect(page.locator(".sample__answer")).toContainText("ecorded answer");
    // The frame the server sent shows the same form; the app's is the one that sends.
    await appDrawn(page);
    await page.getByRole("button", { name: "Send" }).click();
    await expect(page.locator(".sample__answer .answer-head"), slug).toContainText("200 OK", { timeout: 20_000 });
  }
});

test("the API's pages never scroll sideways, down to 320 px", async ({ page }, info) => {
  test.skip(!isPhone(info), "a phone's width, made narrower");
  await page.setViewportSize({ width: 320, height: 568 });
  for (const path of ["", "/reference", "/fields", "/reference/convert-batch", "/reference/join"]) {
    await page.goto(`/docs/api${path}`);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    const [scroll, client] = await page.evaluate(() => [
      document.documentElement.scrollWidth,
      document.documentElement.clientWidth,
    ]);
    expect(scroll, path).toBeLessThanOrEqual(client);
  }
});

test("the search leads to an endpoint, to the examples in a language, and to an error's meaning", async ({ page }) => {
  await page.goto("/docs/api");
  const find = async (words: string, option: RegExp) => {
    await page.locator(".mast__palette").click();
    await page.locator("dialog.palette input").fill(words);
    await page.locator(".palette__option", { hasText: option }).first().click();
    await expect(page.locator("dialog.palette")).toHaveCount(0);
  };
  await find("dating endpoint", /POST .*\/dating/);
  await expect(page).toHaveURL(/\/docs\/api\/reference\/dating/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("When a list of identifiers was written");
  await find("examples in R", /^The API’s examples in R/);
  await expect(page).toHaveURL(/\/docs\/api(\?|$)/);
  await expect(page.locator(".code pre").first()).toContainText("library(httr2)");
  // What the documentation holds comes after the first choices, which also name what was typed.
  await find("search_budget_exceeded", /^search_budget_exceeded.*Every error/);
  await expect(page).toHaveURL(/\/docs\/api\/reference#error-search-budget-exceeded/);
  await expect(page.locator("#error-search-budget-exceeded")).toBeInViewport();
});

test("the strict security policy of every page causes no violation", async ({ page, browserName }) => {
  const violations: string[] = [];
  await page.exposeFunction("reportViolation", (text: string) => violations.push(text));
  await page.addInitScript(() => {
    document.addEventListener("securitypolicyviolation", (event) => {
      (window as unknown as { reportViolation: (t: string) => void }).reportViolation(
        `${event.violatedDirective} ${event.blockedURI}`,
      );
    });
  });
  for (const path of [
    "/",
    "/batch",
    "/names",
    "/organisms",
    "/docs/api",
    "/docs/api/reference/convert",
    "/no/such/page",
  ]) {
    const response = await page.goto(path);
    expect(response?.headers()["content-security-policy"]).toContain("script-src 'self'");
    await page.waitForLoadState("networkidle");
    await page.reload();
    await page.waitForLoadState("networkidle");
  }
  // WebKit draws every `<select>`, on an empty page too, with a style of its own that it then holds to the page's policy:
  // what it says of styles in attributes is not the page's. The other engines hold the page to that part.
  const ours = browserName === "webkit" ? violations.filter((v) => v !== "style-src-attr inline") : violations;
  expect(ours).toEqual([]);
});
