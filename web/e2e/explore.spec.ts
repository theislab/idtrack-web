// Explore and Method against the real server: every stage of the Method page drawn on the real answer its case claims
// (each case converted here and its property read from the api's answer); the benchmarks' rates as the generated file
// holds them, and whether the graphs measured are this server's; Ensembl's id history drawn from the server's own
// counts, and a failed history said with a way to ask again; the assembly changes with their mapping in IDTrack's
// words; the database matrix in its order, what each name holds and a conversion into each; the stories' sentences
// in Ensembl's direction, the journeys ranked, the journey up close with its cautions; the lineage field moved by
// buttons, found by id, and an address's bad release said.
import { expect, test, type Page } from "@playwright/test";
import type {
  ConversionResult,
  DatabasesResponse,
  GraphDescription,
  HistoryResponse,
  ShowcaseResponse,
} from "../src/api/types";
import { databaseLabel } from "../src/lib/databases";
import { readMatrix } from "../src/lib/explore/databaseMatrix";
import { BENCHMARKS, comparable, familyRows, historyOf, measuredGraph, rateText } from "../src/lib/benchmarks";
import { facts, graphsSentence } from "../src/lib/explore/facts";
import { handoffsOf, MAPPING_WORDS } from "../src/lib/explore/handoffs";
import { historyColumns } from "../src/lib/explore/history";
import { ensemblSteps } from "../src/lib/path/steps";
import { storiesOf } from "../src/lib/explore/gallery";
import { journeySets } from "../src/lib/home/journeys";
import { filterChoices, rankedSets } from "../src/lib/home/useJourneys";
import { groupedInteger, releaseRanges } from "../src/lib/numbers";
import { data, expectAccessible, shot, systemColoursOf } from "./helpers";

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
  for (const family of BENCHMARKS.families) {
    const body = table.locator("tbody.bench__family", { hasText: family.title });
    for (const { rows } of familyRows(family))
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
  for (const family of BENCHMARKS.families) await expect(one).toContainText(family.title);
  const measured = BENCHMARKS.families.reduce((n, f) => n + (familyRows(f)[0]?.rows.size ?? 0), 0);
  await expect(one.locator(".rates__dot")).toHaveCount(measured);
  await expect(one.locator(".rates__dot--own")).toHaveCount(
    BENCHMARKS.families.filter((f) => familyRows(f)[0]?.rows.has(data.organism)).length,
  );
  // What each family is judged against, one press from its rate; a truth that walks Ensembl's history says so there,
  // in the benchmarks' words, and is tagged beside the name.
  for (const family of BENCHMARKS.families) {
    if (!familyRows(family).length) continue;
    await one.getByRole("button", { name: `What ${family.title} is judged against` }).click();
    // The card is drawn over the page, outside the table that holds its trigger.
    const card = page.locator(".accuracy__measures");
    await expect(card).toContainText("Truth:");
    if (family.truth.history) await expect(card).toContainText("stable_id_event");
    await page.keyboard.press("Escape");
    await expect(card).toHaveCount(0);
  }
  // The history's keyed glyph after the name of each family whose truth walks it, wholly or in some of its parts.
  await expect(one.locator(".accuracy__family .history-mark")).toHaveCount(
    BENCHMARKS.families.filter((f) => historyOf(f).reads).length,
  );
  // Every family in every organism, one press away under the plate.
  await page.getByRole("button", { name: "Every family in every organism" }).click();
  const summary = page.getByRole("region", { name: "Right / judged per family and organism" });
  for (const family of BENCHMARKS.families) {
    await expect(summary).toContainText(family.title);
    const [first] = familyRows(family);
    for (const row of first?.rows.values() ?? []) await expect(summary).toContainText(rateText(row.rate, row).text);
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
  // The tools: each task's rows as the generated file holds them.
  await page.getByRole("tab", { name: "Other tools" }).click();
  const tools = page.getByRole("region", { name: "Tools against IDTrack on the same lines" });
  for (const task of Object.keys(BENCHMARKS.tools.tasks)) {
    await page.getByRole("radio", { name: new RegExp(`^${task} `) }).click();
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
  // facts its name opens under the rule.
  const assemblies = page.getByRole("region", { name: "Assemblies", exact: true });
  // The row's name is its visible label, whole (WCAG 2.5.3); what each assembly serves is its description.
  const row = assemblies.locator(".anames__row");
  await expect(row).toHaveAccessibleName((await row.innerText()).replace(/\s+/g, " ").trim());
  await expect(row).toHaveAccessibleDescription(/^The assemblies: .+ serves /);
  await row.click();
  for (const h of handoffsOf(graph))
    await expect(assemblies.locator(".anames__facts")).toContainText(MAPPING_WORDS[h.mapping]);
  {
    await page.getByRole("tab", { name: "History" }).click();
    await page.getByRole("radio", { name: "Counts per release" }).click();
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
  await page.getByRole("button", { name: /^What each database name holds/ }).click();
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
  await page.getByRole("radio", { name: "Counts per release" }).click();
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
  await page.getByRole("button", { name: "All counts" }).click();
  const counts = page.locator(".graphs-sum__list");
  await expect(counts.locator(".graphs-sum__fact")).toHaveCount(facts(all).length);
  await expect(counts).toContainText("counts.nodes");
  await expect(counts).toContainText("with the markers of an id's creation and retirement");
  await expect(counts).toContainText("from each id's creation to its retirement or the last release");
  await page.keyboard.press("Escape");
  // Figure b in counts: every row on one scale, so equal counts are equal heights; a column leads to its release's
  // counts on the graph's page.
  const rows = page.locator(".idh-rows > li");
  await expect(rows.first().locator("svg")).toBeVisible();
  await expect(page.locator(".idh-rows__scale")).toContainText("Every row on one scale");
  await expect(page.locator(".idh-rows .idh-rows__label .idh-rows__scale")).toHaveCount(0);
  const column = rows
    .first()
    .getByRole("link", { name: /^Release \d+:/ })
    .nth(5);
  const release = /^Release (\d+):/.exec((await column.getAttribute("aria-label")) ?? "")?.[1];
  await column.focus();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(new RegExp(`/organisms/[a-z_]+\\?tab=history&release=${release ?? ""}`));
  await page.goBack();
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
  const phoneRow = page.getByRole("button", { name: /^The file and how it was checked/ });
  const wideRow = page.getByRole("button", { name: /^Check a graph file of yours/ });
  await expect(phoneRow.or(wideRow).first()).toBeVisible();
  if (await phoneRow.isVisible()) await phoneRow.click();
  else await wideRow.click();
  await expect(page.getByText("idtrack verify <graph file>")).toBeVisible();
  await expect(page.locator("main")).not.toContainText("[graphs.main]");
  // The file's SHA-256 is said once: the file is named by it.
  const version = (await (await page.request.get("/api/v1/version")).json()) as {
    graphs: { organism: string; file: { sha256: string } }[];
  };
  const sha = version.graphs.find((g) => g.organism === data.organism)?.file.sha256 ?? "-";
  await expect(page.locator(".build-panel")).toContainText(sha);
  expect((await page.locator(".build-panel").innerText()).split(sha).length - 1).toBe(1);
});

test("Organism: no heading breaks inside a word on a phone; the endpoint breaks only after a slash", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 640 });
  for (const tab of ["", "?tab=databases"]) {
    await page.goto(`/organisms/${data.organism}${tab}`);
    await expect(page.locator("main h3").first()).toBeVisible();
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

test("Organism: the database matrix holds its room until its rows come; its folded row is its own press", async ({
  page,
}) => {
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
    await page.getByRole("button", { name: `${String(every)} databases at every release` }).click();
    await expect(page.getByRole("button", { name: /^Fold the / })).toBeVisible();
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
  // Each limitation a row by its lead sentence; opened, its whole section (every paragraph, the lead not repeated),
  // never cut short, and the link to it.
  for (const row of await items.all()) {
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
  await page.goto("/method?stage=rank");
  await page.getByRole("button", { name: "This act up close" }).click();
  await scrollThrough(page);
  const terms = page.locator(".rank-fig .defined__trigger");
  if (await terms.count()) {
    for (const term of await terms.all()) {
      await term.click();
      await expect(page.locator(".defined__meaning")).not.toContainText("idtrack.engine.ranking");
      await page.keyboard.press("Escape");
    }
  }
});

test("Organism: the History tab's lineage field, by keyboard: a line's words read out, Enter opens it in Convert", async ({
  page,
}, info) => {
  const lineages = await page.request.get(`/api/v1/organisms/${data.organism}/lineages?limit=50`);
  expect(lineages.status()).toBe(200);
  await page.goto(`/organisms/${data.organism}?tab=history`);
  await expect(page.getByRole("radio", { name: /^Ids, a line each/ })).toBeChecked();
  const field = page.getByRole("application", { name: /^The lineages of [\d  ,]+ gene ids of the/ });
  await field.focus();
  const readout = page.locator(".lineage-field__readout");
  await expect(readout).toContainText(/active at \d+/);
  const first = (await readout.locator(".mono").first().innerText()).trim();
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("End");
  await expect(readout).toContainText(/Convert it from release \d+/);
  // The view zooms along the releases and back.
  await page.keyboard.press("+");
  await expect(page.locator(".lineage-field__view")).toContainText(" of ");
  await page.getByRole("button", { name: "All releases" }).click();
  await expect(page.locator(".lineage-field__view")).not.toContainText(" of ");
  await expectAccessible(page);
  await shot(page, info, "31-organism-lineages");
  await field.focus();
  const id = (await readout.locator(".mono").first().innerText()).trim();
  expect(id.length).toBeGreaterThan(0);
  expect(first.length).toBeGreaterThan(0);
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(new RegExp(`/convert\\?organism=${data.organism}&id=${id}&from=\\d+`));
});

test("Explore: a gallery card's (i) holds its kind's concept, short and whole, and an open caution lies above the card", async ({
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
  const masthead = (await page.locator("header.mast").boundingBox())?.height ?? 0;
  for (let k = 0; k < (await cards.count()); k++) {
    const card = cards.nth(k);
    await card.scrollIntoViewIfNeeded();
    await card.getByRole("button", { name: /^About this case/ }).click();
    // The hover card is drawn over the page, named by its trigger: the concept and the way on, nothing to scroll.
    const about = page.getByRole("region", { name: /^About this case/ });
    await expect(about.getByRole("link", { name: "Open the answer" })).toBeVisible();
    const box = await about.evaluate((el) => {
      const card = el.closest(".hovercard__card") ?? el;
      const r = card.getBoundingClientRect();
      return { top: r.top, height: r.height, scroll: card.scrollHeight - card.clientHeight };
    });
    expect(box.height, `card ${k}`).toBeLessThan(320);
    expect(box.scroll, `card ${k}`).toBeLessThanOrEqual(1);
    expect(box.top, `card ${k}`).toBeGreaterThanOrEqual(masthead);
    // The words a reader sees (the link's words for screen readers aside).
    const words = (
      await about.locator(".case__concept").evaluate((el) => {
        const shown = el.cloneNode(true) as HTMLElement;
        for (const hidden of shown.querySelectorAll(".visually-hidden")) hidden.remove();
        return shown.textContent;
      })
    )
      .split(/\s+/)
      .filter(Boolean).length;
    expect(words, `card ${k}`).toBeLessThanOrEqual(60);
    await page.keyboard.press("Escape");
  }
  // An open caution's card lies above everything of its own card: brought to the window's foot, it opens upward over
  // the card's (i), which then lies under it.
  const owner = page
    .locator("li.case")
    .filter({ has: page.locator(".case__evidence--cautions .toggletip__term") })
    .first();
  const caution = owner.locator(".case__evidence--cautions .toggletip__term").first();
  if (await caution.count()) {
    const height = page.viewportSize()?.height ?? 900;
    await caution.evaluate((el, h) => {
      window.scrollBy(0, el.getBoundingClientRect().top - (h - 60));
    }, height);
    await caution.click();
    const tip = page.locator(".toggletip.is-open .toggletip__card").first();
    await expect(tip).toBeVisible();
    const button = owner.getByRole("button", { name: /^About this case/ });
    const [t, i] = [await tip.boundingBox(), await button.boundingBox()];
    if (t && i && t.y < i.y + i.height && t.y + t.height > i.y && t.x < i.x + i.width && t.x + t.width > i.x) {
      const inside = await page.evaluate(
        ([x, y]) => Boolean(document.elementFromPoint(x ?? 0, y ?? 0)?.closest(".toggletip__card")),
        [i.x + i.width / 2, i.y + i.height / 2],
      );
      expect(inside).toBe(true);
    }
    await page.keyboard.press("Escape");
  }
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

test("Explore: the journeys drawn are the most convoluted, without their ids at rest; all of them one press away", async ({
  page,
}, info) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`/organisms?organism=${data.organism}`);
  const figure = page.locator(".journeys__svg");
  await expect(figure.locator(".jr-row").first()).toBeVisible();
  // At rest, no id is written on the rows; pointing at one names it.
  await expect(page.locator(".jr-names text")).toHaveCount(0);
  const drawn = await figure.locator(".jr-row").count();
  // The first row with an answer to draw (its name says the release read) is named on focus.
  const answered = figure.locator(".jr-row[aria-label*=', read at release ']");
  test.skip((await answered.count()) === 0, "no journey of this graph's showcase has an answer to draw");
  await answered.first().focus();
  await expect(page.locator(".jr-names text").first()).toBeVisible();
  // Its key is a hover card.
  await page.locator(".journeys-story").getByRole("button", { name: "Key of the figure" }).click();
  await expect(page.getByRole("region", { name: "Key of the figure" })).toContainText("split or merge");
  await page.keyboard.press("Escape");
  // "Draw all" draws every journey; the filter keeps those of one kind.
  const all = page.getByRole("button", { name: /^Draw all \d+/ });
  const total = Number((await all.innerText()).replace(/\D+/g, ""));
  await all.click();
  // Every journey is drawn: a row each, or counted in the row of its shape.
  await expect
    .poll(async () => {
      const names = await figure.locator(".jr-row").evaluateAll((gs) => gs.map((g) => g.getAttribute("aria-label")));
      return names.reduce(
        (t, n) => t + 1 + Number(/and (\d+) other journeys? of this shape/.exec(n ?? "")?.[1] ?? 0),
        0,
      );
    })
    .toBe(total);
  expect(total).toBeGreaterThanOrEqual(drawn);
  // The filter offers a kind only where a journey of this graph is of it: each choice keeps one or more.
  const showcase = (await (
    await page.request.get(`/api/v1/organisms/${data.organism}/showcase`)
  ).json()) as ShowcaseResponse;
  const offered = filterChoices(rankedSets(journeySets(showcase)));
  const radios = page.getByRole("radiogroup", { name: "Journeys drawn" }).getByRole("radio");
  await expect(radios).toHaveCount(offered.length > 1 ? offered.length : 0);
  for (const radio of await radios.all()) {
    await radio.click();
    await expect(figure.locator(".jr-row").first()).toBeVisible();
    await expect(page.getByRole("button", { name: /^(Draw all [1-9]\d*|Fit to the screen)$/ })).toBeVisible();
  }
  await page.getByRole("radio", { name: "Back in time" }).click();
  for (const row of await figure.locator(".jr-row").all()) await expect(row).toHaveClass(/jr-row--back/);
  await shot(page, info, "32-explore-journeys");
});

test("Explore: the journey up close states its answer's cautions and names a bridge in its key", async ({ page }) => {
  const showcase = (await (await page.request.get(`/api/v1/organisms/${data.organism}/showcase`)).json()) as {
    cases: { kind: string; result: ConversionResult | null }[];
  };
  const lineage = showcase.cases.find((c) => c.kind === "lineage" && c.result)?.result;
  await page.goto(`/organisms?organism=${data.organism}`);
  if (!lineage) return;
  const up = page.locator("section.hero-figure");
  await expect(up).toBeVisible();
  for (const caution of lineage.cautions.filter((c) => c.tone === "caution"))
    await expect(up.locator(".hero-figure__cautions")).toContainText(caution.label);
  // The figure is a plate: its key names a bridge, IDTrack's inference, where the path holds one.
  const bridged = ensemblSteps(lineage).some((s) => s.step.kind === "bridge_near");
  await expect(up.locator("figure.plate")).toHaveCount(1);
  await up.locator("figure.plate").getByRole("button", { name: "Key" }).click();
  const key = page.getByRole("region", { name: "Key of the figure" });
  if (bridged) await expect(key).toContainText("A bridge, IDTrack's inference");
  await page.keyboard.press("Escape");
  // The replay writes each step as a sentence, its ids on a line of their own; at rest it is one button.
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(up.getByRole("button", { name: "Next step" })).toHaveCount(0);
  await up.getByRole("button", { name: "Replay the path" }).click();
  await expect(page.locator(".replay__words")).toContainText(/^Step 1 of \d+\./);
  await expect(page.locator(".replay__values")).not.toBeEmpty();
  // One mark: the walk in ink to the step in hand, the steps ahead left to the context's ink; no veil.
  for (let k = 0; k < 3; k++) await up.getByRole("button", { name: "Next step" }).click();
  await expect(up.locator(".hist-walk__thread:not(.is-ahead)")).toHaveCount(4);
  await expect(up.locator(".replay__veil")).toHaveCount(0);
});

test("Organism: the tabs start on the first screen; the lineage field moves by buttons, finds an id, and the address's bad release is said", async ({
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
  // Each assembly is named once, under the rule; its name opens it.
  const graph = (await organisms(page)).find((g) => g.organism === data.organism);
  for (const a of graph?.assemblies ?? [])
    if (a.name) await expect(page.locator(".anames__assembly", { hasText: a.name })).toHaveCount(1);
  // A release the graph does not hold, in the address: said, as Convert says it.
  await page.goto(`/organisms/${data.organism}?tab=history&release=abc`);
  await expect(page.getByRole("alert")).toContainText("Not a release: abc");
  await page.goto(`/organisms/${data.organism}?tab=history&release=0`);
  await expect(page.getByRole("alert")).toContainText("Not a release of this graph: 0");
  await page.getByRole("button", { name: "Show every release" }).click();
  await expect(page.getByRole("alert")).toHaveCount(0);
  // The field: zoomed in, the earlier and later buttons move the view by half of it, without a drag.
  await page.getByRole("radio", { name: /^Ids, a line each/ }).click();
  await page.getByRole("button", { name: "Zoom in" }).click();
  const view = page.locator(".lineage-field__view");
  const before = await view.innerText();
  await page.getByRole("button", { name: "Earlier releases" }).click();
  await expect(view).not.toHaveText(before);
  await page.getByRole("button", { name: "Later releases" }).click();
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
    await expect(page.locator(".lineage-field__readout")).toContainText(`${missing} is not among`);
    await expect(page.locator(".lineage-field__readout")).not.toContainText("active at");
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
  await expect(page.locator(".explore-panel figure.plate .plate__request").first()).toHaveText(
    "GET /api/v1/organisms/{organism}/lineages?limit=1500",
  );
  await expect(page.locator(".facts, .fact")).toHaveCount(0);
  expect(await contextsInPage(page)).toBe(0);
  // The keyboard: the figure is one stop; an arrow names a line, Enter opens its band's graph.
  await page.locator(".gfield__layer").focus();
  await page.keyboard.press("ArrowRight");
  await expect(page.locator(".gfield__box .visually-hidden")).toContainText(/release \d+/);
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(new RegExp(`/organisms/${graphs[0]?.organism ?? ""}$`));
  await page.goBack();
  await expectAccessible(page);
  await shot(page, info, "50-explore-graphs-fields");
});

test("Organism: the head is the graph's field as a strip on its assemblies, every assembly's facts one press away", async ({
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
  // The lede states the graph: its releases, its assemblies and its gene ids, from the api.
  await expect(page.locator(".page-head .lede")).toHaveText(
    `${graph.releases.length} releases, ${graph.assemblies.length} ${graph.assemblies.length === 1 ? "assembly" : "assemblies"}, ${groupedInteger(answer.genes)} gene ids.`,
  );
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
  // Every fact of each assembly one press away: its key, the releases it serves and holds, the change from the one
  // before with Ensembl's mapping, its external databases.
  const region = page.getByRole("region", { name: "Assemblies", exact: true });
  // One press opens them all, one control however many assemblies.
  await expect(region.getByRole("button")).toHaveCount(1);
  await region.locator(".anames__row").click();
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
  // The History tab shows the field once: the strip's place holds the rule and the names alone.
  await page.getByRole("tab", { name: "History" }).click();
  await expect(page.locator(".lineage-field")).toBeVisible();
  await expect(page.locator(".ostrip")).toHaveCount(0);
  await expect(page.locator(".organism-figure .anames")).toBeVisible();
  await page.getByRole("radio", { name: "Counts per release" }).click();
  await expect(page.locator(".ostrip")).toHaveCount(1);
  await expectAccessible(page);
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
