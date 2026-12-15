// The Method page holds still and plays only on a press: nothing moves after its first paint on any of its views (a
// layout shift under 0.05 at a laptop's and a phone's size); the notice that the api's vocabulary could not be read
// never shows while it is being read; the play draws the answer its stated rule chooses (or each act's own case where
// the graph has none), opens an act finished from the address, plays act after act within 14 s by the animations' own
// timing, pauses on a press, and steps act by act under reduced motion; the first screen stays within its words. Its
// figures of accuracy say no more than their lines, place each dot at its wrong share, and keep every target
// accessible.
import { expect, test, type Page } from "@playwright/test";
import type { GraphDescription, ShowcaseResponse, VocabularyResponse } from "../src/api/types";
import { BENCHMARKS, familyLines, judged, wrongPosition } from "../src/lib/benchmarks";
import { showcaseCase } from "../src/lib/method/cases";
import { ACT_GAP_MS, ACTS, playOrder } from "../src/lib/method/play";
import { actPlaces } from "../src/lib/method/stageActs";
import { organismName } from "../src/lib/organismNames";
import { readVocabulary } from "../src/lib/vocabulary";
import { data, expectAccessible, journeysAnswered, NO_JOURNEY_ANSWERED } from "./helpers";

/** The answers of a showcase that pass every act: those a play plays first (`playOrder`). */
const playable = (showcase: Parameters<typeof playOrder>[0]) => playOrder(showcase).filter((p) => !p.lacks.length);

const VIEWS = [
  "/method",
  "/method?stage=walk",
  "/method?stage=link",
  "/method?stage=decide",
  "/method?stage=answer",
  "/method?accuracy=family",
];

async function graphsOf(page: Page): Promise<GraphDescription[]> {
  return ((await (await page.request.get("/api/v1/organisms")).json()) as { organisms: GraphDescription[] }).organisms;
}

async function showcaseOf(page: Page, organism: string): Promise<ShowcaseResponse> {
  return (await (await page.request.get(`/api/v1/organisms/${organism}/showcase`)).json()) as ShowcaseResponse;
}

/** Whether the plate draws an answer on this server (the small test graph's showcase reaches nothing in it: the plate
 *  then says that nothing is drawn, and draws nothing). */
async function drawsAnAnswer(page: Page): Promise<boolean> {
  await expect(page.locator("svg.pd--full").or(page.locator(".play__waiting:not(:empty)"))).toBeVisible();
  if (await page.locator("svg.pd--full").count()) return true;
  await expect(page.locator(".play__waiting")).toContainText(
    "No answer of this graph's showcase travels between two releases: nothing is drawn.",
  );
  await expect(page.locator(".play__own")).toHaveCount(0);
  await expectAccessible(page);
  return false;
}

/** The animations of the play's plate (the pen's), and the moment the last of them ends. */
async function plateAnimations(page: Page): Promise<{ count: number; end: number }> {
  return page.evaluate(() => {
    const svg = document.querySelector("svg.pd--full");
    const own = document.getAnimations().filter((a) => {
      const target = (a.effect as KeyframeEffect | null)?.target;
      return target instanceof Element && svg?.contains(target);
    });
    const ends = own.map((a) => {
      const t = a.effect?.getTiming();
      return (t?.delay ?? 0) + Number(t?.duration ?? 0);
    });
    return { count: own.length, end: ends.length ? Math.max(...ends) : 0 };
  });
}

/** The words of the page's own content in the first viewport (the masthead and the footer apart): every run of
 *  characters between spaces that holds a letter or a digit, visible to a sighted reader, an axis counted as its two
 *  ends. */
async function firstScreenWords(page: Page): Promise<number> {
  return page.evaluate(() => {
    const root = document.querySelector("main") ?? document.body;
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    let words = 0;
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const parent = node.parentElement;
      if (!parent || parent.closest(".visually-hidden, [aria-hidden='true'] title, header.mast, footer.foot")) continue;
      // An axis counts as its two ends, however many ticks it labels (an axis's ticks are one number).
      if (parent.closest(".fig-axis")) continue;
      const style = getComputedStyle(parent);
      if (style.visibility === "hidden" || style.display === "none") continue;
      const range = document.createRange();
      range.selectNodeContents(node);
      const r = range.getBoundingClientRect();
      if (r.width === 0 || r.height === 0 || r.top >= innerHeight || r.bottom <= 0) continue;
      words += (node.textContent ?? "").split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;
    }
    return words + 2 * root.querySelectorAll(".play__rule .fig-axis").length;
  });
}

test.describe("the Method page holds still", () => {
  for (const [width, height] of [
    [1440, 900],
    [390, 844],
  ] as const) {
    test(`no layout shift over 0.05 and no false notice, at ${String(width)}×${String(height)}`, async ({
      page,
    }, info) => {
      test.skip(!info.project.name.startsWith("desktop-light"), "the sizes are set here");
      test.skip(!(await journeysAnswered(page.request, data.organism)), NO_JOURNEY_ANSWERED);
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

test("the play draws the answer its rule chooses, or each act's own case, and opens each act finished", async ({
  page,
}, info) => {
  test.skip(!info.project.name.startsWith("desktop-light"), "the rule is the same at every size");
  const graphs = await graphsOf(page);
  const vocabulary = readVocabulary(
    (await (await page.request.get("/api/v1/vocabulary")).json()) as VocabularyResponse,
  );
  for (const graph of graphs) {
    const showcase = await showcaseOf(page, graph.organism);
    const [played] = playable(showcase);
    for (const act of ACTS) {
      await page.goto(`/method?stage=${act}&organism=${graph.organism}`);
      const plate = page.locator("figure.play");
      if (!(await drawsAnAnswer(page))) continue;
      // The act named by the address is the act in hand, finished: no animation runs, nothing of the pen shows.
      await expect(
        page.getByRole("tablist", { name: "The acts of the play" }).getByRole("tab", { selected: true }),
      ).toHaveAttribute("data-act", act);
      expect((await plateAnimations(page)).count, `${graph.organism} ${act}: nothing plays on arrival`).toBe(0);
      await expect(page.locator("svg.pd--full")).not.toHaveAttribute("data-pen-state", /./);
      // The act's step is ringed (where it names one), and at Decide the runner-up is drawn strong.
      const drawnResult = played?.result ?? showcaseCase(act, showcase, vocabulary)?.result;
      const place = drawnResult ? actPlaces(drawnResult)?.[act] : undefined;
      if (place?.step !== null && place?.step !== undefined)
        await expect(page.locator("svg.pd--full .pd-ring")).toHaveCount(1);
      if (place?.candidate !== null && place?.candidate !== undefined) {
        // The runner-up, where the drawing draws it (the best six, then a count), stands strong.
        const runner = page.locator(`svg.pd--full [data-candidate="${String(place.candidate)}"]`);
        if (await runner.count()) await expect(runner).toHaveClass(/pd-candidate--strong/);
      }
      if (played) {
        await expect(plate.locator("figcaption")).toContainText(played.result.query_id);
        await expect(page.locator(".play__own")).toHaveCount(0);
      } else {
        // No answer of this graph passes every act: each act on its own case, said in one line.
        await expect(page.locator(".play__own")).toContainText("each act is drawn on its own case");
        // Every act's case is of the graph in view: its request is that graph's showcase, and no other graph is named.
        const own = showcaseCase(act, showcase, vocabulary);
        if (own)
          await expect(page.locator("svg.pd--full")).toHaveAttribute("aria-label", new RegExp(own.query.identifier));
        await expect(plate.locator(".plate__request")).toContainText(`/organisms/${graph.organism}/showcase`);
        for (const other of graphs.filter((g) => g.organism !== graph.organism))
          await expect(page.locator(".method-play")).not.toContainText(organismName(other.organism));
      }
    }
  }
});

test("Continue after a step draws the act chosen and plays on; a hidden tab pauses the play", async ({
  page,
}, info) => {
  test.skip(!info.project.name.startsWith("desktop-light"), "the play's state is the same at every size");
  test.setTimeout(90_000);
  const graphs = await graphsOf(page);
  let organism: string | null = null;
  for (const g of graphs) if (playable(await showcaseOf(page, g.organism)).length) organism ??= g.organism;
  test.skip(organism === null, "no graph of this server plays one answer");
  await page.goto(`/method?organism=${organism ?? ""}`);
  await drawsAnAnswer(page);
  const transport = page.getByRole("group", { name: "Play the answer" });
  await transport.getByRole("button", { name: "Play", exact: true }).click();
  await expect(page).toHaveURL(/stage=walk/, { timeout: 10_000 });
  await transport.getByRole("button", { name: "Pause" }).click();
  // The acts are tabs: one chosen during a play shows that act, paused; Continue plays on from it.
  await page.getByRole("tablist", { name: "The acts of the play" }).getByRole("tab", { name: "Read" }).click();
  await expect(page).not.toHaveURL(/stage=/);
  await expect(transport.getByRole("button", { name: /^(Previous|Next)/ })).toHaveCount(0);
  await transport.getByRole("button", { name: "Continue" }).click();
  // Read is drawn again by the pen, then the play goes on.
  await expect.poll(async () => (await plateAnimations(page)).count, { timeout: 5000 }).toBeGreaterThan(0);
  await expect(page).toHaveURL(/stage=walk/, { timeout: 10_000 });
  // The tab hidden: the play pauses where it stands, and the button offers to go on.
  await page.evaluate(() => {
    Object.defineProperty(document, "visibilityState", { value: "hidden", configurable: true });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  const at = new URL(page.url()).searchParams.get("stage");
  await page.waitForTimeout(4000);
  expect(new URL(page.url()).searchParams.get("stage")).toBe(at);
  await expect(transport.getByRole("button", { name: /^(Continue|Play)$/ })).toHaveAttribute("aria-pressed", "false");
});

test("Play runs only on a press, act after act, within 14 s by its own timing; a press pauses", async ({
  page,
}, info) => {
  test.skip(!info.project.name.startsWith("desktop"), "once per theme");
  test.setTimeout(90_000);
  await page.goto(`/method?organism=${data.organism}`);
  if (!(await drawsAnAnswer(page))) return;
  await page.waitForTimeout(800);
  expect((await plateAnimations(page)).count, "nothing plays on arrival").toBe(0);
  const transport = page.getByRole("group", { name: "Play the answer" });
  await expect(transport.getByRole("button")).toHaveCount(1);
  await transport.getByRole("button", { name: "Play", exact: true }).click();
  // One draw of the walk, held at each act's place, from its animations' own timing; then the pause between acts.
  const lengths: number[] = [];
  for (const act of ACTS) {
    await expect(page).toHaveURL(act === "read" ? /\/method(\?(?!.*stage=)|$)/ : new RegExp(`stage=${act}`));
    await expect.poll(async () => (await plateAnimations(page)).count, { timeout: 5000 }).toBeGreaterThan(0);
    lengths.push((await plateAnimations(page)).end);
    if (act === "walk") {
      // A press pauses the play where it stands; another goes on.
      await transport.getByRole("button", { name: "Pause" }).click();
      await page.waitForTimeout(ACT_GAP_MS * 2);
      await expect(page).toHaveURL(/stage=walk/);
      await transport.getByRole("button", { name: "Continue" }).click();
    }
    if (act !== "answer") await expect(page).not.toHaveURL(new RegExp(`stage=${act}\\b`), { timeout: 5000 });
  }
  const whole = Math.max(...lengths) + (ACTS.length - 1) * ACT_GAP_MS;
  expect(whole, `the play's whole length (${lengths.join(", ")} ms of draws)`).toBeLessThanOrEqual(14_000);
  // At the end the transport stands at rest; another answer that fits the rule is offered where there is one.
  await expect(transport.getByRole("button", { name: "Play", exact: true })).toBeVisible({ timeout: 5000 });
  // (Where no answer passes every act, each act plays its own case and no other journey is offered.)
  const showcase = await showcaseOf(page, data.organism);
  const order = playOrder(showcase);
  const offered = playable(showcase).length > 0 && order.length > 1;
  await expect(page.getByRole("button", { name: "Play another journey" })).toHaveCount(offered ? 1 : 0);
  await expectAccessible(page);
});

test("where each act has its own case, Play plays every act and the line names the graph in view", async ({
  page,
}, info) => {
  test.skip(!info.project.name.startsWith("desktop-light"), "the rule is the same at every size");
  test.setTimeout(180_000);
  for (const graph of await graphsOf(page)) {
    if (playable(await showcaseOf(page, graph.organism)).length) continue;
    await page.goto(`/method?organism=${graph.organism}`);
    if (!(await drawsAnAnswer(page))) continue;
    // The line names the graph in view, whichever graph an act's case is of.
    const line = `The showcase of the ${organismName(graph.organism)} graph`;
    await expect(page.locator(".play__own")).toContainText(line);
    const transport = page.getByRole("group", { name: "Play the answer" });
    await transport.getByRole("button", { name: "Play", exact: true }).click();
    for (const act of ACTS.slice(1)) await expect(page).toHaveURL(new RegExp(`stage=${act}`), { timeout: 15_000 });
    await expect(transport.getByRole("button", { name: "Play", exact: true })).toBeVisible({ timeout: 15_000 });
    await expect(page.locator(".play__own")).toContainText(line);
  }
});

test("under reduced motion Play reads Next act and each press shows the next act finished", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto(`/method?organism=${data.organism}`);
  if (!(await drawsAnAnswer(page))) return;
  const next = page.getByRole("group", { name: "Play the answer" }).getByRole("button", { name: "Next act" });
  await next.click();
  await expect(page).toHaveURL(/stage=walk/);
  expect((await plateAnimations(page)).count).toBe(0);
  await next.click();
  await expect(page).toHaveURL(/stage=link/);
  await expectAccessible(page);
});

test("the plate is one tab stop whose arrow keys move along what is drawn; the first screen keeps its words", async ({
  page,
}, info) => {
  await page.goto(`/method?stage=answer&organism=${data.organism}`);
  const svg = page.locator("svg.pd--full");
  const drawn = await drawsAnAnswer(page);
  if (drawn) {
    await expect(svg).toHaveAttribute("tabindex", "0");
    await svg.focus();
    await page.keyboard.press("ArrowRight");
    await expect(page.getByRole("tooltip")).toBeVisible();
    const first = await page.getByRole("tooltip").innerText();
    await page.keyboard.press("ArrowRight");
    await expect(page.getByRole("tooltip")).not.toHaveText(first);
    await page.keyboard.press("Escape");
    await expect(page.getByRole("tooltip")).toHaveCount(0);
  }
  // The acts are one row of tabs in the tab row's look; the arrow keys, Home and End choose; the act in hand's three
  // rows are closed.
  const acts = page.getByRole("tablist", { name: "The acts of the play" });
  await expect(acts.getByRole("tab")).toHaveCount(5);
  await expect(acts).toHaveClass(/tabs__list/);
  await acts.getByRole("tab", { selected: true }).focus();
  await page.keyboard.press("Home");
  await expect(acts.getByRole("tab", { selected: true })).toHaveText("Read");
  await expect(acts.getByRole("tab", { name: "Read" })).toBeFocused();
  for (const row of ["This act up close", "How it works", "Its terms"])
    await expect(page.getByRole("button", { name: row })).toHaveAttribute("aria-expanded", "false");
  // The first screen at arrival: the page's own words within the budget of its size.
  await page.goto(`/method?organism=${data.organism}`);
  await drawsAnAnswer(page);
  const phone = info.project.name.startsWith("phone");
  // The first-sight limit of words (140 at a laptop's size with the masthead's 15, 70 on a phone): the drawing's own
  // labels (its lanes' ids, its candidates) count, as the counting rule counts them; the limit decides whether a screen
  // is over.
  expect(await firstScreenWords(page)).toBeLessThanOrEqual(phone ? 70 : 125);
  await expectAccessible(page);
});

test("each family's dot of every organism stands at its wrong share; the organism in view is the one in ink", async ({
  page,
}, info) => {
  test.skip(info.project.name.startsWith("phone"), "the places are measured at a laptop's width");
  // The organism in view is the one asked where the server holds it, else the graph's own (the cut graph's server
  // holds the pig alone).
  const held = (
    (await (await page.request.get("/api/v1/organisms")).json()) as { organisms: { organism: string }[] }
  ).organisms.map((o) => o.organism);
  for (const asked of [data.organism, "homo_sapiens"]) {
    const organism = held.includes(asked) ? asked : data.organism;
    await page.goto(`/method?organism=${asked}#accuracy`);
    const plate = page.locator("figure.rates");
    await plate.scrollIntoViewIfNeeded();
    await expect(plate.locator(".rates__dot").first()).toBeVisible();
    await page.waitForTimeout(600);
    // No dot's place is animated: only its opacity, once.
    const moved = await page.evaluate(() =>
      document
        .getAnimations()
        .map((a) => a.effect as KeyframeEffect | null)
        .filter((e) => e?.target instanceof Element && e.target.classList.contains("rates__dot"))
        .flatMap((e) => (e?.getKeyframes() ?? []).flatMap((k) => Object.keys(k)))
        .filter((k) => !["offset", "easing", "composite", "opacity", "computedOffset"].includes(k)),
    );
    expect(moved).toEqual([]);
    // A line per family, D's a line per part under the part's own name.
    for (const first of BENCHMARKS.families.flatMap((f) => familyLines(f))) {
      const title = first.name;
      const row = plate.locator("tbody tr", { hasText: title });
      for (const [o, counts] of first.rows) {
        const at = wrongPosition(judged(counts).wrongShare) ?? 0;
        const measured = await row.evaluate(
          (tr, { wrong, n }) => {
            const track = tr.querySelector(".rates__track")?.getBoundingClientRect();
            const dots = [...tr.querySelectorAll<HTMLElement>(".rates__dot")];
            const mine = dots.find((d) =>
              (d.getAttribute("aria-label") ?? "").includes(`${wrong} wrong of ${n} judged`),
            );
            if (!track || !mine) return null;
            const r = mine.getBoundingClientRect();
            return (r.left - track.left) / (track.width - 9);
          },
          {
            wrong: counts.wrong.toLocaleString("en").replace(/,/g, " "),
            n: (counts.right + counts.wrong).toLocaleString("en").replace(/,/g, " "),
          },
        );
        expect(measured, `${title}, ${o}`).not.toBeNull();
        expect(Math.abs((measured ?? 0) - at), `${title}, ${o}`).toBeLessThan(0.02);
      }
      // No dot whose share is not none stands at the axis's floor without its arrow.
      const bare = await row.evaluate(
        (tr) =>
          [...tr.querySelectorAll<HTMLElement>(".rates__dot")].filter(
            (d) =>
              d.style.getPropertyValue("--at") === "0" &&
              !d.classList.contains("rates__dot--none") &&
              !d.classList.contains("rates__dot--below") &&
              !(d.getAttribute("aria-label") ?? "").includes(" 0 wrong of "),
          ).length,
      );
      expect(bare, `${title}: a dot at the floor without its arrow`).toBe(0);
      // The organism in view is the dot in ink.
      if (first.rows.has(organism)) await expect(row.locator(".rates__dot--own")).toHaveCount(1);
    }
    // What a truth read from Ensembl's history tests stands on the surface, without a gesture, with C's truth and the
    // limitation that sizes it; the benchmarks' whole sentence is the hint of "the history".
    await expect(page.locator(".rates__history")).toBeVisible();
    await expect(page.locator(".rates__history")).toContainText(
      "It tests IDTrack's use of the history, not the history.",
    );
    await expect(page.locator(".rates__history")).toContainText("C's truth is Ensembl's cross-references");
    await expect(page.locator(".rates__history a")).toHaveText(/^limitation \d+\s*↗$/);
  }
  await page.getByRole("tab", { name: "Each family whole" }).click();
  await expect(page.locator(".rates__history")).toBeVisible();
});

test("the accuracy's matrix and the server's data are accessible: targets of 24 px, names that begin with their text", async ({
  page,
}) => {
  await page.goto("/method#accuracy");
  await page.getByRole("button", { name: "Every family in every organism" }).click();
  const rates = page.locator(
    ".accuracy__table--all .accuracy__rate--rounded, .accuracy__table--all .accuracy__judged-button",
  );
  await expect(rates.first()).toBeVisible();
  // Measured once the row has settled (its opening moves it, and a box read mid-way is scaled).
  await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== "running"));
  for (const box of await rates.evaluateAll((all) => all.map((b) => b.getBoundingClientRect().height)))
    expect(box).toBeGreaterThanOrEqual(24);
  await expectAccessible(page);
  await page.goto("/method?about=data");
  // A digest's twelve characters stand in the cell; its whole is its hint's note and its Copy button.
  const digest = page.locator(".cell-digest__short").first();
  await expect(digest).toBeVisible();
  expect((await digest.innerText()).trim()).toMatch(/^[0-9a-f]{12}$/);
  await expectAccessible(page);
});

test("a family's card says first against which truth, and fits inside itself", async ({ page }) => {
  await page.goto("/method?organism=sus_scrofa#accuracy");
  // A family by its title; D, measured in parts on the tree, by a part's name.
  for (const family of ["A, history travel", "D4, mixed lists"]) {
    // The family's (i) is a hint: its note shows on the keyboard's focus.
    await page.getByRole("img", { name: `What ${family} is judged against` }).focus();
    const card = page.getByRole("tooltip");
    await expect(card).toContainText(/^Truth: /);
    expect(await card.evaluate((c) => c.scrollWidth <= c.clientWidth + 1)).toBe(true);
    await page.keyboard.press("Escape");
    await expect(page.getByRole("tooltip")).toHaveCount(0);
  }
});

test("the weakest part is named by what its own lines ask: pig's handoff 66 to 67, the ids born at 67", async ({
  page,
}) => {
  await page.goto("/method?accuracy=family");
  // A cell holds one rate and its dot; the counts and the weakest part are one fold a family, nothing opening inside.
  await expect(page.locator(".bench__cell .bench__hard")).toHaveCount(0);
  // The family's two folds are rows of the column's width, one under the other (never side by side, a tab row's look).
  await expect(page.locator(".bench__folds").first()).toBeVisible();
  const rows = await page
    .locator(".bench__folds")
    .first()
    .locator(":scope > .expandable")
    .evaluateAll((els) => els.map((e) => e.getBoundingClientRect()).map((r) => [r.left, r.width, r.top]));
  expect(rows).toHaveLength(2);
  expect(rows[0]?.[0]).toBe(rows[1]?.[0]);
  expect(rows[0]?.[1]).toBe(rows[1]?.[1]);
  expect(rows[1]?.[2] ?? 0).toBeGreaterThan(rows[0]?.[2] ?? 0);
  await page.getByRole("button", { name: "Counts and the weakest parts" }).first().click();
  const fold = page.getByRole("region", { name: "Counts and the weakest parts" }).first();
  await expect(fold.locator(".expandable__summary, summary")).toHaveCount(0);
  await expect(page.locator(".bench__hard").first()).toContainText(
    "the handoff 66 to 67 (Sscrofa9 to Sscrofa10.2), ids born at 67",
  );
});

test("other tools: the caution first, then the tools' panel; the comparison's limits as IDTrack's documentation states them", async ({
  page,
}) => {
  await page.goto("/method?accuracy=tools");
  const caution = page.getByRole("note").filter({ hasText: "Not a ranking of the tools." });
  const panel = page.getByRole("region", { name: "The same lines asked of other tools" });
  await expect(caution).toBeVisible();
  // No letters: each view holds one figure, and the claim names the axis it shares in words.
  await expect(page.locator("#accuracy .panel-letter")).toHaveCount(0);
  await expect(panel.locator(".plate__claim")).toHaveText(
    "The tools' and IDTrack's disagreement shares, on the families' axis",
  );
  const [a, b] = await Promise.all([caution.boundingBox(), panel.boundingBox()]);
  expect((a?.y ?? 0) < (b?.y ?? 0)).toBe(true);
  // How g is read and the comparison's limits as IDTrack's documentation states them: one fold, flat inside.
  await page.getByRole("button", { name: "How it is read, and its limits" }).click();
  const limits = page.getByRole("region", { name: "How it is read, and its limits" });
  for (const head of ["The limits of this comparison", "When another tool is the better choice"])
    await expect(limits.getByRole("heading", { name: head })).toBeVisible();
  await expect(limits.locator("table.tools-limits__table")).toBeVisible();
  await expect(limits.locator(".expandable__summary, summary")).toHaveCount(0);
  // The tasks are five rows that open; under a tool's name, what the reading found truly wrong; one gesture from it,
  // IDTrack's own wrong lines on the same row.
  await expect(page.locator(".tool-tasks > li")).toHaveCount(5);
  await page.getByRole("button", { name: /^c a symbol or name/ }).click();
  await expect(page.locator(".tools__truly").first()).toContainText(/^of these, \d+\s% truly wrong$/);
  await expect(page.locator("table.tools").first()).toContainText("Disagrees / judged, log scale");
  await expect(page.locator(".tools__reading--idtrack").first()).toContainText("IDTrack on these lines");
});

test("each act's rows: up close its own figure, the bridges considered led by the answer's, the criteria in its terms", async ({
  page,
}) => {
  await page.goto(`/method?stage=link&organism=${data.organism}`);
  await drawsAnAnswer(page);
  await page.getByRole("button", { name: "This act up close" }).click();
  const first = page.locator(".bridge-checks li").first();
  if (await first.count()) {
    await expect(first).toContainText("on the answer's path, through");
    const verdicts = await page.locator(".bridge-checks__verdict").allTextContents();
    expect(verdicts.every((v) => v === "allowed" || v === "refused")).toBe(true);
  }
  for (const act of ["read", "walk", "answer"]) {
    await page.goto(`/method?stage=${act}&organism=${data.organism}`);
    await page.getByRole("button", { name: "Its terms" }).click();
    await expect(page.locator(".method-glossary")).toHaveCount(1);
  }
  await expectAccessible(page);
});

test("the three Keys of How often it is right name marks only: every entry its mark beside its words", async ({
  page,
}) => {
  for (const view of ["/method#accuracy", "/method?accuracy=family#accuracy", "/method?accuracy=tools#accuracy"]) {
    await page.goto(view);
    const plate = page.locator("#accuracy figure.plate").first();
    await plate.scrollIntoViewIfNeeded();
    const key = plate.getByRole("button", { name: "Key" });
    if ((await key.getAttribute("aria-expanded")) !== "true") await key.click();
    const entries = plate.locator(".plate__legend .fig-legend > li");
    expect(await entries.count(), view).toBeGreaterThan(1);
    // Each entry begins with its mark: a swatch drawn (an svg or a shape of the figure), never a sentence alone.
    const bare = await entries.evaluateAll(
      (lis) =>
        lis.filter(
          (li) =>
            !li.firstElementChild ||
            (li.firstElementChild.tagName === "SPAN" &&
              !li.firstElementChild.querySelector("*") &&
              li.firstElementChild.textContent.trim().length > 0),
        ).length,
    );
    expect(bare, view).toBe(0);
  }
});

test("Read up close: the typed string and its quotation marks stand on one line at a desktop's width", async ({
  page,
}, info) => {
  test.skip(!info.project.name.startsWith("desktop"), "a desktop's width");
  test.skip(!(await journeysAnswered(page.request, data.organism)), NO_JOURNEY_ANSWERED);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`/method?stage=read&organism=${data.organism}`);
  await page.getByRole("button", { name: "This act up close" }).click();
  const typed = page.locator(".read-fig__typed");
  await expect(typed).toBeVisible();
  const lines = await typed.evaluate((e) => {
    const h = e.getBoundingClientRect().height;
    return h / parseFloat(getComputedStyle(e).lineHeight);
  });
  expect(lines).toBeLessThan(1.5);
});
