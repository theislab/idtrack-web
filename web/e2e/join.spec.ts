// Two lists joined on their page (components/join/), on the cut graph's two lists (e2e/data/cut.json, `join`): the
// sentence and the plate held to the api's answer, a line for each gene that opens to its lives, the ways of joining by
// their titles, the methods sentence as IDTrack writes it, the downloads byte for byte the api's; and on every graph
// with an example pair, the example in pencil and in ink.
import { readFileSync } from "node:fs";
import { expect, test, type Locator, type Page, type Response } from "@playwright/test";
import type { JoinRequest, JoinResponse } from "../src/api/types";
import { groupedInteger } from "../src/lib/numbers";
import {
  clipboardText,
  convertButton,
  answerTo,
  appDrawn,
  choiceOf,
  data,
  exampleClaims,
  examplesHere,
  expectAccessible,
  isPhone,
  openWay,
  shot,
} from "./helpers";

interface JoinLists {
  a: string[];
  countsA: number[];
  b: string[];
  classes: string[];
}
const lists = (data as typeof data & { join?: JoinLists }).join;

/** The two lists (a test of them runs only where the graph's data names them). */
function joined(): JoinLists {
  if (!lists) throw new Error("the graph's data names no two lists to join");
  return lists;
}

const listOf = (page: Page, side: "a" | "b"): Locator => page.locator(`[data-side="${side}"]`);
const fieldOf = (page: Page, side: "a" | "b") => page.getByLabel(`List ${side.toUpperCase()}`, { exact: true });
const press = (page: Page) => page.getByRole("button", { name: "Join the lists" });
/** The lines of the plate, each a press that says in words what it draws. */
const linesOf = (page: Page) => page.locator(".bridge__knots").getByRole("button");

/** Join the two lists on their page: A with its counts beside it, B alone; the api's answer. */
async function joinLists(page: Page, join: JoinLists): Promise<Response> {
  await page.goto(`/join?organism=${data.organism}`);
  await appDrawn(page);
  await fieldOf(page, "a").fill(join.a.map((id, i) => `${id}\t${String(join.countsA[i])}`).join("\n"));
  await fieldOf(page, "b").fill(join.b.join("\n"));
  await expect(listOf(page, "a").getByLabel("Counts", { exact: true })).toHaveValue("1");
  const answer = page.waitForResponse((r) => r.url().endsWith(`/organisms/${data.organism}/join`));
  await press(page).click();
  const response = await answer;
  await expect(page.locator("#join-summary")).toBeFocused();
  // The answer is read from its title on: no part of it is under the masthead.
  const bottom = await page.locator(".mast").evaluate((mast) => mast.getBoundingClientRect().bottom);
  await expect
    .poll(() => page.locator("#join-summary").evaluate((title) => title.getBoundingClientRect().top))
    .toBeGreaterThanOrEqual(bottom);
  return response;
}

/** A page asks for its bounds while a test ends: an answer it still waits for is nobody's. */
/** The lines of a file of pairs from its titles on: its first line says how many of its record stand over them. */
function titled(text: string): string[] {
  const lines = text.trimEnd().split("\n");
  return lines.slice(Number(/skip = (\d+)/.exec(lines[0] ?? "")?.[1]));
}

test.afterEach(({ page }) => page.unrouteAll({ behavior: "ignoreErrors" }));

test.describe("two lists joined", () => {
  test.skip(lists === undefined, "the graph's data names no two lists to join");

  test("a part that a fault kept back is said, and is asked for again; the pairs stand without it", async ({
    page,
  }) => {
    const join = joined();
    let nth = 0;
    await page.route(`**/organisms/${data.organism}/join`, async (route) => {
      const response = await route.fetch();
      if (nth++ > 0) return route.fulfill({ response });
      const body = (await response.json()) as JoinResponse;
      const not_added = ["each_identifier", "display_names"];
      return route.fulfill({ response, json: { ...body, each_identifier: null, display_names: {}, not_added } });
    });
    await joinLists(page, join);
    const said = page.locator(".join-reading").filter({ hasText: "of the two lists was its gene’s could not be told" });
    await expect(said).toHaveCount(1);
    const title = await page.locator("#join-summary").textContent();
    const lines = await linesOf(page).count();
    await expectAccessible(page);
    await said.getByRole("button", { name: "Ask again" }).click();
    await expect(said).toHaveCount(0);
    await expect(page.locator("#join-summary")).toHaveText(title ?? "");
    await expect(linesOf(page)).toHaveCount(lines);
  });

  test("the answer is a sentence and one plate, whose lines open to the lives of their identifiers", async ({
    page,
  }, info) => {
    const join = joined();
    await page.goto(`/batch?organism=${data.organism}`);
    await appDrawn(page);
    await page.getByRole("navigation", { name: "Convert" }).getByRole("link", { name: "Several lists" }).click();
    await expect(page).toHaveURL(/\/join(\?|$)/);
    const response = await joinLists(page, join);
    const answer = ((await response.json()) as JoinResponse).join;
    // The sentence: the genes both lists reach. The form has given its place to the answer.
    await expect(page.locator("#join-summary")).toContainText(String(answer.summary.genes.both));
    await expect(fieldOf(page, "a")).toHaveCount(0);
    // Every identifier of both lists stands on the plate or, without a partner, under it.
    const plate = page.locator("figure.bridge");
    const alone = page.locator(".bridge__alone");
    for (const fold of await alone.getByRole("button", { expanded: false }).all()) await fold.click();
    for (const row of answer.table) {
      const drawn = plate.getByText(row.query, { exact: true });
      await expect(drawn.or(alone.getByRole("link", { name: row.query, exact: true })).first()).toBeVisible();
    }
    // A line says what it draws, and opens by the keyboard to the lives behind it, each a link to its answer.
    const line = linesOf(page).first();
    await expect(line).toHaveAccessibleName(new RegExp(answer.table.map((row) => row.query).join("|")));
    await line.focus();
    await page.keyboard.press("Enter");
    await expect(line).toHaveAttribute("aria-expanded", "true");
    const lives = plate.locator(".bridge-knot__body");
    await expect(lives.locator(".life-row").first()).toBeVisible();
    await expect(lives.getByRole("link").first()).toHaveAttribute("href", /\/convert\?/);
    await page.keyboard.press("Enter");
    await expect(lives).toHaveCount(0);
    // The ways that apply to the lists, under the plate, each with the report's numbers; list A alone has counts.
    await page.getByRole("button", { name: "What each way of joining finds" }).click();
    for (const [way, sides] of Object.entries(answer.summary.methods)) {
      const rows = page.locator(`[data-way="${way}"] tr`);
      if (way === "by_id_then_symbol" || !sides["a"]) {
        await expect(rows, way).toHaveCount(0);
        continue;
      }
      await expect(rows, way).toHaveCount(3);
      const said = (i: number) => rows.nth(i).locator('[data-part="kept"]');
      await expect(said(0)).toHaveText(String(sides["a"]["kept"]?.features ?? 0));
      await expect(said(1)).toContainText("%");
      await expect(said(2)).toHaveText(String(sides["b"]?.["kept"]?.features ?? 0));
    }
    // The line that signs the join opens the sentence for a methods section, with its copy.
    await page.locator(".signature").getByRole("button", { name: "Cite" }).click();
    const cite = page.getByRole("region", { name: "How to cite this" });
    await expect(cite).toContainText(`: ${String(answer.summary.genes.both)} genes are in both lists, and `);
    await expect(cite.getByRole("button", { name: "Copy the sentence" })).toBeVisible();
    await expectAccessible(page);
    await shot(page, info, "join");
    // The page keeps its answer while another page of the section is shown.
    await openWay(page, "A list");
    await openWay(page, "Several lists");
    await expect(page.locator("#join-summary")).toBeVisible();
  });

  test("Edit and Back bring the lists back in the form, and its button, Escape or Forward the answer", async ({
    page,
  }) => {
    const join = joined();
    await joinLists(page, join);
    const edit = page.getByRole("button", { name: "Edit", exact: true });
    await edit.click();
    await expect(fieldOf(page, "a")).toBeFocused();
    await expect(fieldOf(page, "b")).toHaveValue(join.b.join("\n"));
    await page.getByRole("button", { name: "Back to the result" }).click();
    await expect(page.locator("#join-summary")).toBeFocused();
    await edit.click();
    await page.keyboard.press("Escape");
    await expect(page.locator("#join-summary")).toBeFocused();
    // The way back of the browser leads the same way, from an opened line to the lines first.
    const line = linesOf(page).first();
    await line.click();
    await expect(line).toHaveAttribute("aria-expanded", "true");
    await expect(page).toHaveURL(/[?&]row=/);
    await page.goBack();
    await expect(line).toHaveAttribute("aria-expanded", "false");
    await page.goForward();
    await expect(line).toHaveAttribute("aria-expanded", "true");
    await page.goBack();
    // Back once more, over the visits made above, stands the form as it was left.
    while (await page.locator("#join-summary").count()) await page.goBack();
    await expect(fieldOf(page, "b")).toHaveValue(join.b.join("\n"));
    await page.goForward();
    await expect(page.locator("#join-summary")).toBeVisible();
    await edit.click();
    await page.getByRole("button", { name: "New lists" }).click();
    await expect(fieldOf(page, "a")).toBeFocused();
    for (const side of ["a", "b"] as const) await expect(fieldOf(page, side)).toHaveValue("");
  });

  test("a file fills the list it is given to, by its button or dropped on it, and a refused one leaves the list", async ({
    page,
  }) => {
    const join = joined();
    await page.goto(`/join?organism=${data.organism}`);
    const [a, b] = [listOf(page, "a"), listOf(page, "b")];
    const table = ["gene\ttotal", ...join.a.map((id, i) => `${id}\t${String(join.countsA[i])}`)].join("\n");
    await expect(page.getByRole("button", { name: "Open a file… for list A" })).toBeVisible();
    await page
      .locator("#join-file-a")
      .setInputFiles({ name: "a.tsv", mimeType: "text/plain", buffer: Buffer.from(table) });
    // A file stands as a card with its name, and over it what was read of it, with the column to choose.
    await expect(a).toContainText("a.tsv");
    await expect(a.getByLabel("Column", { exact: true })).toHaveValue("0");
    const counts = a.getByLabel("Counts", { exact: true });
    await expect(counts).toHaveValue("1");
    await counts.selectOption({ label: "None" });
    await expect(counts).toHaveValue("none");
    await expect(fieldOf(page, "b")).toHaveValue("");
    const dropped = async (name: string, text: string) => {
      const files = await page.evaluateHandle(
        ([n, t]) => {
          const held = new DataTransfer();
          held.items.add(new File([t ?? ""], n ?? ""));
          return held;
        },
        [name, text],
      );
      await b.locator(".join-side__field").dispatchEvent("drop", { dataTransfer: files });
    };
    await dropped("b.txt", join.b.join("\n"));
    await expect(b).toContainText("b.txt");
    await dropped("paper.pdf", "%PDF-1.7 a paper");
    await expect(page.getByRole("alert")).toContainText("paper.pdf is a PDF.");
    await expect(b).toContainText("b.txt");
    await expectAccessible(page);
    await press(page).click();
    await expect(page.locator("#join-summary")).toBeFocused();
  });

  test("a list that repeats its identifiers is joined as one that does not, and says so", async ({ page }) => {
    const join = joined();
    await page.goto(`/join?organism=${data.organism}`);
    await appDrawn(page);
    const many = (ids: readonly string[]) => Array.from({ length: 3 }, () => ids.join("\n")).join("\n");
    await fieldOf(page, "a").fill(many(join.a));
    await fieldOf(page, "b").fill(many(join.b));
    await expect(listOf(page, "b")).toContainText(`${String(2 * join.b.length)} repeats`);
    await press(page).click();
    await expect(page.locator("#join-summary")).toBeFocused();
    const distinct = new Set(join.a).size;
    await expect(page.locator(".bridge-head").first()).toContainText(
      `${groupedInteger(3 * join.a.length)} rows of ${String(distinct)} gene IDs`,
    );
    await expect(linesOf(page).first()).toHaveAccessibleName(/several rows in list A/);
    await expectAccessible(page);
  });

  test("the API call asks each list where it was read", async ({ page }) => {
    const response = await joinLists(page, joined());
    const { summary } = ((await response.json()) as JoinResponse).join;
    await page.getByRole("button", { name: "As an API call" }).click();
    const code = page.getByRole("group", { name: /^the request/ });
    await expect(code).toContainText("from_release_a");
    await expect(code).not.toContainText("infer");
    const at = summary.sides["a"]?.read_at;
    if (at) await expect(code).toContainText(at);
  });

  test("the downloads are the api's own bytes: the answer's JSON, IDTrack's TSV and its page", async ({ page }) => {
    const join = joined();
    const response = await joinLists(page, join);
    const json = await response.body();
    const save = async (name: string | RegExp) => {
      await page.getByRole("button", { name: "Download", exact: true }).click();
      const file = page.waitForEvent("download");
      await page.getByRole("button", { name }).click();
      return file;
    };
    // The page's own file: a row for each pair, every row of both lists in it.
    const pairs = titled(readFileSync(await (await save(/^The pairs/)).path(), "utf8"));
    expect(pairs[0]).toMatch(/^key\tsymbol\tlist_a\tlist_b\ta_line\tb_line\t/);
    for (const query of [...join.a, ...join.b]) expect(pairs.some((l) => l.split("\t").includes(query))).toBe(true);
    const jsonFile = await save(/JSON/);
    expect(readFileSync(await jsonFile.path())).toEqual(json);
    expect(jsonFile.suggestedFilename()).toMatch(
      new RegExp(
        `^idtrack_${String(join.a.length)}_pasted_with_${String(join.b.length)}_pasted_ensembl\\d+_join\\.json$`,
      ),
    );
    for (const [format, name] of [
      ["tsv", /^IDTrack’s table/],
      ["html", /^IDTrack’s report/],
    ] as const) {
      const asked = page.waitForResponse((r) => r.url().endsWith(`/join?format=${format}`));
      const download = await save(name);
      const sent = await (await asked).body();
      expect(readFileSync(await download.path()), format).toEqual(sent);
      expect(download.suggestedFilename()).toMatch(new RegExp(`_ensembl\\d+_join\\.${format}$`));
    }
  });

  test("the form says the list it lacks and sends nothing; each list is dated from itself unless its release is said", async ({
    page,
  }) => {
    let asked = 0;
    await page.route("**/join", (route) => {
      asked += 1;
      return route.continue();
    });
    await page.goto(`/join?organism=${data.organism}`);
    await appDrawn(page);
    await fieldOf(page, "a").fill(joined().a.join("\n"));
    await press(page).click();
    await expect(page.getByText("Paste list B, or open a file.")).toBeVisible();
    expect(asked).toBe(0);
    for (const side of ["A", "B"])
      await expect(choiceOf(page, `List ${side} written at`)).toContainText("found from the list");
    await expectAccessible(page);
  });
});

test.describe("two lists joined in parts", () => {
  test.skip(lists === undefined, "the graph's data names no two lists to join");

  test("lists longer than the server joins at once are converted in parts, and joined the same", async ({
    page,
  }, info) => {
    // The server's bound (`join_max` of `/limits`) set to one less than list A holds, as a server so configured says
    // it: in the answers the page is sent with (its preloaded `/limits`), and in `/limits` itself.
    const join = joined();
    const bound = join.a.length - 1;
    await page.route(
      (url) => url.pathname === "/join",
      async (route) => {
        if (route.request().resourceType() !== "document") return route.continue();
        const response = await answerTo(route);
        const headers = Object.fromEntries(
          Object.entries(response.headers()).filter(
            ([k]) => !["content-encoding", "content-length", "etag"].includes(k),
          ),
        );
        const html = (await response.text()).replace(/\\"join_max\\":\d+/, `\\"join_max\\":${String(bound)}`);
        return route.fulfill({ status: response.status(), headers, body: html });
      },
    );
    await page.route("**/api/v1/limits", async (route) => {
      const response = await answerTo(route);
      const limits = (await response.json()) as Record<string, unknown>;
      await route.fulfill({ response, json: { ...limits, join_max: bound } });
    });
    const asked: string[][] = [];
    await page.route("**/join", (route) => {
      if (route.request().method() === "POST") asked.push((route.request().postDataJSON() as { a: string[] }).a);
      return route.continue();
    });
    const answer = (await (
      await page.request.post(`/api/v1/organisms/${data.organism}/join`, { data: { a: join.a, b: join.b } })
    ).json()) as JoinResponse;
    await page.goto(`/join?organism=${data.organism}`);
    await appDrawn(page);
    await fieldOf(page, "a").fill(join.a.join("\n"));
    await fieldOf(page, "b").fill(join.b.join("\n"));
    await press(page).click();
    await expect(page.locator("#join-summary")).toBeFocused();
    await expect(page.locator("#join-summary")).toContainText(
      `${String(answer.join.summary.genes.both)} genes are in both lists`,
    );
    // The server joined only what the plate draws one by one.
    expect(asked.every((list) => list.length <= bound)).toBe(true);
    await expect(page.locator(".join-ways-left")).toContainText(
      `idtrack join ${data.organism} a.txt b.txt --to-release ${String(answer.join.summary.to_release)}`,
    );
    await expect(page.getByRole("button", { name: "What each way of joining finds" })).toHaveCount(0);
    await page.getByRole("button", { name: "Download", exact: true }).click();
    await expect(page.getByRole("button", { name: /^IDTrack/ })).toHaveCount(0);
    const waiting = page.waitForEvent("download");
    await page.getByRole("button", { name: /^The pairs/ }).click();
    const pairs = titled(readFileSync(await (await waiting).path(), "utf8"));
    expect(pairs[0]).toMatch(/^key\tsymbol\tlist_a\tlist_b\ta_line\tb_line\t/);
    await expectAccessible(page);
    await shot(page, info, "join-in-parts");
  });

  test("a join in parts says what it still asks for once every identifier is answered", async ({ page }) => {
    const join = joined();
    let nth = 0;
    let hold = true;
    await page.route("**/join", async (route) => {
      if (route.request().method() !== "POST") return route.continue();
      if (nth++ === 0)
        return route.fulfill({
          status: 413,
          json: { error: { code: "too_many_readings", message: "Too many.", request_id: "r1" } },
        });
      while (hold) await new Promise((done) => setTimeout(done, 50));
      return route.continue();
    });
    await page.goto(`/join?organism=${data.organism}`);
    await appDrawn(page);
    await fieldOf(page, "a").fill(join.a.join("\n"));
    await fieldOf(page, "b").fill(join.b.join("\n"));
    await press(page).click();
    const state = page.locator(".join-state");
    await expect(state).toContainText("All are answered. Reading the history of the pairs…");
    await expect(state).not.toContainText(/\d+ of \d+/);
    await expect(state.getByRole("button", { name: "Stop", exact: true })).toBeVisible();
    await expectAccessible(page);
    hold = false;
    await expect(page.locator("#join-summary")).toBeFocused();
    await expect(state).toHaveCount(0);
  });

  test("a join in parts is stopped and gone on with, and is no longer offered once a list is another", async ({
    page,
  }) => {
    const join = joined();
    await page.route("**/join", (route) =>
      route.request().method() === "POST"
        ? route.fulfill({
            status: 413,
            json: { error: { code: "too_many_readings", message: "Too many.", request_id: "r1" } },
          })
        : route.continue(),
    );
    let hold = true;
    await page.route("**/convert/batch*", async (route) => {
      while (hold) await new Promise((done) => setTimeout(done, 100));
      return route.continue();
    });
    await page.goto(`/join?organism=${data.organism}`);
    await appDrawn(page);
    await fieldOf(page, "a").fill(join.a.join("\n"));
    await fieldOf(page, "b").fill(join.b.join("\n"));
    await press(page).click();
    await page.getByRole("button", { name: "Stop", exact: true }).click();
    await expect(page.locator(".join-state")).toContainText("Stopped at 0 of");
    hold = false;
    await fieldOf(page, "b").fill(join.b.slice(1).join("\n"));
    await expect(page.locator(".join-state")).toHaveCount(0);
    hold = true;
    await press(page).click();
    await page.getByRole("button", { name: "Stop", exact: true }).click();
    hold = false;
    await page.getByRole("button", { name: "Go on", exact: true }).click();
    await expect(page.locator("#join-summary")).toBeFocused();
    await expect(page.locator("#join-summary")).toContainText("in both lists");
  });
});

test("a third list added in the form is converted alone, and makes a table of a row a gene", async ({ page }) => {
  test.skip(lists === undefined, "the graph's data names no two lists to join");
  const join = joined();
  await joinLists(page, join);
  await page.getByRole("button", { name: "Add a list" }).click();
  const field = page.getByLabel("List C", { exact: true });
  await expect(field).toBeFocused();
  await field.fill(join.b.join("\n"));
  const sent = page.waitForRequest((r) => r.url().includes("/convert/batch"));
  await press(page).click();
  expect((JSON.parse((await sent).postData() ?? "{}") as { identifiers: string[] }).identifiers.length).toBe(
    new Set(join.b).size,
  );
  // B and C are one list, so what all three hold is what the two did.
  await expect(page.locator("#join-summary")).toContainText("in all three lists");
  const table = page.getByRole("table");
  await expect(table.getByRole("columnheader")).toHaveCount(5);
  const all = page.getByRole("button", { name: /in all three$/ });
  await all.click();
  await expect(all).toHaveAttribute("aria-pressed", "true");
  const n = Number(/\d+/.exec(await all.innerText())?.[0]);
  await expect(table.locator("tbody tr")).toHaveCount(n);
  await expectAccessible(page);
  const wide = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(wide).toBeLessThanOrEqual(0);
  // Scrolled down, the rows pass under the heads, also in the first column, which stays at the side.
  const under = await page.locator(".many__frame .table-wrap").evaluate((frame) => {
    const heads = [...frame.querySelectorAll("thead th")].slice(0, 2);
    frame.style.maxHeight = `${String((heads[0]?.getBoundingClientRect().height ?? 0) + 24)}px`;
    frame.scrollIntoView({ block: "center" });
    frame.scrollTop = 24;
    const seen = heads.map((head) => {
      const { left, bottom } = head.getBoundingClientRect();
      return head.contains(document.elementFromPoint(left + 8, bottom - 12));
    });
    return { scrolled: frame.scrollTop, seen };
  });
  expect(under).toEqual({ scrolled: 24, seen: [true, true] });
  await page.getByRole("button", { name: "Download" }).click();
  const [file] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: /^The table, TSV/ }).click(),
  ]);
  const rows = titled(readFileSync(await file.path(), "utf8")).map((line) => line.split("\t"));
  expect(rows[0]).toEqual(["key", "symbol", "lists", "list_a", "list_b", "list_c", "check"]);
  expect(rows.filter((row) => row[2] === "3" && !/^(a tie of|no gene)/.test(row[6] ?? ""))).toHaveLength(n);
  // Left out again, the two are what they were.
  await page.getByRole("button", { name: "Leave out list C" }).click();
  await expect(page.locator("#join-summary")).toBeFocused();
  await expect(page.locator("#join-summary")).toContainText("in both lists");
});

test("a link holds the lists themselves, the added ones too, and opens them joined", async ({ page, context }) => {
  test.skip(lists === undefined, "the graph's data names no two lists to join");
  const join = joined();
  const link = async (of: Page) => {
    await of.getByRole("button", { name: "Copy", exact: true }).click();
    await of.getByRole("button", { name: /^Link to these lists/ }).click();
    await expect(of.getByRole("button", { name: "Copied" })).toBeVisible();
    const address = await clipboardText(of);
    expect(address).toContain("#join=");
    return address;
  };
  await joinLists(page, join);
  const title = await page.locator("#join-summary").innerText();
  const two = await link(page);
  const other = await context.newPage();
  const asked: string[] = [];
  other.on("request", (request) => asked.push(request.url()));
  await other.goto(two);
  await expect(other.locator("#join-summary")).toHaveText(title, { timeout: 30_000 });
  // What stands after # goes to no server as an address, and does not stay in this one.
  expect(asked.filter((url) => url.includes("join="))).toEqual([]);
  expect(new URL(other.url()).hash).toBe("");
  // The form holds the lists, and waits for a press again.
  await other.getByRole("button", { name: "Edit", exact: true }).click();
  await expect(fieldOf(other, "a")).toHaveValue(/\S/);
  await expect(other.getByRole("button", { name: "Join the lists" })).toBeVisible();

  await page.getByRole("button", { name: "Add a list" }).click();
  await page.getByLabel("List C", { exact: true }).fill(join.b.join("\n"));
  await press(page).click();
  await expect(page.locator("#join-summary")).toContainText("in all three lists");
  const three = await page.locator("#join-summary").innerText();
  const all = await link(page);
  // Over the address of the open page, where nothing but its part after # changes.
  await other.goto(all);
  await expect(other.locator("#join-summary")).toHaveText(three, { timeout: 30_000 });
  await other.goto(all.slice(0, -40));
  await expect(other.getByText("That address is incomplete")).toBeVisible();
});

test("two lists that fit too many releases for one request are joined at all of them", async ({ page }, info) => {
  const { dated } = data;
  if (!dated) throw new Error("the graph's data names no list that can be dated");
  await page.goto(`/join?organism=${data.organism}`);
  await appDrawn(page);
  // IDs no release knows leave the date as it is, and make the list a long one.
  const letters = dated[0]?.replace(/\d.*$/, "") ?? "";
  const list = (side: "a" | "b") => [
    ...dated,
    ...Array.from({ length: 900 }, (_, i) => `${letters}${String((side === "a" ? 91000000000 : 92000000000) + i)}`),
  ];
  for (const side of ["a", "b"] as const) await fieldOf(page, side).fill(list(side).join("\n"));
  const refused = page.waitForResponse((r) => r.url().endsWith(`/organisms/${data.organism}/join`));
  await press(page).click();
  expect((await refused).status()).toBe(413);
  await expect(page.locator("#join-summary")).toBeFocused();
  await expect(page.locator("#join-summary")).toContainText("in both lists");
  await expect(page.getByRole("alert")).toHaveCount(0);
  await expect(page.getByRole("button", { name: /^Only in list A/ })).toContainText("900");
  await expectAccessible(page);
  await shot(page, info, "29-join-many-releases");
});

test("a list whose names a spreadsheet made dates is taken to be settled alone, as it was given", async ({ page }) => {
  await page.goto(`/join?organism=${data.organism}`);
  await appDrawn(page);
  const alone = page.getByRole("button", { name: "Convert list A alone" });
  await fieldOf(page, "a").fill(`gene\tn\n${data.symbol.identifier}\t3\nONLY_IN_A\t4`);
  await expect(listOf(page, "a").locator(".list-read")).toContainText("2 ");
  await expect(alone).toHaveCount(0);
  await fieldOf(page, "a").fill(`gene\tn\n${data.symbol.identifier}\t3\n1-Mar\t4`);
  await expect(page.getByText(/^A join finds no gene for the dates in list A\./)).toBeVisible();
  await alone.click();
  await expect(page).toHaveURL(/\/batch\?.*list=/);
  await expect(page.locator("main")).toContainText("1-Mar");
  // Its other columns went along, so its file has them.
  await page.getByRole("button", { name: "Download", exact: true }).click();
  // Once all are answered: before that a file holds what is answered so far.
  await expect(page.getByText(/^Contains the answers so far/)).toHaveCount(0);
  const waiting = page.waitForEvent("download");
  await page.getByRole("button", { name: /^Your table, TSV/ }).click();
  const [titles, ...rows] = readFileSync(await (await waiting).path(), "utf8")
    .trimEnd()
    .split(/\r?\n/);
  expect(titles).toMatch(/^gene\tidtrack_name_today\t.*\tn$/);
  expect(rows.map((row) => row.split("\t").at(-1))).toEqual(["3", "4"]);
  // The lists of the join stand where they stood.
  await page.goto(`/join?organism=${data.organism}`);
  await expect(fieldOf(page, "a")).toHaveValue(/1-Mar\t4$/);
});

test("what a join by name pairs is said as soon as both lists stand in their fields", async ({ page }) => {
  await page.goto(`/join?organism=${data.organism}`);
  await appDrawn(page);
  await fieldOf(page, "a").fill(`${data.symbol.identifier}\nONLY_IN_A`);
  await fieldOf(page, "b").fill(`ONLY_IN_B\n${data.symbol.identifier}`);
  await expect(page.getByText(/^1 \w+ is equal in both lists/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Use these lists" })).toHaveCount(0);
  await expectAccessible(page);
});

test("the example stands in pencil with its answer, and a press makes it the reader's own", async ({ page }, info) => {
  const { pair, placeholders } = await examplesHere(page);
  await page.goto(`/join?organism=${data.organism}`);
  const [a, b] = [fieldOf(page, "a"), fieldOf(page, "b")];
  const use = page.getByRole("button", { name: "Use these lists" });
  if (!pair) {
    await expect(b).toHaveAttribute("placeholder", placeholders.list.join("\n"));
    await expect(use).toHaveCount(0);
    return;
  }
  // Every name of the example stands in its field, in the order of the drawing's lines (an empty one lies between two
  // crossings).
  const pencilled = async (field: Locator) =>
    ((await field.getAttribute("placeholder")) ?? "").split("\n").filter(Boolean).sort();
  await expect(use).toBeVisible();
  // They come with the example's own answer, after its button.
  await expect.poll(() => pencilled(a)).toEqual([...pair.a].sort());
  expect(await pencilled(b)).toEqual([...pair.b].sort());
  await expect(page.locator(".join-between")).toBeVisible();
  // The two choices show the releases it was written at, in pencil too.
  const written = { A: pair.from_release_a, B: pair.from_release_b };
  for (const [side, release] of Object.entries(written))
    await expect(choiceOf(page, `List ${side} written at`)).toContainText(`Example: release ${String(release)}`);
  await expectAccessible(page);
  await shot(page, info, "28-join-pencil");
  await use.click();
  await expect(a).toHaveValue(pair.a.join("\n"));
  await expect(b).toHaveValue(pair.b.join("\n"));
  // The button pressed is gone with the example: the focus is on the one that joins them.
  await expect(page.locator(".form-go")).toBeFocused();
  for (const [side, release] of Object.entries(written)) {
    await expect(choiceOf(page, `List ${side} written at`)).toContainText(`release ${String(release)}`);
    await expect(choiceOf(page, `List ${side} written at`)).not.toContainText("Example");
  }
  // What a join by name pairs is drawn before the join, where the fields stand side by side.
  if (!isPhone(info)) {
    const equal = pair.a.filter((name) => pair.b.includes(name));
    await expect(page.locator(".join-between line")).toHaveCount(equal.length);
  }
  const answer = page.waitForResponse((r) => r.url().endsWith(`/organisms/${data.organism}/join`));
  await press(page).click();
  const response = await answer;
  const { a: sentA, b: sentB, from_release_a, from_release_b } = response.request().postDataJSON() as JoinRequest;
  expect({ a: sentA, b: sentB, from_release_a, from_release_b }).toEqual({
    a: pair.a,
    b: pair.b,
    from_release_a: pair.from_release_a,
    from_release_b: pair.from_release_b,
  });
  await expect(page.locator("#join-summary")).toBeFocused();
  // What the example says of itself is so with this very request.
  const { genes, methods } = ((await response.json()) as JoinResponse).join.summary;
  const claims = exampleClaims().pair.answer;
  for (const [said, method] of [
    ["by_name", "by_symbol"],
    ["by_history", "history"],
  ] as const)
    for (const outcome of ["kept", "another_gene", "lost"] as const)
      expect(methods[method]?.["a"]?.[outcome]?.features, `${said}, ${outcome}`).toBe(claims[said][outcome]);
  await expect(page.locator("#join-summary")).toContainText(`${String(genes.both)} genes are in both lists`);
  await expectAccessible(page);
  await shot(page, info, "28-join-example");
  // The cross of equal names of two genes, and the broken line it stands on, open what is said of the two.
  const line = page.locator(".bridge-knot__lines line.life-stroke--apart").first();
  await line.scrollIntoViewIfNeeded();
  const cross = page.locator(".bridge-line__reach circle").first();
  const middle = async (mark: Locator, x = 0.5, y = 0.5) => {
    const box = await mark.boundingBox();
    return [(box?.x ?? 0) + (box?.width ?? 0) * x, (box?.y ?? 0) + (box?.height ?? 0) * y] as const;
  };
  const down = await line.evaluate((l) => Number(l.getAttribute("y2")) > Number(l.getAttribute("y1")));
  for (const at of [await middle(cross), await middle(line, 0.3, down ? 0.3 : 0.7)]) {
    await page.mouse.click(...at);
    const said = page.locator(".bridge-knot__words");
    await expect(said).toContainText("are two genes");
    await page.mouse.click(...at);
    await expect(said).toHaveCount(0);
  }
});

test("a name that another gene had is told so on its line, in the words of a list", async ({ page }) => {
  test.skip(data.organism !== "homo_sapiens", "the human graph's NAA38");
  await page.goto(`/join?organism=${data.organism}`);
  await fieldOf(page, "a").fill("NAA38\nTP53\nEGFR");
  await fieldOf(page, "b").fill("NAA38\nTP53\nLSM8");
  await press(page).click();
  await expect(page.locator("#join-summary")).toContainText(
    "2 genes are in both lists. A\u00a0join by name finds both too.",
  );
  const line = linesOf(page).and(page.locator('[aria-label^="NAA38"]'));
  await expect(line).toHaveAttribute(
    "aria-label",
    /as it is used at release \d+\. NAA38: also once the symbol of LSM8\.$/,
  );
  // Drawn once, though the name stands in both lists.
  const words = page.locator(".bridge-knot__texts text").filter({ hasText: "also once" });
  await expect(words).toHaveCount(1);
  await line.click();
  await expect(page.locator(".join-lives__others")).toContainText(
    /^Also once the symbol of LSM8\. NAA38 was the symbol of LSM8 \(ENSG\d+\) at releases \d+ to \d+ \(\d{4} to \d{4}\), and a name of it until release \d+ \([A-Z][a-z]+ \d{4}\)\.$/,
  );
  await expect(page.locator(".join-lives__others")).toHaveCount(1);
  await expectAccessible(page);
});

test.describe("several tables", () => {
  const symbol = data.symbol.identifier;
  const file = (name: string, text: string) => ({ name, mimeType: "text/plain", buffer: Buffer.from(text) });
  const TABLES = [
    file("one.csv", `gene,logFC,note,padj\n${symbol},1.5,x,0.01\nONLY_IN_A,2,y,0.2\n${symbol},-1,z,0.03\n`),
    file("two.tsv", `symbol\tlength\tfold change\n${symbol}\t7\t3.2\nONLY_IN_B\t8\t1\n`),
    file("three.tsv", `gene\tP value\n${symbol}\t0.5\n`),
  ];
  const form = async (page: Page) => {
    await page.goto(`/join?organism=${data.organism}`);
    await appDrawn(page);
  };
  const joinThem = async (page: Page) => {
    await form(page);
    await page.locator("#join-file-a").setInputFiles(TABLES);
    await expect(page.locator(".join-side .list-card")).toHaveCount(3);
    await press(page).click();
    await expect(page.locator("#join-summary")).toBeFocused();
    await expect(page.locator("#join-summary")).toContainText("1 gene is in all three lists");
  };

  test("chosen at once fill the lists in order, and give one row a gene with the columns taken along", async ({
    page,
  }, info) => {
    await joinThem(page);
    const table = page.getByRole("table");
    const heads = table.getByRole("columnheader");
    // The fold change and the p value of each table go along by themselves; a gene on two rows has the cells of both.
    await expect(heads).toHaveCount(9);
    const row = table.locator("tbody tr").first();
    await expect(row.getByRole("cell").filter({ hasText: /^1\.5; -1$/ })).toHaveCount(1);
    await expect(row.getByRole("cell").filter({ hasText: /^0\.01; 0\.03$/ })).toHaveCount(1);
    await expectAccessible(page);
    await shot(page, info, "join-three-tables");
    await page.getByRole("button", { name: /^Columns/ }).click();
    const note = page.getByRole("button", { name: /^note/ });
    await expect(note).toHaveAttribute("aria-pressed", "false");
    await note.click();
    await expect(note).toHaveAttribute("aria-pressed", "true");
    await expectAccessible(page);
    await page.keyboard.press("Escape");
    await expect(heads).toHaveCount(10);
    await page.getByRole("button", { name: "Download", exact: true }).click();
    const waiting = page.waitForEvent("download");
    await page.getByRole("button", { name: /^The table, TSV/ }).click();
    const rows = titled(readFileSync(await (await waiting).path(), "utf8")).map((line) => line.split("\t"));
    expect(rows[0]).toEqual([
      ...["key", "symbol", "lists", "list_a", "a_logFC", "a_note", "a_padj"],
      ...["list_b", "b_fold change", "list_c", "c_P value", "check"],
    ]);
    expect(rows[1]?.slice(2)).toEqual([
      ...["3", `${symbol}; ${symbol}`, "1.5; -1", "x; z", "0.01; 0.03"],
      ...[symbol, "3.2", symbol, "0.5", "2 rows of list A"],
    ]);
  });

  test("stand in the form again after Back, and after a reload that says the join is not kept", async ({ page }) => {
    await joinThem(page);
    await expect(page.getByText("kept while this page is open")).toBeVisible();
    await page.goBack();
    await expect(page.locator(".join-side .list-card")).toHaveCount(3);
    await page.goForward();
    await expect(page.locator("#join-summary")).toBeVisible();
    await page.reload();
    await expect(page.getByText("A join is kept only while its page is open.")).toBeVisible();
    await expect(page.locator(".join-side")).toHaveCount(3);
    await expect(page.getByLabel("List C", { exact: true })).toHaveValue(/P value/);
    // A list left out takes its place along, down to the two that a join needs.
    await page.getByRole("button", { name: "Leave out list B" }).click();
    await expect(page.locator(".join-side")).toHaveCount(2);
    await expect(fieldOf(page, "b")).toHaveValue(/P value/);
  });

  test("are eight at most: the form says what to do with more", async ({ page }) => {
    await form(page);
    const nine = Array.from({ length: 9 }, (_, i) => file(`t${String(i + 1)}.txt`, `${symbol}\n`));
    await page.locator("#join-file-a").setInputFiles(nine);
    await expect(page.locator(".join-side .list-card")).toHaveCount(8);
    await expect(page.getByRole("alert")).toContainText("t9.txt");
    await expect(page.getByRole("button", { name: "Add a list" })).toHaveCount(0);
    await expectAccessible(page);
  });

  test("take a list that was converted before, with its table", async ({ page }) => {
    await page.goto(`/batch?organism=${data.organism}`);
    await appDrawn(page);
    await page
      .locator('input[type="file"]')
      .first()
      .setInputFiles(file("before.tsv", `gene\tFC\n${symbol}\t4\n`));
    await expect(page.locator(".list-card")).toContainText("before.tsv");
    await convertButton(page).click();
    await expect(page).toHaveURL(/[?&]list=/);
    // Its row has the answer, and nothing of it is on its way.
    await expect(page.locator("main tbody").first()).toContainText(symbol);
    await expect(page.locator(".list-progress")).toBeHidden();
    await form(page);
    await page.getByRole("button", { name: "An earlier list for list B" }).click();
    await page.getByRole("button", { name: /^before\.tsv/ }).click();
    await expect(page.locator('[data-side="b"]')).toContainText("before.tsv");
  });
});
