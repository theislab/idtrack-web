// Explore and Method against the real server: every stage of the Method page drawn on the real answer its case claims
// (each case converted here and its property read from the api's answer); the benchmarks' rates as the generated file
// holds them, and whether the graphs measured are this server's; Ensembl's id history drawn from the server's own
// counts, and a failed history said with a way to ask again; the assembly changes with their mapping in IDTrack's
// words; the database matrix in its order, what each name holds and a conversion into each; the stories' sentences
// in Ensembl's direction, the journeys ranked, the journey up close with its cautions; the lineage field moved by
// buttons, found by id, and an address's bad release said; the Build tab's crosswalk files where the server offers them.
import { expect, test, type Page } from "@playwright/test";
import type {
  ConversionResult,
  DatabasesResponse,
  GraphDescription,
  HistoryResponse,
  ShowcaseResponse,
  VersionResponse,
} from "../src/api/types";
import docs from "../src/generated/idtrack_docs.json" with { type: "json" };
import { databaseLabel } from "../src/lib/databases";
import { readMatrix } from "../src/lib/explore/databaseMatrix";
import {
  BENCHMARKS,
  comparable,
  familyLines,
  familyRows,
  historyOf,
  measuredGraph,
  rateText,
} from "../src/lib/benchmarks";
import { facts, graphsSentence } from "../src/lib/explore/facts";
import { handoffsOf, MAPPING_WORDS } from "../src/lib/explore/handoffs";
import { historyColumns } from "../src/lib/explore/history";
import { ensemblSteps } from "../src/lib/path/steps";
import { storiesOf } from "../src/lib/explore/gallery";
import { journeySets } from "../src/lib/home/journeys";
import { filterChoices, rankedSets } from "../src/lib/home/useJourneys";
import { byteSize, groupedInteger, releaseRanges } from "../src/lib/numbers";
import { organismName } from "../src/lib/organismNames";
import {
  data,
  expectAccessible,
  isPhone,
  journeysAnswered,
  NO_JOURNEY_ANSWERED,
  shot,
  systemColoursOf,
  titlesOf,
  withoutPreload,
} from "./helpers";

async function organisms(page: Page): Promise<GraphDescription[]> {
  return ((await (await page.request.get("/api/v1/organisms")).json()) as { organisms: GraphDescription[] }).organisms;
}

/** Scroll through the page, once it is drawn (a page's code arrives after the address), so that every part asked when
 *  it comes into view is asked. */
async function scrollThrough(page: Page): Promise<void> {
  await expect(page.locator("main h1").first()).toBeVisible();
  await page.waitForLoadState("networkidle");
  await page.evaluate(async () => {
    for (let y = 0; y < document.documentElement.scrollHeight; y += 400) {
      window.scrollTo(0, y);
      await new Promise((r) => setTimeout(r, 60));
    }
  });
}

test("Method: the benchmarks' rates as published, and whether this server's graphs are the ones measured", async ({
  page,
}, info) => {
  const graphs = await organisms(page);
  await page.goto(`/method?accuracy=family&organism=${data.organism}`);
  const table = page.getByRole("region", { name: "Accuracy of the benchmark families" });
  await expect(table.locator("tbody.bench__family")).toHaveCount(BENCHMARKS.families.length);
  // Each family's row holds its first judge's rate in each organism (D, measured in parts on the tree, a row per part);
  // its fold "Counts and the weakest parts" holds the counts, every other judge's rate and the parts.
  for (const family of BENCHMARKS.families) {
    const body = table.locator("tbody.bench__family", { hasText: family.title });
    for (const line of familyLines(family))
      for (const row of line.rows.values()) await expect(body).toContainText(rateText(row.rate, row).text);
    const [first, ...others] = familyRows(family);
    if (!first) continue;
    await body.getByRole("button", { name: "Counts and the weakest parts" }).click();
    for (const { rows } of others)
      for (const row of rows.values()) await expect(body).toContainText(rateText(row.rate, row).text);
  }
  // No rate the source rounded to 1 is written as 1 while its counts hold a wrong answer.
  for (const family of BENCHMARKS.families)
    for (const row of family.rows)
      if (row.wrong > 0 && Number(row.rate) >= 1)
        await expect(table.locator("tbody", { hasText: family.title })).toContainText("> 0.99999");
  // No interval of zero width is written, and no part where no answer can be judged right is the weakest.
  const zeroWidth = await table.evaluate((t: HTMLElement) =>
    [...t.innerText.matchAll(/(\d\.\d+)–(\d\.\d+)/g)].filter((m) => m[1] === m[2]).map((m) => m[0]),
  );
  expect(zeroWidth).toEqual([]);
  for (const family of BENCHMARKS.families)
    for (const code of family.strata.wrongOnly)
      await expect(table.locator(".bench__hard", { hasText: code })).toHaveCount(0);
  // The rates in brief: one plate, every family's track holding a dot for each organism the benchmarks measured; the
  // organism in view (the masthead's chip, or the address) in ink, its rate in the columns; what a family asks in a
  // hover card on its name.
  await page.getByRole("tab", { name: "The families" }).click();
  const one = page.locator("figure.rates");
  // A line per family, D's a line per part under the part's own name.
  const lines = BENCHMARKS.families.flatMap((f) => familyLines(f));
  for (const line of lines) await expect(one).toContainText(line.name);
  await expect(one.locator(".rates__dot")).toHaveCount(lines.reduce((n, l) => n + l.rows.size, 0));
  await expect(one.locator(".rates__dot--own")).toHaveCount(lines.filter((l) => l.rows.has(data.organism)).length);
  // What each family is judged against, a hint beside its name (shown on focus or pointing, a press does nothing more);
  // a truth that walks Ensembl's history says so there, in the benchmarks' words, and is tagged beside the name.
  for (const { family, name } of lines) {
    await one.getByRole("img", { name: `What ${name} is judged against` }).focus();
    // The note is drawn over the page, outside the table that holds its hint.
    const card = page.locator(".accuracy__measures");
    await expect(card).toContainText("Truth:");
    if (family.truth.history) await expect(card).toContainText("stable_id_event");
    await page.keyboard.press("Escape");
    await expect(card).toHaveCount(0);
  }
  // The history's keyed glyph after the name of each family whose truth walks it, wholly or in some of its parts.
  await expect(one.locator(".accuracy__family .history-mark")).toHaveCount(
    lines.filter((l) => historyOf(l.family).reads).length,
  );
  // Every family in every organism, one press away under the plate.
  await page.getByRole("button", { name: "Every family in every organism" }).click();
  const summary = page.getByRole("region", { name: "Right / judged per family and organism" });
  for (const line of lines) {
    await expect(summary).toContainText(line.name);
    for (const row of line.rows.values()) await expect(summary).toContainText(rateText(row.rate, row).text);
  }
  await page.getByRole("tab", { name: "Each family whole" }).click();
  // What the benchmarks judge against, the one source a truth shares with IDTrack and the provenance stand in one row
  // over the table; each family's own truth is a row of its own.
  await page.getByRole("button", { name: "What it is judged against" }).click();
  await expect(page.locator(".bench-caveat").first()).toContainText("stable_id_event");
  await expect(table.getByText("Its truth", { exact: true })).toHaveCount(BENCHMARKS.families.length);
  const all = graphs.every((g) => measuredGraph(g.organism, g.content_digest));
  await expect(page.locator(".bench__graphs")).toContainText(
    all ? "Measured on the graphs this server holds" : "Measured on other graphs",
  );
  // The tools: each task a row that opens to its claim, its numbers and its table, the rows as the generated file
  // holds them.
  await page.getByRole("tab", { name: "Other tools" }).click();
  for (const task of Object.keys(BENCHMARKS.tools.tasks)) {
    const row = page
      .locator(".tool-tasks > li")
      .filter({ has: page.getByRole("button", { name: new RegExp(`^${task} `) }) });
    await row.getByRole("button", { name: new RegExp(`^${task} `) }).click();
    const tools = row.getByRole("region", { name: "Tools against IDTrack on the same lines" });
    await expect(tools.locator("tbody tr")).toHaveCount(BENCHMARKS.tools.tools.filter((t) => t.task === task).length);
    const apart = BENCHMARKS.tools.tools
      .filter((t) => t.task === task)
      .flatMap((t) => t.cells.filter((c) => c !== null && !comparable(c)));
    await expect(tools.locator(".tools__apart")).toHaveCount(apart.length);
  }
  await page.getByRole("button", { name: "Cite IDTrack" }).click();
  // The reference as text, then as BibTeX and as RIS, one under another (components/CiteReference.tsx, one for every
  // page).
  await expect(page.getByRole("region", { name: "Citation in text" })).toContainText("IDTrack: Cross-Temporal");
  await expect(page.getByRole("region", { name: "Citation in BibTeX" })).toContainText("year = {");
  await expect(page.getByRole("region", { name: "Citation in RIS" })).toContainText("TY  - COMP");
  await expectAccessible(page);
  await shot(page, info, "29-method-evidence");
});

test("Explore: Ensembl's id history from the server's counts, and the assembly changes with their mapping", async ({
  page,
}, info) => {
  const graphs = await organisms(page);
  const graph = graphs.find((g) => g.organism === data.organism);
  expect(graph).toBeDefined();
  if (!graph) return;
  const response = await page.request.get(`/api/v1/organisms/${data.organism}/history`);
  expect(response.status()).toBe(200);
  await page.goto("/organisms?tab=graphs");
  await expect(page.getByRole("heading", { name: "Ensembl's id history, release by release" })).toBeVisible();
  await page.goto(`/organisms/${data.organism}`);
  // The assemblies: every change of the serving assembly, with whether Ensembl maps it, in IDTrack's words, in the
  // facts the strip's More holds.
  await page.locator(".organism-figure").getByRole("button", { name: "More about this figure" }).click();
  const assemblies = page.getByRole("region", { name: "Assemblies", exact: true });
  for (const h of handoffsOf(graph)) await expect(assemblies).toContainText(MAPPING_WORDS[h.mapping]);
  {
    await page.getByRole("tab", { name: "History" }).click();
    await page.getByRole("radio", { name: "Counts", exact: true }).click();
    const history = (await response.json()) as HistoryResponse;
    const columns = historyColumns(history);
    const figure = page.getByRole("group", { name: /^Ensembl's id history of the/ });
    await expect(figure).toBeVisible();
    // The release columns, one per release, each with its exact counts on focus.
    const last = columns[columns.length - 1];
    if (last) {
      // The figure's data drawn first: every release's column stands before the keys move along them.
      await expect(figure.locator(`[data-index="${String(columns.length - 1)}"]`)).toBeAttached();
      await figure.locator("[data-index]").first().focus();
      await page.keyboard.press("End");
      await expect(page.getByRole("tooltip")).toContainText(`Release ${last.release}`);
      await expect(page.getByRole("tooltip")).toContainText(groupedInteger(last.genes));
    }
    const lines = page.getByRole("list", { name: /one release a line$/ }).locator("li");
    await expect(lines).toHaveCount(columns.length);
  }
  // The matrix: databases of some releases first, those of every release after them.
  await page.getByRole("tab", { name: "Databases by release" }).click();
  const matrix = (await (await page.request.get(`/api/v1/organisms/${data.organism}/databases`)).json()) as {
    releases: number[];
    databases: DatabasesResponse["databases"];
    symbol_databases: string[];
  };
  // The api's rows in the page's order (lib/explore/databaseMatrix.ts: some releases first, then every release).
  const ordered = readMatrix({ ...matrix, organism: data.organism, by_assembly: {}, symbol_databases: [] }).databases;
  await expect(page.getByRole("list", { name: "The matrix, one database a line" }).locator("li")).toHaveText(
    ordered.map((d) => `${databaseLabel(d.name)}: releases ${releaseRanges(d.releases)}`),
  );
  await page.getByRole("button", { name: /^What each name holds/ }).click();
  // Every name is either described (a row) or named once among those idtrack does not describe.
  const described = await page.locator(".db-meanings__row").count();
  const unsaid = await page.locator(".db-meanings__unsaid .mono").count();
  expect(described + unsaid).toBe(matrix.databases.length);
  // The symbol databases are said for this organism: only the first of the graph's list is its name authority.
  const authority = page.locator(".db-meanings__row", { hasText: "The symbol of the organism's name authority" });
  await expect(authority).toHaveCount(matrix.symbol_databases.length ? 1 : 0);
  await expectAccessible(page);
  await shot(page, info, "30-organism-history");
});

test("Organism: a history the server refuses is said where it is drawn, with a way to ask again", async ({ page }) => {
  await page.route("**/api/v1/organisms/*/history", (route) =>
    route.fulfill({
      status: 404,
      contentType: "application/json",
      body: JSON.stringify({
        error: {
          code: "not_found",
          message: "There is no endpoint here.",
          argument: null,
          allowed: null,
          details: null,
          request_id: "test",
        },
      }),
    }),
  );
  await page.goto(`/organisms/${data.organism}?tab=databases`);
  await expect(page.locator(".dbm svg")).toBeVisible();
  await page.goto(`/organisms/${data.organism}?tab=history`);
  await page.getByRole("radio", { name: "Counts", exact: true }).click();
  await expect(page.getByText("The history could not be read")).toBeVisible();
  await expect(page.getByRole("button", { name: "Try again" })).toBeVisible();
});

test("Explore: a graph whose history fails says so in its row, with a way to ask again; shares on one axis", async ({
  page,
}) => {
  const graphs = await organisms(page);
  const failing = graphs[0]?.organism ?? data.organism;
  expect((await page.request.get(`/api/v1/organisms/${failing}/history`)).status()).toBe(200);
  await page.route(`**/api/v1/organisms/${failing}/history`, (route) => route.abort());
  await page.goto("/organisms?tab=graphs");
  const rows = page.locator(".idh-rows > li");
  await expect(rows).toHaveCount(graphs.length);
  await expect(rows.first()).toContainText("could not be read");
  await expect(rows.first().getByRole("button", { name: "Try again" })).toBeVisible();
  // Shares: every row on one axis, said once above the rows.
  await page.getByRole("radio", { name: /^Share of the gene ids active/ }).click();
  await expect(page.locator(".idh-rows__scale")).toHaveText(/^Every row on one axis: 0 to 100 %/);
  await expect(page.getByRole("radio", { name: /^Share of the gene ids active/ })).toHaveAttribute(
    "aria-checked",
    "true",
  );
  await expectAccessible(page);
});

test("Explore: an address that names no graph is a page with its own heading, titled Not found", async ({ page }) => {
  await page.goto("/organisms/no_such_organism");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("No graph named");
  await expect(page).toHaveTitle(/^Not found/);
  await expectAccessible(page);
});

test("Explore: another name of a graph shows its page at the graph's own address, as the api reads the name", async ({
  page,
}) => {
  const answer = (await (await page.request.get("/api/v1/organisms")).json()) as {
    organisms: GraphDescription[];
    names: { organism: string; aliases: string[] }[];
  };
  const organism = data.organism;
  const asked = [
    organism.toUpperCase(),
    organism.replace(/_/g, " "),
    ...(answer.names.find((n) => n.organism === organism)?.aliases ?? []),
  ];
  for (const name of asked) {
    // The api answers the same name with the same graph.
    const api = (await (
      await page.request.get(`/api/v1/organisms/${encodeURIComponent(name)}`)
    ).json()) as GraphDescription;
    expect(api.organism).toBe(organism);
    await page.goto(`/organisms/${encodeURIComponent(name)}`);
    await expect(page).toHaveURL(new RegExp(`/organisms/${organism}$`));
    await expect(page.getByRole("heading", { level: 1 })).toContainText("release by release");
  }
});

test("Organism: an address that names a release of the history shows that release's exact counts", async ({ page }) => {
  const response = await page.request.get(`/api/v1/organisms/${data.organism}/history`);
  expect(response.status()).toBe(200);
  const columns = historyColumns((await response.json()) as HistoryResponse).filter((c) => !c.first);
  const column = columns[Math.floor(columns.length / 2)];
  if (!column) return;
  await page.goto(`/organisms/${data.organism}?release=${column.release}`);
  await expect(page.getByRole("tooltip")).toContainText(`Release ${column.release}`);
  await expect(page.getByRole("tooltip")).toContainText(groupedInteger(column.genes));
});

test("Organism: History's Counts, a column is a hint: a short note on pointing, and a press selects nothing", async ({
  page,
}) => {
  await page.goto(`/organisms/${data.organism}?tab=history`);
  await page.getByRole("radio", { name: "Counts", exact: true }).click();
  const figure = page.getByRole("group", { name: /^Ensembl's id history of the/ });
  const hits = figure.locator(".idh__hit");
  await expect(hits.first()).toBeAttached();
  const count = await hits.count();
  expect(count).toBeGreaterThan(2);
  // Every column's note is at most 40 words (a hint is small and inert).
  for (const k of [1, Math.floor(count / 2), count - 1]) {
    await hits.nth(k).hover();
    const note = page.locator(".fig-note:visible");
    await expect(note).toHaveCount(1);
    const words = ((await note.innerText()).match(/\S+/g) ?? []).length;
    expect(words, `column ${String(k)}`).toBeLessThanOrEqual(40);
    await expect(note.locator("a, button")).toHaveCount(0);
  }
  // A press on a column selects and holds nothing: once the pointer leaves, the note goes and no column stays lit.
  await hits.nth(Math.floor(count / 2)).click();
  await page.mouse.move(2, 2);
  await expect(page.locator(".fig-note:visible")).toHaveCount(0);
  await expect(figure.locator(".idh__hit--on")).toHaveCount(0);
  await expect(page).toHaveURL(/tab=history/);
});

test("Organism: History's Ids, the line last pointed at stays read when the pointer leaves, so its link is pressed", async ({
  page,
}) => {
  await page.goto(`/organisms/${data.organism}?tab=history`);
  const field = page.locator(".lineage-field__box").first();
  await expect(field).toBeVisible();
  // The field's box once it stands drawn (the field is laid out again as its lineages arrive).
  let box = await field.boundingBox();
  await expect
    .poll(async () => {
      box = await field.boundingBox();
      return (box?.width ?? 0) > 0 && (box?.height ?? 0) > 0;
    })
    .toBe(true);
  if (!box) throw new Error("no field");
  const readout = page.locator(".lineage-field__readout");
  // Sweep across the field until a line is lifted, then leave the field the way the link stands (upward).
  for (let y = box.y + box.height / 2; y < box.y + box.height - 2; y += 3) {
    await page.mouse.move(box.x + box.width / 2, y);
    if ((await readout.getByRole("link").count()) > 0) break;
  }
  const link = readout.getByRole("link", { name: /^Convert it from release \d+/ });
  await expect(link).toHaveCount(1);
  const id = (await readout.locator(".mono").first().innerText()).trim();
  await page.mouse.move(box.x + box.width / 2, box.y - 60);
  await expect(readout.locator(".mono").first()).toHaveText(id);
  await link.click();
  await expect(page).toHaveURL(new RegExp(`/convert\\?organism=${data.organism}&id=${id}&from=\\d+`));
});

test("Explore: the page's title says what it holds; the stories, then the graphs side by side", async ({ page }) => {
  const graphsHeld = (await organisms(page)).length;
  await page.goto("/organisms");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Stories from Ensembl's history");
  // Two tabs: the stories first, the graphs side by side. The organism is the masthead's chip: the page has no chooser
  // of its own.
  expect(graphsHeld).toBeGreaterThan(0);
  await expect(page.getByRole("radiogroup", { name: "Stories of the graph" })).toHaveCount(0);
  await expect(page.getByRole("combobox", { name: "Stories of the graph" })).toHaveCount(0);
  await page.getByRole("tab", { name: /^The graphs/ }).click();
  await expect(page).toHaveURL(/tab=graphs/);
  // The tab's name is not said again as a heading; its sums are one sentence, every number the api's; every sum, what
  // it counts and the field it is summed from in one hover card ("All counts"): the history's markers of creation and
  // retirement are among what IDTrack counts.
  await expect(page.getByRole("heading", { name: "The graphs this server holds" })).toHaveCount(0);
  const all = await organisms(page);
  await expect(page.locator(".graphs-sum__line")).toHaveText(graphsSentence(all));
  // One fold, opened by a press: each count one line, then, flat, the field each is summed from; nothing in it opens.
  const fold = page.getByRole("button", { name: "All counts" });
  await expect(fold).toHaveAttribute("aria-expanded", "false");
  await fold.click();
  await expect(fold).toHaveAttribute("aria-expanded", "true");
  const counts = page.locator(".graphs-sum__list");
  await expect(counts.locator(".graphs-sum__fact")).toHaveCount(facts(all).length);
  await expect(counts).toContainText("with the markers of an id's creation and retirement");
  await expect(counts).toContainText("from its creation to its retirement or the last release");
  const open = page.locator(".graphs-sum__all");
  await expect(open.locator(".graphs-sum__fields li")).toHaveCount(facts(all).length);
  await expect(open).toContainText("counts.nodes");
  await expect(open.locator(".graphs-sum__list button, .graphs-sum__fields button")).toHaveCount(0);
  await fold.click();
  // Figure b in counts: every row on one scale, so equal counts are equal heights; a column is read (a hint) and opens
  // nothing; each row's graph name is the link to its page.
  const rows = page.locator(".idh-rows > li");
  await expect(rows.first().locator("svg")).toBeVisible();
  await expect(page.locator(".idh-rows__scale")).toContainText("Every row on one scale");
  await expect(page.locator(".idh-rows .idh-rows__label .idh-rows__scale")).toHaveCount(0);
  // In the site's hand: 1 px ticks, hue only at knots, no columns, hatching or fan rows; its Key names those marks.
  const row = rows.first().locator("svg").first();
  await expect(row.locator(".idh__tick-moved").first()).toBeAttached();
  await expect(row.locator(".idh__version, .idh__id, .idh__retired, .idh__created, .idh__fan")).toHaveCount(0);
  const widths = await row
    .locator(".idh__tick-moved, .idh__tick-created, .idh__tick-retired")
    .evaluateAll((ls) => [...new Set(ls.map((l) => getComputedStyle(l).strokeWidth))]);
  expect(widths).toEqual(["1px"]);
  const b = page.locator(".explore-panel").filter({ has: page.locator("#graphs-history") });
  // The Keys of a page open and close together (one state): the Key is opened where it stands closed, then closed.
  const key = b.getByRole("button", { name: "Key" });
  if ((await key.getAttribute("aria-expanded")) !== "true") await key.click();
  await expect(key).toHaveAttribute("aria-expanded", "true");
  await expect(b.locator(".plate__legend .fig-legend li")).toHaveCount(4);
  await key.click();
  await expect(key).toHaveAttribute("aria-expanded", "false");
  // Its rows stand on the shared rule's place: the rows' plot begins at the plates' gutter, as the fields' rule does.
  const [plotX, fieldX] = await Promise.all([
    page.locator(".idh-rows__axis .fig-axis__line").evaluate((e) => e.getBoundingClientRect().left),
    page.locator(".gfield__axis .fig-axis__line").evaluate((e) => e.getBoundingClientRect().left),
  ]);
  expect(Math.abs(plotX - fieldX)).toBeLessThanOrEqual(5);
  const column = rows
    .first()
    .getByRole("img", { name: /^Release \d+:/ })
    .nth(5);
  await column.focus();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/tab=graphs/);
  await expect(rows.first().locator("a.arows__link")).toHaveAttribute("href", /^\/organisms\/[a-z_]+$/);
  await page.getByRole("tab", { name: /^The graphs/ }).click();
  await expectAccessible(page);
});

test("Organism: the counts are text, not stops; the build says how to check a graph file", async ({ page }) => {
  await page.goto(`/organisms/${data.organism}`);
  await expect(page.locator(".counts__row").first()).toBeVisible();
  await expect(page.locator(".counts__row[tabindex]")).toHaveCount(0);
  // Each row one line; what IDTrack says each count is, in one row under the figure a press opens.
  await page.getByRole("button", { name: /^What each count is/ }).click();
  await expect(page.locator(".counts__meanings dd").first()).not.toBeEmpty();
  await page.getByRole("tab", { name: "Build" }).click();
  // How to check a graph file, and what the benchmarks did, are rows a press opens (on a phone, one row).
  // Read once the Build panel is drawn (the tab's panel follows the choice a moment later).
  const phoneRow = page.getByRole("button", { name: /^How it was checked, and how to rebuild it/ });
  const wideRow = page.getByRole("button", { name: /^Check a graph file of yours/ });
  await expect(phoneRow.or(wideRow).first()).toBeVisible();
  if (await phoneRow.isVisible()) await phoneRow.click();
  else await wideRow.click();
  await expect(page.getByText("idtrack verify <graph file>")).toBeVisible();
  await expect(page.locator("main")).not.toContainText("[graphs.main]");
  // The file's SHA-256 is said once, with the check of a file: the file is named by it.
  const version = (await (await page.request.get("/api/v1/version")).json()) as {
    graphs: { organism: string; file: { sha256: string } }[];
  };
  const sha = version.graphs.find((g) => g.organism === data.organism)?.file.sha256 ?? "-";
  await expect(page.locator(".build-panel")).toContainText(sha);
  expect((await page.locator(".build-panel").innerText()).split(sha).length - 1).toBe(1);
});

test("Organism: the Build tab offers the graph's crosswalk files, one row closed at first, where the server publishes its files", async ({
  page,
}, info) => {
  // The store of these tests is published with the api tests' crosswalks (SETUP.md, 14.6); the server offers no
  // download (no IDTRACK_WEB_GRAPHS_URL), so the row is not drawn.
  const version = (await (await page.request.get("/api/v1/version")).json()) as VersionResponse;
  const files = version.graphs.find((g) => g.organism === data.organism)?.crosswalks ?? [];
  expect(files.length).toBeGreaterThan(0);
  expect(files.every((f) => f.download === null)).toBe(true);
  const row = page.getByRole("button", { name: /^Crosswalk files/ });
  await page.goto(`/organisms/${data.organism}?tab=build`);
  await expect(page.getByRole("button", { name: /^(How it was checked|Check a graph file)/ }).first()).toBeVisible();
  await expect(row).toHaveCount(0);
  // A server of the release's files: its answer of /version gives each file's address in the folder of the graphs.
  const folder = "https://example.org/releases/download/v0/";
  await withoutPreload(page);
  await page.route("**/api/v1/version", async (route) => {
    const response = await route.fetch();
    const body = (await response.json()) as VersionResponse;
    for (const graph of body.graphs) {
      graph.download = `${folder}graph.npz`;
      graph.crosswalks = graph.crosswalks?.map((f) => ({ ...f, download: folder + f.file })) ?? null;
    }
    await route.fulfill({ response, json: body });
  });
  await page.goto(`/organisms/${data.organism}?tab=build`);
  await expect(row).toBeVisible();
  await expect(row).toHaveAttribute("aria-expanded", "false");
  const total = files.reduce((sum, f) => sum + f.bytes, 0);
  await expect(row).toContainText(`${String(files.length)} files · ${byteSize(total)}`);
  await row.click();
  const table = page.getByRole("region", { name: "The crosswalk files of this graph" });
  await expect(table.locator("tbody tr")).toHaveCount(files.length);
  for (const f of files) {
    await expect(table.getByRole("link", { name: f.file })).toHaveAttribute("href", folder + f.file);
    await expect(table.getByText(f.sha256, { exact: true })).toBeVisible();
  }
  await expect(page.locator(".crosswalk-files q")).toHaveText(docs.crosswalks.text);
  await expect(page.getByLabel("The commands that check the crosswalk files", { exact: true })).toContainText(
    "sha256sum -c",
  );
  await expectAccessible(page);
  await shot(page, info, "organism-crosswalks");
});

test("Organism: no heading breaks inside a word on a phone; the endpoint breaks only after a slash", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 640 });
  for (const tab of ["", "?tab=databases"]) {
    await page.goto(`/organisms/${data.organism}${tab}`);
    await expect(page.locator("main h1").first()).toBeVisible();
    await expect(page.locator(".plate__request").first()).toBeVisible();
    // A line break between two letters of a heading: none.
    const broken = await page.evaluate(() => {
      const out: string[] = [];
      for (const h of document.querySelectorAll("main h1, main h2, main h3")) {
        const walker = document.createTreeWalker(h, NodeFilter.SHOW_TEXT);
        let prev: { ch: string; top: number } | null = null;
        for (let n = walker.nextNode(); n; n = walker.nextNode()) {
          const text = (n as Text).data;
          for (let i = 0; i < text.length; i++) {
            const r = document.createRange();
            r.setStart(n, i);
            r.setEnd(n, i + 1);
            const rect = r.getClientRects()[0];
            const ch = text.charAt(i);
            if (!rect) continue;
            if (prev && /\p{L}/u.test(prev.ch) && /\p{L}/u.test(ch) && rect.top > prev.top + 4) out.push(h.textContent);
            prev = { ch, top: rect.top };
          }
        }
      }
      return out;
    });
    expect(broken, tab).toEqual([]);
  }
});

test("Organism: the database matrix holds its room until its rows come; its folded row is a fold", async ({ page }) => {
  // The rows are held back a moment: the frame is as tall before they come as after.
  await page.route("**/api/v1/organisms/*/databases", async (route) => {
    await new Promise((r) => setTimeout(r, 1500));
    await route.continue();
  });
  await page.goto(`/organisms/${data.organism}?tab=databases`);
  const frame = page.locator(".dbm__frame");
  await expect(frame).toBeVisible();
  const before = (await frame.boundingBox())?.height ?? 0;
  const lines = page.getByRole("list", { name: "The matrix, one database a line" }).locator("li");
  await expect(lines.first()).toBeAttached();
  expect(Math.abs(((await frame.boundingBox())?.height ?? 0) - before)).toBeLessThan(1);
  // A run of releases is a thread, never thicker than the path's 3 px.
  const weights = await page
    .locator(".dbm__svg .dbm__run")
    .evaluateAll((runs) =>
      runs.map((r) => (r instanceof SVGLineElement ? parseFloat(getComputedStyle(r).strokeWidth) : 99)),
    );
  expect(weights.length).toBeGreaterThan(0);
  expect(Math.max(...weights)).toBeLessThanOrEqual(3);
  const matrix = (await (await page.request.get(`/api/v1/organisms/${data.organism}/databases`)).json()) as {
    releases: number[];
    databases: { releases: number[] }[];
  };
  const every = matrix.databases.filter((d) => d.releases.length === matrix.releases.length).length;
  const partial = matrix.databases.length - every;
  if (partial > 0 && every > 1) {
    const fold = page.getByRole("button", { name: `${String(every)} databases at every release` });
    await expect(fold).toHaveAttribute("aria-expanded", "false");
    await fold.click();
    await expect(page.getByRole("button", { name: `${String(every)} databases at every release` })).toHaveAttribute(
      "aria-expanded",
      "true",
    );
  }
  await expectAccessible(page);
});

test("Method: the answer's last steps up close, every limitation whole", async ({ page }) => {
  await page.goto("/method?stage=answer");
  await page.getByRole("button", { name: "This act up close" }).click();
  await scrollThrough(page);
  const answer = page.locator(".answer-fig");
  if (await answer.count()) await expect(answer.first()).toContainText(/Status/);
  await page.getByRole("button", { name: /^And \d+ more/ }).click();
  const items = page.locator(".limitations-list > li");
  await expect.poll(() => items.count()).toBeGreaterThanOrEqual(26);
  // What "And N more" opens is flat (depth one): each limitation there its lead and the link to its section.
  const flat = page.locator(".limitations-list--flat > li");
  await expect.poll(() => flat.count()).toBeGreaterThan(0);
  for (const row of await flat.all()) {
    await expect(row.locator(".expandable__summary")).toHaveCount(0);
    await expect(row.locator(".limitations-list__link")).toHaveAttribute("href", /#/);
  }
  // The first ones a row each by its lead sentence; opened, its whole section (every paragraph, the lead not
  // repeated), never cut short, and the link to it.
  for (const row of await page.locator(".limitations-list:not(.limitations-list--flat) > li").all()) {
    await row.locator(".expandable__summary").click();
    await expect(row.locator(".limitations-list__body p").first()).toBeVisible();
    await expect(row.locator(".limitations-list__link")).toHaveAttribute("href", /#/);
    // Nothing is cut short: a lead that is the start of its sentence ends with "…" and its section goes on from it
    // with "…"; no other text is shortened.
    const lead = ((await row.locator(".expandable__summary").textContent()) ?? "").trim();
    const first = ((await row.locator(".limitations-list__body p").first().textContent()) ?? "").trim();
    const marks = (((await row.textContent()) ?? "").match(/…/g) ?? []).length;
    if (lead.endsWith("…")) {
      expect(first.startsWith("…"), lead).toBe(true);
      expect(marks, lead).toBe(2);
    } else expect(marks, lead).toBe(0);
  }
  // A criterion's meaning is read for a person: an aside of code is left out of the figure's cards.
  await page.goto("/method?stage=decide");
  await page.getByRole("button", { name: "This act up close" }).click();
  await scrollThrough(page);
  const terms = page.locator(".decide-fig .defined__trigger");
  if (await terms.count()) {
    // Each term a hint: its note shows on focus, one at a time, and Escape hides it.
    for (const term of await terms.all()) {
      await term.focus();
      await expect(page.locator(".defined__meaning")).toHaveCount(1);
      await expect(page.locator(".defined__meaning")).not.toContainText("idtrack.engine.ranking");
      await page.keyboard.press("Escape");
      await expect(page.locator(".defined__meaning")).toHaveCount(0);
    }
  }
});

test("Organism: the History tab's lineage field, by keyboard: a line's words read out, its link converts it", async ({
  page,
}, info) => {
  const lineages = await page.request.get(`/api/v1/organisms/${data.organism}/lineages?limit=50`);
  expect(lineages.status()).toBe(200);
  await page.goto(`/organisms/${data.organism}?tab=history`);
  await expect(page.getByRole("radio", { name: "Ids", exact: true })).toBeChecked();
  const field = page.getByRole("application", { name: /^The lineages of [\d  ,]+ gene ids of the/ });
  await field.focus();
  const readout = page.locator(".lineage-field__readout");
  await expect(readout).toContainText(/active at \d+/);
  const first = (await readout.locator(".mono").first().innerText()).trim();
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("End");
  await expect(readout).toContainText(/Convert it from release \d+/);
  // The view zooms along the releases and back (the View menu).
  await page.keyboard.press("+");
  await expect(page.locator(".lineage-field__view")).toContainText(" of ");
  await page.getByRole("button", { name: /^View/ }).click();
  await page.getByRole("button", { name: "All releases" }).click();
  await expect(page.locator(".lineage-field__view")).not.toContainText(" of ");
  await expectAccessible(page);
  await shot(page, info, "31-organism-lineages");
  await field.focus();
  const id = (await readout.locator(".mono").first().innerText()).trim();
  expect(id.length).toBeGreaterThan(0);
  expect(first.length).toBeGreaterThan(0);
  // Enter on the field opens nothing; the readout's link converts the line in focus.
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/tab=history/);
  await readout.getByRole("link", { name: /^Convert it from release \d+/ }).click();
  await expect(page).toHaveURL(new RegExp(`/convert\\?organism=${data.organism}&id=${id}&from=\\d+`));
});

test("Explore: a gallery card is its drawing, its title the link to its answer; each kind's concept in the sheet's More", async ({
  page,
}) => {
  const showcase = (await (
    await page.request.get(`/api/v1/organisms/${data.organism}/showcase`)
  ).json()) as ShowcaseResponse;
  await page.goto(`/organisms?organism=${data.organism}`);
  // A graph whose showcase holds no cases draws no gallery: nothing to read.
  if (!storiesOf(showcase).cases.length) return;
  const cards = page.locator("li.case");
  await expect(cards.first()).toBeVisible();
  // Each card holds one link, its title, and nothing that opens in place.
  for (let k = 0; k < (await cards.count()); k++) {
    const card = cards.nth(k);
    await expect(card.locator("a"), `card ${k}`).toHaveCount(1);
    await expect(card.locator(".case__title a")).toHaveAttribute("href", /\/convert\?/);
    await expect(card.locator("button, [aria-expanded], .hint__term")).toHaveCount(0);
  }
  // The sheet's signature line stands at its head where the sheet is taller than the window, else at its foot (the
  // plate's rule, by measure); its More says each kind.
  const plate = page.locator(".home-cases figure.plate");
  const sign = await plate.locator(".plate__sign").boundingBox();
  const sheet = await page.locator("ol.cases").boundingBox();
  const drawing = await plate.locator(".plate__drawing").boundingBox();
  const room = await page.evaluate(() => window.innerHeight - 64);
  expect((sign?.y ?? 0) < (sheet?.y ?? 0)).toBe((drawing?.height ?? 0) > room);
  await plate.getByRole("button", { name: "More about this figure" }).click();
  await expect(plate.locator(".plate__more .cases__kind")).not.toHaveCount(0);
  // The cards stand on rows of one height: the kinds' names of one row share their line.
  const tops = await page
    .locator("li.case .case__title")
    .evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().top + window.scrollY)));
  const columns = await page
    .locator("ol.cases")
    .evaluate((el) => getComputedStyle(el).gridTemplateColumns.split(" ").length);
  for (let k = 0; k + columns <= tops.length; k += columns)
    expect(new Set(tops.slice(k, k + columns)).size, `row ${k / columns + 1}`).toBe(1);
  await expectAccessible(page);
});

test("Explore: the journeys drawn are the most convoluted, without their ids at rest; all of them in the menu", async ({
  page,
}, info) => {
  test.skip(!(await journeysAnswered(page.request, data.organism)), NO_JOURNEY_ANSWERED);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`/organisms?organism=${data.organism}`);
  const figure = page.locator(".journeys__plot");
  await expect(figure.locator(".jr-row").first()).toBeVisible();
  // At rest, no lane's id is written on the rows; focus names a row's ids.
  await expect(figure.locator(".pd-label--lane")).toHaveCount(0);
  const rows = figure.locator("a.jr-row__link");
  const drawn = await rows.count();
  // Each row is a link, and says so: its id in the gutter carries the link's solid underline at a desktop's width.
  const idLine = await figure
    .locator(".jr-row__id")
    .first()
    .evaluate((e) => {
      const s = getComputedStyle(e);
      return { line: s.textDecorationLine, style: s.textDecorationStyle };
    });
  expect(idLine).toEqual({ line: "underline", style: "solid" });
  // Lighting a row moves nothing on the page: the plate's height and each row's height and place stay as at rest (a
  // row keeps the room of its lit form, its labels' line included).
  const plateHeight = () =>
    page.locator(".journeys-story figure.plate").evaluate((e) => Math.round(e.getBoundingClientRect().height));
  const atRest = await plateHeight();
  // Each row's place within the plate and its height (a hover may scroll the page: the plate's own top is the origin).
  const rowBoxes = () =>
    page.locator(".journeys-story figure.plate").evaluate((plate) => {
      const top = plate.getBoundingClientRect().top;
      return [...plate.querySelectorAll(".jr-row")].map((e) => {
        const r = e.getBoundingClientRect();
        return [Math.round(r.top - top), Math.round(r.height)];
      });
    });
  const restRows = await rowBoxes();
  for (let k = 0; k < drawn; k++) {
    await rows.nth(k).hover();
    await expect(page.locator(".journeys-story .jr-row.is-lit")).toHaveCount(1);
    expect(await plateHeight(), `row ${String(k)}`).toBe(atRest);
    expect(await rowBoxes(), `row ${String(k)}`).toEqual(restRows);
  }
  await page.mouse.move(0, 0);
  const answered = figure.locator("a.jr-row__link[aria-label*=', read at release ']");
  test.skip((await answered.count()) === 0, "no journey of this graph's showcase has an answer to draw");
  await answered.first().focus();
  await expect(figure.locator(".jr-row.is-lit")).toHaveCount(1);
  // Its Key names the marks the rows draw.
  await page.locator(".journeys-story").getByRole("button", { name: "Key" }).click();
  await expect(page.locator(".journeys-story .plate__legend li")).not.toHaveCount(0);
  await page.locator(".journeys-story").getByRole("button", { name: "Key" }).click();
  // The menu: "Draw all" draws every journey; a kind keeps those of it.
  const menu = page.locator(".journeys-story__trigger");
  await menu.click();
  const all = page.getByRole("button", { name: /^Draw all \d+/ });
  const total = Number((await all.innerText()).replace(/\D+/g, ""));
  await all.click();
  // Every journey is drawn: a row each, or counted in the row of its shape.
  await expect
    .poll(async () => {
      const names = await rows.evaluateAll((gs) => gs.map((g) => g.getAttribute("aria-label")));
      return names.reduce(
        (t, n) =>
          t +
          1 +
          Number(/and (\d+) other journeys? of this shape/.exec(n ?? "")?.[1] ?? 0) +
          (n?.includes("; read both ways: ") ? 1 : 0) +
          Number(/with (\d+) other journeys? of its shape/.exec(n ?? "")?.[1] ?? 0),
        0,
      );
    })
    .toBe(total);
  expect(total).toBeGreaterThanOrEqual(drawn);
  // The menu offers a kind only where it keeps some journeys of this graph and not all.
  const showcase = (await (
    await page.request.get(`/api/v1/organisms/${data.organism}/showcase`)
  ).json()) as ShowcaseResponse;
  const offered = filterChoices(rankedSets(journeySets(showcase)));
  await menu.click();
  const kinds = page.locator(".journeys-story__choice:not(.journeys-story__choice--all)");
  await expect(kinds).toHaveCount(offered.length > 1 ? offered.length : 0);
  await page.keyboard.press("Escape");
  for (let k = 0; k < offered.length && offered.length > 1; k++) {
    await menu.click();
    await kinds.nth(k).click();
    await expect(figure.locator(".jr-row").first()).toBeVisible();
  }
  await shot(page, info, "32-explore-journeys");
});

test("Explore: the journey up close states its answer's warnings and names a shared identifier in its key", async ({
  page,
}) => {
  const showcase = (await (await page.request.get(`/api/v1/organisms/${data.organism}/showcase`)).json()) as {
    cases: { kind: string; result: ConversionResult | null }[];
  };
  const lineage = showcase.cases.find((c) => c.kind === "lineage" && c.result)?.result;
  await page.goto(`/organisms?organism=${data.organism}`);
  if (!lineage) return;
  const up = page.locator("section.hero-figure");
  await expect(up).toBeVisible();
  // One line per code of IDTrack's notes that is a warning.
  await expect(up.locator(".case__cautions .case__caution")).toHaveCount(
    new Set(lineage.notes.filter((n) => n.tone === "warning").map((n) => n.code)).size,
  );
  // The figure is a plate: its key names a link through a shared identifier, IDTrack's inference, where the path
  // holds one, by IDTrack's title of the step kind.
  const shared = ensemblSteps(lineage).some((s) => s.step.kind === "shared_identifier");
  const stepKind = await titlesOf(page.request, "step_kinds");
  await expect(up.locator("figure.plate")).toHaveCount(1);
  await up.locator("figure.plate").getByRole("button", { name: "Key" }).click();
  if (shared)
    await expect(up.locator(".plate__legend")).toContainText(stepKind("shared_identifier"), { ignoreCase: true });
  await up.locator("figure.plate").getByRole("button", { name: "Key" }).click();
  // The replay writes each step as a sentence, its ids on a line of their own; at rest it is one button.
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(up.getByRole("button", { name: "Next step" })).toHaveCount(0);
  await up.getByRole("button", { name: "Replay the path" }).click();
  const inHand = page.locator(".replay__state:not(.replay__state--room)");
  await expect(inHand.locator(".replay__words")).toContainText(/^Step 1 of \d+\./);
  await expect(inHand.locator(".replay__values")).not.toBeEmpty();
  // One mark, the pen at the step in hand; no veil.
  for (let k = 0; k < 3; k++) await up.getByRole("button", { name: "Next step" }).click();
  await expect(inHand.locator(".replay__words")).toContainText(/^(Step 4 of \d+\.|The answer at release)/);
  await expect(up.locator(".replay__veil")).toHaveCount(0);
});

test("Organism: the tabs start on the first screen; the lineage field moves by its View menu, finds an id, and the address's bad release is said", async ({
  page,
}) => {
  for (const [width, height] of [
    [1440, 900],
    [1366, 768],
  ] as const) {
    await page.setViewportSize({ width, height });
    await page.goto(`/organisms/${data.organism}`);
    const tabs = page.getByRole("tablist", { name: /graph in detail$/ });
    await expect(tabs).toBeVisible();
    const box = await tabs.boundingBox();
    expect(box && box.y + box.height, `${width}x${height}`).toBeLessThanOrEqual(height);
  }
  // Each assembly is named at most once over the strip, at the head of its hairline; the first and the last always.
  const graph = (await organisms(page)).find((g) => g.organism === data.organism);
  const named = page.locator(".ostrip__names .fig-band__name");
  for (const a of graph?.assemblies ?? [])
    if (a.name) expect(await named.filter({ hasText: a.name }).count()).toBeLessThanOrEqual(1);
  await expect(named.first()).toBeVisible();
  // A release the graph does not hold, in the address: said, as Convert says it.
  await page.goto(`/organisms/${data.organism}?tab=history&release=abc`);
  await expect(page.getByRole("alert")).toContainText("Not a release: abc");
  await page.goto(`/organisms/${data.organism}?tab=history&release=0`);
  await expect(page.getByRole("alert")).toContainText("Not a release of this graph: 0");
  await page.getByRole("button", { name: "Show every release" }).click();
  await expect(page.getByRole("alert")).toHaveCount(0);
  // The field: closer, the View menu's earlier and later releases move the view by half of it.
  await page.getByRole("radio", { name: "Ids", exact: true }).click();
  const views = page.getByRole("button", { name: /^View/ });
  const choose = async (name: string) => {
    await views.click();
    await page.getByRole("button", { name, exact: true }).click();
  };
  await choose("Closer");
  const view = page.locator(".lineage-field__view");
  const before = await view.innerText();
  await choose("Earlier releases");
  await expect(view).not.toHaveText(before);
  await choose("Later releases");
  await expect(view).toHaveText(before);
  // An id found by its name is lifted and read out.
  const lineages = (await (await page.request.get(`/api/v1/organisms/${data.organism}/lineages?limit=50`)).json()) as {
    ids: string[];
  };
  const id = lineages.ids[0];
  if (id) {
    await page.getByRole("combobox", { name: "An id of this graph" }).fill(id.toLowerCase());
    await page.getByRole("button", { name: "Find" }).click();
    await expect(page.locator(".lineage-field__readout")).toContainText(id);
    // The id found is kept in the address, and its family lit over the veiled field.
    await expect(page).toHaveURL(new RegExp(`[?&]id=${id.replace(/\.\d+$/, "")}(&|$)`));
    await expect(page.locator(".lineage-field__veil")).toHaveCount(1);
    // A search that misses after a find says the id searched is not drawn, never the id found before.
    const missing = `${id.replace(/\.\d+$/, "")}0`;
    await page.getByRole("combobox", { name: "An id of this graph" }).fill(missing);
    await page.getByRole("combobox", { name: "An id of this graph" }).press("Enter");
    // The api says the id is no gene id of the graph's history: said in its meaning, on the Find row.
    await expect(page.locator(".lineage-field__readout")).toContainText(`${missing} is no gene id of this graph`);
    await expect(page.locator(".lineage-field__readout")).not.toContainText("active at");
    const find = await page.locator(".lineage-field__find").boundingBox();
    const said = await page.locator(".lineage-field__readout").boundingBox();
    expect((said?.y ?? 0) - ((find?.y ?? 0) + (find?.height ?? 0))).toBeLessThanOrEqual(24);
    await page.goto(`/organisms/${data.organism}?tab=history&id=${id}`);
    await expect(page.locator(".lineage-field__readout")).toContainText(id);
  }
  // A database row leads to a conversion into it.
  await page.goto(`/organisms/${data.organism}?tab=databases`);
  const link = page.getByRole("list", { name: "The matrix, one database a line" }).getByRole("link").first();
  await expect(link).toHaveAttribute("href", /\/convert\?organism=[^&]+&to=\d+&db=/);
  await expectAccessible(page);
});

test("History: an id the field does not draw has its family drawn above it, from the api's lineage of that id", async ({
  page,
}) => {
  // The api's family of one id (GET …/lineages?id=): here the first family the api gives, its first id renamed so
  // that the field does not draw it, standing for the family of an id outside the field's sample; the graph's own
  // counts (`genes`, `families`) stay the graph's, as the api's answer gives them.
  const given = (await (await page.request.get(`/api/v1/organisms/${data.organism}/lineages?limit=1`)).json()) as {
    ids: string[];
    active: unknown[];
    versions: unknown[];
    family_starts: number[];
    edges: number[][];
  };
  const size = given.family_starts[1] ?? given.ids.length;
  const absent = "ENSABSENT0000001";
  const family = {
    ...given,
    ids: [absent, ...given.ids.slice(1, size)],
    active: given.active.slice(0, size),
    versions: given.versions.slice(0, size),
    family_starts: [0],
    focus_families: 0,
    edges: given.edges.filter((e) => (e[0] ?? 0) < size && (e[1] ?? 0) < size),
  };
  await page.route(/\/lineages\?id=/, (route) => route.fulfill({ json: family }));
  await page.goto(`/organisms/${data.organism}?tab=history&id=${absent}`);
  await expect(page.locator(".lineage-field__band")).toBeVisible();
  await expect(page.locator(".lineage-field__readout")).toContainText(absent);
  await expect(page.locator(".lineage-field__readout")).toContainText("its family above the field");
  await expectAccessible(page);
});

/** Count, on the page, the canvases in the document that hold a WebGL context (the page's one probe of a pixel is not
 *  in the document). */
async function countContexts(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const made = new Set<HTMLCanvasElement>();
    (window as unknown as { webglCanvases: Set<HTMLCanvasElement> }).webglCanvases = made;
    const getContext = Object.getOwnPropertyDescriptor(HTMLCanvasElement.prototype, "getContext")?.value as (
      this: HTMLCanvasElement,
      ...a: unknown[]
    ) => unknown;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, kind: string, ...rest: unknown[]) {
      const context = getContext.call(this, kind, ...rest);
      if (context && kind.includes("webgl") && !(this.width === 1 && this.height === 1)) made.add(this);
      return context;
    } as typeof HTMLCanvasElement.prototype.getContext;
  });
}
const contextsInPage = (page: Page) =>
  page.evaluate(
    () =>
      [...(window as unknown as { webglCanvases: Set<HTMLCanvasElement> }).webglCanvases].filter((c) => c.isConnected)
        .length,
  );

test("The graphs: one field a graph on one release axis, each its graph's lineages, on a 2D canvas", async ({
  page,
}, info) => {
  await countContexts(page);
  const graphs = await organisms(page);
  await page.goto("/organisms?tab=graphs");
  const names = page.locator(".gfield__names li[data-ids]");
  await expect(names).toHaveCount(graphs.length);
  // Each band draws its graph's lineages as the server holds them ready: the ids of /lineages?limit=1500.
  for (const g of graphs) {
    const answer = (await (await page.request.get(`/api/v1/organisms/${g.organism}/lineages?limit=1500`)).json()) as {
      ids: string[];
    };
    const band = page.locator(`.gfield__names li[data-organism="${g.organism}"]`);
    await expect(band).toHaveAttribute("data-ids", String(answer.ids.length));
    await expect(band).toHaveAttribute("data-first-id", answer.ids[0] ?? "");
    await expect(band).toHaveAttribute("data-last-id", answer.ids[answer.ids.length - 1] ?? "");
  }
  // Each change of a graph's serving assembly a dashed hairline in its band, named.
  const changes = graphs.reduce((t, g) => t + Math.max(0, new Set(Object.values(g.serving_assembly)).size - 1), 0);
  await expect(page.locator(".gfield__change")).toHaveCount(changes);
  // The figure is one plate signed by its request; the tiles are gone; drawn on a 2D canvas, no WebGL context.
  // (whole, or cut to its line's room with the whole said to a screen reader)
  await expect(page.locator(".explore-panel figure.plate .plate__request").first()).toContainText(
    "GET /api/v1/organisms/{organism}/lineages?limit=1500",
  );
  await expect(page.locator(".facts, .fact")).toHaveCount(0);
  expect(await contextsInPage(page)).toBe(0);
  // The keyboard: the figure is one stop; an arrow names a line, Enter opens nothing; each graph's name is its link.
  await page.locator(".gfield__layer").focus();
  await page.keyboard.press("ArrowRight");
  await expect(page.locator(".gfield__box .visually-hidden")).toContainText(/release \d+/);
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/tab=graphs/);
  // Its More says what the marks do under the rule: pointing names a line; the band's name is the link.
  const fieldPlate = page.locator(".explore-panel figure.plate").first();
  await fieldPlate.getByRole("button", { name: "More about this figure" }).click();
  await expect(fieldPlate.locator(".plate__more")).toContainText("a graph's name opens its page");
  await expect(fieldPlate.locator(".plate__more")).not.toContainText(/a press opens|Enter opens/);
  const first = graphs[0]?.organism ?? "";
  await page.locator(`.gfield__names li[data-organism="${first}"] a.gfield__name`).click();
  await expect(page).toHaveURL(new RegExp(`/organisms/${first}$`));
  await page.goBack();
  // Back on the tab, its arrival (the page's fade) ends before the colours are read: axe reads a colour mid-fade as
  // the blend of the text and its ground.
  await expect(page.getByRole("tab", { name: /^The graphs/ })).toHaveAttribute("aria-selected", "true");
  await page.waitForFunction(() =>
    document.getAnimations().every((a) => a.playState !== "running" || a.effect?.getTiming().iterations === Infinity),
  );
  await expectAccessible(page);
  await shot(page, info, "50-explore-graphs-fields");
});

test("The graphs: a band whose lineages fail says so in its place, naming its graph; the others are drawn", async ({
  page,
}) => {
  const graphs = await organisms(page);
  test.skip(graphs.length < 2, "one graph: nothing else to draw");
  const failing = graphs[1]?.organism ?? "";
  await page.route(new RegExp(`/organisms/${failing}/lineages\\?limit=`), (route) =>
    route.fulfill({
      status: 500,
      contentType: "application/json",
      body: JSON.stringify({
        error: { code: "internal_error", message: "x", argument: null, allowed: null, details: null, request_id: "r" },
      }),
    }),
  );
  await page.goto("/organisms?tab=graphs");
  const failed = page.locator(".gfield__failed");
  await expect(failed).toHaveCount(1);
  await expect(failed).toContainText(`The lines of the ${organismName(failing)} graph could not be drawn`);
  await expect(failed).toContainText(`GET /api/v1/organisms/${failing}/lineages answered 500`);
  await expect(failed.getByRole("button", { name: "Try again" })).toBeVisible();
  // Its next step is the button beside it, never a reload.
  await expect(failed).toContainText("internal_error; press Try again to ask again.");
  await expect(failed).not.toContainText("reload the page");
  // Every other band is drawn: its names carry their ids, the failed one none.
  await expect(page.locator(".gfield__names li[data-ids]")).toHaveCount(graphs.length - 1);
  await expect(page.locator(`.gfield__names li[data-organism="${failing}"]`)).not.toHaveAttribute("data-ids", /./);
  await expect(page.locator(".gfield__canvas")).toHaveCount(1);
});

test("Organism: the head is the graph's field as a strip on its assemblies, every assembly's facts in its More", async ({
  page,
}) => {
  await countContexts(page);
  await page.addInitScript(() => {
    const w = window as unknown as { shifts: number[] };
    w.shifts = [];
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries() as (PerformanceEntry & { value: number; hadRecentInput: boolean })[])
        if (!entry.hadRecentInput) w.shifts.push(entry.value);
    }).observe({ type: "layout-shift", buffered: true });
  });
  const graph = (await organisms(page)).find((g) => g.organism === data.organism);
  expect(graph).toBeDefined();
  if (!graph) return;
  const answer = (await (await page.request.get(`/api/v1/organisms/${data.organism}/lineages?limit=1500`)).json()) as {
    ids: string[];
    genes: number;
  };
  await page.goto(`/organisms/${data.organism}`);
  // The lede states the graph from its description, whole at the first paint: its releases and its assemblies; the
  // strip's claim counts its gene ids, once they have come.
  await expect(page.locator(".page-head .lede")).toHaveText(
    `${graph.releases.length} releases, ${graph.assemblies.length} ${graph.assemblies.length === 1 ? "assembly" : "assemblies"}.`,
  );
  // The claim counts what the strip draws of the graph's gene ids, once the lineages have come: never the ids given.
  await expect(page.locator(".organism-figure .plate__claim")).toHaveText(
    new RegExp(
      `^[0-9\\s\u2009\u202f]+ of the ${groupedInteger(answer.genes)} gene ids of the ${organismName(data.organism)} graph(, one row in [0-9]+)?$`,
    ),
  );
  // The way to the graph's stories stands once, directly under the strip's signature line.
  const onward = page.locator(".organism-onward a");
  await expect(onward).toHaveCount(1);
  await expect(onward).toHaveAttribute("href", `/organisms?organism=${data.organism}`);
  const [sign, way] = await Promise.all([
    page.locator(".organism-figure .plate__sign").boundingBox(),
    page.locator(".organism-onward").boundingBox(),
  ]);
  const gap = (way?.y ?? 0) - ((sign?.y ?? 0) + (sign?.height ?? 0));
  expect(gap).toBeGreaterThanOrEqual(0);
  expect(gap).toBeLessThan(24);
  // The strip draws the ids of /lineages?limit=1500, with a hairline where the assembly that serves the releases
  // changes (no band is filled).
  const strip = page.locator(".ostrip");
  await expect(strip).toHaveAttribute("data-ids", String(answer.ids.length));
  await expect(strip).toHaveAttribute("data-first-id", answer.ids[0] ?? "");
  const runs = graph.releases.filter(
    (r, i) => i === 0 || graph.serving_assembly[String(r)] !== graph.serving_assembly[String(graph.releases[i - 1])],
  ).length;
  await expect(strip.locator(".ostrip__bands .fig-band__edge")).toHaveCount(runs - 1);
  await expect(strip.locator(".ostrip__bands rect")).toHaveCount(0);
  // No WebGL context is made by the strip.
  await page.waitForTimeout(1500);
  expect(await contextsInPage(page)).toBe(0);
  // Every fact of each assembly one press away, in the strip's More: its key, the releases it serves and holds, the
  // change from the one before with Ensembl's mapping, its external databases.
  await page.locator(".organism-figure").getByRole("button", { name: "More about this figure" }).click();
  const region = page.getByRole("region", { name: "Assemblies", exact: true });
  await expect(region.getByRole("button")).toHaveCount(0);
  for (const a of graph.assemblies) {
    const facts = region
      .locator(".anames__one")
      .filter({ hasText: a.name ?? String(a.assembly) })
      .first();
    await expect(facts).toBeVisible();
    await expect(facts).toContainText(String(a.assembly));
    if (a.serves.length) await expect(facts).toContainText(releaseRanges(a.serves));
    await expect(facts).toContainText(releaseRanges(a.releases));
    const h = handoffsOf(graph).find((x) => x.to.assembly === a.assembly);
    if (h) await expect(facts).toContainText(MAPPING_WORDS[h.mapping]);
    for (const db of a.external_databases) await expect(facts).toContainText(databaseLabel(db));
  }
  const cls = await page.evaluate(() =>
    (window as unknown as { shifts: number[] }).shifts.reduce((total, value) => total + value, 0),
  );
  expect(cls).toBeLessThanOrEqual(0.01);
  // The History tab shows the field once: the strip's place closes (no rule over empty paper), the tabs follow the
  // lede, and the assemblies' names stand under the field.
  await page.getByRole("tab", { name: "History" }).click();
  await expect(page.locator(".lineage-field")).toBeVisible();
  await expect(page.locator(".ostrip")).toHaveCount(0);
  await expect(page.locator(".organism-figure")).toBeHidden();
  await expect(page.locator(".history-tab__assemblies .anames")).toBeVisible();
  const lede = await page.locator(".page-head").boundingBox();
  const tabs = await page.locator(".organism-tabs").boundingBox();
  expect((tabs?.y ?? 0) - ((lede?.y ?? 0) + (lede?.height ?? 0))).toBeLessThanOrEqual(48);
  await page.getByRole("radio", { name: "Counts", exact: true }).click();
  await expect(page.locator(".ostrip")).toHaveCount(1);
  await expectAccessible(page);
});

test("Organism: the strip reads a line on pointing and opens nothing on a press", async ({ page }, info) => {
  test.skip(isPhone(info), "a pointer");
  await page.goto(`/organisms/${data.organism}`);
  await expect(page.locator(".ostrip")).toHaveAttribute("data-ids", /\d+/);
  const box = await page.locator(".ostrip__layer").boundingBox();
  if (!box) throw new Error("no strip");
  await page.mouse.move(box.x + box.width * 0.6, box.y + box.height / 2);
  await expect(page.getByRole("tooltip")).toBeVisible();
  const before = page.url();
  await page.mouse.down();
  await page.mouse.up();
  await page.waitForTimeout(500);
  expect(page.url()).toBe(before);
});

test("Organism: a strip whose lineages fail says so in its place, claims nothing, and draws after Try again", async ({
  page,
}) => {
  let refuse = true;
  await page.route(/\/lineages\?limit=/, (route) =>
    refuse
      ? route.fulfill({
          status: 500,
          contentType: "application/json",
          body: JSON.stringify({
            error: {
              code: "internal_error",
              message: "x",
              argument: null,
              allowed: null,
              details: null,
              request_id: "r",
            },
          }),
        })
      : route.continue(),
  );
  await page.goto(`/organisms/${data.organism}`);
  const failed = page.locator(".ostrip__failed");
  await expect(failed).toContainText(`The lines could not be drawn: GET /api/v1/organisms/${data.organism}/lineages`);
  await expect(failed).toContainText("500");
  await expect(page.locator(".organism-figure .plate__claim")).toHaveText("");
  refuse = false;
  await failed.getByRole("button", { name: "Try again" }).click();
  await expect(page.locator(".ostrip")).toHaveAttribute("data-ids", /\d+/);
  await expect(failed).toHaveCount(0);
});

test("in forced colours of a dark scheme an organism's strip and its History field take the system's colours", async ({
  page,
}, info) => {
  test.skip(!info.project.name.startsWith("desktop-light"), "the scheme is set here");
  await page.emulateMedia({ forcedColors: "active", colorScheme: "dark", reducedMotion: "reduce" });
  for (const [address, canvas] of [
    [`/organisms/${data.organism}`, ".ostrip canvas"],
    [`/organisms/${data.organism}?tab=history`, ".lineage-field canvas"],
  ] as const) {
    await page.goto(address);
    const drawn = page.locator(canvas).first();
    await expect(drawn).toBeVisible({ timeout: 60_000 });
    // Drawn once its lineages came: inked pixels, every one a mix of the system's colours, none of the dark ramp.
    await expect.poll(async () => (await systemColoursOf(drawn)).inked, { timeout: 60_000 }).toBeGreaterThan(500);
    const seen = await systemColoursOf(drawn);
    expect(seen.coloured / seen.inked, `${address}: pixels of a colour of the site`).toBeLessThan(0.01);
  }
});

test("History: a lineage worker that never answers ends in the field drawn on the page, and the wait ends", async ({
  page,
}) => {
  test.setTimeout(90_000);
  // The worker loads and never posts: the page's bound stops it and lays the lineages out itself.
  await page.route(/lineageWorker[^/]*\.js(\?.*)?$/, (route) =>
    route.fulfill({ contentType: "text/javascript", body: 'self.addEventListener("message", () => {});' }),
  );
  await page.goto(`/organisms/${data.organism}?tab=history`);
  await expect(page.getByRole("application", { name: /^The lineages of [\d  ,]+ gene ids of the/ })).toBeVisible({
    timeout: 30_000,
  });
  await expect(page.locator(".lineage-field__box canvas")).toHaveCount(1);
  await expect(page.locator(".mast__wait")).not.toHaveAttribute("data-wait", "on", { timeout: 15_000 });
});

test("History: the field holds its drawing while another tab is shown, and a return draws nothing again", async ({
  page,
}) => {
  test.setTimeout(90_000);
  await page.addInitScript(() => {
    const w = window as unknown as { painted: number };
    w.painted = 0;
    const proto = CanvasRenderingContext2D.prototype;
    // A drawing reaches the field's canvas by drawImage, from the canvas it is drawn on.
    const draw = Object.getOwnPropertyDescriptor(proto, "drawImage")?.value as (...args: unknown[]) => void;
    Object.defineProperty(proto, "drawImage", {
      value(this: CanvasRenderingContext2D, ...args: unknown[]) {
        if (this.canvas.classList.contains("lineage-field__canvas")) w.painted += 1;
        draw.apply(this, args);
      },
    });
  });
  await page.goto(`/organisms/${data.organism}?tab=history`);
  const field = page.locator(".lineage-field__box");
  await expect(field).toHaveAttribute("data-mode", "canvas2d", { timeout: 30_000 });
  const painted = () => page.evaluate(() => (window as unknown as { painted: number }).painted);
  // Drawn whole: painted, and the count no longer grows for three seconds.
  let before = -1;
  let still = 0;
  await expect
    .poll(
      async () => {
        const now = await painted();
        still = now > 0 && now === before ? still + 1 : 0;
        before = now;
        return still >= 3;
      },
      { timeout: 45_000, intervals: [1000] },
    )
    .toBe(true);
  await page.getByRole("tab", { name: "Composition" }).click();
  await page.getByRole("tab", { name: "History" }).click();
  await expect(field).toBeVisible();
  await page.waitForTimeout(1500);
  expect(await painted()).toBe(before);
});
