// Explore's stories against the real server: nothing the reader sees moves while the stories load (the layout shifts
// summed, as the browser reports them); the cases are a specimen sheet, each its answer's path drawing at row scale in
// a box of one height (one baseline a row), the kinds' names on one line, every caution of its answer in view by its
// sentence, its title the one link, the sheet's key (the plate's Key) drawing every mark it names; the replay of the
// journey up close walks the pen step by step, nothing drawn outside the drawing, writes each step as a sentence, then
// its ids, Ensembl's score and the product of the scores so far, and ends on the candidate's score as the api gives
// it.
import { expect, test, type Page } from "@playwright/test";
import type { ShowcaseResponse } from "../src/api/types";
import { isCaseKind } from "../src/lib/home/caseKinds";
import { storiesOf } from "../src/lib/explore/gallery";
import { pythonFloat } from "../src/lib/numbers";
import { data, expectAccessible, shot } from "./helpers";

async function showcaseOf(page: Page, organism: string): Promise<ShowcaseResponse> {
  return (await (await page.request.get(`/api/v1/organisms/${organism}/showcase`)).json()) as ShowcaseResponse;
}

/** The gallery's cases: every case but the journey up close, in the showcase's order. */
const casesOf = (showcase: ShowcaseResponse) =>
  storiesOf(showcase).cases.filter((c) => c.result !== null && isCaseKind(c.kind));

test("Explore: nothing in view moves while the stories load", async ({ page }) => {
  const showcase = await showcaseOf(page, data.organism);
  // A showcase without cases gives the room held for them back once it has come: there is nothing to hold it for.
  test.skip(casesOf(showcase).length === 0, "the server's showcase holds no cases for this graph");
  await page.addInitScript(() => {
    const w = window as unknown as { shifts: number[] };
    w.shifts = [];
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries() as (PerformanceEntry & { value: number; hadRecentInput: boolean })[])
        if (!entry.hadRecentInput) w.shifts.push(entry.value);
    }).observe({ type: "layout-shift", buffered: true });
  });
  await page.goto(`/organisms?organism=${data.organism}`);
  await expect(page.locator(".case").first()).toBeVisible();
  await page.waitForLoadState("networkidle");
  await page.waitForTimeout(1500);
  const cls = await page.evaluate(() =>
    (window as unknown as { shifts: number[] }).shifts.reduce((total, value) => total + value, 0),
  );
  expect(cls).toBeLessThan(0.05);
});

test("Explore: the cases are a specimen sheet: one sketch a card on one baseline a row, every caution in view", async ({
  page,
}, info) => {
  const showcase = await showcaseOf(page, data.organism);
  const cases = casesOf(showcase);
  test.skip(cases.length === 0, "the server's showcase holds no cases for this graph");
  await page.goto(`/organisms?organism=${data.organism}`);
  const cards = page.locator(".case");
  await expect(cards).toHaveCount(cases.length);
  // Each card one drawing (its answer's path, or the life of a gene that answers nothing), in a box of one height.
  await expect(page.locator(".case__drawing svg.sketch")).toHaveCount(cases.length);
  const heights = await page
    .locator(".case__drawing")
    .evaluateAll((boxes) => boxes.map((b) => Math.round(b.getBoundingClientRect().height)));
  expect(new Set(heights).size).toBe(1);
  // The cards of a row start and end together; their sketches share one baseline and their kinds' names one line.
  const rows = await cards.evaluateAll((els) =>
    els.map((e) => {
      const r = e.getBoundingClientRect();
      const t = e.querySelector(".case__title")?.getBoundingClientRect();
      const d = e.querySelector(".case__drawing")?.getBoundingClientRect();
      return [Math.round(r.top), Math.round(r.bottom), Math.round(t?.top ?? 0), Math.round(d?.bottom ?? 0)];
    }),
  );
  const byRow = new Map<number, number[][]>();
  for (const box of rows) byRow.set(box[0] ?? 0, [...(byRow.get(box[0] ?? 0) ?? []), box]);
  for (const row of byRow.values()) {
    expect(new Set(row.map((b) => b[1])).size).toBe(1);
    expect(new Set(row.map((b) => b[2])).size).toBe(1);
    expect(new Set(row.map((b) => b[3])).size).toBe(1);
  }
  // No frame: a card is no box.
  const framed = await cards.evaluateAll(
    (els) =>
      els.filter((e) => {
        const st = getComputedStyle(e);
        return st.borderTopWidth !== "0px" || st.boxShadow !== "none" || st.backgroundColor !== "rgba(0, 0, 0, 0)";
      }).length,
  );
  expect(framed).toBe(0);
  // Every caution of each card's answer stands on the card by its sentence, none folded.
  for (const [i, c] of cases.entries()) {
    const cautions = (c.result?.cautions ?? []).filter((x) => x.tone !== "note");
    await expect(cards.nth(i).locator(".case__cautions .case__caution")).toHaveCount(cautions.length);
  }
  // A card is its drawing, its kind and one line; its title is its one link and nothing on it opens anything else.
  const first = cards.first();
  await expect(first.locator(".case__line")).toContainText(cases[0]?.query.identifier ?? "-");
  await expect(first.locator("a")).toHaveCount(1);
  await expect(first.locator("button, [aria-expanded]")).toHaveCount(0);
  // The sheet is one plate, its signature line the request it was drawn from; its Key each mark beside its word.
  const plate = page.locator(".home-cases figure.plate");
  await expect(plate.locator(".plate__request")).toHaveText(`GET /api/v1/organisms/${data.organism}/showcase`);
  await plate.getByRole("button", { name: "Key" }).click();
  // Each open Key a region named by its figure's claim (Keys opened stay open for the visit: the names stay unique).
  const key = plate.getByRole("region", { name: /^Key of the figure: / });
  await expect(key.locator(".fig-legend li")).not.toHaveCount(0);
  expect(await key.locator(".fig-legend li").count()).toBe(await key.locator(".fig-legend li svg").count());
  await page.keyboard.press("Escape");
  await expectAccessible(page);
  await shot(page, info, "45-explore-cases");
});

test("Explore: the replay writes the product of the scores so far and ends on the candidate's score", async ({
  page,
}) => {
  const showcase = await showcaseOf(page, data.organism);
  const lineage = showcase.cases.find((c) => c.kind === "lineage" && c.result);
  test.skip(!lineage?.result, "the server's showcase holds no journey up close for this graph");
  const best = lineage?.result?.candidates.find((c) => c.best);
  await page.goto(`/organisms?organism=${data.organism}`);
  // At rest the replay is one button; started, it steps on with Next.
  await page.emulateMedia({ reducedMotion: "reduce" });
  // Its claim is one phrase, without a full stop; a fact about the showcase stands in its More.
  await expect(page.locator(".hero-figure .plate__claim")).toHaveText(
    "The best path's gene versions over their releases",
  );
  const play = page.getByRole("button", { name: "Replay the path" });
  await play.scrollIntoViewIfNeeded();
  await play.click();
  const next = page.getByRole("button", { name: "Next step" });
  // The step in hand (the readout holds every step's words, the others unseen, so its room never changes).
  const readout = page.locator(".replay__readout .replay__state:not(.replay__state--room)");
  const room = await page.locator(".replay__readout").evaluate((e) => Math.round(e.getBoundingClientRect().height));
  let scored = false;
  // The journey is the site's one path drawing at its full scale.
  await expect(page.locator(".upclose__drawing svg.pd--full")).toHaveCount(1);
  while (await next.isEnabled()) {
    await next.click();
    // A sentence first, then the step's ids and values.
    // (the last press reaches the answer, said in its own sentence)
    await expect(readout.locator(".replay__words")).toContainText(/^(Step \d+ of \d+\. |The answer at release \d+)/);
    const values = (await readout.locator(".replay__values").textContent()) ?? "";
    if (/ · Ensembl's score \d/.test(values)) {
      expect(values).toMatch(/product so far \d\.\d+/);
      scored = true;
    }
  }
  expect(scored).toBe(true);
  expect(await page.locator(".replay__readout").evaluate((e) => Math.round(e.getBoundingClientRect().height))).toBe(
    room,
  );
  await expect(readout.locator(".replay__words")).toContainText(
    "Its score is the product of Ensembl's scores along the path.",
  );
  // The candidate's score as the api gives it: written whole, or cut for reading with the whole one press away.
  const score = pythonFloat(best?.score ?? 0);
  const cut = readout.locator(".replay__exact-button");
  if (await cut.count()) {
    await cut.click();
    await expect(page.locator(".replay__exact .hovercard__card")).toContainText(score);
  } else await expect(readout.locator(".replay__values")).toContainText(score);
});

test("Explore: the replay is the pen alone, at the step in hand, and draws nothing outside the plot", async ({
  page,
}) => {
  const showcase = await showcaseOf(page, data.organism);
  const lineage = showcase.cases.find((c) => c.kind === "lineage" && c.result);
  test.skip(!lineage?.result, "the server's showcase holds no journey up close for this graph");
  await page.goto(`/organisms?organism=${data.organism}`);
  const play = page.getByRole("button", { name: "Replay the path" });
  await play.scrollIntoViewIfNeeded();
  await play.click();
  await page.getByRole("button", { name: "Pause" }).click();
  const next = page.getByRole("button", { name: "Next step" });
  for (let i = 0; i < 3 && (await next.isEnabled()); i++) await next.click();
  await page.waitForTimeout(1800);
  // One mark: no veil, no cursor, no ring.
  await expect(page.locator(".replay__veil, .replay__cursor, .replay__ring")).toHaveCount(0);
  const outside = await page.locator(".upclose__drawing svg.pd").evaluate((svg) => {
    const box = svg.getBoundingClientRect();
    // Every mark drawn now (a shape shown, not a group nor a part of the pen at rest, unseen).
    const seen = (e: Element) => {
      for (let p: Element | null = e; p && p !== svg; p = p.parentElement)
        if (getComputedStyle(p).opacity === "0" || getComputedStyle(p).visibility === "hidden") return false;
      return true;
    };
    return [...svg.querySelectorAll(":is(path, line, circle, rect)")]
      .filter(seen)
      .map((e) => ({ e, r: e.getBoundingClientRect() }))
      .filter(({ r }) => r.width > 0 || r.height > 0)
      .filter(
        ({ r }) => r.left < box.left - 1 || r.right > box.right + 1 || r.top < box.top - 1 || r.bottom > box.bottom + 1,
      )
      .map(({ e }) => e.getAttribute("class") ?? e.tagName);
  });
  expect(outside).toEqual([]);
});
