// The home's second plate (DESIGN.md, "The home"): a release turned to on the dial, and what each way of working makes of
// it; and under it the example as code and in a paper.
import { expect, test, type Page } from "@playwright/test";
import { DRAWN, type Way } from "../src/lib/ways/drawn";
import { readingAt } from "../src/lib/ways/readings";
import { expectAccessible, isPhone, shot, WITHOUT_SCRIPT } from "./helpers";

const WAYS: readonly Way[] = ["one", "list", "two", "name", "organism", "change"];
const claims = (release: number) => WAYS.map((way) => readingAt(way, release).claim);

/** Whether the server holds the graph the examples are of. */
async function holdsExamples(page: Page): Promise<boolean> {
  const graph = await page.request.get(`/api/v1/organisms/${DRAWN.organism_name}`);
  return graph.ok() && ((await graph.json()) as { content_digest: string }).content_digest === DRAWN.checked_on;
}

/** The plate once its code has come (what the page brought holds its place until then), its dial in view, turned to
 *  the last release. */
async function plate(page: Page) {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await expect(page.locator("[data-way]")).toHaveCount(6, { timeout: 60_000 });
  const slider = page.getByRole("slider", { name: "Release of Ensembl" });
  await expect(async () => {
    await slider.press("End");
    await expect(slider).toHaveAttribute("aria-valuetext", /^release 116,/, { timeout: 200 });
  }).toPass();
  return { claimed: page.locator(".years__claim"), slider };
}

test.describe("without a script", () => {
  test.use(WITHOUT_SCRIPT);
  test("the plate stands in the page the server sends, with every reading and where it leads", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("heading", { name: "When was your gene list written?" })).toBeVisible();
    await expect(page.locator(".years__claim")).toHaveText(claims(84));
    await expect(page.locator(".years__name")).toHaveText([
      "One identifier",
      "A list",
      "Several lists",
      "A gene or name",
      "An organism",
      "How IDs change",
    ]);
    await expect(page.locator(".years__drawing svg").first()).toBeVisible();
  });
});

test("one turn of the dial moves all six readings, by the keys, by a drag and by a drawing", async ({ page }, info) => {
  const { claimed, slider } = await plate(page);
  await expect(claimed).toHaveText(claims(116));
  await slider.press("Home");
  await expect(claimed).toHaveText(claims(48));
  await expectAccessible(page);
  await shot(page, info, "02-years");
  test.skip(isPhone(info), "a mouse");
  const drawing = page.locator(".years__drawing--two");
  await drawing.scrollIntoViewIfNeeded();
  const box = await drawing.boundingBox();
  if (!box) throw new Error("no drawing");
  await page.mouse.move(box.x + box.width * 0.9, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.4, box.y + box.height / 2, { steps: 6 });
  await page.mouse.up();
  await expect(claimed).toHaveText(claims(DRAWN.releases[Math.floor(0.4 * DRAWN.releases.length)] ?? 0));
});

test("at every release nothing moves, no word lies on another, and the post runs through none", async ({ page }) => {
  test.setTimeout(120_000);
  const { slider } = await plate(page);
  await slider.press("Home");
  const heights = new Set<string>();
  const [crossed, met]: [string[], string[]] = [[], []];
  for (const release of DRAWN.releases) {
    await expect(slider).toHaveAttribute("aria-valuetext", new RegExp(`^release ${String(release)},`));
    const seen = await page.evaluate(() => {
      const post = document.querySelector(".years__post line")?.getBoundingClientRect().x ?? 0;
      const rows = [...document.querySelectorAll(".years__row")].map((row) => row.getBoundingClientRect().height);
      const bare: string[] = [];
      for (const word of document.querySelectorAll(".years__drawing text, .years__claim, .years__more")) {
        const { left, right, width } = word.getBoundingClientRect();
        if (!width || post <= left || post >= right) continue;
        const style = getComputedStyle(word);
        // A word of a drawing has its ground behind its letters; one of the page, the paper.
        const covered =
          word instanceof SVGElement
            ? style.paintOrder.startsWith("stroke") &&
              style.stroke !== "none" &&
              parseFloat(style.strokeWidth) >= Math.max(4, parseFloat(style.fontSize) / 5)
            : style.backgroundColor !== "rgba(0, 0, 0, 0)";
        if (!covered) bare.push(word.textContent);
      }
      const on: string[] = [];
      for (const drawing of document.querySelectorAll(".years__drawing")) {
        const boxes = [...drawing.querySelectorAll("text:not(.wd-ground), .wd-window")].map((of) => {
          const { left, right, top, bottom, width } = of.getBoundingClientRect();
          const word = of.textContent;
          if (!word) return { of: "the window", left, right, top, bottom, width };
          // The letters stand in the middle of a box that engines make of other heights (one counts their ground).
          const [middle, half] = [(top + bottom) / 2, 0.4 * parseFloat(getComputedStyle(of).fontSize)];
          return { of: word, left, right, top: middle - half, bottom: middle + half, width };
        });
        for (const [i, a] of boxes.entries())
          for (const b of boxes.slice(i + 1))
            if (a.width && b.width && a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom)
              on.push(`${a.of} on ${b.of}`);
      }
      return { rows: rows.map((height) => Math.round(height)).join(" "), bare, on };
    });
    heights.add(seen.rows);
    crossed.push(...seen.bare.map((word) => `${String(release)}: ${word}`));
    met.push(...seen.on.map((words) => `${String(release)}: ${words}`));
    await slider.press("ArrowRight");
  }
  expect([...heights], "the heights of the rows").toHaveLength(1);
  expect(crossed).toEqual([]);
  expect(met).toEqual([]);
});

test("on a phone the dial stays in view over its rows", async ({ page }, info) => {
  test.skip(!isPhone(info), "a phone");
  await plate(page);
  await page.locator(".years__row").last().scrollIntoViewIfNeeded();
  await expect(page.getByRole("slider", { name: "Release of Ensembl" })).toBeInViewport();
});

test("the row last touched is the code under the plate, at the dial's release, with what comes back", async ({
  page,
}, info) => {
  const { slider } = await plate(page);
  test.skip(!(await holdsExamples(page)), "the server holds another graph");
  for (let k = 0; k < 16; k++) await slider.press("ArrowLeft");
  await page.locator('[data-way="two"] .years__claim').focus();
  const code = page.getByRole("region", { name: "In your code" });
  await code.scrollIntoViewIfNeeded();
  await expect(code.getByRole("button", { name: "Several lists" })).toHaveAttribute("aria-pressed", "true");
  await expect(code.getByText("at release 100, April 2020")).toBeVisible();
  await expect(code.locator(".yours__code pre")).toContainText('"from_release_a": 100');
  await expect(code.locator(".answer-body")).toContainText('"partner"');
  await code.getByRole("button", { name: "A list" }).click();
  await expect(code.locator(".answer-table tbody tr")).toHaveCount(6);
  await code.getByRole("radio", { name: "Nextflow" }).click();
  await expect(code.locator(".yours__code pre")).toContainText("nextflow run main.nf");
  // The way without Nextflow shows the language the site is read in.
  await code.getByRole("button", { name: "One identifier" }).click();
  await expect(code.getByRole("radio", { name: "HTTP" })).toHaveAttribute("aria-checked", "true");
  await code.getByRole("radio", { name: "Python package" }).click();
  await expect(code.locator(".yours__code pre")).toContainText('api.convert("RACK1", from_release=100');
  // Each answer's lines end inside its frame.
  for (const way of ["One identifier", "Several lists", "A gene or name", "An organism", "How IDs change"]) {
    await code.getByRole("button", { name: way }).click();
    const back = code.locator(".yours__back:not([aria-busy=true]) > :is(.answer-body, .answer-table)");
    await expect(back).toBeVisible();
    expect(await back.evaluate((e) => e.scrollWidth - e.clientWidth), way).toBeLessThanOrEqual(0);
  }
  await code.getByRole("button", { name: "One identifier" }).click();
  const paper = page.getByRole("region", { name: "In your paper" });
  await expect(paper).toContainText("at Ensembl release 100 (April 2020) and traced it to release");
  await expect(paper.getByRole("button", { name: /Copy BibTeX/ })).toBeVisible();
  await expectAccessible(page);
  await shot(page, info, "03-yours");
});
