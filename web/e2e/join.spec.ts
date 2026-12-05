// The batch page's second view, two lists joined (components/JoinView.tsx), on the cut graph's two lists
// (e2e/data/cut.json, `join`): the view kept in the address, the report's classes and ways of joining by their titles,
// one row per feature opening its conversion, the methods sentence as IDTrack writes it, the downloads byte for byte
// the api's, and the first screens: the one-list view gains the choice of the view alone.
import { readFileSync } from "node:fs";
import { expect, test, type Page, type Response } from "@playwright/test";
import { data, expectAccessible, shot } from "./helpers";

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

interface Vocabulary {
  report_classes: Record<string, { code: string; title: string }[]>;
  join_methods: { code: string; title: string }[];
}

const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** What the first screen holds of the page's own content (the masthead and the footer apart, and what `apart` names),
 *  as the first-sight counting rule counts it (e2e/api.spec.ts): its words, its numbers and its controls. */
async function firstScreen(
  page: Page,
  apart = "header.mast",
): Promise<{ words: number; numbers: number; controls: number }> {
  return page.evaluate((apart) => {
    const root = document.querySelector("main") ?? document.body;
    const seen = (r: DOMRect) => r.width > 0 && r.height > 0 && r.top < innerHeight && r.bottom > 0;
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    let words = 0;
    let numbers = 0;
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const parent = node.parentElement;
      if (!parent || parent.closest(`.visually-hidden, svg, header.mast, footer.foot, ${apart}`)) continue;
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
    ].filter((e) => !e.closest(`header.mast, footer.foot, ${apart}`) && seen(e.getBoundingClientRect())).length;
    return { words, numbers, controls };
  }, apart);
}

/** Join the two lists from the two-list view: A with its counts beside it, B alone; the api's answer. */
async function joinLists(page: Page, join: JoinLists): Promise<Response> {
  await page.goto(`/batch?organism=${data.organism}&lists=two`);
  await page
    .getByLabel("List A", { exact: true })
    .fill(join.a.map((id, i) => `${id}\t${String(join.countsA[i])}`).join("\n"));
  await page.getByLabel("List B", { exact: true }).fill(join.b.join("\n"));
  await expect(page.locator(".join-form__list").first()).toContainText("Counts: column 2.");
  const answer = page.waitForResponse((r) => r.url().endsWith(`/organisms/${data.organism}/join`));
  await page.getByRole("button", { name: "Join the lists" }).click();
  const response = await answer;
  await expect(page.locator("#join-summary")).toBeFocused();
  return response;
}

test.describe("two lists joined", () => {
  test.skip(lists === undefined, "the graph's data names no two lists to join");

  test("the view is in the address; the report says each class and way of joining by its title", async ({
    page,
  }, info) => {
    const join = joined();
    const vocabulary = (await (await page.request.get("/api/v1/vocabulary")).json()) as Vocabulary;
    const classTitle = new Map((vocabulary.report_classes["join"] ?? []).map((t) => [t.code, capital(t.title)]));
    await page.goto(`/batch?organism=${data.organism}`);
    await page.getByRole("radio", { name: "Two lists" }).click();
    await expect(page).toHaveURL(/[?&]lists=two(&|$)/);
    await expect(page.getByLabel("List A", { exact: true })).toBeVisible();
    await page.goBack();
    await expect(page.getByLabel("Identifiers", { exact: true })).toBeVisible();
    await expect(page).not.toHaveURL(/lists=/);

    const response = await joinLists(page, join);
    const answer = (await response.json()) as {
      join: { table: { report_class: string }[]; methods_sentence: string; summary: { methods: object } };
    };
    // Each class the lists give, by its title, in the table of classes and on the rows; at least four of them.
    const shownClasses = new Set(answer.join.table.map((r) => r.report_class));
    expect([...shownClasses].sort()).toEqual([...join.classes].sort());
    const classes = page.locator(".join-table--classes tbody th");
    for (const code of shownClasses)
      await expect(classes.filter({ hasText: new RegExp(`^${classTitle.get(code) ?? ""}`) })).toHaveCount(1);
    const methods = page.locator(".join-table--methods tbody th");
    await expect(methods).toHaveCount(Object.keys(answer.join.summary.methods).length);
    for (const m of vocabulary.join_methods)
      if (m.code in answer.join.summary.methods)
        await expect(methods.filter({ hasText: new RegExp(`^${capital(m.title)}$`) })).toHaveCount(1);
    // One row per feature, each identifier a link to its conversion; one quiet line per list of its reading.
    const rows = page.locator(".join-table--rows tbody tr");
    await expect(rows).toHaveCount(join.a.length + join.b.length);
    await expect(page.locator(".join-results__readings li")).toHaveCount(2);
    const link = rows.first().getByRole("link");
    await expect(link).toHaveAttribute("href", new RegExp(`/convert\\?.*id=${join.a[0] ?? ""}`));
    // The filters: one class.
    await page.getByLabel("Class", { exact: true }).selectOption("not_found");
    await expect(rows).toHaveCount(answer.join.table.filter((r) => r.report_class === "not_found").length);
    await page.getByLabel("Class", { exact: true }).selectOption("");
    // The methods sentence as IDTrack writes it, with its copy.
    await expect(page.locator(".join-results__cite .cite__sentence")).toHaveText(answer.join.methods_sentence);
    await expect(page.getByRole("button", { name: "Copy the methods sentence" })).toBeVisible();
    await expectAccessible(page);
    await shot(page, info, "join");
    // The view keeps its answer when the other view is shown and this one again.
    await page.getByRole("radio", { name: "One list" }).click();
    await page.getByRole("radio", { name: "Two lists" }).click();
    await expect(page.locator("#join-summary")).toBeVisible();
  });

  test("the downloads are the api's own bytes: the answer's JSON, IDTrack's TSV and its page", async ({ page }) => {
    const join = joined();
    const response = await joinLists(page, join);
    const json = await response.body();
    await page.getByRole("button", { name: "Download and cite" }).click();
    const drawer = page.getByRole("dialog");
    await expect(drawer.getByRole("heading", { name: "Download and cite" })).toBeVisible();
    const saved = page.waitForEvent("download");
    await drawer.getByRole("button", { name: "Save the API's JSON" }).click();
    const jsonFile = await saved;
    expect(readFileSync(await jsonFile.path())).toEqual(json);
    expect(jsonFile.suggestedFilename()).toMatch(
      new RegExp(`^idtrack_${data.organism}_\\d+_[0-9a-f]{12}_join\\.json$`),
    );
    for (const [format, name] of [
      ["tsv", "Save IDTrack's TSV"],
      ["html", "Save IDTrack's page"],
    ] as const) {
      const asked = page.waitForResponse((r) => r.url().endsWith(`/join?format=${format}`));
      const file = page.waitForEvent("download");
      await drawer.getByRole("button", { name }).click();
      const sent = await (await asked).body();
      const download = await file;
      expect(readFileSync(await download.path()), format).toEqual(sent);
      const disposition = (await asked).headers()["content-disposition"] ?? "";
      expect(disposition).toContain(`filename="${download.suggestedFilename()}"`);
    }
    await expect(drawer.locator(".cite-reference")).toBeVisible();
    await expectAccessible(page);
  });

  test("the form says a list it does not send, and a reading that is no release", async ({ page }) => {
    let asked = 0;
    await page.route("**/join", (route) => {
      asked += 1;
      return route.continue();
    });
    await page.goto(`/batch?organism=${data.organism}&lists=two`);
    await page.getByLabel("List A", { exact: true }).fill(joined().a.join("\n"));
    await page.getByRole("button", { name: "Join the lists" }).click();
    await expect(page.getByText("Paste or upload at least one identifier in list B.")).toBeVisible();
    await page.getByLabel("List B", { exact: true }).fill(joined().b.join("\n"));
    await page.getByRole("button", { name: /^Settings/ }).click();
    await page.getByLabel("List B from release", { exact: true }).fill("latest");
    await page.getByRole("button", { name: "Join the lists" }).click();
    await expect(page.locator("#join-setting .field__error")).toContainText("infer");
    expect(asked).toBe(0);
    await expectAccessible(page);
  });

  test("a list longer than the server joins is refused before it is sent, with IDTrack's command", async ({
    page,
  }, info) => {
    // The server's bound (`join_max` of `/limits`) set to one less than list A holds, as a server so configured says
    // it: in the answers the page is sent with (its preloaded `/limits`), and in `/limits` itself.
    const join = joined();
    const bound = join.a.length - 1;
    await page.route(
      (url) => url.pathname === "/batch",
      async (route) => {
        if (route.request().resourceType() !== "document") return route.continue();
        const response = await route.fetch();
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
      const response = await route.fetch();
      const limits = (await response.json()) as Record<string, unknown>;
      await route.fulfill({ response, json: { ...limits, join_max: bound } });
    });
    let asked = 0;
    await page.route("**/join", (route) => {
      asked += 1;
      return route.continue();
    });
    const description = (await (await page.request.get(`/api/v1/organisms/${data.organism}`)).json()) as {
      snapshot_release: number;
    };
    await page.goto(`/batch?organism=${data.organism}&lists=two`);
    await page.getByLabel("List A", { exact: true }).fill(join.a.join("\n"));
    await page.getByLabel("List B", { exact: true }).fill(join.b.join("\n"));
    await page.getByRole("button", { name: "Join the lists" }).click();
    const line = page.locator(".join-form__list").first().locator(".field__error");
    await expect(line).toHaveText(
      `List A has ${String(join.a.length)} identifiers; this server joins at most ${String(bound)} per list. ` +
        `Larger lists are joined with IDTrack itself: idtrack join ${data.organism} a.txt b.txt --to-release ` +
        String(description.snapshot_release),
    );
    await expect(page.getByLabel("List A", { exact: true })).toBeFocused();
    expect(asked).toBe(0);
    await expectAccessible(page);
    await shot(page, info, "join-over-bound");
  });

  test("the first screens: the one-list view gains the choice of the view alone", async ({ page }, info) => {
    await page.goto(`/batch?organism=${data.organism}`);
    await expect(page.getByRole("radio", { name: "One list" })).toBeChecked();
    const one = await firstScreen(page);
    // Without the choice the one-list view is what it was: the choice adds its two options' words and buttons.
    const without = await firstScreen(page, ".lists-choice");
    expect({ words: one.words - without.words, controls: one.controls - without.controls }).toEqual({
      words: 4,
      controls: 2,
    });
    await page.goto(`/batch?organism=${data.organism}&lists=two`);
    await expect(page.getByLabel("List A", { exact: true })).toBeVisible();
    const two = await firstScreen(page);
    // The two-list view is the one-list view's form with a second list's field (its label, hint, field, count and
    // upload) in place of the examples: without that field it is no busier than the one-list view.
    const second = await firstScreen(page, ".join-form__list:nth-child(2)");
    await info.attach("first-sight", {
      body: JSON.stringify({ one, without, two, twoWithoutB: second }),
      contentType: "application/json",
    });
    expect(second.words).toBeLessThanOrEqual(one.words);
    expect(second.controls).toBeLessThanOrEqual(one.controls);
    expect(second.numbers).toBeLessThanOrEqual(one.numbers);
  });
});
