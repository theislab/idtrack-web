// The Method page holds still and says only what is true: nothing moves after its first paint on any of its views (a
// layout shift under 0.05 at a laptop's and a phone's size), the notice that the api's vocabulary could not be read
// never shows while it is being read, the index under the title leads to the sections below the stepper, and on a phone
// the stepper is five dots. Its figures of accuracy say no more than their lines and keep every target accessible.
import { expect, test, type Page } from "@playwright/test";
import type { ConversionResult, GraphDescription, ShowcaseResponse, VocabularyResponse } from "../src/api/types";
import { apiQuery } from "../src/lib/home/links";
import { holdsStage, showcaseCase, STAGE_CASES, stageCase } from "../src/lib/method/cases";
import { readVocabulary } from "../src/lib/vocabulary";
import { data, expectAccessible } from "./helpers";

const VIEWS = [
  "/method",
  "/method?stage=walk",
  "/method?stage=bridge",
  "/method?stage=rank",
  "/method?stage=answer",
  "/method?accuracy=all",
];

test.describe("the Method page holds still", () => {
  for (const [width, height] of [
    [1440, 900],
    [390, 844],
  ] as const) {
    test(`no layout shift over 0.05 and no false notice, at ${String(width)}×${String(height)}`, async ({
      page,
    }, info) => {
      test.skip(!info.project.name.startsWith("desktop-light"), "the sizes are set here");
      await page.setViewportSize({ width, height });
      await page.addInitScript(() => {
        const w = window as unknown as { __shift: number; __notice: number };
        w.__shift = 0;
        w.__notice = 0;
        new PerformanceObserver((list) => {
          for (const entry of list.getEntries() as (PerformanceEntry & { value: number; hadRecentInput: boolean })[])
            if (!entry.hadRecentInput) w.__shift += entry.value;
        }).observe({ type: "layout-shift", buffered: true });
        new MutationObserver(() => {
          if (document.documentElement.textContent.includes("vocabulary could not be read")) w.__notice += 1;
        }).observe(document.documentElement, { childList: true, subtree: true, characterData: true });
      });
      for (const view of VIEWS) {
        await page.goto(view);
        await expect(page.locator("footer.foot")).toBeVisible();
        await page.waitForLoadState("networkidle");
        await page.waitForTimeout(1500);
        const { shift, notice } = await page.evaluate(() => {
          const w = window as unknown as { __shift: number; __notice: number };
          return { shift: w.__shift, notice: w.__notice };
        });
        expect(shift, `${view}: the layout's shift after the first paint`).toBeLessThan(0.05);
        expect(notice, `${view}: the vocabulary's failure is said only when it failed`).toBe(0);
      }
    });
  }
});

test("the index under the title leads to the two sections below the stepper; on a phone the stages are five dots", async ({
  page,
}, info) => {
  await page.goto("/method");
  const index = page.getByRole("navigation", { name: "On this page" });
  const tabs = page.getByRole("tablist", { name: "The stages of an answer" }).getByRole("tab");
  await expect(tabs).toHaveCount(5);
  if (info.project.name.startsWith("phone")) {
    // The stepper stands under the head: no index; five numbered dots on one line, each named for assistive
    // technology; the stage's name is its panel's title.
    await expect(index).toBeHidden();
    const tops = await tabs.evaluateAll((all) => all.map((t) => Math.round(t.getBoundingClientRect().top)));
    expect(new Set(tops).size).toBe(1);
    const list = page.getByRole("tablist", { name: "The stages of an answer" });
    expect(await list.evaluate((l) => l.scrollWidth <= l.clientWidth + 1)).toBe(true);
    await expect(tabs.nth(1)).toHaveAccessibleName(/Walk/);
  } else {
    await expect(index.getByRole("link")).toHaveCount(2);
    for (const [name, target] of [
      ["How often it is right", "#accuracy"],
      ["Using its answers", "#method-using"],
    ] as const) {
      await index.getByRole("link", { name }).click();
      await expect(page).toHaveURL(new RegExp(`${target}$`));
      await expect(page.locator(target)).toBeInViewport();
    }
  }
  await expectAccessible(page);
});

test("the accuracy's matrix and the server's data are accessible: targets of 24 px, names that begin with their text", async ({
  page,
}) => {
  await page.goto("/method?accuracy=all");
  const rates = page.locator(
    ".accuracy__table--all .accuracy__rate--rounded, .accuracy__table--all .accuracy__judged-button",
  );
  await expect(rates.first()).toBeVisible();
  // Measured once the tab's panel has settled (its entrance moves it, and a box read mid-way is scaled).
  await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== "running"));
  for (const box of await rates.evaluateAll((all) => all.map((b) => b.getBoundingClientRect().height)))
    expect(box).toBeGreaterThanOrEqual(24);
  await expectAccessible(page);
  await page.goto("/method?about=data");
  const digest = page.locator("button.cell-digest__short").first();
  await expect(digest).toBeVisible();
  const shown = (await digest.innerText()).trim();
  await expect(digest).toHaveAccessibleName(new RegExp(`^${shown}: the content digest of `));
  await expectAccessible(page);
});

test("a family's card says first against which truth, and fits inside itself", async ({ page }) => {
  await page.goto("/method?accuracy=organism&organism=sus_scrofa");
  for (const family of ["A, history travel", "D, real-world inputs"]) {
    await page.getByRole("button", { name: `What ${family} is judged against` }).click();
    const card = page.getByRole("region", { name: `What ${family} is judged against` });
    await expect(card).toContainText(/^Truth: /);
    expect(await card.evaluate((c) => c.scrollWidth <= c.clientWidth + 1)).toBe(true);
    await page.keyboard.press("Escape");
  }
});

test("the weakest part is named by what its own lines ask: pig's handoff 66 to 67, the ids born at 67", async ({
  page,
}) => {
  await page.goto("/method?accuracy=family");
  await expect(page.locator(".bench__hard").first()).toContainText(
    "the handoff 66 to 67 (Sscrofa9 to Sscrofa10.2), ids born at 67",
  );
});

test("other tools: the caution first, then panel g; the comparison's limits as IDTrack's documentation states them", async ({
  page,
}) => {
  await page.goto("/method?accuracy=tools");
  const caution = page.getByRole("note").filter({ hasText: "Not a ranking of the tools." });
  const panel = page.getByRole("heading", { name: "The same lines asked of other tools" });
  await expect(caution).toBeVisible();
  const [a, b] = await Promise.all([caution.boundingBox(), panel.boundingBox()]);
  expect((a?.y ?? 0) < (b?.y ?? 0)).toBe(true);
  for (const row of [
    "The limits of this comparison",
    "When another tool is the better choice",
    "Where IDTrack was wrong on these lines",
  ])
    await expect(page.getByRole("button", { name: new RegExp(`^${row}`) })).toBeVisible();
  await page.getByRole("button", { name: /^Where IDTrack was wrong on these lines/ }).click();
  await expect(page.getByRole("table", { name: /causes/ }).or(page.getByText("1,015").first())).toBeVisible();
  // Beside each tool's reading of its wrong lines stands IDTrack's on the same row, one gesture from the tool's name.
  await page.getByRole("button", { name: "Its lines, read" }).first().click();
  await expect(page.locator(".tools__reading--idtrack").first()).toContainText("IDTrack on these lines");
});
test("each stage is drawn on the case its rule chooses from the showcase of the graph in view, linked to it", async ({
  page,
}, info) => {
  test.skip(!info.project.name.startsWith("desktop-light"), "the rule is the same at every size");
  const graphs = ((await (await page.request.get("/api/v1/organisms")).json()) as { organisms: GraphDescription[] })
    .organisms;
  const digests = new Map(graphs.map((g) => [g.organism, g.content_digest]));
  const vocabulary = readVocabulary(
    (await (await page.request.get("/api/v1/vocabulary")).json()) as VocabularyResponse,
  );
  for (const graph of graphs) {
    const showcase = (await (
      await page.request.get(`/api/v1/organisms/${graph.organism}/showcase`)
    ).json()) as ShowcaseResponse;
    for (const stage of ["read", "walk", "bridge", "rank", "answer"] as const) {
      const chosen = showcaseCase(stage, showcase, vocabulary);
      const documented = chosen ? null : stageCase(stage, digests);
      const identifier = chosen?.query.identifier ?? documented?.query.identifier;
      if (!identifier) continue;
      if (chosen) expect(holdsStage(stage, chosen.result), `${graph.organism} ${stage}`).toBe(true);
      await page.goto(`/method?stage=${stage}&organism=${graph.organism}`);
      const figure = page.locator("figure.stage-case");
      await figure.scrollIntoViewIfNeeded();
      await expect(figure.locator(".stage-case__query")).toContainText(identifier);
      await expect(
        figure.getByRole("link", { name: new RegExp(`^${identifier}\\s*: open this answer`) }),
      ).toHaveAttribute("href", new RegExp(`id=${encodeURIComponent(identifier)}`));
      await expect(figure.locator(".stage-case__loading")).toHaveCount(0);
      // A documented case stands under one line naming the graph it is from; a case of the showcase needs none.
      await expect(figure.locator(".stage-case__elsewhere")).toHaveCount(documented ? 1 : 0);
      if (stage === "rank") await expect(page.locator(".rank-fig__row--decides")).toHaveCount(1);
      if (stage === "read") await expect(page.locator(".read-fig__step--matched")).toHaveCount(1);
    }
  }
  // Every documented case of a graph this server holds with its digest still shows what it is drawn for.
  for (const c of STAGE_CASES.filter((x) => digests.get(x.query.organism) === x.checkedOn)) {
    const q = apiQuery(c.query);
    const parameters = new URLSearchParams({ identifier: q.identifier, explain: "true" });
    if (q.from_release !== null) parameters.set("from_release", String(q.from_release));
    if (q.to_release !== null) parameters.set("to_release", String(q.to_release));
    if (q.final_database !== null) parameters.set("final_database", q.final_database);
    const result = (await (
      await page.request.get(`/api/v1/organisms/${c.query.organism}/convert?${parameters.toString()}`)
    ).json()) as ConversionResult;
    expect(holdsStage(c.stage, result), `${c.stage}: ${c.query.identifier}`).toBe(true);
  }
});

test("how each stage works and its terms are one closed row under the figure, and the stage's way on is one button", async ({
  page,
}) => {
  // Read, walk, bridge and answer hold their lists of terms in that row; rank's ladder of criteria is its figure.
  let terms = 0;
  for (const stage of ["read", "walk", "bridge", "rank", "answer"]) {
    await page.goto(`/method?stage=${stage}`);
    const panel = page.locator(".method-panel").first();
    await expect(panel).toBeVisible();
    const row = panel.getByRole("button", { name: "How this stage works, and its terms" });
    await expect(row).toHaveCount(1);
    await expect(row).toHaveAttribute("aria-expanded", "false");
    await row.click();
    terms += await panel.locator(".method-glossary").count();
    // The stepper above is the way back; under the stage only the way on, and none after the last.
    await expect(page.locator(".method-steps button")).toHaveCount(stage === "answer" ? 0 : 1);
  }
  expect(terms).toBe(4);
  await expectAccessible(page);
});

/** Whether the stage has a case on this server for the graph under test, by the page's one rule: the showcase's answer
 *  its rule chooses, else a documented case of a graph the server holds with its digest. Where it has none (the small
 *  test graph: its showcase reaches nothing in it), the figure's place says so; the drawing is checked where it has. */
async function stageHasCase(page: Page, stage: "walk" | "bridge"): Promise<boolean> {
  const graphs = ((await (await page.request.get("/api/v1/organisms")).json()) as { organisms: GraphDescription[] })
    .organisms;
  const digests = new Map(graphs.map((g) => [g.organism, g.content_digest]));
  const vocabulary = readVocabulary(
    (await (await page.request.get("/api/v1/vocabulary")).json()) as VocabularyResponse,
  );
  const showcase = (await (
    await page.request.get(`/api/v1/organisms/${data.organism}/showcase`)
  ).json()) as ShowcaseResponse;
  return showcaseCase(stage, showcase, vocabulary) !== null || stageCase(stage, digests) !== null;
}

/** The figure's place where the stage has no case on this server: its statement, and no figure. */
async function noStageCase(page: Page): Promise<void> {
  const figure = page.locator("figure.stage-case");
  await figure.scrollIntoViewIfNeeded();
  await expect(figure.locator(".stage-case__failed")).toContainText("holds no answer of this stage");
  await expect(figure.locator(".stage-fig svg")).toHaveCount(0);
  await expectAccessible(page);
}

test("a stage figure keeps two marks beside it and every other in its Key; the replay is one button at rest", async ({
  page,
}) => {
  await page.goto(`/method?stage=walk&organism=${data.organism}`);
  if (!(await stageHasCase(page, "walk"))) return noStageCase(page);
  const figure = page.locator("figure.stage-case");
  await figure.scrollIntoViewIfNeeded();
  await expect(figure.locator(".stage-fig svg")).toBeVisible();
  // Beside the figure, the two marks the stage is about, those of them it draws (a walk always passes a split or
  // merge; a new version where its path takes one); every mark it draws in the Key's card.
  const drawsVersion = (await figure.locator(".stage-fig .fig-glyph--version").count()) > 0;
  await expect
    .poll(async () =>
      (await figure.locator(".stage-key > .fig-legend li").allTextContents()).map((t) => t.trim()).sort(),
    )
    .toEqual(drawsVersion ? ["a new version", "a split or merge"] : ["a split or merge"]);
  await figure.getByRole("button", { name: /^Key/ }).click();
  const card = page.locator(".figure-key .hovercard__card, .hovercard__card").filter({ hasText: "A gene version" });
  await expect(card).toBeVisible();
  await page.keyboard.press("Escape");
  // A strip of the whole axis only where the figure's window is not that whole axis (the window is named in the
  // drawing's name: "drawn over releases a to b"); the bands named, their releases on pointing.
  const texts = await figure.locator(".stage-fig text").evaluateAll((all) => all.map((t) => t.textContent));
  expect(texts.some((t) => t.startsWith("drawn:"))).toBe(false);
  const graphs = ((await (await page.request.get("/api/v1/organisms")).json()) as { organisms: GraphDescription[] })
    .organisms;
  const releases = graphs.find((g) => g.organism === data.organism)?.releases ?? [];
  const drawnOver = /drawn over releases (\d+) to (\d+)/.exec(
    (await figure.locator(".stage-fig__svg").getAttribute("aria-label")) ?? "",
  );
  expect(drawnOver).not.toBeNull();
  const whole = Number(drawnOver?.[1]) === releases[0] && Number(drawnOver?.[2]) === releases[releases.length - 1];
  await expect(figure.locator(".stage-fig__overview")).toHaveCount(whole ? 0 : 1);
  expect(await figure.locator(".fig-band__range").count()).toBe(0);
  expect(await figure.locator(".stage-fig__band-ranges title").count()).toBeGreaterThan(0);
  // At rest the replay is one button (the site's one replay control); once started, a step back and a step on beside
  // it, and the step it stands on written out (reduced motion: each press moves it one step).
  await page.emulateMedia({ reducedMotion: "reduce" });
  const replay = figure.getByRole("group", { name: "Replay the walk" });
  await expect(replay.getByRole("button")).toHaveCount(1);
  await replay.getByRole("button", { name: "Replay the walk" }).click();
  await expect(replay.getByRole("button", { name: "Next step" })).toBeVisible();
  await expect(replay.getByRole("button", { name: "Previous step" })).toBeVisible();
  await expect(figure.locator(".replay__readout")).toContainText(/^Step 1 of \d+/);
  await expectAccessible(page);
});

test("the bridge list leads with the bridge the answer's path takes, through the id it passes, allowed or refused", async ({
  page,
}, info) => {
  await page.goto(`/method?stage=bridge&organism=${data.organism}`);
  if (!(await stageHasCase(page, "bridge"))) return noStageCase(page);
  const figure = page.locator("figure.stage-case");
  await figure.scrollIntoViewIfNeeded();
  const first = figure.locator(".bridge-checks li").first();
  await expect(first).toContainText("on the answer's path, through");
  // The id it passes is the one the figure draws between the two genes.
  // The id it passes is the one the figure draws between the two genes (labelled where the lanes leave room).
  const labels = figure.locator(".fig-labels text");
  if (!info.project.name.startsWith("phone")) {
    const drawn = ((await labels.last().textContent()) ?? "").trim();
    await expect(first.locator(".bridge-checks__on")).toContainText(drawn);
  }
  const verdicts = await figure.locator(".bridge-checks__verdict").allTextContents();
  expect(verdicts.every((v) => v === "allowed" || v === "refused")).toBe(true);
});
