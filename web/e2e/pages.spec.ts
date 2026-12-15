// The batch, names, Explore and Method pages, with real answers; exports equal to the api's own bytes.
import { expect, test, type Locator } from "@playwright/test";
import { readFileSync } from "node:fs";
import { groupedInteger, releaseRanges } from "../src/lib/numbers";
import { countName } from "../src/lib/explore/countAxis";
import { data, expectAccessible, expectWholeAndTyped, isPhone, shot, titlesOf } from "./helpers";

test("a batch: results in order with each status, exported as the api returned them", async ({ page }, info) => {
  const statusTitle = await titlesOf(page.request, "statuses");
  await page.goto(`/batch?organism=${data.organism}`);
  await expect(page.getByText("No list converted yet")).toBeVisible();
  await shot(page, info, "20-batch-empty");
  await page.getByLabel("Identifiers", { exact: true }).fill(data.batch.join("\n"));
  await page.getByRole("button", { name: /^Convert/ }).click();
  const table = page.getByRole("region", { name: /^Results: / });
  await expect(table).toBeVisible();
  const rows = table.locator("tbody tr");
  await expect(rows).toHaveCount(data.batch.length);
  for (const [i, identifier] of data.batch.entries())
    await expect(rows.nth(i).locator("td").nth(1)).toContainText(identifier);

  // The page asks with every path; the api's JSON it saves is that answer, byte for byte.
  const body = {
    identifiers: data.batch,
    from_release: null,
    to_release: null,
    to_database: null,
    from_database: null,
    explain: true,
    inference: true,
  };
  const json = await page.request.post(`/api/v1/organisms/${data.organism}/convert/batch?format=json`, { data: body });
  const parsed = (await json.json()) as { results: { status: string }[] };
  for (const [i, result] of parsed.results.entries()) {
    await expect(rows.nth(i)).toContainText(statusTitle(result.status), { ignoreCase: true });
  }
  // The files are in the drawer "Download and cite" (the list's menu opens it): the table first, the api's own files and
  // the provenance under it, flat under "For programs and provenance".
  await page.getByRole("button", { name: /^The list/ }).click();
  await page.getByRole("button", { name: /^Download and cite/ }).click();
  await expect(page.getByRole("dialog", { name: "Download and cite" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "For programs and provenance" })).toBeVisible();
  const downloadJson = page.waitForEvent("download");
  await page.getByRole("button", { name: /API.s JSON$/ }).click();
  const savedJson = readFileSync(await (await downloadJson).path(), "utf8");
  expect(savedJson).toBe(await json.text());

  // IDTrack's TSV (no path in it, its provenance's lines first) is asked again without the paths: the same table of the
  // same graph and settings, its lines equal but the request's id and the time of writing.
  const tsv = await page.request.post(`/api/v1/organisms/${data.organism}/convert/batch?format=tsv&provenance=true`, {
    data: { ...body, explain: false },
  });
  const downloadTsv = page.waitForEvent("download");
  await page.getByRole("button", { name: "Ask and save IDTrack's TSV" }).click();
  const savedTsv = readFileSync(await (await downloadTsv).path(), "utf8");
  const stable = (text: string) =>
    text
      .split("\n")
      .map((line) => (line.startsWith("# command ") ? line.replace(/request \S+$/, "") : line))
      .filter((line) => !line.startsWith("# written "));
  expect(stable(savedTsv)).toEqual(stable(await tsv.text()));
  // The table of one row per identifier: its provenance first (the graph's digest, the versions, the request), then
  // one row per identifier in the order given, each with its status as the api gave it.
  const version = (await (await page.request.get("/api/v1/version")).json()) as {
    idtrack_version: string;
    graphs: { organism: string; content_digest: string }[];
  };
  const downloadTable = page.waitForEvent("download");
  await page.getByRole("button", { name: "Save the table as TSV" }).click();
  const exported = readFileSync(await (await downloadTable).path(), "utf8")
    .trimEnd()
    .split("\n");
  const comments = exported.filter((l) => l.startsWith("#")).join("\n");
  const digest = version.graphs.find((g) => g.organism === data.organism)?.content_digest ?? "";
  expect(comments).toContain(digest);
  expect(comments).toContain(`IDTrack ${version.idtrack_version}`);
  expect(comments).toContain(`/organisms/${data.organism}/convert/batch`);
  const rowsOut = exported.filter((l) => !l.startsWith("#"));
  expect(rowsOut).toHaveLength(data.batch.length + 1);
  const columns = rowsOut[0]?.split("\t") ?? [];
  for (const [i, result] of parsed.results.entries()) {
    const cells = rowsOut[i + 1]?.split("\t") ?? [];
    expect(cells[0]).toBe(String(i + 1));
    expect(cells[columns.indexOf("query")]).toBe(data.batch[i]);
    expect(cells[columns.indexOf("status")]).toBe(result.status);
  }
  const downloadProvenance = page.waitForEvent("download");
  await page.getByRole("button", { name: "Save the provenance" }).click();
  const provenance = JSON.parse(readFileSync(await (await downloadProvenance).path(), "utf8")) as {
    graph: { content_digest: string };
    request: { body: { identifiers: string[] }; resolved: { to_release: number } };
  };
  expect(provenance.graph.content_digest).toBe(digest);
  // The target the server answered at is pinned beside the request as sent.
  expect(provenance.request.resolved.to_release).toBe(
    (parsed.results[0] as unknown as { to_release: number }).to_release,
  );
  expect(provenance.request.body.identifiers).toEqual(data.batch);
  // The TSV was a second request: the provenance names it.
  expect((provenance as unknown as { tsv: { request_id: string | null } | null }).tsv?.request_id).toBeTruthy();
  await expectAccessible(page);
  await shot(page, info, "21-batch-results");
});

/** One result of a batch's answer, the fields the figure's checks read. */
interface BatchAnswer {
  query_id: string;
  status: string;
  graph_id: string | null;
  read_at: { first: number; last: number } | null;
  to_release: number;
  no_target: boolean;
  notes: { code: string; tone: "warning" | "fact" }[];
  candidates: { target: string; gene: string; best: boolean }[];
}

/** A row of the batch's table against its answer: the gene of its best answer; an answer of several different
 *  identifiers says so under it (`byTarget`: each target's identifiers); its warnings (IDTrack's notes of that tone)
 *  stand in their column by their codes, each kind once, the first three kinds. */
async function expectRowAnswer(row: Locator, r: BatchAnswer, byTarget: ReadonlyMap<string, ReadonlySet<string>>) {
  const best = r.candidates.filter((c) => c.best);
  for (const c of best.slice(0, 3)) await expect(row.locator(".b-gene")).toContainText(c.gene);
  const shared = !r.no_target && best.some((c) => (byTarget.get(c.target)?.size ?? 0) > 1);
  await expect(row.locator(".batch-shared")).toHaveCount(shared ? 1 : 0);
  const warnings = new Set(r.notes.filter((n) => n.tone === "warning").map((n) => n.code));
  const cell = row.locator(".b-evidence");
  if (!(await cell.count())) return;
  const shown = await cell.locator(".batch-cautions__item").evaluateAll((els) => els.map((e) => e.dataset["note"]));
  expect(shown).toHaveLength(Math.min(3, warnings.size));
  // Each kind once (a tie's note for each of its genes is one item with its count).
  expect(new Set(shown).size).toBe(shown.length);
  for (const code of shown) expect(warnings.has(code ?? "")).toBe(true);
}

test("a batch's figure: the statuses counted, sorted, filtered, opened to every candidate", async ({ page }, info) => {
  const statusTitle = await titlesOf(page.request, "statuses");
  await page.goto(`/batch?organism=${data.organism}`);
  await page.getByLabel("Identifiers", { exact: true }).fill(data.batch.join("\n"));
  const answer = page.waitForResponse((r) => r.url().includes("/convert/batch"));
  await page.getByRole("button", { name: /^Convert/ }).click();
  const response = await answer;
  const parsed = (await response.json()) as { results: BatchAnswer[] };
  const table = page.getByRole("region", { name: /^Results: / });
  const rows = table.locator("tbody:not(.batch-spacer) > tr");
  await expect(rows).toHaveCount(data.batch.length);

  // Panel a: each status's count, as the answer has it; the server's time from its header, as it sent it.
  const counts = new Map<string, number>();
  for (const r of parsed.results) counts.set(r.status, (counts.get(r.status) ?? 0) + 1);
  const legend = page.locator(".batch-strip-line__counts");
  for (const [status, n] of counts)
    await expect(legend).toContainText(`${String(n)} ${statusTitle(status).toLowerCase()}`);
  // The api times every answer (Server-Timing); the page states the header of its own answer, as sent, with the unit
  // kept beside the number.
  const timing = /app;dur=([^,;]+)/.exec(response.headers()["server-timing"] ?? "");
  expect(timing, "the batch's answer carries Server-Timing").not.toBeNull();
  await page.getByRole("button", { name: /^The list/ }).click();
  await page.getByRole("button", { name: /^Download and cite/ }).click();
  await expect(page.locator(".batch-figure-head__time")).toContainText(`answered in ${timing?.[1] ?? "-"}\u00a0ms`);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog", { name: "Download and cite" })).toBeHidden();
  // How the list was answered: one press away, under the table.
  await page.getByRole("button", { name: /^How the list was answered/ }).click();
  // The counts: one numeral face, words for people (no field names), each count of rows from the answer.
  // Without a release, an identifier the graph does not hold at the target is read at its latest release (read_at).
  const target = parsed.results[0]?.to_release ?? 0;
  const before = parsed.results.filter((r) => r.read_at !== null && r.read_at.last !== r.to_release).length;
  const beforeCount = page.locator(".count", { hasText: `Read before ${String(target)}` });
  if (before) await expect(beforeCount.locator(".count__value .mono")).toHaveText(String(before));
  else await expect(page.locator(".counts__none")).toContainText(`read before ${String(target)}`);
  for (const sub of await page.locator(".count__label, .count__sub").allInnerTexts())
    expect(sub, "a count's words name no field of the api").not.toMatch(/[a-z]+_[a-z]+|\[|\]|≠/);
  const countFaces = await page
    .locator(".count__value .mono")
    .evaluateAll((els) => [...new Set(els.map((e) => getComputedStyle(e).fontFamily))]);
  expect(countFaces.length).toBeLessThanOrEqual(1);
  // A count's button keeps its name when pressed (its state is aria-pressed), and shows only its rows.
  const care = page.getByRole("button", { name: /^Show only these rows: Answers with a warning/ });
  if ((await care.count()) > 0) {
    const name = await care.getAttribute("aria-label");
    await care.click();
    await expect(care).toHaveAttribute("aria-pressed", "true");
    expect(await care.getAttribute("aria-label")).toBe(name);
    await care.click();
  }
  // Every row against its answer (`expectRowAnswer`).
  const byTarget = new Map<string, Set<string>>();
  for (const r of parsed.results)
    for (const c of r.candidates.filter((x) => x.best && !r.no_target))
      byTarget.set(c.target, (byTarget.get(c.target) ?? new Set()).add(r.query_id));
  for (const [i, r] of parsed.results.entries()) await expectRowAnswer(rows.nth(i), r, byTarget);

  // Panel b: a status shows only its rows; the sort by status follows the vocabulary's order. The tools are folded
  // behind one toggle on the tab row, so that the rows come first.
  const toggle = page.getByRole("button", { name: /^Filter and sort/ });
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await toggle.click();
  // A status's chip is in the group of the statuses: a code of another table may have the same title (IDTrack's
  // status `tie` and its `decided_by` `tie`, each a chip of its own group).
  for (const [status, n] of counts) {
    const chip = page
      .getByRole("group", { name: "Show the rows by status" })
      .getByRole("button", { name: new RegExp(`^${statusTitle(status)}`, "i") });
    await chip.click();
    await expect(rows).toHaveCount(n);
    await chip.click();
  }
  await expect(rows).toHaveCount(data.batch.length);
  // The sort is chosen in Filter and sort, the one place that orders the rows; the head shows it, without buttons.
  await page.getByLabel("Sort by", { exact: true }).selectOption("identifier|desc");
  if (!isPhone(info)) await expect(table.locator("th[aria-sort=descending]")).toContainText("Identifier");
  await expect(table.locator("thead button")).toHaveCount(0);
  const sorted = [...data.batch].sort((a, b) => b.localeCompare(a, "en", { numeric: true }));
  await expect(rows.first().locator("td").nth(1)).toContainText(sorted[0] ?? "");
  await page.getByLabel("Sort by", { exact: true }).selectOption("order|asc");

  // A row opens to every candidate, in the api's order, and links to the conversion with its path.
  const index = parsed.results.findIndex((r) => r.candidates.length > 0);
  const result = parsed.results[index];
  expect(result).toBeDefined();
  await rows.nth(index).getByRole("button", { expanded: false }).click();
  const detail = page.locator(`#batch-detail-${index}`);
  await expect(detail).toBeVisible();
  for (const candidate of result?.candidates ?? []) await expect(detail).toContainText(candidate.target);
  const link = detail.getByRole("link", { name: `Its whole answer of ${result?.query_id ?? ""}` });
  await expect(link).toHaveAttribute("href", new RegExp(`id=${encodeURIComponent(result?.query_id ?? "")}`));
  await expectAccessible(page);
  await shot(page, info, "25-batch-opened");
});

test("a batch of 1000 results draws the rows in view and reaches every row", async ({ page }) => {
  // The answer of the server's largest batch, made of the graph's real answers repeated (the server's own answer
  // of 1000 identifiers is checked above for its bound); what is checked here is the page's drawing of them.
  const body = {
    identifiers: data.batch,
    from_release: null,
    to_release: null,
    to_database: null,
    from_database: null,
    explain: false,
    inference: true,
  };
  const real = (await (
    await page.request.post(`/api/v1/organisms/${data.organism}/convert/batch?format=json`, { data: body })
  ).json()) as { results: { query_id: string }[] };
  const results = Array.from({ length: 1000 }, (_, i) => real.results[i % real.results.length]);
  // The server's own answer with its results made a thousand: every other field of the answer as the api sends it.
  await page.route("**/convert/batch?**", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      headers: { "x-request-id": "e2e" },
      body: JSON.stringify({ ...real, count: results.length, results }),
    }),
  );
  await page.goto(`/batch?organism=${data.organism}`);
  await page.getByLabel("Identifiers", { exact: true }).fill(results.map((r) => r?.query_id ?? "").join("\n"));
  await page.getByRole("button", { name: /^Convert/ }).click();
  const table = page.getByRole("region", { name: /^Results: / });
  const rows = table.locator("tbody:not(.batch-spacer) > tr");
  await expect(rows.first()).toBeVisible();
  expect(await rows.count()).toBeLessThan(200);
  // Every row is counted in the head (the tabs are words alone); the rows shown are said only where a filter or a
  // sort changes them.
  await expect(page.getByRole("tab", { name: /^Table/ })).toHaveText("Table");
  await expect(page.locator(".batch-figure-head__line")).toContainText("1 000");
  await expect(page.locator(".batch-tools__shown")).toHaveText("");
  const last = await page.evaluate(async () => {
    const wrap = document.querySelector<HTMLElement>(".table--batch")?.closest<HTMLElement>(".table-wrap");
    wrap?.scrollIntoView({ block: "end" });
    for (let k = 0; k < 6; k++) {
      if (wrap && getComputedStyle(wrap).maxHeight !== "none") wrap.scrollTop = wrap.scrollHeight;
      else window.scrollTo(0, document.documentElement.scrollHeight);
      for (let i = 0; i < 6; i++) await new Promise((r) => requestAnimationFrame(r));
    }
    const shown = [...document.querySelectorAll(".table--batch tbody:not(.batch-spacer) .batch-index .mono")];
    return shown.at(-1)?.textContent ?? "";
  });
  expect(last).toBe("1000");
  // Deep in the middle, the rows there are drawn, numbered as in the input, and the columns stand where they stood.
  const middle = await page.evaluate(async () => {
    const wrap = document.querySelector<HTMLElement>(".table--batch")?.closest<HTMLElement>(".table-wrap");
    const table = document.querySelector<HTMLElement>(".table--batch");
    const head = [...document.querySelectorAll(".table--batch thead th")].map((th) => th.getBoundingClientRect().width);
    if (wrap && getComputedStyle(wrap).maxHeight !== "none") wrap.scrollTop = wrap.scrollHeight / 2;
    else
      window.scrollTo(0, (table?.getBoundingClientRect().top ?? 0) + window.scrollY + (table?.offsetHeight ?? 0) / 2);
    for (let i = 0; i < 8; i++) await new Promise((r) => requestAnimationFrame(r));
    const shown = [...document.querySelectorAll(".table--batch tbody:not(.batch-spacer) .batch-index .mono")].map((e) =>
      Number(e.textContent),
    );
    const after = [...document.querySelectorAll(".table--batch thead th")].map(
      (th) => th.getBoundingClientRect().width,
    );
    return { shown, same: head.every((w, i) => Math.abs(w - (after[i] ?? 0)) < 0.5) };
  });
  expect(middle.shown.some((n) => n > 300 && n < 700)).toBe(true);
  expect(middle.shown).toEqual([...middle.shown].sort((a, b) => a - b));
  expect(middle.same).toBe(true);
  // The pointer rests where Convert was pressed: rows scrolled under it would open a mark's card over its cell (a layer
  // over the page, not a value of the cell); it is moved away before the cells are measured.
  await page.mouse.move(0, 0);
  await expect(page.locator(".table--batch .toggletip__card")).toHaveCount(0);
  await expectWholeAndTyped(page);
});

test("a batch from a file", async ({ page }) => {
  await page.goto(`/batch?organism=${data.organism}`);
  await page.locator("#batch-file").setInputFiles({
    name: "ids.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(data.batch.map((id) => `${id},x`).join("\n")),
  });
  await expect(page.locator(".batch-form__file-note")).toContainText(`${data.batch.length} identifiers`);
  await expect(page.getByLabel("Identifiers", { exact: true })).toHaveValue(
    data.batch.map((id) => `${id},x`).join("\n"),
  );
});

test("a file of one column offers its first line as a header, named before Convert (UTF-16 too)", async ({ page }) => {
  await page.goto(`/batch?organism=${data.organism}`);
  const lines = ["identifier", ...data.batch.slice(0, 3)];
  // UTF-16LE with its byte order mark, as a spreadsheet saves "Unicode text".
  const body = Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(lines.join("\n"), "utf16le")]);
  await page.locator("#batch-file").setInputFiles({ name: "ids.txt", mimeType: "text/plain", buffer: body });
  const note = page.locator(".batch-form__table-note");
  await expect(note).toContainText("One identifier per line");
  await expect(note).toContainText("First line: identifier.");
  await expect(page.locator(".batch-form__count .mono").first()).toHaveText("4");
  await page.getByRole("switch", { name: "First line is a header" }).check();
  await expect(page.locator(".batch-form__count .mono").first()).toHaveText("3");
  await expect(note).toContainText("its first line (identifier) is taken as the header");
  await expectAccessible(page);
});

test("a pasted table: its header found by the form of its cells, its column read, its columns kept", async ({
  page,
}, info) => {
  await page.goto(`/batch?organism=${data.organism}`);
  const table = ["identifier\tlog2FC", ...data.batch.map((id, i) => `${id}\t${String(-1.5 + i)}`)].join("\n");
  await page.getByLabel("Identifiers", { exact: true }).fill(table);
  const note = page.locator(".batch-form__table-note");
  await expect(note).toContainText("first line is taken as the header");
  await expect(note).toContainText("column 1 (identifier) is read");
  await expect(page.locator(".batch-form__count .mono").first()).toHaveText(String(data.batch.length));
  await shot(page, info, "26-batch-table-pasted");
  await page.getByRole("button", { name: /^Convert/ }).click();
  const rows = page.getByRole("region", { name: /^Results: / }).locator("tbody:not(.batch-spacer) > tr");
  await expect(rows).toHaveCount(data.batch.length);
  await page.getByRole("button", { name: /^The list/ }).click();
  await page.getByRole("button", { name: /^Download and cite/ }).click();
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Save the table as TSV" }).click();
  const lines = readFileSync(await (await download).path(), "utf8")
    .trimEnd()
    .split("\n")
    .filter((l) => !l.startsWith("#"));
  expect(lines[0]?.split("\t").slice(0, 4)).toEqual(["index", "line", "identifier", "log2FC"]);
  for (const [i, id] of data.batch.entries()) {
    const cells = lines[i + 1]?.split("\t") ?? [];
    expect(cells.slice(0, 4)).toEqual([String(i + 1), String(i + 2), id, String(-1.5 + i)]);
  }
  await page.keyboard.press("Escape");
  // The person can say otherwise: with the header switched off, its line is an identifier too (the form, folded under
  // the answer, opens with a press).
  await page.getByRole("button", { name: /^The list/ }).click();
  await page.getByRole("button", { name: /^Change the list or the setting/ }).click();
  await page.getByRole("switch", { name: "First line is a header" }).uncheck();
  await expect(page.locator(".batch-form__count .mono").first()).toHaveText(String(data.batch.length + 1));
  await expectAccessible(page);
});

test("the batch before a list: what will appear, and an example to try", async ({ page }, info) => {
  await page.goto(`/batch?organism=${data.organism}`);
  await expect(page.getByText("No list converted yet")).toBeVisible();
  // The examples are the Convert page's sets, each with its settings, which fill the form.
  const examples = page.locator(".batch-examples__set");
  if ((await examples.count()) === 0) return;
  const showcase = (await (await page.request.get(`/api/v1/organisms/${data.organism}/showcase`)).json()) as {
    journeys: { query: { identifier: string; from_release: number | null } }[];
  };
  // On a phone the sets stand behind one control.
  if (!(await examples.first().isVisible())) {
    await page.getByRole("button", { name: "Try an example" }).click();
    await page.locator(".batch-examples__option").first().click();
  } else await examples.first().click();
  const value = await page.getByLabel("Identifiers", { exact: true }).inputValue();
  const first = showcase.journeys[0]?.query;
  expect(value.split("\n")[0]).toBe(first?.identifier);
  // The examples fill the setting too, folded under its line (which says it).
  await page.getByRole("button", { name: /^Settings / }).click();
  await expect(page.getByLabel("From release", { exact: true })).toHaveValue(
    first?.from_release === null || first === undefined ? "" : String(first.from_release),
  );
  await page.getByRole("button", { name: /^Convert/ }).click();
  await expect(page.getByRole("region", { name: /^Results: / })).toBeVisible();
  await expectWholeAndTyped(page);
  await shot(page, info, "27-batch-example");
});

test("a list over the server's bound is asked in parts, each name with its copies; one group over it is refused", async ({
  page,
}, info) => {
  // The requests of the list itself (the answer's own later requests, the names of the genes it found, ask genes, not
  // the list's identifiers).
  const sent: number[] = [];
  const given = new Set<string>();
  await page.route("**/convert/batch?*", (route) => {
    const identifiers = (route.request().postDataJSON() as { identifiers: string[] }).identifiers;
    if (identifiers.every((id) => given.has(id))) sent.push(identifiers.length);
    return route.continue();
  });
  const limits = (await (await page.request.get("/api/v1/limits")).json()) as { batch_max: number };
  await page.goto(`/batch?organism=${data.organism}`);
  const field = page.getByLabel("Identifiers", { exact: true });
  // One name with more copies than one request takes: refused in words, nothing sent.
  const copies = ["X", ...Array.from({ length: limits.batch_max }, (_, i) => `X-${String(i + 1)}`)];
  for (const id of copies) given.add(id);
  await field.fill(copies.join("\n"));
  await page.getByRole("button", { name: /^Convert/ }).click();
  await expect(field).toHaveAttribute("aria-invalid", "true");
  await expect(page.getByText(/read as copies of one another/).first()).toBeVisible();
  expect(sent).toEqual([]);
  // More different identifiers than one request takes: asked one request after another, without the paths.
  const many = Array.from({ length: limits.batch_max + 1 }, (_, i) => `ID${String(i)}`);
  for (const id of many) given.add(id);
  await field.fill(many.join("\n"));
  await expect(page.locator(".batch-form__once")).toContainText("Asked in 2 requests");
  await page.getByRole("button", { name: /^Convert/ }).click();
  await expect(page.locator(".batch-figure-head__parts")).toContainText("in 2 requests");
  expect(sent).toEqual([limits.batch_max, 1]);
  await shot(page, info, "22-batch-in-parts");
});

test("names: the genes a name names, then the names of one of them", async ({ page }, info) => {
  await page.goto(`/names?organism=${data.organism}`);
  await page.getByLabel("Name", { exact: true }).fill(data.name);
  await page.getByRole("button", { name: "Find genes" }).click();
  const matches = page.getByRole("region", { name: /^The genes .+ names$/ }).first();
  await expect(matches).toBeVisible();
  const answer = (await (
    await page.request.get(`/api/v1/organisms/${data.organism}/genes-named?name=${encodeURIComponent(data.name)}`)
  ).json()) as { matches: { gene: string; releases: number[] }[] };
  // Genes are counted by their id, versions apart; each gene is a group with its versions, and links to its names.
  const ids = [...new Set(answer.matches.map((m) => m.gene.replace(/\.\d+$/, "")))];
  const versions = new Set(answer.matches.map((m) => m.gene)).size;
  // The counts are said in the answer's one sentence.
  const verdict = page.locator(".names-verdict").first();
  await expect(verdict).toContainText(ids.length === 1 ? "names one gene" : `names ${String(ids.length)} genes`);
  const groups = matches.locator("tbody.names-gene");
  // Each gene's row carries its count of versions; together they are the answer's versions.
  if (ids.length <= 12) {
    const counted = (await groups.locator(".names-gene__versions").allInnerTexts()).map((t) =>
      Number(/\d+/.exec(t)?.[0]),
    );
    expect(counted.reduce((a, b) => a + b, 0)).toBe(versions);
  }
  await expect(groups).toHaveCount(Math.min(ids.length, 12));
  const firstGene = (await groups.first().locator(".names-gene__id .mono").first().innerText()).trim();
  const latest = answer.matches
    .map((m) => m.gene)
    .filter((g) => g.startsWith(`${firstGene}.`))
    .sort((a, b) => a.localeCompare(b, "en", { numeric: true }))
    .at(-1);
  // An identifier is plain text: the names of the gene are the other question, asked of its latest version.
  await expect(groups.first().locator(".names-gene__id a")).toHaveCount(0);
  await page.locator(".names-folded").getByRole("button", { name: "Change" }).click();
  await page.getByRole("radio", { name: "A gene → its names" }).click();
  await page.getByLabel("Ensembl gene", { exact: true }).fill(latest ?? firstGene);
  await page.getByRole("button", { name: "List names" }).click();
  // Once asked, the form is folded to one line that says the question.
  await expect(page.locator(".names-folded")).toContainText(`The gene: ${latest ?? ""}`);
  // One question at a time, each table named by what it holds: the names of the gene opened, and the genes the name
  // names one press back, both kept in the address.
  await expect(page.getByRole("region", { name: /^The names of / })).toHaveCount(1);
  await expect(page.getByRole("region", { name: /^The genes .+ names$/ })).toHaveCount(0);
  // The choice of the two questions folds with the form once a question is answered: Change opens both.
  await page.locator(".names-folded").getByRole("button", { name: "Change" }).click();
  await page.getByRole("radio", { name: "A name → its genes" }).click();
  await expect(page.getByRole("region", { name: /^The genes .+ names$/ })).toHaveCount(1);
  // Every match is one stretch of its gene's lane, its exact releases in its name, as the api gives them.
  const first = page.getByRole("region", { name: /^The genes .+ names$/ });
  if (ids.length <= 12) {
    const stretches = first.locator(".names-hit");
    await expect(stretches).toHaveCount(answer.matches.length);
    const written = await stretches.evaluateAll((els) => els.map((e) => e.getAttribute("aria-label") ?? ""));
    for (const m of answer.matches)
      expect(written.some((w) => w.includes(m.gene) && w.includes(releaseRanges(m.releases)))).toBe(true);
  }
  // What the databases call each gene at the graph's last release, asked of the server: in its head's card.
  await first.locator(".names-now__button").first().click();
  await expect(page.locator(".names-now .hovercard__card").first()).toContainText("At release");
  await page.keyboard.press("Escape");
  const stretches = first.locator(".names-hit");
  if (!isPhone(info)) {
    // The answer asked by the link is brought into view (a smooth scroll): hover once the page stands still.
    await page.evaluate(
      () =>
        new Promise<void>((resolve) => {
          let last = -1;
          const check = () => {
            if (window.scrollY === last) resolve();
            else {
              last = window.scrollY;
              window.setTimeout(check, 120);
            }
          };
          check();
        }),
    );
    // Pointing at the first gene's first stretch gives its version and its exact releases in its note.
    await stretches.first().hover();
    const label = (await stretches.first().getAttribute("aria-label")) ?? "";
    const match = answer.matches.find((m) => label.includes(`${m.gene} `));
    expect(match, label).toBeDefined();
    await expect(first.locator(".fig-note")).toContainText(releaseRanges(match?.releases ?? []));
    await expect(first.locator(".fig-note")).toContainText(match?.gene ?? "?");
  }
  await expectAccessible(page);
  await shot(page, info, "23-names");
});

test("names: nothing found, and an unknown gene", async ({ page }, info) => {
  await page.goto(`/names?organism=${data.organism}&name=NOT_A_NAME_AT_ALL&gene=ENSXXXG00000000000.1`);
  await expect(page.getByText(/No external database attaches the name NOT_A_NAME_AT_ALL/)).toBeVisible();
  await page.locator(".names-folded").getByRole("button", { name: "Change" }).click();
  await page.getByRole("radio", { name: "A gene → its names" }).click();
  await expect(page).toHaveURL(/ask=names/);
  await expect(page.getByRole("alert")).toContainText("unknown_identifier");
  await shot(page, info, "24-names-empty-and-error");
});

test("Explore: the graphs side by side, then one graph: assemblies, composition, matrix, build", async ({
  page,
}, info) => {
  await page.goto("/organisms");
  await page.getByRole("tab", { name: /^The graphs/ }).click();
  await expect(page).toHaveURL(/tab=graphs/);
  const all = (await (await page.request.get("/api/v1/organisms")).json()) as {
    organisms: { organism: string; counts: Record<string, number> }[];
  };
  const table = page.getByRole("region", { name: "The graphs' builds" });
  await expect(table.locator("tbody tr")).toHaveCount(all.organisms.length);
  await expectAccessible(page);
  await shot(page, info, "26-organisms");

  await page.goto(`/organisms/${data.organism}`);
  const version = (await (await page.request.get("/api/v1/version")).json()) as {
    graphs: { organism: string; content_digest: string; file: { sha256: string } }[];
  };
  const graph = version.graphs.find((g) => g.organism === data.organism);
  expect(graph).toBeDefined();
  // Each assembly's facts are in the head plate's More.
  const head = page.getByRole("region", { name: "The graph and its assemblies" });
  await head.getByRole("button", { name: "More about this figure" }).click();
  await expect(head.getByRole("region", { name: "Assemblies", exact: true })).toBeVisible();
  // The build: the digest short, whole one press away; the file's SHA-256 whole, as the file's name (on a phone in its
  // row).
  await page.getByRole("tab", { name: "Build" }).click();
  // The content digest whole, with its copy button.
  await expect(page.getByText(graph?.content_digest ?? "-", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Copy content digest" })).toBeVisible();
  const fileRow = page.getByRole("button", {
    name: /^(How it was checked, and how to rebuild it|Check a graph file of yours)/,
  });
  await fileRow.first().click();
  await expect(page.locator(".build-panel")).toContainText(graph?.file.sha256 ?? "-");
  await page.getByRole("tab", { name: "Composition" }).click();
  // The composition: every count of the build, exactly.
  const counts = all.organisms.find((o) => o.organism === data.organism)?.counts ?? {};
  const rows = page.getByRole("list", { name: "Counts of the build" }).getByRole("listitem");
  await expect(rows).toHaveCount(Object.keys(counts).length);
  for (const [key, value] of Object.entries(counts)) {
    const row = rows.filter({ has: page.locator(".counts__name", { hasText: new RegExp(`^${countName(key)}`) }) });
    await expect(row).toContainText(groupedInteger(value));
  }
  // The matrix: one row per database of /databases, each with its releases.
  const matrix = (await (await page.request.get(`/api/v1/organisms/${data.organism}/databases`)).json()) as {
    databases: { name: string; releases: number[] }[];
  };
  await page.getByRole("tab", { name: "Databases by release" }).click();
  const lines = page.getByRole("list", { name: "The matrix, one database a line" }).locator("li");
  await expect(lines).toHaveCount(matrix.databases.length);
  const matrixSvg = page.locator(".dbm__svg");
  await matrixSvg.focus();
  await page.keyboard.press("ArrowRight");
  await expect(page.getByRole("tooltip")).toContainText("release");
  await expectAccessible(page);
  await shot(page, info, "25-organism");
});

test("Method: the five acts one at a time, the citation in a drawer, the data, the limits", async ({ page }, info) => {
  await page.goto("/method");
  const acts = page.getByRole("tablist", { name: "The acts of the play" });
  for (const [tab, name] of [
    ["Read", "Read the identifier"],
    ["Walk", "Walk Ensembl's history"],
    ["Link", "Link through a shared id"],
    ["Decide", "Decide by the statements"],
    ["Answer", "Answer in the database asked"],
  ] as const) {
    await acts.getByRole("tab", { name: tab }).click();
    await expect(acts.getByRole("tab", { name: tab })).toHaveAttribute("aria-selected", "true");
    await expect(page.getByRole("heading", { name })).toBeVisible();
    // One act at a time: the address keeps it.
    if (tab !== "Read") await expect(page).toHaveURL(new RegExp(`stage=${tab.toLowerCase()}`));
  }
  await acts.getByRole("tab", { name: "Decide" }).click();
  const vocabulary = (await (await page.request.get("/api/v1/vocabulary")).json()) as {
    statements: { code: string }[];
  };
  // Every kind of statement by IDTrack's title and code, in the order they speak: one press away, in the act's terms.
  await page.getByRole("button", { name: "Its terms" }).click();
  const kinds = page.locator(".method-termlist", { hasText: "The kinds of statement, in the order they speak" });
  await expect(kinds.locator("code")).toHaveText(vocabulary.statements.map((c) => c.code));
  // The arrow keys move along the acts' tabs, choosing each.
  await acts.getByRole("tab", { name: "Decide" }).focus();
  await page.keyboard.press("ArrowRight");
  await expect(acts.getByRole("tab", { name: "Answer" })).toHaveAttribute("aria-selected", "true");
  await expect(page).toHaveURL(/stage=answer/);
  // The citation: a drawer, opened and closed by keyboard, focus back on its opener.
  const version = (await (await page.request.get("/api/v1/version")).json()) as { idtrack_version: string };
  const cite = page.getByRole("button", { name: "Cite IDTrack" });
  await cite.click();
  const drawer = page.getByRole("dialog", { name: "Cite IDTrack" });
  // The reference as text, then as BibTeX and as RIS, one under another, each with the version that answers here.
  await expect(drawer.locator("pre.raw--cite")).toHaveCount(3);
  await expect(drawer.getByRole("region", { name: "Citation in text" })).toContainText(
    `(version ${version.idtrack_version})`,
  );
  await expect(drawer.getByRole("region", { name: "Citation in BibTeX" })).toContainText(
    `version = {${version.idtrack_version}}`,
  );
  await expect(drawer.getByRole("region", { name: "Citation in RIS" })).toContainText(version.idtrack_version);
  await expectAccessible(page);
  await page.keyboard.press("Escape");
  await expect(drawer).toHaveCount(0);
  await expect(cite).toBeFocused();
  await page.getByRole("tab", { name: "This server's limits" }).click();
  await expect(page.locator("dl.limits > div").first()).toBeVisible();
  // What the bound of a search's states refuses here, from IDTrack's measure of the largest search of each organism.
  await expect(page.getByText("A search counts its work in states", { exact: false })).toBeVisible();
  await expectAccessible(page);
  await shot(page, info, "27-method");
});

test("keyboard alone: from the page's start to an answer", async ({ page }) => {
  await page.goto(`/convert?organism=${data.organism}`);
  await page.keyboard.press("Tab");
  await expect(page.getByText("Skip to the content")).toBeFocused();
  let found = false;
  for (let i = 0; i < 30 && !found; i++) {
    await page.keyboard.press("Tab");
    found = await page.getByLabel("Identifier", { exact: true }).evaluate((input) => input === document.activeElement);
  }
  expect(found).toBe(true);
  await page.keyboard.type(data.symbol.identifier);
  await page.keyboard.press("Enter");
  await expect(page.locator("article.result")).toBeVisible();
});
