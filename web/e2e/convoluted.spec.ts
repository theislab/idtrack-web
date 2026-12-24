// The answer end to end on the conversions chosen for what happens to IDs in the graph's history (splits, merges, ties,
// links through a shared identifier, steps across assemblies, read from the recorded answers: nothing is named here):
// the answer stands on the first screen, its sentence names what was asked, everything it rests on is on the page
// without a press, and nothing is wider than the window.
import { expect, test, type Page } from "@playwright/test";
import type { ConversionResult } from "../src/api/types";
import { convertHref, plainConversion } from "../src/lib/convertParameters";
import { answerOf, chosenCases, data, expectAccessible, expectWholeAndTyped, isPhone, waitForResult } from "./helpers";

interface Case {
  kind: string;
  href: string;
  identifier: string;
  genes: string[];
  /** Evidence was weighed: the answer is not the gene read, at its own release. */
  weighed: boolean;
}

/** The chosen conversions that this server's graph answers (a cut graph may hold none of an identifier's genes). */
async function casesOf(page: Page): Promise<Case[]> {
  const cases: Case[] = [];
  for (const { kind, query } of chosenCases(data.organism)) {
    const answer = await page.request.get(`/api/v1/organisms/${data.organism}/convert`, { params: query });
    const result = (await answer.json()) as ConversionResult;
    if (!answer.ok() || !result.candidates.some((c) => c.best)) continue;
    const release = (name: string) => (name in query ? Number(query[name]) : null);
    const identifier = String(query["identifier"]);
    cases.push({
      kind,
      href: convertHref(data.organism, {
        ...plainConversion(identifier),
        fromRelease: release("from_release"),
        toRelease: release("to_release"),
        finalDatabase: "to_database" in query ? String(query["to_database"]) : null,
      }),
      identifier,
      genes: result.answer_genes,
      weighed: result.decided_by !== "same_release" && result.evidence.length > 0,
    });
  }
  return cases;
}

test("every convoluted case: its sentence, its genes and what they rest on", async ({ page }, info) => {
  test.setTimeout(600_000);
  const cases = await casesOf(page);
  test.skip(cases.length === 0, "the graph answers none of the chosen conversions");
  for (const [k, item] of cases.entries()) {
    const where = `${item.kind} ${item.identifier}`;
    await page.goto(item.href);
    await waitForResult(page);
    await expect(page.getByRole("heading", { level: 1 }), where).toContainText(item.identifier.replace(/\.\d+$/, ""));
    // Under the sentence the answer itself, at the end of its line; on a phone a long path ends further down.
    const shown = page.locator(isPhone(info) ? ".answer__status, .answer .rule__head" : ".answer-end");
    for (const part of (await shown.all()).slice(0, 2)) {
      const box = await part.boundingBox();
      expect(box && box.y < (page.viewportSize()?.height ?? 0), where).toBe(true);
    }
    const [gene] = item.genes;
    await expect(answerOf(page), where).toContainText(gene ?? "");
    await expect(page.locator("#why"), where).toBeVisible();
    await expect(answerOf(page).getByRole("list", { name: "What the evidence says" }), where).toHaveCount(
      item.weighed ? 1 : 0,
    );
    await expectWholeAndTyped(page);
    if (k < 2) await expectAccessible(page);
  }
});

test("no word of a drawing stands on the path that was followed, in a narrow window too", async ({ page }) => {
  test.setTimeout(600_000);
  const cases = await casesOf(page);
  test.skip(cases.length === 0, "the graph answers none of the chosen conversions");
  const wrong: string[] = [];
  for (const { href, identifier } of cases) {
    await page.goto(href);
    await waitForResult(page);
    for (const width of [820, 390, 340]) {
      await page.setViewportSize({ width, height: 900 });
      await expect(page.locator(".answer-plate .life").first()).toBeVisible();
      const read = () =>
        page.locator(".answer-plate").evaluate((plate) => {
          // The words themselves: what a finger presses round an ID is larger than the ID, and may lie on its line.
          const ends = document.createTreeWalker(plate, NodeFilter.SHOW_TEXT, (text) =>
            text.parentElement?.closest(".answer-end") ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP,
          );
          const words = [...plate.querySelectorAll(".life text")].map((e) => ({
            said: e.textContent,
            box: e.getBoundingClientRect(),
          }));
          for (let text = ends.nextNode(); text; text = ends.nextNode()) {
            const range = document.createRange();
            range.selectNodeContents(text);
            words.push(...[...range.getClientRects()].map((box) => ({ said: text.textContent ?? "", box })));
          }
          const met = new Set<string>();
          for (const line of plate.querySelectorAll<SVGPathElement>("path.life-stroke--history")) {
            const at = line.getScreenCTM();
            for (let on = 0; at && on <= line.getTotalLength(); on += 3) {
              const { x, y } = line.getPointAtLength(on).matrixTransform(at);
              for (const { said, box } of words)
                if (x > box.left + 1 && x < box.right - 1 && y > box.top + 3 && y < box.bottom - 3) met.add(said);
            }
          }
          return [...met];
        });
      // The drawing is laid out again for a new width, in WebKit a moment after it: the one that stays is read.
      let met = await read();
      for (let tried = 0; met.length && tried < 10; tried += 1) {
        await page.waitForTimeout(100);
        met = await read();
      }
      wrong.push(...met.map((said) => `${identifier} at ${String(width)}: ${said}`));
    }
  }
  expect(wrong).toEqual([]);
});
