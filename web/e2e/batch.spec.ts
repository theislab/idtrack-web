// The batch's behaviour as a person meets it: a failure says only what will happen (a batch that failed for want of
// an answer is asked again when the connection returns), work started is never dropped by an organism switch, the
// answer is kept for the session once (typing does not write it again), a row named in another row is reached by a
// press, and a large insertion never holds the page. The summary and the tabs of the results.
import { readFileSync } from "node:fs";
import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { data, expectAccessible, expectWholeAndTyped } from "./helpers";

const list = () => data.batch.join("\n");

test("a batch that got no answer is asked again when the browser is back online", async ({ page, context }) => {
  let posts = 0;
  let fail = true;
  await page.route("**/convert/batch?format=json", (route) => {
    posts += 1;
    if (fail) return route.abort("connectionreset");
    return route.continue();
  });
  await page.goto(`/batch?organism=${data.organism}`);
  await page.getByLabel("Identifiers", { exact: true }).fill(list());
  await page.getByRole("button", { name: /^Convert/ }).click();
  const alert = page.getByRole("alert");
  await expect(alert).toContainText("asked again when the browser is back online");
  const before = posts;
  fail = false;
  await context.setOffline(true);
  await context.setOffline(false);
  await expect(page.locator(".batch-figure-head__line")).toBeVisible();
  expect(posts).toBeGreaterThan(before);
});

test("a batch under way goes on when the organism is switched, and is there on its return", async ({ page }) => {
  const organisms = (await (await page.request.get("/api/v1/organisms")).json()) as {
    organisms: { organism: string }[];
  };
  const other = organisms.organisms.map((o) => o.organism).find((o) => o !== data.organism);
  test.skip(other === undefined, "the server holds one organism");
  let release: () => void = () => undefined;
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route("**/convert/batch?format=json", async (route) => {
    const body = route.request().postDataJSON() as { identifiers: string[] };
    if (body.identifiers.length === data.batch.length) await held;
    await route.continue();
  });
  await page.goto(`/batch?organism=${data.organism}`);
  await page.getByLabel("Identifiers", { exact: true }).fill(list());
  await page.getByRole("button", { name: /^Convert/ }).click();
  await expect(page.locator(".batch-loading")).toBeVisible();
  // The organism switched in the masthead's chip (a new page load would end every script of the page).
  await page.locator(".org-chip__button").click();
  await page
    .locator(".org-chip__option", {
      hasText: (other ?? "").replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase()),
    })
    .click();
  await expect(page).toHaveURL(new RegExp(`organism=${other ?? ""}`));
  await expect(page.locator(".batch-elsewhere")).toContainText("is being converted");
  release();
  await expect(page.locator(".batch-elsewhere")).toContainText("is done");
  await page.locator(".batch-elsewhere").getByRole("link").click();
  await expect(page.locator(".batch-figure-head__line")).toContainText(`${String(data.batch.length)} identifiers`);
});

test("the answer is kept for the session once: typing in the list does not write it again", async ({ page }) => {
  await page.goto(`/batch?organism=${data.organism}`);
  await page.getByLabel("Identifiers", { exact: true }).fill(list());
  await page.getByRole("button", { name: /^Convert/ }).click();
  await expect(page.getByRole("region", { name: /^Results: / })).toBeVisible();
  // Kept a second after it came, at the browser's next idle moment.
  await expect
    .poll(() => page.evaluate(() => Object.keys(sessionStorage).some((k) => k.includes("batch.result"))), {
      timeout: 15_000,
    })
    .toBe(true);
  await page.evaluate(() => {
    const w = window as unknown as { __writes: number };
    w.__writes = 0;
    // eslint-disable-next-line @typescript-eslint/unbound-method -- called with its own `this` below
    const original = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key: string, value: string) {
      if (key.includes("batch.result")) w.__writes += 1;
      original.call(this, key, value);
    };
  });
  const field = page.getByLabel("Identifiers", { exact: true });
  await field.press("End");
  await page.keyboard.type("abcdefghij");
  await page.waitForTimeout(300);
  expect(await page.evaluate(() => (window as unknown as { __writes: number }).__writes)).toBe(0);
  // After a reload the answer is still there.
  await page.reload();
  await expect(page.locator(".batch-figure-head__line")).toBeVisible();
});

test("a row named in another row ('shared with #3') is reached by a press", async ({ page }) => {
  // The same identifier twice under two spellings shares its answer; a repeat of one identifier does not count.
  const ids = [...data.batch, data.batch[0] ?? "", data.batch[0]?.toLowerCase() ?? ""];
  await page.goto(`/batch?organism=${data.organism}`);
  await page.getByLabel("Identifiers", { exact: true }).fill(ids.join("\n"));
  await page.getByRole("button", { name: /^Convert/ }).click();
  await expect(page.getByRole("region", { name: /^Results: / })).toBeVisible();
  // On a phone's card the rows that share an answer are named in the opened card.
  const phone = (page.viewportSize()?.width ?? 1440) <= 640;
  const shared = page.locator("tbody[data-row]", { has: page.locator(".batch-shared") }).first();
  test.skip((await shared.count()) === 0, "no shared answer in this graph's list");
  if (phone) await shared.locator(".batch-toggle").click();
  const go = shared.locator(".batch-shared__go:visible").first();
  const target = Number((await go.innerText()).replace("#", ""));
  await go.click();
  await expect(page.locator(`tbody[data-row="${String(target - 1)}"] .batch-toggle`)).toBeFocused();
});

test("a thousand lines inserted at once never hold the page, and the result has no field name in its words", async ({
  page,
}) => {
  const many = Array.from({ length: 1000 }, (_, i) => data.batch[i % data.batch.length] ?? "").join("\n");
  await page.goto(`/batch?organism=${data.organism}`);
  await page.evaluate(() => {
    const w = window as unknown as { __long: number[] };
    w.__long = [];
    new PerformanceObserver((l) => {
      for (const e of l.getEntries()) w.__long.push(e.duration);
    }).observe({ type: "longtask" });
  });
  await page.getByLabel("Identifiers", { exact: true }).fill(many);
  await expect(page.locator(".batch-form__count .mono").first()).toHaveText("1 000");
  const long = await page.evaluate(() => (window as unknown as { __long: number[] }).__long);
  expect(Math.max(0, ...long)).toBeLessThan(500);
  await page.getByRole("button", { name: /^Convert/ }).click();
  await expect(page.getByRole("region", { name: /^Results: / })).toBeVisible();
  await expectWholeAndTyped(page);
  await expectAccessible(page);
});

test("a refusal that names its wait is asked again once by itself, then left to the person", async ({ page }) => {
  const posts: number[] = [];
  const start = Date.now();
  await page.route("**/convert/batch?format=json", (route) => {
    posts.push(Date.now() - start);
    return route.fulfill({
      status: 503,
      contentType: "application/json",
      headers: { "retry-after": "1", "x-request-id": "e2e" },
      body: JSON.stringify({
        error: {
          code: "server_busy",
          message: "The server is busy; retry later.",
          argument: null,
          allowed: null,
          details: null,
          request_id: "e2e",
          retry_after: 1,
          allowance: null,
        },
      }),
    });
  });
  await page.goto(`/batch?organism=${data.organism}`);
  await page.getByLabel("Identifiers", { exact: true }).fill(list());
  await page.getByRole("button", { name: /^Convert/ }).click();
  await expect(page.locator(".batch-retry")).toContainText("asked again by itself at");
  await page.waitForTimeout(4000);
  expect(posts).toHaveLength(2);
});

test("a refusal for time is waited out with the paths, and asked without them only at the person's word", async ({
  page,
}) => {
  // The batch's own asks only: the result page then asks batches of its own (the names beside each gene, at the
  // target release), which are no ask of the list again.
  const explains: boolean[] = [];
  await page.route("**/convert/batch?format=json", (route) => {
    const body = route.request().postDataJSON() as { explain: boolean; identifiers: string[] };
    if (body.identifiers.join("\n") !== list()) return route.continue();
    explains.push(body.explain);
    if (body.explain)
      return route.fulfill({
        status: 503,
        contentType: "application/json",
        headers: { "retry-after": "1", "x-request-id": "e2e" },
        body: JSON.stringify({
          error: {
            code: "request_budget_exceeded",
            message:
              "The request waited its whole time budget (20 s) for the server before its search began; retry later.",
            argument: null,
            allowed: null,
            details: null,
            request_id: "e2e",
            retry_after: 1,
            allowance: null,
          },
        }),
      });
    return route.continue();
  });
  await page.goto(`/batch?organism=${data.organism}`);
  await page.getByLabel("Identifiers", { exact: true }).fill(list());
  await page.getByRole("button", { name: /^Convert/ }).click();
  await expect(page.locator(".batch-retry")).toContainText("asked again by itself at");
  // Never at once without the paths: two asks, both with them.
  expect(explains).toEqual([true, true]);
  await page.getByRole("button", { name: "Ask without the paths" }).click();
  await expect(page.locator(".batch-figure-head__line")).toBeVisible();
  // Once, and never again by itself: still once after a wait longer than the refusal's.
  expect(explains).toEqual([true, true, false]);
  await page.waitForTimeout(2000);
  expect(explains).toEqual([true, true, false]);
  await expect(page.locator(".batch-figure-head__setting")).toContainText("without the paths");
  await expect(page.locator(".batch-figure-head__refused")).toContainText("Asked again without the paths");
});

test("an item read as another item's copy opens the path of that item, whose answer is the row's", async ({ page }) => {
  const name = data.symbol.identifier;
  await page.goto(`/batch?organism=${data.organism}`);
  await page.getByLabel("Identifiers", { exact: true }).fill(`${name}\n${name}-1`);
  await page.getByRole("button", { name: /^Convert/ }).click();
  const row = page.locator('tbody[data-row="1"]');
  await expect(row).toBeVisible();
  test.skip(
    !(await row.innerText()).includes("read as") && !(await row.innerText()).toLowerCase().includes("copy"),
    "not read as a copy here",
  );
  const word = /(Converted|Tie|No target|Not found|Unknown version|No conversion)/.exec(
    await row.locator(".b-status .status").first().innerText(),
  )?.[1];
  // The path is in the opened row.
  await row.locator(".batch-toggle").click();
  const path = row.getByRole("link", { name: /^Its whole answer/ });
  const href = await path.getAttribute("href");
  expect(new URL(href ?? "", "http://x").searchParams.get("id")).toBe(name);
  await path.click();
  await expect(page.locator("main")).toContainText(word ?? "?");
});

test("the summary draws only the counts that hold rows; the others are one quiet line", async ({ page }) => {
  await page.goto(`/batch?organism=${data.organism}`);
  await page.getByLabel("Identifiers", { exact: true }).fill(list());
  await page.getByRole("button", { name: /^Convert/ }).click();
  // The answer's head is set in the section's tier, and takes the focus when the answer comes.
  const head = page.locator("#batch-summary");
  await expect(head).toBeFocused();
  expect(await head.evaluate((e) => getComputedStyle(e).fontFamily)).toContain("Source Serif");
  // The counts are one press away, under the table; the results are tabs (the table first).
  await expect(page.locator(".counts")).toHaveCount(0);
  await page.getByRole("button", { name: /^How the list was answered/ }).click();
  await expect(page.locator(".counts")).toBeVisible();
  for (const value of await page.locator(".count__value .mono").allInnerTexts())
    expect(value === "…" || Number(value.replace(/\s/g, "")) > 0, `a drawn count is no zero: ${value}`).toBe(true);
  await expect(page.getByRole("tab", { name: /^Table/ })).toHaveAttribute("aria-selected", "true");
  // What the best paths crossed is in the plate's More, each kind that holds rows with its count and Show.
  await page.getByRole("tab", { name: "Through the releases" }).click();
  await page.locator(".batch-threads").getByRole("button", { name: /^More/ }).click();
  await expect(page.locator(".batch-threads .plate__more")).toContainText("read at");
});

/** A result as the strip must draw it, from the api's fields alone: no answer at the target, a tie, an answer with a
 *  warning, an answer. */
interface Answered {
  query_id: string;
  status: string;
  no_target: boolean;
  graph_id: string | null;
  read_at: { first: number; last: number } | null;
  to_release: number;
  decided_by: string | null;
  agreement: string | null;
  tie: boolean;
  candidates: { best: boolean }[];
  notes: { code: string; tone: string }[];
}
const warned = (r: Answered) => r.notes.some((n) => n.tone === "warning");
const kindOf = (r: Answered) =>
  r.no_target || !r.candidates.some((c) => c.best)
    ? "none"
    : r.status === "tie"
      ? "tie"
      : warned(r)
        ? "care"
        : "answer";

/** The titles of one of the api's tables of codes (`GET /api/v1/vocabulary`): every word the page shows for a code. */
async function titlesOf(request: APIRequestContext, table: string): Promise<Map<string, string>> {
  const vocabulary = (await (await request.get("/api/v1/vocabulary")).json()) as Record<
    string,
    { code: string; title: string }[]
  >;
  return new Map((vocabulary[table] ?? []).map((t) => [t.code, t.title]));
}

/** Convert a list on the page and return the api's answer of it. */
async function convertList(page: Page, lines: readonly string[]): Promise<Answered[]> {
  await page.goto(`/batch?organism=${data.organism}`);
  await page.getByLabel("Identifiers", { exact: true }).fill(lines.join("\n"));
  const answer = page.waitForResponse(
    (r) =>
      r.url().includes("/convert/batch") &&
      (r.request().postDataJSON() as { explain?: boolean } | null)?.explain === true,
  );
  await page.getByRole("button", { name: /^Convert/ }).click();
  return ((await (await answer).json()) as { results: Answered[] }).results;
}

/** Each cell of the strip, by its index in the list: the kind its mark draws (a cell on the thread with no tick of its
 *  own is an answer). */
async function stripCells(page: Page, count: number): Promise<string[]> {
  return page.locator(".strip__cells > g").evaluateAll((runs, n) => {
    const out: string[] = Array.from({ length: n }, () => "answer");
    for (const g of runs) {
      const from = Number(g.getAttribute("data-from"));
      const to = Number(g.getAttribute("data-to"));
      for (let i = from; i <= to; i++) out[i] = g.getAttribute("data-kind") ?? "";
    }
    return out;
  }, count);
}

test("the list's strip: one cell per identifier in the list's order, each its row's status and warnings", async ({
  page,
}) => {
  const results = await convertList(page, data.batch);
  await expect(page.locator(".strip__svg")).toBeVisible();
  expect(await stripCells(page, results.length)).toEqual(results.map(kindOf));
  // Pointing at a cell names it in a note (a hint): a press opens nothing.
  const last = results.length - 1;
  const svg = page.locator(".strip__svg");
  const width = Number(await svg.getAttribute("width"));
  await svg.hover({ position: { x: ((last + 0.5) / results.length) * width, y: 9 } });
  await expect(page.locator(".strip .fig-note")).toContainText(results[last]?.query_id ?? "?");
  await svg.click({ position: { x: ((last + 0.5) / results.length) * width, y: 9 } });
  await expect(page.locator(`tbody[data-row="${String(last)}"] .batch-toggle`)).toHaveAttribute(
    "aria-expanded",
    "false",
  );
  // Escape hides the note.
  await page.keyboard.press("Escape");
  await expect(page.locator(".strip .fig-note")).toHaveCount(0);
  // One tab stop: the arrow keys move along the cells, a screen reader hears each cell.
  const strip = page.getByRole("slider", { name: /^The list's/ });
  await strip.focus();
  await page.keyboard.press("Home");
  await page.keyboard.press("ArrowRight");
  await expect(strip).toHaveAttribute("aria-valuenow", "2");
  await expect(strip).toHaveAttribute("aria-valuetext", new RegExp(`^#2 ${results[1]?.query_id ?? "?"}`));
  // The strip's Key, first on its line: only the kinds of cell this list holds, each the strip's own mark.
  await page.keyboard.press("Escape");
  const plate = page.locator("figure.batch-strip-line");
  await plate.getByRole("button", { name: /^Key/ }).click();
  const kinds = new Set(results.map(kindOf));
  await expect(plate.locator(".plate__legend li")).toHaveCount(kinds.size);
  // Colour only for meaning: no green on the page but the server's dot.
  const green = await page.evaluate(() => {
    const probe = document.createElement("span");
    probe.style.color = "var(--state-ok)";
    document.body.append(probe);
    const ok = getComputedStyle(probe).color;
    probe.remove();
    return [...document.querySelectorAll("main *")]
      .filter((e) => {
        const c = getComputedStyle(e);
        return [c.color, c.backgroundColor, c.fill, c.stroke, c.borderTopColor].includes(ok);
      })
      .map((e) => e.getAttribute("class") ?? e.tagName);
  });
  expect(green).toEqual([]);
  await expectAccessible(page);
});

test("the strip is exactly as wide as its column at a thousand identifiers, and the page never scrolls sideways", async ({
  page,
}) => {
  const lines = Array.from({ length: 1000 }, (_, i) => data.batch[i % data.batch.length] ?? "");
  const results = await convertList(page, lines);
  await expect(page.locator(".strip__svg")).toBeVisible();
  expect(await stripCells(page, results.length)).toEqual(results.map(kindOf));
  for (const width of [320, 390, 1440]) {
    await page.setViewportSize({ width, height: 844 });
    await expect
      .poll(() => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth))
      .toBe(0);
    const box = await page.locator(".strip__svg").evaluate((e) => {
      const r = e.getBoundingClientRect();
      const column = (e.closest(".batch-results") ?? e).getBoundingClientRect();
      return { left: r.left, right: r.right, columnLeft: column.left, columnRight: column.right };
    });
    expect(
      Math.abs(box.left - box.columnLeft),
      `the strip starts at the column's edge at ${String(width)} px`,
    ).toBeLessThan(1);
    expect(
      Math.abs(box.right - box.columnRight),
      `the strip ends at the column's edge at ${String(width)} px`,
    ).toBeLessThan(1);
  }
});

test("the table says once what holds for every row: each status's mark and word, no empty column", async ({
  page,
  request,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const statuses = await titlesOf(request, "statuses");
  const notes = await titlesOf(request, "notes");
  const results = await convertList(page, data.batch);
  const table = page.getByRole("region", { name: /^Results: / });
  await expect(table).toBeVisible();
  for (const [i, r] of results.entries()) {
    const status = page.locator(`tbody[data-row="${String(i)}"] td.b-status`);
    // Every status is its mark and its word, IDTrack's title of it ("● Converted"), so that no status is a guess.
    const title = statuses.get(r.status) ?? r.status;
    await expect(status).toContainText(title, { ignoreCase: true });
    const seen = await status.evaluate((e) => {
      const visible = (n: Node): string =>
        n instanceof Element && n.classList.contains("visually-hidden")
          ? ""
          : n.nodeType === 3
            ? (n.textContent ?? "")
            : [...n.childNodes].map(visible).join("");
      return visible(e).trim();
    });
    // A converted answer is its mark and word, and where its reading differs from the list's (said once over the
    // table), that reading after it (lib/batchTable.ts, readingDiffers).
    const read = (await status.locator(".b-status__read").count())
      ? ((await status.locator(".b-status__read").textContent()) ?? "")
      : "";
    if (r.status === "converted") expect(seen.toLowerCase()).toBe(`●${title}${read}`.toLowerCase());
    else expect(seen.toLowerCase()).toContain(title.toLowerCase());
    // A row with a warning shows each kind once by IDTrack's title of the note, with its count where IDTrack writes
    // it more than once (a tie's note for each of its genes: "tie × 9"), the first three kinds in IDTrack's order.
    const shown = page.locator(`tbody[data-row="${String(i)}"] td.b-evidence li[data-note]`);
    const warnings = r.notes.filter((n) => n.tone === "warning");
    const kinds = [...new Set(warnings.map((n) => n.code))].slice(0, 3);
    await expect(shown).toHaveCount(kinds.length);
    for (const [k, code] of kinds.entries()) {
      const count = warnings.filter((n) => n.code === code).length;
      await expect(shown.nth(k)).toHaveAttribute("data-note", code);
      await expect(shown.nth(k)).toHaveText(`${notes.get(code) ?? code}${count > 1 ? ` × ${String(count)}` : ""}`, {
        ignoreCase: true,
      });
    }
  }
  // A column whose every cell would be empty is not drawn; its name stays in Filter and sort.
  const decided = results.some((r) => r.decided_by !== null);
  await expect(table.getByRole("columnheader", { name: "Decided by" })).toHaveCount(decided ? 1 : 0);
  if (!decided) {
    await page.getByRole("button", { name: /^Filter and sort/ }).click();
    await expect(page.locator(".batch-tools")).toContainText("Decided by");
  }
  // A row without a warning says at most nine words at 1440 px besides what decided it: its place, its identifier, its
  // status, its gene and name, what it shares. What decided it says IDTrack's title of `decided_by` and, under it, the
  // agreement's title, and no word more.
  const decidedTitles = await titlesOf(request, "decided_by");
  const agreementTitles = await titlesOf(request, "agreements");
  const wordsOf = (text: string) => text.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w));
  for (const [i, r] of results.entries()) {
    if (warned(r)) continue;
    const { rest, decidedText } = await page
      .locator(`tbody[data-row="${String(i)}"] > tr`)
      .first()
      .evaluate((e) => {
        // What a sighted reader sees (text kept for a screen reader is not counted).
        const visible = (n: Node): string =>
          n instanceof Element && n.classList.contains("visually-hidden")
            ? " "
            : n.nodeType === 3
              ? (n.textContent ?? "")
              : [...n.childNodes].map(visible).join(" ");
        const cells = [...e.children];
        return {
          rest: cells
            .filter((c) => !c.classList.contains("b-decided"))
            .map(visible)
            .join(" "),
          decidedText: cells
            .filter((c) => c.classList.contains("b-decided"))
            .map(visible)
            .join(" "),
        };
      });
    expect(wordsOf(rest).length, rest).toBeLessThanOrEqual(9);
    const decidedWords = r.decided_by
      ? [
          decidedTitles.get(r.decided_by) ?? r.decided_by.replace(/_/g, " "),
          r.agreement ? (agreementTitles.get(r.agreement) ?? r.agreement.replace(/_/g, " ")) : "",
        ].join(" ")
      : "";
    expect(wordsOf(decidedText), decidedText).toEqual(wordsOf(decidedWords));
  }
  // No caption under the table: how to read it heads Filter and sort.
  await expect(page.locator(".batch-table > .fig-caption")).toHaveCount(0);
});

test("through the releases: one thread for each row with a path, from its read release to its target", async ({
  page,
}) => {
  const results = await convertList(page, data.batch);
  await page.getByRole("tab", { name: "Through the releases" }).click();
  const withPath = results
    .map((r, i) => ({ r, i }))
    .filter(({ r }) => r.graph_id !== null && r.candidates.some((c) => c.best));
  const threads = page.locator(".threads__thread");
  await expect(threads).toHaveCount(withPath.length);
  expect(await threads.evaluateAll((els) => els.map((e) => Number(e.getAttribute("data-row"))))).toEqual(
    withPath.map(({ i }) => i),
  );
  // Where the releases have the room (not on a phone, where the threads are lines alone), each thread carries its
  // lineage folded flat in the engine's marks: the release read first, the answer last.
  if (!test.info().project.name.startsWith("phone")) {
    await expect(threads.first().locator(".pd-glyph").first()).toHaveAttribute("data-glyph", /form|read/);
    await expect(threads.first().locator(".pd-glyph").last()).toHaveAttribute("data-glyph", "final");
  } else await expect(page.locator(".threads__svg .pd-glyph")).toHaveCount(0);
  // Pointing at a thread names its row in a note (a hint); a press opens nothing and stays on the tab.
  const first = withPath[0];
  if (first) {
    const svg = page.locator(".threads__svg");
    const height = Number(await svg.getAttribute("height"));
    const width = Number(await svg.getAttribute("width"));
    await svg.hover({ position: { x: width - 4, y: height / withPath.length / 2 } });
    await expect(page.locator(".threads .fig-note")).toContainText(first.r.query_id);
    await svg.click({ position: { x: width - 4, y: height / withPath.length / 2 } });
    await expect(page.getByRole("tab", { name: "Through the releases" })).toHaveAttribute("aria-selected", "true");
  }
  // The plate's Key, first on its line: the thread and exactly the kinds of mark the threads draw.
  const plate = page.locator("figure.batch-threads");
  await plate.getByRole("button", { name: /^Key/ }).click();
  const drawn = await plate
    .locator(".threads__svg .pd-glyph")
    .evaluateAll((els) => [...new Set(els.map((e) => e.getAttribute("data-glyph")))]);
  for (const glyph of drawn)
    await expect(plate.locator(`.plate__legend [data-glyph="${glyph ?? ""}"]`).first()).toBeAttached();
});

/** IDTrack's dating of a list (`POST …/dating`), as the page asks it: the list's distinct identifiers. */
async function datingOf(request: APIRequestContext, identifiers: readonly string[], written: string | null = null) {
  return (
    (await (
      await request.post(`/api/v1/organisms/${data.organism}/dating`, {
        data: { identifiers: [...new Set(identifiers)], written },
      })
    ).json()) as {
      dating: {
        range: { first: number; last: number } | null;
        years: [number, number] | null;
        datable: boolean;
        sentence: string;
        found: number;
        distinct: number;
      };
    }
  ).dating;
}

/** A range as the page writes it (`74–75`) and as `from_release` takes it (`74-75`, or `74` for one release). */
const rangeWords = (r: { first: number; last: number }) =>
  r.first === r.last ? String(r.first) : `${String(r.first)}–${String(r.last)}`;
const rangeArgument = (r: { first: number; last: number }) =>
  r.first === r.last ? r.first : `${String(r.first)}-${String(r.last)}`;

test("a list converted without a release is dated by IDTrack, and read at its range in one press", async ({
  page,
  request,
}) => {
  const dated = data.dated;
  test.skip(!dated, "no list the dating dates in this graph's data");
  if (!dated) return;
  // IDTrack's own dating of the list: a range that dates it.
  const dating = await datingOf(request, dated);
  expect(dating.datable).toBe(true);
  const range = dating.range;
  if (!range) throw new Error("a datable list has a range");
  const words = rangeWords(range);
  const asked: (number | string | null)[] = [];
  await page.route("**/convert/batch?format=json", (route) => {
    const body = route.request().postDataJSON() as { from_release: number | string | null; identifiers: string[] };
    if (body.identifiers.join("\n") === dated.join("\n")) asked.push(body.from_release);
    return route.continue();
  });
  await page.goto(`/batch?organism=${data.organism}`);
  await page.getByLabel("Identifiers", { exact: true }).fill(dated.join("\n"));
  await page.getByRole("button", { name: /^Convert/ }).click();
  const line = page.locator(".list-release");
  await expect(line).toContainText(`Your list was written at ${words}`);
  // The lead over the table says, once, how each row was read (IDTrack's default reading): no sentence on the
  // screen says the list was already read at the range.
  await expect(page.locator(".batch-lead").first()).toContainText("where it holds at the target, else at its latest");
  // IDTrack's sentence is the hint of "was written at"; the press is a button of its own.
  const press = line.getByRole("button", { name: `Read all at ${words}` });
  await line.locator(".list-release__term").first().hover();
  const card = page.locator(".list-release__card .hovercard__card");
  await expect(card).toContainText(dating.sentence.slice(1, 40));
  await expectAccessible(page);
  await press.click();
  await expect(page.locator(".batch-figure-head__setting")).toContainText(`from ${words}`);
  expect(asked).toEqual([null, rangeArgument(range)]);
  // After the press one quiet line says where the range came from, with the way back; the lead says it once.
  await expect(page.locator(".list-release")).toContainText(`Read at ${words}, the list’s range`);
  await expect(page.locator(".batch-lead").first()).toContainText(`at ${words}, from the list`);
  await expect(page.getByRole("button", { name: "Read each at its own release" })).toBeVisible();
  // The setting's words in the head open the form with the setting unfolded, From release holding the range.
  await page.getByRole("button", { name: /^The list/ }).click();
  await page.getByRole("button", { name: /^Change the list or the setting/ }).click();
  await expect(page.getByLabel("Identifiers", { exact: true })).toBeFocused();
  await expect(page.getByLabel("To release", { exact: true })).toBeVisible();
  await expect(page.getByLabel("From release", { exact: true })).toHaveValue(String(rangeArgument(range)));
});

test("Date the list shows IDTrack's dating and fills From release with its range where it dates the list", async ({
  page,
  request,
}) => {
  const dated = data.dated;
  test.skip(!dated, "no list the dating dates in this graph's data");
  if (!dated) return;
  const dating = await datingOf(request, dated);
  const range = dating.range;
  if (!range) throw new Error("a datable list has a range");
  const words = rangeWords(range);
  await page.goto(`/batch?organism=${data.organism}`);
  await page.getByLabel("Identifiers", { exact: true }).fill(dated.join("\n"));
  await page.getByRole("button", { name: /^Settings / }).click();
  const from = page.getByLabel("From release", { exact: true });
  await expect(from).toHaveValue("");
  await expect(from).toHaveAttribute("placeholder", "where each holds");
  await page.getByRole("button", { name: "Date the list" }).click();
  // IDTrack's sentence leads; its values follow, one a row: the range, whether it dates the list, what it rests on.
  const figure = page.locator(".infer__figure");
  await expect(figure.locator(".infer__sentence")).toContainText(dating.sentence.slice(1, 40));
  await expect(figure.locator(".infer__fact").first()).toContainText(rangeWords(range));
  await expect(figure).toContainText(`${String(dating.found)} of ${String(dating.distinct)}`);
  // The range dates the list: it fills From release, and the line says so.
  await expect(page.locator(".infer__use")).toContainText("holds");
  await expect(from).toHaveValue(String(rangeArgument(range)));
  await expect(page.locator(".batch-form__setting .settings-line")).toContainText(`from ${words}`);
  await expectAccessible(page);
});

test("Written in sends the time of writing with the dating, and IDTrack's dating cut to it is shown", async ({
  page,
  request,
}) => {
  const dated = data.dated;
  test.skip(!dated, "no list the dating dates in this graph's data");
  if (!dated) return;
  // The first year of the list's range: IDTrack cuts the range to the releases in use then.
  const years = (await datingOf(request, dated)).years;
  if (!years) throw new Error("a datable list has years");
  const written = String(years[0]);
  const cut = await datingOf(request, dated, written);
  const asked: unknown[] = [];
  await page.route("**/dating", (route) => {
    asked.push((route.request().postDataJSON() as { written: unknown }).written);
    return route.continue();
  });
  await page.goto(`/batch?organism=${data.organism}`);
  await page.getByLabel("Identifiers", { exact: true }).fill(dated.join("\n"));
  await page.getByRole("button", { name: /^Settings / }).click();
  const field = page.getByLabel("Written in", { exact: true });
  await field.fill(written);
  // Enter dates the list; it does not convert it.
  await field.press("Enter");
  const figure = page.locator(".infer__figure");
  await expect(figure.locator(".infer__sentence")).toContainText(cut.sentence.slice(1, 40));
  await expect(figure.locator(".infer__fact").nth(1)).toHaveText(`Written in${written}`);
  if (cut.range) await expect(figure.locator(".infer__fact").first()).toContainText(rangeWords(cut.range));
  expect(asked).toEqual([written]);
  await expect(page.locator(".batch-results")).toHaveCount(0);
  await expectAccessible(page);
});

test("a list the dating cannot date is offered no range", async ({ page, request }) => {
  const dating = await datingOf(request, data.batch);
  test.skip(dating.datable, "the graph's list is dated by its dating");
  await page.goto(`/batch?organism=${data.organism}`);
  await page.getByLabel("Identifiers", { exact: true }).fill(list());
  await page.getByRole("button", { name: /^Settings / }).click();
  await page.getByRole("button", { name: "Date the list" }).click();
  await expect(page.locator(".infer__sentence")).toContainText(dating.sentence.slice(1, 40));
  await expect(page.locator(".infer__use")).toHaveCount(0);
  await expect(page.getByLabel("From release", { exact: true })).toHaveValue("");
});

test("one result, one count on every tab: an identifier the graph did not match is read at no release", async ({
  page,
  request,
}) => {
  const { snapshot_release: top } = (await (await request.get(`/api/v1/organisms/${data.organism}`)).json()) as {
    snapshot_release: number;
  };
  // The setting is read from the address; the tab is kept in it.
  await page.goto(`/batch?organism=${data.organism}&from=${String(top)}`);
  await page.getByLabel("Identifiers", { exact: true }).fill(list());
  await page.getByRole("button", { name: /^Convert/ }).click();
  await expect(page.locator(".batch-figure-head__setting")).toContainText(`from ${String(top)} to`);
  const asked = (await (
    await request.post(`/api/v1/organisms/${data.organism}/convert/batch?format=json`, {
      data: { identifiers: data.batch, from_release: top, explain: false },
    })
  ).json()) as { results: { graph_id: string | null; read_at: { first: number; last: number } | null }[] };
  // Read at a release only where the graph matched the identifier; the others at none, whatever release was given.
  const none = asked.results.filter((r) => r.graph_id === null).length;
  expect(none).toBeGreaterThan(0);
  const byRelease = new Map<string, number>();
  for (const r of asked.results)
    if (r.graph_id !== null && r.read_at !== null)
      byRelease.set(rangeWords(r.read_at), (byRelease.get(rangeWords(r.read_at)) ?? 0) + 1);
  await page.getByRole("button", { name: /^Filter and sort/ }).click();
  await expect(page.getByRole("group", { name: "Show the rows by read" })).toContainText(`not read ${String(none)}`);
  await page.getByRole("tab", { name: "Through the releases" }).click();
  await expect(page).toHaveURL(/view=releases/);
  // The releases read at, with their counts, are in the plate's More.
  await page.locator(".batch-threads").getByRole("button", { name: /^More/ }).click();
  const line = page.locator(".batch-readat__data").first();
  await expect(line).toContainText(`${String(none)} read at no release`);
  for (const [release, n] of byRelease) await expect(line).toContainText(`${release} (${String(n)})`);
  // Kept for the session a second after it came, at the browser's next idle moment; then a reload shows it again.
  await expect
    .poll(() => page.evaluate(() => Object.keys(sessionStorage).some((k) => k.includes("batch.result"))), {
      timeout: 15_000,
    })
    .toBe(true);
  await page.reload();
  await expect(page.getByRole("tab", { name: "Through the releases" })).toHaveAttribute("aria-selected", "true");
});

test("after Convert the form folds into the answer's head, and the first row of the answer is in the first screen", async ({
  page,
}, info) => {
  test.skip(info.project.name.startsWith("phone"), "the first screen of a wide window");
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`/batch?organism=${data.organism}`);
  await page.getByLabel("Identifiers", { exact: true }).fill(list());
  await page.getByRole("button", { name: /^Convert/ }).click();
  await expect(page.locator("#batch-summary")).toBeFocused();
  await expect(page.getByLabel("Identifiers", { exact: true })).toBeHidden();
  // The answer's head says the list once (the count and the setting; its menu changes it); the folded line has left.
  await expect(page.locator("#batch-summary")).toContainText(`${String(data.batch.length)} identifiers`);
  await expect(page.locator(".batch-folded")).toHaveCount(0);
  const firstRow = page.locator("table.table--batch tbody tr").first();
  await expect(firstRow).toBeVisible();
  await expect.poll(async () => (await firstRow.boundingBox())?.y ?? 9999).toBeLessThan(900 - 40);
  await page.getByRole("button", { name: /^The list/ }).click();
  await page.getByRole("button", { name: /^Change the list or the setting/ }).click();
  await expect(page.getByLabel("Identifiers", { exact: true })).toBeFocused();
});

test("a table that fits its frame scrolls with the page, never in a box of its own", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 800 });
  await page.goto(`/batch?organism=${data.organism}`);
  await page.getByLabel("Identifiers", { exact: true }).fill(list());
  await page.getByRole("button", { name: /^Convert/ }).click();
  const wrap = page.locator(".table--batch").locator("xpath=ancestor::*[contains(@class,'table-wrap')]");
  await expect(wrap).toBeVisible();
  const overflowY = await wrap.evaluate((e) => getComputedStyle(e).overflowY);
  expect(["visible", "clip"]).toContain(overflowY);
});

test("the names beside the genes are asked for every gene a row reaches, not only those a closed row shows", async ({
  page,
}) => {
  const bodies: { identifiers: string[]; from_release: number | null; to_release: number | null; explain: boolean }[] =
    [];
  await page.route("**/convert/batch?format=json", (route) => {
    bodies.push(route.request().postDataJSON() as (typeof bodies)[number]);
    return route.continue();
  });
  const answer = page.waitForResponse(
    (r) =>
      r.url().includes("/convert/batch") &&
      (r.request().postDataJSON() as { explain?: boolean } | null)?.explain === true,
  );
  await page.goto(`/batch?organism=${data.organism}`);
  await page.getByLabel("Identifiers", { exact: true }).fill(list());
  await page.getByRole("button", { name: /^Convert/ }).click();
  const parsed = (await (await answer).json()) as {
    to_release: number;
    results: { to_release: number; no_target: boolean; candidates: { gene: string }[] }[];
  };
  await expect(page.locator("table.table--batch")).toBeVisible();
  const target = parsed.results[0]?.to_release;
  // The names: one more batch of the genes, read and answered at the target, without the paths.
  await expect.poll(() => bodies.filter((b) => !b.explain && b.from_release === target).length).toBeGreaterThan(0);
  const asked = new Set(bodies.filter((b) => !b.explain && b.from_release === target).flatMap((b) => b.identifiers));
  for (const r of parsed.results.filter((x) => !x.no_target))
    for (const c of r.candidates) expect(asked.has(c.gene), `the names of ${c.gene} are asked`).toBe(true);
});

test("one filter: a count's Show lights its chip, and the download offers the rows shown, the filter named", async ({
  page,
}) => {
  await page.goto(`/batch?organism=${data.organism}`);
  await page.getByLabel("Identifiers", { exact: true }).fill(list());
  await page.getByRole("button", { name: /^Convert/ }).click();
  const rows = page.getByRole("region", { name: /^Results: / }).locator("tbody:not(.batch-spacer) > tr");
  await expect(rows).toHaveCount(data.batch.length);
  await page.getByRole("button", { name: /^How the list was answered/ }).click();
  // A list whose every count is none shows no Show at all: the test has nothing to narrow.
  await expect(page.getByRole("group", { name: "How the list was answered" })).toBeVisible();
  const show = page.getByRole("button", { name: /^Show only these rows: / }).first();
  const shown = (await show.count()) > 0;
  const n = shown ? Number(/, (\d+)$/.exec((await show.getAttribute("aria-label")) ?? "")?.[1] ?? "0") : 0;
  test.skip(n === 0 || n === data.batch.length, "no count narrows this list");
  await show.click();
  await expect(rows).toHaveCount(n);
  const toggle = page.getByRole("button", { name: /^Filter and sort/ });
  await expect(toggle).toContainText("a filter is on");
  await toggle.click();
  await expect(
    page.getByRole("group", { name: "Show the rows by counted" }).locator('button[aria-pressed="true"]'),
  ).toHaveCount(1);
  // The drawer offers the rows shown (the default) or all, and names the filter in the file and the sentence.
  await page.getByRole("button", { name: /^The list/ }).click();
  await page.getByRole("button", { name: /^Download and cite/ }).click();
  await expect(page.getByRole("radio", { name: `The ${String(n)} rows shown` })).toBeChecked();
  await expect(page.locator(".cite__sentence")).toContainText(
    `The table holds ${String(n)} of the ${String(data.batch.length)} rows`,
  );
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Save the table as CSV with notes" }).click();
  const lines = readFileSync(await (await download).path(), "utf8")
    .trimEnd()
    .split("\n");
  expect(lines.filter((l) => !l.startsWith("#"))).toHaveLength(n + 1);
  expect(lines.some((l) => l.startsWith(`# rows: ${String(n)} of the ${String(data.batch.length)} rows`))).toBe(true);
  // The drawer's first download is the one for a spreadsheet: the header on line 1, the notes a text file of their own.
  await expect(page.locator(".batch-downloads-drawer .file__actions button").first()).toHaveAccessibleName(
    /^Download for a spreadsheet/,
  );
  const sheet = page.waitForEvent("download");
  await page.getByRole("button", { name: /^Download for a spreadsheet/ }).click();
  const first = readFileSync(await (await sheet).path(), "utf8").split("\n")[0] ?? "";
  expect(first.startsWith("index,line,query,read_as,match,read_at,status")).toBe(true);
  const notes = page.waitForEvent("download");
  await page.getByRole("button", { name: /^Notes \(\.txt\)/ }).click();
  expect((await notes).suggestedFilename()).toMatch(/_notes\.txt$/);
  await page.getByRole("radio", { name: `All ${String(data.batch.length)} rows` }).click();
  await expect(page.locator(".cite__sentence")).not.toContainText("The table holds");
  await expectAccessible(page);
});

test("Names refuses a release that is no whole number without asking the api", async ({ page }) => {
  let asked = 0;
  await page.route("**/names-of**", (route) => {
    asked += 1;
    return route.continue();
  });
  await page.goto(`/names?organism=${data.organism}&gene=${data.unknownVersion.identifier}&release=abc`);
  await expect(page.getByRole("heading", { name: "Not a release: abc" })).toBeVisible();
  expect(asked).toBe(0);
  await page.getByRole("button", { name: "Ask at every release" }).click();
  await expect(page).not.toHaveURL(/release=abc/);
});

test("Names: a gene id without its version is asked as written, and IDTrack names every version's names (at a release, the one listed there)", async ({
  page,
  request,
}) => {
  const gene = data.unknownVersion.identifier.replace(/\.\d+$/, "");
  interface Match {
    name: string;
    gene: string;
    database: string;
    releases: number[];
  }
  const namesOf = async (release: number | null) =>
    (
      (await (
        await request.get(
          `/api/v1/organisms/${data.organism}/names-of?gene=${gene}${release === null ? "" : `&release=${String(release)}`}`,
        )
      ).json()) as { matches: Match[] }
    ).matches;
  const asked: string[] = [];
  const refused: string[] = [];
  page.on("request", (r) => {
    if (/\/api\/v1\/organisms\/[^/]+\/(names-of|convert)/.test(r.url())) asked.push(r.url());
  });
  page.on("response", (r) => {
    if (r.url().includes("/api/v1/") && r.status() >= 400) refused.push(r.url());
  });
  // Without a release: the id as written, one request, every version's names, each lane a name of the api's answer.
  const every = await namesOf(null);
  expect(every.length).toBeGreaterThan(0);
  for (const match of every) expect(match.gene.startsWith(`${gene}.`)).toBe(true);
  await page.goto(`/names?organism=${data.organism}&gene=${gene}`);
  const verdict = page.locator(".names-verdict");
  await expect(verdict).toHaveText(new RegExp(`^${gene} has .+ in .+\\.$`));
  await expect(page.locator(".names-of")).toHaveCount(Math.min(every.length, 40));
  expect(asked.map((u) => new URL(u).pathname.split("/").at(-1))).toEqual(["names-of"]);
  expect(new URL(asked[0] ?? "").searchParams.get("gene")).toBe(gene);
  await expectAccessible(page);
  // At a release of its first name: the names of the version listed there, as the api gives them.
  const at = every[0]?.releases[0] ?? 0;
  const there = await namesOf(at);
  await page.goto(`/names?organism=${data.organism}&gene=${gene}&release=${String(at)}`);
  await expect(verdict).toHaveText(new RegExp(`^${gene} has .+ in .+\\.$`));
  await expect(page.locator(".names-of")).toHaveCount(Math.min(there.length, 40));
  expect(refused).toEqual([]);
  // The release asked at is said once on the screen: in the folded question, not again under it.
  await expect(page.locator(".names-folded")).toContainText(`at release ${String(at)}`);
  expect((await page.locator("main").innerText()).split(`at release ${String(at)}`).length - 1).toBe(1);
});

test("Names: the name question is asked at a release, which is marked on the lanes", async ({ page, request }) => {
  const { snapshot_release: top } = (await (await request.get(`/api/v1/organisms/${data.organism}`)).json()) as {
    snapshot_release: number;
  };
  const asked: (string | null)[] = [];
  await page.route("**/genes-named**", (route) => {
    asked.push(new URL(route.request().url()).searchParams.get("release"));
    return route.continue();
  });
  await page.goto(`/names?organism=${data.organism}`);
  // The form is one field and its button; its settings are folded in one line of words, a press from their fields.
  await expect(page.getByLabel("At release", { exact: true })).toBeHidden();
  await page.getByLabel("Name", { exact: true }).fill(data.name);
  await page.getByRole("button", { name: /^Settings/ }).click();
  await page.getByLabel("At release", { exact: true }).fill(String(top));
  await expect(page.getByRole("button", { name: /^Settings/ })).toContainText(`at release ${String(top)}`);
  await page.getByRole("button", { name: "Find genes" }).click();
  await expect(page).toHaveURL(new RegExp(`release=${String(top)}`));
  // The release is the folded question's, said once: the answer's sentence does not repeat it.
  await expect(page.locator(".names-verdict").first()).not.toContainText("at release");
  // The signature line names the request the lanes were drawn from, with its query, as the page sent it (cut to fit
  // its line where it is long, whole for a screen reader).
  const signed = page.locator(".plate__request").first();
  const whole = `GET /api/v1/organisms/${data.organism}/genes-named?name=${encodeURIComponent(data.name)}&release=${String(top)}`;
  expect(await signed.evaluate((e) => e.querySelector(".visually-hidden")?.textContent ?? e.textContent)).toBe(whole);
  // The lanes' Key, first on the plate's signature line: only the marks drawn (the release asked among them).
  await page.locator(".names-figure .plate__key").click();
  await expect(page.getByRole("region", { name: "Key of the figure" })).toContainText("The release asked");
  await page.keyboard.press("Escape");
  expect(asked).toEqual([String(top)]);
  // The answer is the page's subject: the head is the title alone, the examples have left, and the form is folded to
  // one line that says the question; Change opens it with the focus in its field.
  await expect(page.locator(".page-head .lede")).toHaveCount(0);
  await expect(page.locator(".names-try")).toHaveCount(0);
  await expect(page.locator(".names-folded")).toContainText(`The name: ${data.name} · at release ${String(top)}`);
  await page.getByRole("button", { name: "Change" }).click();
  await expect(page.getByLabel("Name", { exact: true })).toBeFocused();
});

test("Names: a search says its wait once it passes 150 ms, and its lanes draw along time once, with no shift", async ({
  page,
}) => {
  await page.goto(`/names?organism=${data.organism}`);
  await page.route("**/genes-named**", async (route) => {
    await new Promise((done) => setTimeout(done, 1200));
    await route.continue();
  });
  await page.getByLabel("Name", { exact: true }).fill(data.name);
  await page.getByRole("button", { name: "Find genes" }).click();
  const status = page.locator('p[role="status"][data-said]');
  await expect(status).toHaveText(`Finding the genes named ${data.name}…`);
  // The lanes, once drawn, are uncovered along time (one clip animation of 900 ms on their plate).
  await expect
    .poll(
      () =>
        page
          .locator(".names-plate")
          .first()
          .evaluate((e) => e.getAnimations().map((a) => (a.effect?.getTiming().duration ?? 0) as number)),
      { intervals: [50] },
    )
    .toContain(900);
  await expect(page.locator(".names-verdict").first()).toBeVisible();
  // Arriving on an answer's address, the form is folded from the first paint: nothing above the lanes moves.
  await page.unroute("**/genes-named**");
  await page.addInitScript(() => {
    const shifts: number[] = [];
    (window as unknown as { __shifts: number[] }).__shifts = shifts;
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries() as (PerformanceEntry & { value: number; hadRecentInput: boolean })[])
        if (!entry.hadRecentInput) shifts.push(entry.value);
    }).observe({ type: "layout-shift", buffered: true });
  });
  await page.goto(`/names?organism=${data.organism}&name=${encodeURIComponent(data.name)}`);
  await expect(page.locator(".names-verdict").first()).toBeVisible();
  await page.waitForTimeout(1500);
  const shift = await page.evaluate(() =>
    (window as unknown as { __shifts: number[] }).__shifts.reduce((a, b) => a + b, 0),
  );
  expect(shift).toBeLessThanOrEqual(0.01);
});

test("a refused setting never takes away the answer shown: it stays under the error, which offers the list without it", async ({
  page,
}) => {
  await page.goto(`/batch?organism=${data.organism}`);
  await page.getByLabel("Identifiers", { exact: true }).fill(list());
  await page.getByRole("button", { name: /^Convert/ }).click();
  const head = page.locator(".batch-figure-head__line");
  await expect(head).toBeVisible();
  // A release the graph does not hold (and no year): the api refuses it.
  // The list's menu changes it: the form opens with its setting unfolded.
  await page.getByRole("button", { name: /^The list/ }).click();
  await page.getByRole("button", { name: /^Change the list or the setting/ }).click();
  await page.getByLabel("To release", { exact: true }).fill("999");
  await page.getByRole("button", { name: /^Convert/ }).click();
  await expect(page.getByRole("alert")).toBeVisible();
  // The last answer stays under it, and the way on converts the list without the refused release.
  await expect(head).toBeVisible();
  await page.getByRole("button", { name: "Convert without the to release" }).click();
  await expect(page.getByRole("alert")).toHaveCount(0);
  await expect(head).toBeVisible();
  await expect(page).not.toHaveURL(/to=999/);
});

test("an address whose release is no whole number is said on A list's arrival, its field open", async ({ page }) => {
  await page.goto(`/batch?organism=${data.organism}&to=abc`);
  await expect(page.getByText("A release is a whole number.")).toBeVisible();
  await expect(page.getByLabel("To release", { exact: true })).toBeVisible();
});

test("a list's reads after its answer end on a server that refuses: one wait, then stated, then the person's Try again", async ({
  page,
}) => {
  const { identifier, to } = data.unresolved;
  // What an identifier that converts to nothing was: read and answered at the release it was read at.
  let refused = 0;
  const lives = (body: { from_release?: number | null; to_release?: number | null } | null) =>
    body !== null && body.from_release !== null && body.from_release === body.to_release;
  await page.route("**/convert/batch?format=json", (route) => {
    const body = route.request().postDataJSON() as { from_release?: number | null; to_release?: number | null };
    if (!lives(body)) return route.continue();
    refused += 1;
    return route.fulfill({
      status: 429,
      headers: { "Retry-After": "1", "Content-Type": "application/json" },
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
  });
  await page.goto(`/batch?organism=${data.organism}${to === undefined ? "" : `&to=${String(to)}`}`);
  await page.getByLabel("Identifiers", { exact: true }).fill(identifier);
  await page.getByRole("button", { name: /^Convert/ }).click();
  const row = page.locator("tbody[data-row='0']");
  await expect(row).toContainText("not asked: the server refused it (429)");
  // Asked once, and once more after the wait the refusal named; then nothing more is sent.
  expect(refused).toBe(2);
  await page.waitForTimeout(3000);
  expect(refused).toBe(2);
  await expectAccessible(page);
  // The person asks again: the server answers, and the row says what the identifier was.
  await page.unroute("**/convert/batch?format=json");
  await row.getByRole("button", { name: "Try again" }).click();
  await expect(row).not.toContainText("not asked");
  await expect(row).not.toContainText("asking what it was");
});
