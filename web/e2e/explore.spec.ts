// Explore's ways against the real server: the sentence that leads from one to the next, the lives of how IDs change; an
// organism's gene IDs in layers and what each release changed, from the server's own counts, said by the pointer and by
// the keyboard and held in a table; the databases by release, and its files where the server offers them; and the one
// release rule of all these pages.
import { expect, test, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";
import type {
  CrosswalksResponse,
  DatabasesResponse,
  GraphDescription,
  HistoryResponse,
  LayersResponse,
  VersionResponse,
} from "../src/api/types";
import { databaseLabel } from "../src/lib/databases";
import { linkedDatabases } from "../src/lib/databaseRows";
import { byteSize, groupedInteger } from "../src/lib/numbers";
import { organismName } from "../src/lib/organismNames";
import { answerTo, data, examplesHere, expectAccessible, openWay, shot, withoutPreload } from "./helpers";

async function organisms(page: Page): Promise<GraphDescription[]> {
  return ((await (await page.request.get("/api/v1/organisms")).json()) as { organisms: GraphDescription[] }).organisms;
}

async function read<T>(page: Page, what: string, organism = data.organism): Promise<T> {
  const response = await page.request.get(`/api/v1/organisms/${organism}/${what}`);
  expect(response.status()).toBe(200);
  return (await response.json()) as T;
}

/** A number as an accessible name holds it: a browser gives the thin space between its groups as a space. */
const spoken = (n: number) => groupedInteger(n).replace(/\s/g, "\\s");

const sum = (numbers: readonly number[]) => numbers.reduce((a, b) => a + b, 0);

/** What the last release lists of a graph's gene IDs, and how many are gone. */
function today({ genes, layers }: LayersResponse) {
  const listed = sum(layers.map((layer) => layer.listed.at(-1) ?? 0));
  return { listed, gone: genes - listed };
}

test("How IDs change: beside a row's words its drawing writes nothing, in every window that has a gutter", async ({
  page,
}, info) => {
  test.skip(!info.project.name.startsWith("desktop-light"), "the widths are set here");
  const { explore } = await examplesHere(page);
  test.skip(!explore.length, "this graph has no examples");
  await page.goto(`/organisms?organism=${data.organism}`);
  await expect(page.locator(".fate")).toHaveCount(explore.length);
  for (const width of [761, 768, 900, 1024, 1160, 1281, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    // Laid out for this window: no drawing is wider than its row.
    await expect
      .poll(() =>
        page
          .locator(".fate")
          .evaluateAll((all) => all.every((row) => row.querySelector("svg")?.clientWidth === row.clientWidth)),
      )
      .toBe(true);
    const met = await page.locator(".fate").evaluateAll((all) =>
      all.flatMap((row) => {
        const range = document.createRange();
        range.selectNodeContents(row.querySelector(".fate__words") ?? row);
        const words = [...range.getClientRects()];
        return [...row.querySelectorAll("svg text")]
          .filter((text) => {
            const b = text.getBoundingClientRect();
            return words.some((w) => b.left < w.right && w.left < b.right && b.top < w.bottom && w.top < b.bottom);
          })
          .map((text) => `${String(row.getAttribute("data-row"))}: ${text.textContent}`);
      }),
    );
    expect(met, `${String(width)} px`).toEqual([]);
  }
});

test("How IDs change: a life for each kind of change, each the way to its answer", async ({ page }, info) => {
  await page.goto(`/organisms?organism=${data.organism}`);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("How IDs change");
  // One figure, a row for each example, its name the link to its answer and its life drawn.
  const { explore } = await examplesHere(page);
  const rows = page.locator(".fate");
  await expect(rows).toHaveCount(explore.length);
  for (const [i, example] of explore.entries()) {
    await expect(rows.nth(i)).toContainText(example.label);
    await expect(rows.nth(i).getByRole("link").first()).toHaveAttribute(
      "href",
      new RegExp(`^/convert\\?.*id=${encodeURIComponent(example.identifier)}`),
    );
    await expect(rows.nth(i).locator(".life__svg")).toHaveAccessibleName(/\S/);
  }
  await expectAccessible(page);
  await shot(page, info, "26-explore");
});

test("the keys at the head lead from way to way, and over an answer to the empty page", async ({ page }) => {
  await page.goto(`/names?organism=${data.organism}&name=${encodeURIComponent(data.name)}`);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(data.name);
  const titles = [
    ["An organism", organismName(data.organism), "Explore"],
    ["How IDs change", "How IDs change", "Explore"],
    ["A gene or name", "A gene or name", "Explore"],
  ] as const;
  for (const [name, title, section] of titles) {
    await openWay(page, name);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(title);
    // The way in use is the title, and the two others are the keys beside it.
    await expect(page.getByRole("navigation", { name: section }).getByRole("link")).toHaveCount(2);
  }
});

test("An organism's page compares the organisms where the server holds several, and a press on a row opens its page", async ({
  page,
}) => {
  const held = await organisms(page);
  await page.goto(`/organisms/${data.organism}`);
  await expect(page.locator("#databases")).toBeVisible({ timeout: 60_000 });
  const list = page.locator(".organism-row");
  if (held.length < 2) {
    await expect(list).toHaveCount(0);
    return;
  }
  await expect(list).toHaveCount(held.length);
  for (const o of held) {
    const { listed, gone } = today(await read<LayersResponse>(page, "layers", o.organism));
    const row = list.filter({ hasText: organismName(o.organism) });
    await expect(row).toContainText(`${groupedInteger(listed)} listed`);
    await expect(row).toContainText(`${groupedInteger(gone)} retired`);
  }
  const other = held.find((o) => o.organism !== data.organism)?.organism ?? "";
  const row = page.locator(".organism-row", { hasText: organismName(other) });
  await expect(row.locator("svg")).toBeVisible();
  const box = await row.boundingBox();
  if (!box) throw new Error("no row");
  await row.click({ position: { x: box.width - 30, y: box.height / 2 } });
  await expect(page).toHaveURL(new RegExp(`/organisms/${other}$`));
});

test("a release stands at one place on Explore, Names, a gene's page and an organism's", async ({ page }) => {
  const graph = (await organisms(page)).find((o) => o.organism === data.organism);
  const [first, last] = [graph?.releases[0], graph?.releases.at(-1)].map(String);
  const places: Record<string, { first: number[]; last: number[] }> = {};
  const read = async (address: string, drawn: string) => {
    await page.goto(address);
    await expect(page.locator(drawn).first()).toBeVisible({ timeout: 60_000 });
    // Where the ticks of the first and the last release stand on every rule of the page (from its labels' anchors).
    places[address] = await page.evaluate(
      ([first, last]) => {
        const at = (text: string | undefined) =>
          [...document.querySelectorAll<SVGTextElement>("main svg text")]
            .filter((t) => t.textContent === text && t.getClientRects().length > 0)
            .map((t) => {
              const box = t.getBoundingClientRect();
              return Math.round((box.left + box.width / 2) * 2) / 2;
            });
        return { first: at(first), last: at(last) };
      },
      [first, last],
    );
  };
  await read(`/names?organism=${data.organism}&name=${encodeURIComponent(data.name)}`, ".rrows");
  if (data.gene) await read(`/organisms/${data.organism}/genes/${data.gene.identifier}`, ".gene-rows");
  await read(`/organisms/${data.organism}`, ".layers__svg");
  if ((await examplesHere(page)).explore.length) await read(`/organisms?organism=${data.organism}`, ".fate svg");
  for (const which of ["first", "last"] as const) {
    const all = Object.values(places).flatMap((p) => p[which]);
    for (const [address, at] of Object.entries(places)) expect(at[which].length, address).toBeGreaterThan(0);
    expect(Math.max(...all) - Math.min(...all), JSON.stringify(places)).toBeLessThanOrEqual(1);
  }
});

test("Organism: an address that names none of the site's is a page with its own heading, titled Not found", async ({
  page,
}) => {
  await page.goto("/organisms/no_such_organism");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("No organism is called no_such_organism here.");
  await expect(page).toHaveTitle(/^Not found/);
  await expectAccessible(page);
});

test("Organism: another of its names shows its page at its own address, as the api reads the name", async ({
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
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(organismName(organism));
  }
});

test("Organism: its gene IDs in layers and what each release changed, from the server's counts; its databases", async ({
  page,
}, info) => {
  const [layers, history] = [await read<LayersResponse>(page, "layers"), await read<HistoryResponse>(page, "history")];
  const { listed, gone } = today(layers);
  await page.goto(`/organisms/${data.organism}`);
  const lede = page.locator(".ways-title .lede");
  await expect(lede).toContainText(`${groupedInteger(layers.genes)} gene IDs`);
  await expect(lede).toContainText(groupedInteger(gone));
  // A layer for each release that listed a gene ID first, its numbers in its name; the group says the sums.
  const section = page.getByRole("group", { name: /in layers, by the release that listed them first/ });
  await expect(section).toHaveAccessibleName(new RegExp(`${spoken(listed)} are listed today`));
  const drawn = layers.layers.filter((layer) => layer.listed.some(Boolean));
  const hits = section.getByRole("img");
  await expect(hits).toHaveCount(drawn.length);
  for (const [i, layer] of drawn.entries()) {
    await expect(hits.nth(i)).toHaveAccessibleName(new RegExp(`^Release ${String(layer.release)}\\b`));
    if (i) await expect(hits.nth(i)).toHaveAccessibleName(new RegExp(`${spoken(layer.created)} new gene ID`));
  }
  // A release for each of the data's, what it lists and what changed on the way into it.
  const releases = page.getByRole("group", { name: /What each release changed/ }).getByRole("img");
  await expect(releases).toHaveCount(history.releases.length);
  for (const [i, release] of history.releases.entries()) {
    const said = new RegExp(`^Release ${String(release.release)}\\b.*${spoken(release.genes_active)} gene ID`);
    await expect(releases.nth(i)).toHaveAccessibleName(said);
    if (i) await expect(releases.nth(i)).toHaveAccessibleName(new RegExp(`${spoken(release.created)} new`));
  }
  // The databases of every release in one sentence, a line for each of the others; its note says its releases.
  const answer = await read<DatabasesResponse>(page, "databases");
  const databases = page.getByRole("region", { name: "Databases" });
  const linked = linkedDatabases(answer);
  const some = linked.filter((d) => d.releases.length < answer.releases.length);
  const rows = databases.locator(".rrow");
  await expect(rows).toHaveCount(some.length);
  expect((await databases.locator(".organism-databases a, .rrow__label").allInnerTexts()).sort()).toEqual(
    linked.map((d) => databaseLabel(d.name)).sort(),
  );
  if (some.length) {
    await rows.first().locator(".fig-hit").focus();
    await expect(databases.locator(".fig-note")).toContainText(/Releases? \d/);
  }
  await expectAccessible(page);
  await shot(page, info, "25-organism");
});

test("Organism: a database's name is pressed where it stands over its line, in a narrow window", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  await page.goto(`/organisms/${data.organism}`);
  const databases = page.getByRole("region", { name: "Databases" });
  await expect(databases.getByRole("link").first()).toBeVisible();
  const links = await databases.locator(".rrow__label a").all();
  test.skip(links.length === 0, "every database of this graph ends a conversion to any release");
  for (const link of links) {
    await link.scrollIntoViewIfNeeded();
    // A trial press asks that the link itself, and nothing over it, takes it.
    await link.click({ trial: true, timeout: 2000 });
  }
});

test("Organism: counts the server refuses are said where they are drawn, with a way to ask again", async ({ page }) => {
  await withoutPreload(page);
  let refuse = true;
  await page.route("**/api/v1/organisms/*/layers", (route) =>
    refuse
      ? route.fulfill({
          status: 500,
          contentType: "application/json",
          body: JSON.stringify({
            error: {
              code: "internal_error",
              message: "The server failed.",
              argument: null,
              allowed: null,
              details: null,
              request_id: "test",
            },
          }),
        })
      : route.continue(),
  );
  await page.goto(`/organisms/${data.organism}`);
  // Where the server holds several organisms, the plate that sets them side by side says it of its own counts too.
  const plate = page.getByRole("region", { name: "The gene IDs, release by release" });
  await expect(plate.getByRole("alert")).toContainText("The server refused the counts of the gene IDs");
  // The head says what is known without them.
  await expect(page.locator(".ways-title .lede")).toHaveText(/^The gene IDs of Ensembl \d+ to \d+\.$/);
  refuse = false;
  await plate.getByRole("button", { name: "Try again" }).click();
  await expect(plate.locator(".layers__svg")).toBeVisible();
  await expect(plate.getByRole("alert")).toHaveCount(0);
});

test("Organism: a layer and a release say their numbers in a short note when they are pointed at", async ({ page }) => {
  const { layers, releases } = await read<LayersResponse>(page, "layers");
  await page.goto(`/organisms/${data.organism}`);
  const note = page.locator(".fig-note:visible");
  const drawing = page.locator(".layers__svg");
  await expect(drawing).toBeVisible();
  await drawing.scrollIntoViewIfNeeded();
  const box = await page.locator(".rule__plate").first().boundingBox();
  if (!box) throw new Error("no drawing");
  const middle = Math.floor(releases.length / 2);
  const [first] = layers;
  // Just over the ground, at the middle of the releases: the first release's layer, and what that release listed of it.
  // A pointer that rests where the drawing comes to stand points at nothing: it moves over the drawing, where that is now.
  const said = `Release ${String(releases[middle])} listed ${groupedInteger(first?.listed[middle] ?? 0)} of them`;
  await expect(async () => {
    const ground = await page.locator(".layers__ground").first().boundingBox();
    if (!ground) throw new Error("no ground");
    for (const dx of [-3, 0])
      await page.mouse.move(ground.x + ((middle + 0.5) * ground.width) / releases.length + dx, ground.y - 6);
    await expect(note).toContainText(said, { timeout: 200 });
  }).toPass();
  await expect(note).toContainText(`Release ${String(releases[0])}`);
  await expect(page.locator(".layers__lit")).toHaveCount(1);
  // A release: its note, and its layer lit in the section above.
  const columns = page.locator(".flat__svg .fig-hit");
  const count = await columns.count();
  for (const k of [1, Math.floor(count / 2), count - 1]) {
    await columns.nth(k).hover();
    await expect(note).toHaveCount(1);
    await expect(note).toContainText(`Release ${String(releases[k])}`);
    const words = ((await note.innerText()).match(/\S+/g) ?? []).length;
    expect(words, `release ${String(k)}`).toBeLessThanOrEqual(40);
    await expect(note.locator("a, button")).toHaveCount(0);
    await expect(page.locator(".flat__lit")).toHaveCount(1);
  }
  await page.mouse.move(2, 2);
  await expect(note).toHaveCount(0);
  await expect(page.locator(".layers__lit, .flat__lit")).toHaveCount(0);
});

test("Organism: the arrow keys go from layer to layer and from release to release, each drawing one tab stop", async ({
  page,
}, info) => {
  const { releases } = await read<LayersResponse>(page, "layers");
  await page.goto(`/organisms/${data.organism}`);
  await expect(page.locator(".layers__svg")).toBeVisible();
  const note = page.locator(".fig-note:visible");
  for (const drawing of [".layers__svg", ".flat__svg"]) {
    const stops = page.locator(`${drawing} [tabindex="0"]`);
    await expect(stops).toHaveCount(1);
    await stops.focus();
    await page.keyboard.press("Home");
    await expect(note).toContainText(`Release ${String(releases[0])}`);
    await page.keyboard.press("ArrowRight");
    await expect(note).not.toContainText(`Release ${String(releases[0])},`);
    await page.keyboard.press("End");
    await expect(note).toHaveCount(1);
  }
  await expect(note).toContainText(`Release ${String(releases.at(-1))}`);
  await expectAccessible(page);
  await shot(page, info, "31-organism-release");
});

test("Organism: the same numbers stand in a table in the drawings' place, copied and saved", async ({ page }) => {
  const layers = await read<LayersResponse>(page, "layers");
  const { listed, gone } = today(layers);
  await page.goto(`/organisms/${data.organism}`);
  await page.getByRole("button", { name: "As a table", exact: true }).click();
  const rows = page.getByRole("region", { name: "The gene IDs of each release" }).locator("tbody tr");
  await expect(rows).toHaveCount(layers.releases.length);
  await expect(rows.last()).toContainText(groupedInteger(listed));
  await expect(rows.last()).toContainText(groupedInteger(gone));
  const [file] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Save the table" }).click(),
  ]);
  const last = String(layers.releases.at(-1));
  expect(file.suggestedFilename()).toBe(`idtrack_${data.organism}_ensembl${last}_gene_ids.tsv`);
  const lines = (await readFile(await file.path(), "utf8")).trimEnd().split("\n");
  const [head = [], ...body] = lines.map((line) => line.split("\t"));
  expect(body).toHaveLength(layers.releases.length);
  const column = (name: string) => body.map((line) => Number(line[head.indexOf(name)]));
  expect(column("release")).toEqual(layers.releases);
  expect(sum(column("first_listed"))).toBe(layers.genes);
  expect(sum(column(`first_listed_in_${last}`))).toBe(listed);
  expect(column("gone").at(-1)).toBe(gone);
});

test("Organism: the plate is saved as a picture with its counts and its address, and its request copied", async ({
  page,
  browserName,
}, info) => {
  test.skip(!info.project.name.startsWith("desktop") || browserName !== "chromium", "one engine gives its clipboard");
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  const { listed, gone } = today(await read<LayersResponse>(page, "layers"));
  await page.goto(`/organisms/${data.organism}`);
  const picture = page.getByRole("button", { name: "Picture: copy or save this drawing" });
  const choose = async (name: string) => {
    // It closes by itself a moment after each choice.
    await expect(page.locator(".actions__list")).toBeHidden();
    await picture.click();
    await page.getByRole("button", { name: new RegExp(`^${name}`) }).click();
  };
  const save = async (name: string) => {
    const [file] = await Promise.all([page.waitForEvent("download"), choose(name)]);
    return { name: file.suggestedFilename(), bytes: await readFile(await file.path()) };
  };
  const svg = await save("Save as SVG");
  expect(svg.name).toMatch(new RegExp(`^idtrack_${data.organism}_ensembl\\d+_gene_ids\\.svg$`));
  const text = svg.bytes.toString("utf8");
  for (const count of [listed, gone]) expect(text).toContain(`>${groupedInteger(count)}</text>`);
  expect(text).toContain(`${new URL(page.url()).origin}/organisms/${data.organism}`);
  const png = await save("Save as PNG");
  // A PNG's header: its width in the bytes 16 to 19.
  expect(png.bytes.readUInt32BE(16)).toBe(3696);
  await choose("Copy the API request");
  // Said for that moment alone: asked for more often than it lasts.
  await expect
    .poll(() => page.locator(".actions__state").filter({ hasText: "Copied" }).count(), { intervals: [100] })
    .toBe(1);
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  const answer = (await (await page.request.get(copied)).json()) as LayersResponse;
  expect(today(answer)).toEqual({ listed, gone });
});

test("Organism: Data and files offers the converted releases, the whole ones open and every file in one closed row, where the server publishes its files", async ({
  page,
}, info) => {
  // The store of these tests is published with the api tests' crosswalks (SETUP.md, 14.6); the server offers no
  // download (no IDTRACK_WEB_GRAPHS_URL), so the row is not drawn.
  const address = `/api/v1/organisms/${data.organism}/crosswalks`;
  const { files } = (await (await page.request.get(address)).json()) as CrosswalksResponse;
  expect(files.length).toBeGreaterThan(0);
  expect(files.every((f) => f.download === null)).toBe(true);
  const row = page.getByRole("button", { name: /^Every file/ });
  await page.goto(`/organisms/${data.organism}#files`);
  await expect(page.getByRole("link", { name: /^How to build it yourself/ })).toBeVisible();
  await expect(row).toHaveCount(0);
  // Without files the head leads to none.
  const near = page.locator(".ways-head").getByRole("link", { name: "Tables between two releases" });
  await expect(near).toHaveCount(0);
  // A server of the release's files: its answers give each file's address in the folder of the graphs.
  const folder = "https://example.org/releases/download/v0/";
  await withoutPreload(page);
  await page.route("**/api/v1/version", async (route) => {
    const response = await answerTo(route);
    const body = (await response.json()) as VersionResponse;
    for (const graph of body.graphs) graph.download = `${folder}graph.npz`;
    await route.fulfill({ response, json: body });
  });
  await page.route(`**${address}`, async (route) => {
    const response = await answerTo(route);
    const body = (await response.json()) as CrosswalksResponse;
    await route.fulfill({
      response,
      json: { ...body, files: body.files.map((f) => ({ ...f, download: folder + f.file })) },
    });
  });
  await page.goto(`/organisms/${data.organism}`);
  await near.click();
  await expect(page).toHaveURL(/#files$/);
  await expect(page.locator("#files")).toBeInViewport();
  await expect(row).toBeVisible();
  await expect(row).toHaveAttribute("aria-expanded", "false");
  const whole = files.filter((f) => f.all_ids);
  const releases = page.getByRole("region", { name: "Whole releases, converted" });
  await expect(releases.locator("tbody tr")).toHaveCount(new Set(whole.map((f) => f.from_release)).size);
  await expect(releases.getByRole("link")).toHaveCount(whole.length);
  const total = files.reduce((sum, f) => sum + f.bytes, 0);
  await expect(row).toContainText(`${String(files.length)} files · ${byteSize(total)}`);
  await row.click();
  const table = page.getByRole("region", { name: "Every file of converted releases" });
  await expect(table.locator("tbody tr")).toHaveCount(files.length);
  // Every row read at once: a file's name leads to it, and its checksum stands beside it.
  const shown = await table.locator("tbody tr").evaluateAll((rows) =>
    rows.map((r) => {
      const link = r.querySelector("a");
      return { file: link?.textContent, href: link?.getAttribute("href"), said: (r as HTMLElement).innerText };
    }),
  );
  for (const f of files) {
    const at = shown.find((r) => r.href === folder + f.file);
    expect(at?.file, f.file).toContain(f.file);
    expect(at?.said, f.file).toContain(f.sha256);
  }
  await expect(page.getByLabel("The commands that check the files", { exact: true })).toContainText("sha256sum -c");
  await expectAccessible(page);
  await shot(page, info, "organism-crosswalks");
});

test("Organism: the table is offered before the drawings and comes with the focus on it, and the drawings come back", async ({
  page,
}) => {
  await page.goto(`/organisms/${data.organism}`);
  await expect(page.locator(".layers__svg")).toBeVisible();
  const first = page.locator("#history button").first();
  await expect(first).toHaveText("Read the drawings as a table");
  await first.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { name: "The gene IDs of each release as a table" })).toBeFocused();
  await expect(page.locator(".layers__svg")).toHaveCount(0);
  await page.getByRole("button", { name: "As a drawing", exact: true }).click();
  await expect(page.locator(".layers__svg")).toBeVisible();
  await expect(first).toBeFocused();
  await expect(page.getByRole("heading", { level: 2, name: "What each release changed" })).toBeVisible();
});

test("Organism: a database's name under its line on a phone is a link that opens under a press", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`/organisms/${data.organism}`);
  const links = page.locator("#databases .rrow__label a");
  await links.first().scrollIntoViewIfNeeded();
  // Nothing of the drawing lies over any of them.
  const covered = await links.evaluateAll((all) =>
    all.flatMap((a) => {
      a.scrollIntoView({ block: "center" });
      const { left, top, width, height } = a.getBoundingClientRect();
      return a.contains(document.elementFromPoint(left + width / 2, top + height / 2)) ? [] : [a.textContent];
    }),
  );
  expect(covered).toEqual([]);
  await links.first().click();
  await expect(page).toHaveURL(/\/convert\?.*\bdb=/);
});

test("Organism: no heading breaks inside a word on a phone", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  // How IDs change is its title alone on a graph without examples.
  const { explore } = await examplesHere(page);
  for (const address of ["/organisms", `/organisms/${data.organism}`]) {
    await page.goto(address);
    await expect(page.locator("main h1").first()).toBeVisible();
    if (explore.length || address !== "/organisms")
      await expect(page.locator(".layers__svg, .fate .life__svg").first()).toBeVisible();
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
    expect(broken, address).toEqual([]);
  }
});

test("in forced colours of a dark scheme the drawings of the gene IDs take the system's colours", async ({
  page,
}, info) => {
  test.skip(!info.project.name.startsWith("desktop-light"), "the scheme is set here");
  await page.emulateMedia({ forcedColors: "active", colorScheme: "dark", reducedMotion: "reduce" });
  await page.goto(`/organisms/${data.organism}`);
  await expect(page.locator(".layers__svg")).toBeVisible();
  const strokes = await page.evaluate(() => {
    const system = (name: string) => {
      const probe = document.body.appendChild(document.createElement("span"));
      probe.style.color = name;
      const colour = getComputedStyle(probe).color;
      probe.remove();
      return colour;
    };
    const known = ["CanvasText", "GrayText"].map(system);
    return [...document.querySelectorAll(".layers__svg [class^='layers__'], .flat__svg [class^='flat__']")]
      .map((mark) => ({ of: mark.getAttribute("class") ?? "", stroke: getComputedStyle(mark).stroke }))
      .filter(({ of, stroke }) => !/label|words|first/.test(of) && stroke !== "none" && !known.includes(stroke));
  });
  expect(strokes).toEqual([]);
});
