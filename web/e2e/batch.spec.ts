// The batch's behaviour as a person meets it: a failure says only what will happen (a batch that failed for want of
// an answer is asked again when the connection returns), work started is never dropped by an organism switch, the
// answer is kept for the session once (typing does not write it again), a row named in another row is reached by a
// press, and a large insertion never holds the page. The summary and the tabs of the results.
import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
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
  await page.waitForTimeout(600);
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

test("a row named in another row ('also the answer of #3') is reached by a press", async ({ page }) => {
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
  await expect(page.locator(".batch-figure-head__refused")).toContainText("(why?)");
});

test("an item read as another item's copy opens the path of that item, whose answer is the row's", async ({ page }) => {
  const name = data.symbol.identifier;
  await page.goto(`/batch?organism=${data.organism}`);
  await page.getByLabel("Identifiers", { exact: true }).fill(`${name}\n${name}-1`);
  await page.getByRole("button", { name: /^Convert/ }).click();
  const row = page.locator('tbody[data-row="1"]');
  await expect(row).toBeVisible();
  test.skip(!(await row.locator(".b-id").innerText()).includes("read as"), "not read as a copy here");
  const word = /(Converted|Tie|No target|Not found|Unknown version|No conversion)/.exec(
    await row.locator(".b-status .status").first().innerText(),
  )?.[1];
  // The path is in the opened row.
  await row.locator(".batch-toggle").click();
  const path = row.getByRole("link", { name: /^Path/ });
  const href = await path.getAttribute("href");
  expect(new URL(href ?? "", "http://x").searchParams.get("id")).toBe(name);
  await path.click();
  await expect(page.locator("main .status").first()).toContainText(word ?? "?");
});

test("the summary draws only the counts that hold rows; the others are one quiet line", async ({ page }) => {
  await page.goto(`/batch?organism=${data.organism}`);
  await page.getByLabel("Identifiers", { exact: true }).fill(list());
  await page.getByRole("button", { name: /^Convert/ }).click();
  // The answer's head is set in the section's tier, and takes the focus when the answer comes.
  const head = page.locator("#batch-summary");
  await expect(head).toBeFocused();
  expect(await head.evaluate((e) => getComputedStyle(e).fontFamily)).toContain("Source Serif");
  // The counts are one press away, under the statuses; the results are tabs (the table first).
  await expect(page.locator(".counts")).toHaveCount(0);
  await page.getByRole("button", { name: /^How the batch was answered/ }).click();
  await expect(page.locator(".counts")).toBeVisible();
  for (const value of await page.locator(".count__value .mono").allInnerTexts())
    expect(value === "…" || Number(value.replace(/\s/g, "")) > 0, `a drawn count is no zero: ${value}`).toBe(true);
  await expect(page.getByRole("tab", { name: /^Table/ })).toHaveAttribute("aria-selected", "true");
  await page.getByRole("tab", { name: "Through the releases" }).click();
  await expect(page.getByRole("tabpanel")).toContainText("What the best paths crossed");
});

test("the status bar is exactly as wide as its column, whatever the shares, and the page never scrolls sideways", async ({
  page,
}) => {
  // 497 / 1 / 2: a share of a few is drawn at its minimum width, taken from the others' room.
  const lines = [
    ...Array.from({ length: 497 }, () => data.symbol.identifier),
    data.notFound.identifier,
    data.unknownVersion.identifier,
    data.unknownVersion.identifier,
  ];
  await page.goto(`/batch?organism=${data.organism}`);
  await page.getByLabel("Identifiers", { exact: true }).fill(lines.join("\n"));
  await page.getByRole("button", { name: /^Convert/ }).click();
  const bar = page.locator(".sbar");
  await expect(bar).toBeVisible();
  for (const width of [320, 390, 1440]) {
    await page.setViewportSize({ width, height: 844 });
    await expect
      .poll(() => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth))
      .toBe(0);
    const box = await bar.evaluate((e) => {
      const r = e.getBoundingClientRect();
      const parent = (e.parentElement ?? e).getBoundingClientRect();
      const segments = [...e.children].map((c) => c.getBoundingClientRect());
      return {
        left: r.left,
        right: r.right,
        parentRight: parent.right,
        first: segments[0]?.left ?? 0,
        last: segments[segments.length - 1]?.right ?? 0,
        narrowest: Math.min(...segments.map((c) => c.width)),
        count: segments.length,
      };
    });
    expect(box.count, `three statuses at ${String(width)} px`).toBe(3);
    expect(box.right).toBeLessThanOrEqual(box.parentRight + 0.5);
    expect(
      Math.abs(box.first - box.left),
      `the first segment starts at the bar's edge at ${String(width)} px`,
    ).toBeLessThan(0.5);
    expect(
      Math.abs(box.last - box.right),
      `the last segment ends at the bar's edge at ${String(width)} px`,
    ).toBeLessThan(0.5);
    expect(box.narrowest).toBeGreaterThanOrEqual(2.9);
  }
});

test("a list converted without a release is asked where it comes from, and read at that release in one press", async ({
  page,
  request,
}) => {
  const dated = data.dated;
  test.skip(!dated, "no list that dates itself in this graph's data");
  if (!dated) return;
  // IDTrack's own answer of where the list comes from: a margin (the list dates itself), and the release that finds
  // the most (the first of them where several tie).
  const inference = (await (
    await request.post(`/api/v1/organisms/${data.organism}/source-inference`, {
      data: { identifiers: [...new Set(dated)], mode: "release" },
    })
  ).json()) as { inference: { band: number[]; margin: number | null; counts: [number, number][] } };
  expect(inference.inference.margin).not.toBeNull();
  const most = Math.max(...inference.inference.counts.map(([, n]) => n));
  const best = Math.min(...inference.inference.counts.filter(([, n]) => n === most).map(([r]) => r));
  const asked: (number | null)[] = [];
  await page.route("**/convert/batch?format=json", (route) => {
    const body = route.request().postDataJSON() as { from_release: number | null; identifiers: string[] };
    if (body.identifiers.join("\n") === dated.join("\n")) asked.push(body.from_release);
    return route.continue();
  });
  await page.goto(`/batch?organism=${data.organism}`);
  await page.getByLabel("Identifiers", { exact: true }).fill(dated.join("\n"));
  await page.getByRole("button", { name: /^Convert/ }).click();
  const line = page.locator(".list-release");
  await expect(line).toContainText(String(best));
  // The press explains itself in its card.
  const press = line.getByRole("button", { name: new RegExp(`^Read it at ${String(best)}`) });
  await press.hover();
  await expect(page.locator(".list-release__card .hovercard__card")).toContainText("Without a release");
  await expectAccessible(page);
  await press.click();
  await expect(page.locator(".batch-figure-head__setting")).toContainText(`from ${String(best)} to`);
  expect(asked).toEqual([null, best]);
  // After the press one quiet line says where the release came from, with the way back.
  await expect(page.locator(".list-release")).toContainText(`Read at ${String(best)}, the release the list looks like`);
  await expect(page.getByRole("button", { name: "Read each at its own release" })).toBeVisible();
  // The setting's words in the head open the form with the setting unfolded, To release focused.
  await page.locator(".batch-figure-head__change").click();
  await expect(page.getByLabel("To release", { exact: true })).toBeFocused();
  await expect(page.getByLabel("From release", { exact: true })).toHaveValue(String(best));
});

test("Infer it from the list fills From release only where one release finds the most", async ({ page, request }) => {
  const dated = data.dated;
  test.skip(!dated, "no list that dates itself in this graph's data");
  if (!dated) return;
  const inference = (await (
    await request.post(`/api/v1/organisms/${data.organism}/source-inference`, {
      data: { identifiers: [...new Set(dated)], mode: "release" },
    })
  ).json()) as { inference: { counts: [number, number][] } };
  const most = Math.max(...inference.inference.counts.map(([, n]) => n));
  const maxima = inference.inference.counts.filter(([, n]) => n === most).map(([r]) => r);
  const first = String(Math.min(...maxima));
  await page.goto(`/batch?organism=${data.organism}`);
  await page.getByLabel("Identifiers", { exact: true }).fill(dated.join("\n"));
  await page.getByRole("button", { name: /^Settings / }).click();
  const from = page.getByLabel("From release", { exact: true });
  await expect(from).toHaveValue("");
  await expect(from).toHaveAttribute("placeholder", "each at its own release");
  await page.getByRole("button", { name: "Infer it from the list" }).click();
  if (maxima.length === 1) {
    // One release finds the most: it fills From release, and the line says so.
    await expect(page.locator(".infer__use")).toContainText("holds");
    await expect(from).toHaveValue(first);
  } else {
    // Several tie: none is singled out or filled in; the first of them is offered.
    await expect(page.locator(".infer__words").first()).toContainText("each find");
    await expect(from).toHaveValue("");
    await page.getByRole("button", { name: `Read the list at ${first}, the first of them` }).click();
    await expect(from).toHaveValue(first);
  }
  await expect(page.locator(".batch-form__setting .settings-line")).toContainText(`from ${first} to`);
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
  ).json()) as { results: { graph_id: string | null; from_release: number | null }[] };
  // Read at a release only where the graph matched the identifier; the others at none, whatever release was given.
  const none = asked.results.filter((r) => r.graph_id === null).length;
  expect(none).toBeGreaterThan(0);
  const byRelease = new Map<number, number>();
  for (const r of asked.results)
    if (r.graph_id !== null && r.from_release !== null)
      byRelease.set(r.from_release, (byRelease.get(r.from_release) ?? 0) + 1);
  await page.getByRole("button", { name: /^Filter and sort/ }).click();
  await expect(page.getByRole("group", { name: "Show the rows by read" })).toContainText(`not read ${String(none)}`);
  await page.getByRole("tab", { name: "Through the releases" }).click();
  await expect(page).toHaveURL(/view=releases/);
  const line = page.locator(".batch-readat__data").first();
  await expect(line).toContainText(`${String(none)} read at no release`);
  for (const [release, n] of byRelease) await expect(line).toContainText(`${String(release)} (${String(n)})`);
  await page.reload();
  await expect(page.getByRole("tab", { name: "Through the releases" })).toHaveAttribute("aria-selected", "true");
});

test("after Convert the form folds to one line, and the first row of the answer is in the first screen", async ({
  page,
}, info) => {
  test.skip(info.project.name.startsWith("phone"), "the first screen of a wide window");
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`/batch?organism=${data.organism}`);
  await page.getByLabel("Identifiers", { exact: true }).fill(list());
  await page.getByRole("button", { name: /^Convert/ }).click();
  await expect(page.locator("#batch-summary")).toBeFocused();
  await expect(page.getByLabel("Identifiers", { exact: true })).toBeHidden();
  await expect(page.locator(".batch-folded")).toContainText(`The list: ${String(data.batch.length)} identifiers`);
  const firstRow = page.locator("table.table--batch tbody tr").first();
  await expect(firstRow).toBeVisible();
  await expect.poll(async () => (await firstRow.boundingBox())?.y ?? 9999).toBeLessThan(900 - 40);
  await page.getByRole("button", { name: "Change the list or the setting" }).click();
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
  await page.getByRole("button", { name: /^How the batch was answered/ }).click();
  const show = page.getByRole("button", { name: /^Show only these rows: / }).first();
  const n = Number(/, (\d+)$/.exec((await show.getAttribute("aria-label")) ?? "")?.[1] ?? "0");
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
  await page.getByRole("button", { name: "Download and cite" }).click();
  await expect(page.getByRole("radio", { name: `The ${String(n)} rows shown` })).toBeChecked();
  await expect(page.locator(".cite__sentence")).toContainText(
    `The table holds ${String(n)} of the ${String(data.batch.length)} rows`,
  );
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Save the table as CSV" }).click();
  const lines = readFileSync(await (await download).path(), "utf8")
    .trimEnd()
    .split("\n");
  expect(lines.filter((l) => !l.startsWith("#"))).toHaveLength(n + 1);
  expect(lines.some((l) => l.startsWith(`# rows: ${String(n)} of the ${String(data.batch.length)} rows`))).toBe(true);
  // For a spreadsheet: the header on line 1, the notes a text file of their own.
  const sheet = page.waitForEvent("download");
  await page.getByRole("button", { name: /^Save the table for a spreadsheet/ }).click();
  const first = readFileSync(await (await sheet).path(), "utf8").split("\n")[0] ?? "";
  expect(first.startsWith("index,line,identifier")).toBe(true);
  const notes = page.waitForEvent("download");
  await page.getByRole("button", { name: "Save the table's notes (.txt)" }).click();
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

test("Names: a gene id without its version offers its versions with their releases, and at a release reads the one active there", async ({
  page,
  request,
}) => {
  const gene = data.unknownVersion.identifier.replace(/\.\d+$/, "");
  await page.goto(`/names?organism=${data.organism}&gene=${gene}`);
  // Every version the api names, in one menu, each with the releases its own path gives, one press each.
  const refusal = (await (await request.get(`/api/v1/organisms/${data.organism}/names-of?gene=${gene}`)).json()) as {
    error: { allowed: string[] };
  };
  const menu = page.locator(".names-versions-menu__button");
  await expect(menu).toContainText(
    refusal.error.allowed.length === 1 ? "one version" : `${String(refusal.error.allowed.length)} versions`,
  );
  await expect(page.locator(".names-version-choice .chip")).toHaveCount(0);
  await expect(page.getByRole("alert")).toHaveCount(0);
  await expectAccessible(page);
  await menu.click();
  const chips = page.locator(".names-versions-menu").getByRole("button");
  await expect(chips).toHaveCount(refusal.error.allowed.length);
  await expect(chips.first().locator(".names-versions-menu__releases")).toHaveText(/^\d+(–\d+)?(, \d+(–\d+)?)*$/);
  await expectAccessible(page);
  await chips.last().click();
  await expect(page).toHaveURL(new RegExp(`gene=${refusal.error.allowed.at(-1)?.replace(".", "\\.") ?? ""}`));
  // At a release: IDTrack's convert says which version is active there, and its names follow.
  const last = refusal.error.allowed.at(-1) ?? "";
  // The release the id is read at by IDTrack alone (the latest at which it exists), and the version convert gives there.
  const { from_release: top } = (await (
    await request.get(`/api/v1/organisms/${data.organism}/convert?identifier=${gene}`)
  ).json()) as { from_release: number };
  const at = (await (
    await request.get(
      `/api/v1/organisms/${data.organism}/convert?identifier=${gene}&from_release=${String(top)}&to_release=${String(top)}`,
    )
  ).json()) as { candidates: { target: string; best: boolean }[] };
  const bests = [...new Set(at.candidates.filter((c) => c.best).map((c) => c.target))];
  expect(bests).toHaveLength(1);
  await page.goto(`/names?organism=${data.organism}&gene=${gene}&release=${String(top)}`);
  await expect(page.locator(".names-version-line")).toContainText(
    `${gene} is ${bests[0] ?? last} at release ${String(top)}`,
  );
  await expect(page.locator(".names-verdict, .empty").first()).toBeVisible();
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
  await expect(page.locator(".names-verdict").first()).toContainText(`at release ${String(top)}`);
  // The lanes' key is the plate's Key card, on its signature line.
  await page.getByRole("button", { name: "Key of the figure" }).click();
  await expect(page.locator(".names-legend")).toContainText("the release asked");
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
