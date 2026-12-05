// Real paths of every kind of step and check IDTrack's explained path holds (e2e/data/<graph>.json, `cases`): the page
// states each number of the api's answer, step for step, the links through a shared identifier the search considered,
// the steps not followed, the other readings and every note, by IDTrack's titles, as sent. The api's answer is
// IDTrack's own `to_dict()` (the api's tests and scripts/check_endpoints.py compare them bit for bit), so what the page
// shows is IDTrack's explained path.
import { expect, test, type APIRequestContext } from "@playwright/test";
import { apiConvertUrl, convertUrl, data, expectAccessible, shot, waitForResult } from "./helpers";

interface Step {
  kind: string;
  source: string | null;
  target: string;
  release: number | null;
  old_release: number | null;
  new_release: number | null;
  weight: number | null;
  splits: number;
  merges: number;
  reason: string;
  places: string | null;
}
interface Candidate {
  best: boolean;
  gene: string;
  target: string;
  path: number[];
  final_path: number[];
}
interface SharedIdentifierCheck {
  source: string;
  target: string;
  places: string;
  taken: boolean;
  through: [string, string][];
}
interface Reading {
  graph_id: string;
  reason: string;
  genes: string[];
  releases: number[];
}
interface Note {
  code: string;
  tone: "warning" | "fact";
}
interface Result {
  status: string;
  tie: boolean;
  no_target: boolean;
  notes: Note[];
  candidates: Candidate[];
  other_readings: Reading[];
  path: { steps: Step[]; shared_identifiers: SharedIdentifierCheck[]; refused: Step[] } | null;
}
interface Entry {
  code: string;
  title: string;
}

/** IDTrack's titles of the codes of the tables the page words (`/api/v1/vocabulary`). */
async function titlesOf(request: APIRequestContext) {
  const vocabulary = (await (await request.get("/api/v1/vocabulary")).json()) as Record<string, Entry[]>;
  const table = (name: string) => new Map((vocabulary[name] ?? []).map((e) => [e.code, e.title]));
  const of = (map: Map<string, string>) => (code: string) => map.get(code) ?? code.replace(/_/g, " ");
  return {
    note: of(table("notes")),
    stepReason: of(table("step_reasons")),
    places: of(table("place_relations")),
    rule: of(table("shared_identifier_rules")),
    readingReason: of(table("reading_reasons")),
  };
}

const cases = data.cases ?? [];

test.skip(cases.length === 0, "this graph's test data names no cases");

for (const item of cases) {
  test(`the path of a case: ${item.name}`, async ({ page, request }, info) => {
    const titles = await titlesOf(request);
    await page.goto(convertUrl(item.query));
    await waitForResult(page);
    const raw = await (await page.request.get(apiConvertUrl(item.query))).text();
    const answer = JSON.parse(raw) as Result;
    if (item.status) expect(answer.status).toBe(item.status);
    const steps = answer.path?.steps ?? [];
    // The weights exactly as the api wrote them (Python's shortest round-trip text), in the order of the steps.
    const section = raw.slice(raw.indexOf('"steps":'));
    const weights = [...section.matchAll(/"weight":(null|[-0-9.eE+]+)/g)].map((m) => m[1] ?? "null");

    // The answer: the targets of the best answer (the first few named, the rest counted, every one on the Decision
    // tab); a tie of genes said so; every warning by its title with the verdict.
    const answerText = await page.locator(".answer").innerText();
    if (!answer.no_target) {
      const targets = [...new Set(answer.candidates.filter((x) => x.best).map((x) => x.target))];
      const named = targets.filter((t) => answerText.includes(t)).length;
      if (targets.length) expect(named).toBeGreaterThan(0);
      if (named < targets.length) expect(answerText).toContain(`and ${String(targets.length - named)} more`);
    }
    const bestGenes = new Set(answer.candidates.filter((x) => x.best).map((x) => x.gene));
    if (answer.tie && bestGenes.size > 1 && !answer.no_target)
      expect(answerText).toContain(`The evidence cannot rank these ${String(bestGenes.size)} genes`);
    const warnings = [...new Set(answer.notes.filter((n) => n.tone === "warning").map((n) => n.code))];
    if (warnings.length) {
      const lines = (await page.locator(".answer__cautions").innerText()).toLowerCase();
      for (const code of warnings) expect(lines).toContain(titles.note(code).toLowerCase());
    }

    // Every step of a candidate, in order, with its numbers: releases (Ensembl's order), score, splits and merges,
    // places, by IDTrack's titles; the candidates one at a time, the first few chosen in turn (the Path tab, in words).
    if (steps.length) {
      await page.getByRole("tab", { name: /^Path/ }).click();
      await page.getByRole("radio", { name: "In words" }).click();
      const choose = page.locator(".reading").getByLabel("Candidate", { exact: true });
      for (const [i, candidate] of answer.candidates.slice(0, 4).entries()) {
        if (answer.candidates.length > 1) await choose.selectOption(String(i));
        const shown = page.locator(".reading .steps__row");
        const indices = [...candidate.path, ...candidate.final_path];
        await expect(shown).toHaveCount(indices.length);
        // The walk's order: the api's, but a run of re-mappings of one gene listed in the walk's direction.
        const texts = await shown.allInnerTexts();
        for (const [j, index] of indices.entries()) {
          const step = steps[index];
          if (!step) throw new Error(`step ${String(index)} is not in the path`);
          const releases = `${String(step.old_release ?? "—")} → ${String(step.new_release ?? "—")}`;
          const text = step.kind === "self_loop" ? (texts.find((t) => t.includes(releases)) ?? "") : (texts[j] ?? "");
          expect(text).toContain(titles.stepReason(step.reason));
          if (step.kind === "history" || step.kind === "self_loop") {
            expect(text).toContain(releases);
            const weight = weights[index] ?? "null";
            expect(text).toContain(weight === "null" ? "no score" : weight);
            if (step.splits) expect(text).toContain(`the earlier id also passed to ${String(step.splits)} other id`);
            if (step.merges) expect(text).toContain(`${String(step.merges)} other id`);
            if (step.places !== null) expect(text).toContain(titles.places(step.places));
          } else if (step.kind !== "identity" && step.release !== null) {
            expect(text).toContain(String(step.release));
          }
        }
      }
    }

    // Every link through a shared identifier the search considered, with where the two genes lie, whether it was
    // taken and each id with its rule; the steps not followed; the other readings (the Reading tab, each a fold).
    await page.getByRole("tab", { name: /^Reading/ }).click();
    const panel = page.getByRole("tabpanel", { name: /^Reading/ });
    await expect(panel).toBeVisible();
    for (const topic of [/^Links through a .* taken/, /^Links through a .* refused/, /^Steps not followed/]) {
      const row = panel.getByRole("button", { name: topic });
      if (await row.count()) await row.click();
    }
    const checks = answer.path?.shared_identifiers ?? [];
    const checkRows = panel.locator(".result__bridges tbody tr");
    await expect(checkRows).toHaveCount(checks.length);
    const checkTexts = (await checkRows.allInnerTexts()).join("\n");
    for (const check of checks) {
      expect(checkTexts).toContain(titles.places(check.places));
      for (const [, rule] of check.through) expect(checkTexts).toContain(titles.rule(rule));
    }
    await expect(panel.locator(".result__refused li")).toHaveCount(answer.path?.refused.length ?? 0);
    const readingRows = panel.getByRole("region", { name: "Other readings of the identifier" }).locator("tbody tr");
    await expect(readingRows).toHaveCount(answer.other_readings.length);
    for (const [i, reading] of answer.other_readings.entries()) {
      const text = await readingRows.nth(i).innerText();
      expect(text).toContain(titles.readingReason(reading.reason));
      for (const gene of reading.genes) expect(text).toContain(gene);
    }

    // Every note of the answer by its title, on the Evidence tab.
    const codes = [...new Set(answer.notes.map((n) => n.code))];
    if (codes.length) {
      await page.getByRole("tab", { name: /^Evidence/ }).click();
      const evidence = (await page.getByRole("tabpanel", { name: /^Evidence/ }).innerText()).toLowerCase();
      for (const code of codes) expect(evidence).toContain(titles.note(code).toLowerCase());
    }

    await expectAccessible(page);
    await shot(page, info, `40-case-${item.name}`);
  });
}
