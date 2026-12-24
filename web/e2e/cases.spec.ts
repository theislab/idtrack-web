// Real answers of every kind of step and check IDTrack's explained path holds (e2e/data/<graph>.json, `cases`): the page
// names what the api's answer names (its genes and their IDs, each kind of evidence, the other readings) and lists every
// link the search weighed, by IDTrack's titles, as sent. The api's answer is IDTrack's own `to_dict()` (the api's tests
// and scripts/check_endpoints.py compare them bit for bit), so what the page shows is IDTrack's explained path.
import { expect, test, type APIRequestContext } from "@playwright/test";
import type { ConversionResult } from "../src/api/types";
import { stableId } from "../src/lib/path/steps";
import { apiConvertUrl, convertUrl, data, expectAccessible, shot, titlesOf, waitForResult, answerOf } from "./helpers";

/** IDTrack's titles of the codes of the tables the page words. */
async function titlesOfCase(request: APIRequestContext) {
  return {
    places: await titlesOf(request, "place_relations"),
    rule: await titlesOf(request, "shared_identifier_rules"),
    readingReason: await titlesOf(request, "reading_reasons"),
  };
}

const cases = data.cases ?? [];

test.skip(cases.length === 0, "this graph's test data names no cases");

for (const item of cases) {
  test(`the answer of a case: ${item.name}`, async ({ page, request }, info) => {
    const titles = await titlesOfCase(request);
    await page.goto(convertUrl(item.query));
    await waitForResult(page);
    const answer = (await (await page.request.get(apiConvertUrl(item.query))).json()) as ConversionResult;
    if (item.status) expect(answer.status).toBe(item.status);

    // The answer names its genes, the first few of many, each with an ID in the target database.
    const shown = answerOf(page);
    const targets = [...new Set(answer.candidates.filter((c) => c.best).map((c) => c.target))];
    if (targets.length && !answer.no_target) {
      const text = await shown.innerText();
      const named = targets.filter((target) => text.includes(target)).length;
      expect(named).toBeGreaterThan(0);
      if (named < targets.length) await expect(shown).toContainText(/Show all \d+/);
    }

    // Every link through a shared identifier the search weighed, with where the two genes lie, whether it was taken
    // and each id with its rule; and the steps not followed.
    const checks = answer.path?.shared_identifiers ?? [];
    const refused = answer.path?.refused ?? [];
    const weighed = page.locator(".why__checks");
    await expect(weighed).toHaveCount(checks.length + refused.length ? 1 : 0);
    if (checks.length + refused.length) {
      await weighed.getByRole("button", { name: /^Links the search weighed/ }).click();
      const rows = weighed.locator("tbody tr");
      await expect(rows).toHaveCount(checks.length);
      const texts = (await rows.allInnerTexts()).join("\n");
      for (const check of checks) {
        expect(texts).toContain(titles.places(check.places));
        for (const [, rule] of check.through) expect(texts).toContain(titles.rule(rule));
      }
      await expect(weighed.locator(".result__refused li")).toHaveCount(refused.length);
    }

    // What else the identifier could mean, each with the genes it leads to beside the answer's: a reading of these alone
    // is no other meaning, and one at another release is told where the page says who had the name and when.
    if (answer.candidates.length) {
      const own = new Set(answer.candidates.filter((c) => c.best).map((c) => stableId(c.gene)));
      const others = answer.other_readings
        .filter(({ reason }) => reason !== "other_release" || !answer.had_by?.genes.length)
        .map(({ reason, genes }) => ({ reason, all: genes, genes: genes.filter((gene) => !own.has(stableId(gene))) }))
        .filter(({ all, genes }) => genes.length || !all.length);
      const rows = page.getByRole("region", { name: "What else it could mean" }).locator("tbody tr");
      await expect(rows).toHaveCount(others.length);
      for (const [i, reading] of others.entries()) {
        const text = (await rows.nth(i).innerText()).toLowerCase();
        expect(text).toContain(titles.readingReason(reading.reason).toLowerCase());
        for (const gene of reading.genes) expect(text).toContain(gene.toLowerCase());
      }
    }

    await expectAccessible(page);
    await shot(page, info, `40-case-${item.name}`);
  });
}
