// The answer's rules checked on the page: the evidence counts what the answer's path holds, another gene that may be
// the one meant is said first among the cautions with its way on, a tie of candidates of different entry genes is said to be
// equal in the lineage only, an identifier not found is told what its form is and where another graph holds it (on the
// real graphs, by the cases idtrack's documentation names); and on any graph, the layout rules of the answer: the card
// of a candidate on a phone sets each value beside its column's name, the places' drawing sets no text on a bar, and
// the answer comes before its actions on a phone.
import { expect, test, type Page } from "@playwright/test";
import { convertUrl, data, expectAccessible, isPhone, waitForResult } from "./helpers";
import type { ShowcaseQuery } from "../src/api/types";
import { isCaseKind } from "../src/lib/home/caseKinds";
import { caseHref, caseQueryOf } from "../src/lib/home/links";

// The real graphs (the small graph of the api's tests is also a pig's, without these cases).
const graph = process.env["E2E_DATA"] ?? "pig";
const human = graph === "human" && data.organism === "homo_sapiens";
const pig = graph === "pig" && data.organism === "sus_scrofa";

async function open(page: Page, query: string): Promise<void> {
  await page.goto(`/convert?organism=${data.organism}&${query}`);
  await waitForResult(page);
}

test("a bridge across assemblies is counted once per bridge the best answer's paths take", async ({ page }) => {
  test.skip(!pig, "the pig graph's bridges");
  await open(page, "id=ENSSSCP00000069370.1&to=56");
  // Each caution's line leads with its label, in sentence case.
  await expect(page.locator(".answer__cautions")).toContainText(/a bridge across assemblies, places not compared/i);
  await expect(page.locator(".answer__cautions")).not.toContainText(/steps across assemblies/i);
  // Ensembl's own steps across assemblies whose mapping the graph's record holds are no caution: only the bridge.
  await open(page, "id=XM_001925116&to=56");
  await expect(page.locator(".answer__cautions")).toContainText(/a bridge across assemblies, places not compared/i);
  await expect(page.locator(".answer__cautions")).not.toContainText(/steps across assemblies/i);
});

test("a branch that outranks the id's own continuation is said beside the status", async ({ page }) => {
  test.skip(!pig, "the pig graph's branch (IDTrack's documented example)");
  await open(page, "id=ENSSSCG00000014532&from=56&to=98");
  const cautions = page.getByRole("list", { name: "Cautions to weigh" });
  const alert = cautions.locator(".answer__caution--alert");
  await expect(alert).toContainText("Another gene may be the one meant");
  await expect(alert).toContainText("the id's own continuation ranks below a branch");
  // The limitation it falls under is on the card of what it rests on, a press on its (i) away; the card is drawn over
  // the page, named by its trigger.
  await alert.getByRole("button", { name: /^What .* rests on$/ }).click();
  await expect(
    page
      .getByRole("region", { name: /^What .* rests on$/ })
      .getByRole("link", { name: /A branch can outrank the gene's own continuation/ }),
  ).toBeVisible();
  await expectAccessible(page);
});

test("another gene that may be the one meant is said beside the status, with the conversion that answers it", async ({
  page,
}) => {
  test.skip(!human, "the human graph's documented cases");
  await open(page, "id=HLA-DRB3&from=70&to=70&db=HGNC%20Symbol");
  const alerts = page.getByRole("list", { name: "Cautions to weigh" }).locator(".answer__caution--alert");
  await expect(alerts).toContainText("Another gene may be the one meant");
  await expect(alerts).toContainText("read only through UniProtKB Gene Name");
  const ask = alerts.getByRole("link", { name: /Ask with HGNC Symbol as the source database/ });
  await expect(ask).toHaveAttribute("href", /from_db=HGNC\+Symbol|from_db=HGNC%20Symbol/);
  await expectAccessible(page);
  // The retired MIR21 id: answered by its host gene through a bridge; the runner-up holds its accessions today.
  await open(page, "id=ENSG00000199004&from=84");
  await expect(page.getByRole("list", { name: "Cautions to weigh" }).locator(".answer__caution--alert")).toContainText(
    "another gene shares the bridged gene's ids",
  );
  await page.getByRole("link", { name: /Ask MI0000077 at release 115/ }).click();
  await waitForResult(page);
  await expect(page.locator(".answer__target").first()).toContainText("ENSG00000284190");
});

test("a tie of candidates of different entry genes is equal in the lineage only, its scores beside it", async ({
  page,
}) => {
  test.skip(!human, "the human graph's MAT1");
  await open(page, "id=MAT1&from=60");
  // What a tie of genes means for a list stands with the status; the decision is the Decision tab's.
  await expect(page.locator(".answer__guidance")).toContainText("For a list or a count matrix");
  await page.getByRole("tab", { name: /^Decision/ }).click();
  const text = page.locator(".decision-none");
  await expect(text).toContainText("descend from 2 different entry genes");
  await expect(text).not.toContainText("equal in every criterion");
});

test("an identifier not found is told what its form is, and where another graph holds it", async ({ page }) => {
  test.skip(!human, "the human graph beside the mouse graph");
  await open(page, "id=Q15086");
  await expect(page.locator(".answer__hint").first()).toContainText("has the form of a UniProt accession");
  await open(page, "id=1-Mar");
  await expect(page.locator(".answer__hint").first()).toContainText("date a spreadsheet makes of a cell");
  await open(page, "id=ENSMUSG00000059552");
  const elsewhere = page.locator(".answer__elsewhere");
  await expect(elsewhere).toContainText("IDTrack converts within one organism");
  await expect(elsewhere.getByRole("link", { name: /Mus musculus/ })).toBeVisible();
  await expectAccessible(page);
});

test("on a phone each card sets its values beside their column's names, and the answer comes before its actions", async ({
  page,
}, info) => {
  test.skip(!isPhone(info), "the cards of a phone");
  await page.goto(convertUrl(data.long));
  await waitForResult(page);
  // Every cell of a card: its name (the cell's ::before) ends before its value begins.
  const crossed = await page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>(".result .table--cards td[data-label]")]
      .filter((td) => td.getAttribute("data-label") !== "" && getComputedStyle(td).display !== "none")
      .filter((td) => {
        const before = getComputedStyle(td, "::before");
        const nameEnd = parseFloat(before.left) + parseFloat(before.width);
        return parseFloat(getComputedStyle(td).paddingLeft) < nameEnd - 1;
      })
      .map((td) => td.getAttribute("data-label")),
  );
  expect(crossed).toEqual([]);
  // The answer, then its actions.
  const answer = await page.locator(".answer__flow").boundingBox();
  const actions = await page.locator(".answer__actions").boundingBox();
  expect(answer && actions ? answer.y < actions.y : false).toBe(true);
});

test("the places' drawing sets no text on a bar", async ({ page }) => {
  await page.goto(convertUrl(data.long));
  await waitForResult(page);
  const figure = page.locator(".places-fig svg");
  test.skip((await figure.count()) === 0, "a path without places");
  const crossings = await figure.evaluate((svg) => {
    const bars = [...svg.querySelectorAll(".places-fig__bar")].map((b) => b.getBoundingClientRect());
    return [...svg.querySelectorAll("text")]
      .map((t) => ({ text: t.textContent, box: t.getBoundingClientRect() }))
      .filter(({ box }) =>
        bars.some((b) => box.left < b.right && b.left < box.right && box.top < b.bottom - 1 && b.top + 1 < box.bottom),
      )
      .map(({ text }) => text);
  });
  expect(crossings).toEqual([]);
});

test.describe("the path view's drawing", () => {
  test("is described by a sentence in the page, sets no style its policy blocks, and reveals once an answer", async ({
    page,
  }) => {
    // Every report of the page's content security policy (a style attribute it blocks is one).
    await page.addInitScript(() => {
      const w = window as unknown as { violations: string[] };
      w.violations = [];
      document.addEventListener("securitypolicyviolation", (e) => {
        w.violations.push(`${e.violatedDirective} ${e.sourceFile}:${e.lineNumber}`);
      });
    });
    await page.goto(convertUrl(data.long));
    await waitForResult(page);
    const drawing = page.getByRole("group", { name: /^Path of/ });
    await expect(drawing).toBeVisible();
    // The description it names is in the page while the drawing is: one sentence of the path.
    const described = await drawing.getAttribute("aria-describedby");
    expect(described).toBeTruthy();
    await expect(page.locator(`[id="${described ?? ""}"]`)).toHaveText(/^The path of .+\.$/);
    await expect(drawing).toHaveAttribute("aria-label", /the switch “In words”/);
    // The reveal and its light end; no style was blocked on the way (every engine reports one it blocks).
    await expect(page.locator(".pv-light")).toHaveCount(0, { timeout: 5_000 });
    expect(await page.evaluate(() => (window as unknown as { violations: string[] }).violations)).toEqual([]);
    const settled = await page.locator(".pv-svg defs clipPath").count();
    // Shown again (another tab, then Path; the words, then the drawing), the drawing stands finished at once.
    await page.getByRole("tab", { name: /^Decision/ }).click();
    await page.getByRole("tab", { name: /^Path/ }).click();
    await expect(drawing).toBeVisible();
    expect(await page.locator(".pv-light").count()).toBe(0);
    expect(await page.locator(".pv-svg defs clipPath").count()).toBe(settled);
    const words = page.getByRole("switch", { name: "In words" });
    await words.check();
    await words.uncheck();
    await expect(drawing).toBeVisible();
    expect(await page.locator(".pv-light").count()).toBe(0);
    expect(await page.locator(".pv-svg defs clipPath").count()).toBe(settled);
  });

  test("writes a count of a split's or merge's other ids from two, its gutter ids in the monospaced face", async ({
    page,
  }) => {
    await page.goto(convertUrl(data.long));
    await waitForResult(page);
    await expect(page.getByRole("group", { name: /^Path of/ })).toBeVisible();
    for (const count of await page.locator(".pv-stubs__count").allTextContents())
      expect(Number(count.replace("+", ""))).toBeGreaterThanOrEqual(2);
    for (const family of await page
      .locator(".pv-rows__id")
      .evaluateAll((ids) => ids.map((id) => getComputedStyle(id).fontFamily)))
      expect(family).toMatch(/mono/i);
  });

  test("shows its overview strip only where the view leaves releases out", async ({ page }, info) => {
    test.skip(isPhone(info), "the phone's timeline has no strip");
    await page.goto(convertUrl(data.long));
    await waitForResult(page);
    await expect(page.getByRole("group", { name: /^Path of/ })).toBeVisible();
    await page.getByRole("button", { name: /^View/ }).click();
    await page.getByRole("button", { name: "All releases" }).click();
    await expect(page.locator(".pv-overview")).toHaveCount(0);
    await page.getByRole("button", { name: /^View/ }).click();
    await page.getByRole("button", { name: "Zoom in" }).click();
    await expect(page.locator(".pv-overview")).toHaveCount(1);
  });
});

test.describe("the answer's panels say each fact once", () => {
  test("Decision: the deciding criterion is the one claim; the rest folds, a press away", async ({ page }) => {
    test.skip(!human, "the human graph's split of ENSG00000239975");
    await open(page, "id=ENSG00000239975&from=115&to=48&tab=decision");
    const panel = page.locator(".decision");
    // One criterion's row is shown, the one that decides; the criteria before it and after it are a row each.
    await expect(panel.locator("tr.compare__row")).toHaveCount(1);
    await expect(panel.locator("tr.compare__row--decides")).toContainText("score");
    const folds = panel.locator(".compare__fold-button");
    await expect(folds).toHaveText(["Criteria 1 to 6: equal", "Criteria 8 and 9: not compared"]);
    // The values compared stand once: cut in the row, not repeated in the sentence; the whole value is read out.
    await expect(page.locator(".decision__sentence")).not.toContainText("0.702957");
    await expect(panel.locator("tr.compare__row--decides")).toContainText("0.702957…");
    await expect(panel.locator("tr.compare__row--decides .visually-hidden").first()).toContainText("0.7029578942");
    // Opening a run shows its criteria in IDTrack's order.
    await folds.first().click();
    await expect(panel.locator("tr.compare__row--equal")).toHaveCount(6);
    await expect(panel.locator("tr.compare__row--equal th").first()).toContainText("own version");
    // What the comparison is, said once, behind its press.
    await expect(page.locator(".decision__meanings")).toHaveCount(0);
    await page.getByRole("button", { name: "Show what each criterion means" }).click();
    await expect(page.locator(".decision__meanings")).toContainText("The runner-up is the first candidate");
    // Every candidate is one row a press away; a row's control opens its ranking, named apart from the Record tab.
    await page.getByRole("button", { name: /^Every candidate, ranked/ }).click();
    await expect(page.getByRole("button", { name: /^Show the ranking of candidate 1,/ })).toBeVisible();
    await expect(page.getByRole("button", { name: /ranking record/ })).toHaveCount(0);
    await expectAccessible(page);
  });

  test("Evidence: each caution once in the API's words, the claim the verdict states not repeated, codes for programs", async ({
    page,
  }) => {
    test.skip(!human, "the human graph's merge of ENSG00000258574");
    await open(page, "id=ENSG00000258574&from=64&to=48&tab=evidence");
    const list = page.getByRole("list", { name: "Evidence to weigh" });
    const claim = "IDTrack's inference, not Ensembl's record";
    // The verdict states the bridge's claim on its line, in view; the Evidence tab opens with what it adds.
    await expect(page.locator(".answer__cautions")).toContainText(claim);
    await expect(list.locator(".evidence-list__item--caution")).toContainText("BLID");
    await expect(list.locator(".evidence-list__item--caution")).not.toContainText(claim);
    await expect(list.locator(".evidence__card-limitation")).toHaveText(/^Known limitation: /);
    // The code it is read from is for programs, one press away; a note opens on a press.
    await expect(list.getByText("cautions[].code", { exact: false })).toBeHidden();
    await expect(list.locator(".evidence__card-why > summary").first()).toHaveText("For programs");
    const note = list.locator(".evidence-list__note > .expandable__summary");
    await expect(note).toHaveAttribute("aria-expanded", "false");
    await note.click();
    await expect(list.locator(".evidence-list__item--note")).toContainText("0.550042, at releases 54");
    await expectAccessible(page);
  });

  test("Record: the facts the verdict and the stages do not state, in one row", async ({ page }, info) => {
    test.skip(!human, "the human graph's merge of ENSG00000258574");
    await open(page, "id=ENSG00000258574&from=64&to=48&tab=record");
    const labels = page.locator(".answer__facts dt");
    await expect(labels).toHaveText(["Organism", "Symbols", "Graph", "Server time"]);
    const tops = await labels.evaluateAll((dts) => dts.map((dt) => Math.round(dt.getBoundingClientRect().top)));
    // One row of four (two columns on a phone).
    expect(new Set(tops).size).toBe(isPhone(info) ? 2 : 1);
    // The Walked stage's strip opens its kinds of step and the bridges considered.
    await page.getByRole("button", { name: /^The kinds of the \d+ steps/ }).click();
    await expect(page.locator(".anatomy__card")).toContainText("bridges considered");
    await page.keyboard.press("Escape");
    await expectAccessible(page);
  });
});

test.describe("the verdict's line, its tour and Edit", () => {
  test("a query keeps its line only where its column holds it: never under the arrow, never past the window", async ({
    page,
  }) => {
    for (const n of [20, 30, 34, 40, 64, 256]) {
      const id = "QXZJKWQXZJ".repeat(26).slice(0, n);
      await open(page, `id=${id}`);
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(overflow, `${n} characters: no sideways scroll`).toBeLessThanOrEqual(0);
      const query = await page.locator(".answer__query-id").boundingBox();
      const arrow = await page.locator(".answer__arrow").boundingBox();
      if (!query || !arrow) throw new Error("no query or arrow");
      const apart = query.x + query.width <= arrow.x + 1 || query.y + query.height <= arrow.y + 1;
      expect(apart, `${n} characters: the query stays clear of the arrow`).toBe(true);
    }
  });

  test("Edit unfolds the form and folds it, its columns still; '/' opens it with the identifier selected", async ({
    page,
  }) => {
    await page.goto(convertUrl(data.long));
    await waitForResult(page);
    const answerX = async () => (await page.locator(".answer__to").boundingBox())?.x ?? -1;
    const before = await answerX();
    // The form's frame is sampled at every frame while it unfolds: it grows through heights between none and whole.
    const heights = page.evaluate(
      () =>
        new Promise<number[]>((resolve) => {
          const seen: number[] = [];
          const start = performance.now();
          let still = 0;
          // Until the frame has stood unfolded for a few frames (or 4 s).
          const step = () => {
            const frame = document.querySelector(".convert-edit");
            seen.push(frame ? frame.getBoundingClientRect().height : 0);
            const moving = !frame || /convert-edit--(waiting|opening)/.test(frame.className);
            still = moving ? 0 : still + 1;
            if (still < 5 && performance.now() - start < 4000) requestAnimationFrame(step);
            else resolve(seen);
          };
          requestAnimationFrame(step);
        }),
    );
    await page.getByRole("button", { name: "Edit the conversion" }).click();
    const grown = await heights;
    const whole = Math.max(...grown);
    expect(whole).toBeGreaterThan(40);
    expect(
      grown.some((h) => h > 2 && h < whole - 2),
      "a height between none and whole",
    ).toBe(true);
    for (let k = 1; k < grown.length; k++) expect(grown[k]).toBeGreaterThanOrEqual((grown[k - 1] ?? 0) - 0.5);
    await expect(page.getByRole("button", { name: "Close the conversion" })).toBeVisible();
    expect(await answerX(), "the answer's column does not move").toBe(before);
    await page.getByRole("button", { name: "Close the conversion" }).click();
    await expect(page.locator(".convert-edit")).toHaveCount(0);
    expect(await answerX()).toBe(before);
    // Edit's target is at least 32 px each way.
    const edit = await page.getByRole("button", { name: "Edit the conversion" }).boundingBox();
    expect(Math.min(edit?.width ?? 0, edit?.height ?? 0)).toBeGreaterThanOrEqual(32);
    // "/" with nothing focused opens Edit with the identifier selected.
    await page.evaluate(() => {
      (document.activeElement as HTMLElement | null)?.blur();
    });
    await page.keyboard.press("/");
    const field = page.getByRole("textbox", { name: "Identifier" });
    await expect(field).toBeFocused();
    const selected = await field.evaluate(
      (input: HTMLInputElement) => input.selectionStart === 0 && input.selectionEnd === input.value.length,
    );
    expect(selected).toBe(true);
    await expectAccessible(page);
  });

  test("the case tour is one row: previous, the case, next; the arrow keys step through the cases", async ({
    page,
  }, info) => {
    const queries = (await (await page.request.get(`/api/v1/organisms/${data.organism}/showcase/queries`)).json()) as {
      cases: { kind: string; query: ShowcaseQuery }[];
    };
    const cases = queries.cases.filter((c) => isCaseKind(c.kind));
    test.skip(cases.length < 3, "the graph holds fewer than three cases");
    const href = (i: number) => {
      const c = cases[i];
      if (!c) throw new Error(`no case ${i + 1}`);
      return caseHref(caseQueryOf(data.organism, c.query));
    };
    await page.goto(href(1));
    await waitForResult(page);
    const tour = page.getByRole("navigation", { name: "The cases of this graph" });
    const prev = tour.getByRole("link", { name: /^Previous case: / });
    const here = tour.locator(".case-tour__here");
    const next = tour.getByRole("link", { name: /^Next case: / });
    await expect(here).toBeVisible();
    await expect(here).toContainText(`Case 2 of ${cases.length}`);
    const boxes = await Promise.all([prev, here, next].map((l) => l.boundingBox()));
    const [p, h, n] = boxes;
    if (!p || !h || !n) throw new Error("the tour's parts are not drawn");
    // One row, in reading order, each arrow a 44 px target.
    expect(Math.abs(p.y + p.height / 2 - (h.y + h.height / 2))).toBeLessThan(4);
    expect(Math.abs(n.y + n.height / 2 - (h.y + h.height / 2))).toBeLessThan(4);
    expect(p.x + p.width).toBeLessThanOrEqual(h.x + 1);
    expect(h.x + h.width).toBeLessThanOrEqual(n.x + 1);
    for (const b of [p, n]) expect(Math.min(b.width, b.height)).toBeGreaterThanOrEqual(44);
    // Every tab's name is in the window.
    for (const tab of await page.getByRole("tablist", { name: "The answer in detail" }).getByRole("tab").all()) {
      const box = await tab.boundingBox();
      expect((box?.x ?? 0) + (box?.width ?? 0), isPhone(info) ? "on a phone too" : "").toBeLessThanOrEqual(
        page.viewportSize()?.width ?? 0,
      );
    }
    // The arrow keys step, while nothing that uses them has the focus.
    await page.evaluate(() => {
      (document.activeElement as HTMLElement | null)?.blur();
    });
    await page.keyboard.press("ArrowRight");
    await expect.poll(() => new URL(page.url()).pathname + new URL(page.url()).search).toBe(href(2));
    await waitForResult(page);
    await expect(here).toContainText(`Case 3 of ${cases.length}`);
    await page.keyboard.press("ArrowLeft");
    await waitForResult(page);
    await expect(here).toContainText(`Case 2 of ${cases.length}`);
    // After the last case, the stories of the graph.
    await page.goto(href(cases.length - 1));
    await waitForResult(page);
    await expect(tour.getByRole("link", { name: "Next: the stories of this graph" })).toHaveAttribute(
      "href",
      `/organisms?organism=${data.organism}`,
    );
    await expectAccessible(page);
  });

  test("a copy draws its check, then its menu closes", async ({ page, context, browserName }) => {
    test.skip(browserName !== "chromium", "the clipboard's permission is Chromium's to grant");
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await page.goto(convertUrl(data.long));
    await waitForResult(page);
    await page.getByRole("button", { name: /^Copy: / }).click();
    const items = page.locator(".answer__more-item");
    const at = (await items.allTextContents()).findIndex((t) => t.startsWith("Copy a link"));
    const item = items.nth(at);
    await item.click();
    await expect(page.locator(".answer__more .copied-check")).toBeVisible();
    await expect(item).toContainText("Copied");
    await expect(item).toBeHidden({ timeout: 3000 });
    expect(await page.evaluate(() => navigator.clipboard.readText())).toContain("/convert?");
  });

  test("an answer read and answered at one release leads to its gene's history in one press", async ({ page }) => {
    test.skip(!human, "TP53 of the human graph");
    await open(page, "id=TP53");
    const follow = page.getByRole("link", { name: /^Follow it from release \d+/ });
    await expect(follow).toBeVisible();
    await follow.click();
    await waitForResult(page);
    await expect(page).toHaveURL(/id=ENSG00000141510&from=48&to=115/);
    const answer = (await (
      await page.request.get(
        `/api/v1/organisms/homo_sapiens/convert?identifier=ENSG00000141510&from_release=48&to_release=115`,
      )
    ).json()) as { candidates: { best: boolean; history_steps: number }[] };
    expect(answer.candidates.find((c) => c.best)?.history_steps).toBe(19);
    await expect(page.locator(".result__same-release")).toHaveCount(0);
  });

  test("an answer of many targets keeps its symbol's line: nothing moves when the symbol comes", async ({ page }) => {
    test.skip(!human, "the human graph's transcripts of BRCA1");
    await page.addInitScript(() => {
      (window as unknown as { shift: number }).shift = 0;
      new PerformanceObserver((list) => {
        for (const entry of list.getEntries() as (PerformanceEntry & { value: number; hadRecentInput: boolean })[])
          if (!entry.hadRecentInput) (window as unknown as { shift: number }).shift += entry.value;
      }).observe({ type: "layout-shift", buffered: true });
    });
    await open(page, "id=ENST00000346315.2&db=RefSeq_mRNA");
    await expect(page.locator(".answer__target-symbol").first()).toContainText("BRCA1");
    await page.waitForTimeout(500);
    expect(await page.evaluate(() => (window as unknown as { shift: number }).shift)).toBeLessThanOrEqual(0.01);
  });
});

interface LineageAnswer {
  ids: string[];
  active: number[][][];
  versions: number[][];
}
interface PathAnswer {
  path: { steps: { kind: string; splits: number; merges: number; old_release: number | null }[] } | null;
}

/** The releases' places on the drawn axis, read from its labels (the fitted view labels every release it shows). */
async function axisX(page: Page): Promise<Map<number, number>> {
  const labels = await page.locator(".pv-axis text:not(.pv-axis__title):not(.pv-axis__year)").evaluateAll((ts) =>
    ts.map((t) => {
      const r = t.getBoundingClientRect();
      return [Number(t.textContent), r.x + r.width / 2] as const;
    }),
  );
  return new Map(labels);
}

test.describe("the answer on the paper", () => {
  test("the verdict has no card: no background, no frame, no shadow; its status names it; axe clean", async ({
    page,
  }) => {
    await page.goto(convertUrl(data.long));
    await waitForResult(page);
    const verdict = page.getByRole("region", { name: /^The answer: / });
    await expect(verdict).toBeVisible();
    const marks = await verdict.evaluate((root) => {
      const found: string[] = [];
      const transparent = (c: string) => c === "transparent" || /rgba\(.*,\s*0\)$/.test(c);
      for (const element of [root, ...root.querySelectorAll<HTMLElement>("*")]) {
        if (element.closest("svg, .hovercard__card")) continue;
        // A box is a container of 1 500 px² or more (the counting rule's); a glyph's ring is no box.
        const box = element.getBoundingClientRect();
        if (box.width * box.height < 1500) continue;
        const s = getComputedStyle(element);
        const sides = ["top", "right", "bottom", "left"].filter(
          (k) =>
            parseFloat(s.getPropertyValue(`border-${k}-width`)) > 0 &&
            s.getPropertyValue(`border-${k}-style`) !== "none",
        ).length;
        const parent = getComputedStyle(element.parentElement ?? element).backgroundColor;
        if (sides >= 3) found.push(`${element.getAttribute("class") ?? ""} border`);
        if (!transparent(s.backgroundColor) && s.backgroundColor !== parent)
          found.push(`${element.getAttribute("class") ?? ""} fill`);
        if (s.boxShadow !== "none") found.push(`${element.getAttribute("class") ?? ""} shadow`);
      }
      return found;
    });
    expect(marks).toEqual([]);
    // Its text begins at the column's left edge, as the tabs under it do.
    const [text, tabs] = await Promise.all([
      verdict.locator(".answer__label").first().boundingBox(),
      page.getByRole("tablist").boundingBox(),
    ]);
    expect(Math.abs((text?.x ?? 0) - (tabs?.x ?? 0))).toBeLessThan(1);
    // The status as a glyph and its word, the word in the region's name.
    const status = (await verdict.locator(".answer__status").innerText()).trim();
    await expect(verdict).toHaveAccessibleName(new RegExp(`^The answer: ${status}`));
    await expect(verdict.locator(".answer__status-glyph")).toHaveCount(1);
    await expectAccessible(page);
  });

  test("the answer's identifier is the largest text of the first screen", async ({ page }, info) => {
    await page.goto(convertUrl(data.long));
    await waitForResult(page);
    const sizes = await page.evaluate(() => {
      const shown = [...document.querySelectorAll<HTMLElement>("main *")].filter((e) => {
        const r = e.getBoundingClientRect();
        // Seen text only: what a screen reader alone is given is clipped (by itself or a parent) to nothing.
        for (let a: HTMLElement | null = e; a; a = a.parentElement)
          if (getComputedStyle(a).clipPath === "inset(50%)") return false;
        return (
          r.width > 2 &&
          r.height > 2 &&
          r.top < innerHeight &&
          r.bottom > 0 &&
          e.childNodes.length &&
          [...e.childNodes].some((n) => n.nodeType === 3 && (n.textContent ?? "").trim())
        );
      });
      const answer = document.querySelector(".answer__target .mono");
      return {
        answer: answer ? parseFloat(getComputedStyle(answer).fontSize) : 0,
        largest: Math.max(
          ...shown.filter((e) => !e.closest(".answer__target")).map((e) => parseFloat(getComputedStyle(e).fontSize)),
        ),
      };
    });
    expect(sizes.answer).toBeGreaterThan(sizes.largest);
    // 40 px from 1280 px wide, 28 px where an answer is several ids, 21 px on a phone.
    const several = (await page.locator(".answer__targets--many").count()) > 0;
    expect(sizes.answer).toBe(isPhone(info) ? 21 : several ? 28 : 40);
  });

  test("a split's or merge's other ids are threads over their lives: as many as the API counts, the rest a tuft", async ({
    page,
  }, info) => {
    test.skip(!human && !pig, "the showcase's merge (human) or a walk back through four splits and merges (pig)");
    const query = human ? "id=ENSG00000258574&from=64&to=48" : "id=ENSSSCG00000055130&from=115&to=56";
    const params = human
      ? "identifier=ENSG00000258574&from_release=64&to_release=48"
      : "identifier=ENSSSCG00000055130&from_release=115&to_release=56";
    const answer = (await (
      await page.request.get(`/api/v1/organisms/${data.organism}/convert?${params}&explain=true`)
    ).json()) as PathAnswer;
    await open(page, query);
    await expect(page.locator(".pv-relative").first()).toBeAttached();
    const fans = await page.locator("[data-fan]").evaluateAll((gs) =>
      gs.map((g) => ({
        step: Number(g.getAttribute("data-fan")),
        threads: [...g.querySelectorAll("[data-relative]")].map((t) => ({
          id: t.getAttribute("data-relative") ?? "",
          side: t.getAttribute("data-side") ?? "",
          active: t.getAttribute("data-active") ?? "",
          box: (() => {
            const r = t.querySelector(".pv-relative__thread")?.getBoundingClientRect();
            return r ? { left: r.left, right: r.right } : null;
          })(),
        })),
        tuft: [...g.querySelectorAll("[data-n]")].reduce((n, t) => n + Number(t.getAttribute("data-n")), 0),
        onDrawing: Number(g.getAttribute("data-on-drawing")),
      })),
    );
    expect(fans.length).toBeGreaterThan(0);
    const family = (await (
      await page.request.get(`/api/v1/organisms/${data.organism}/lineages?id=${fans[0]?.threads[0]?.id ?? ""}`)
    ).json()) as LineageAnswer;
    const x = isPhone(info) ? null : await axisX(page);
    for (const fan of fans) {
      const step = answer.path?.steps[fan.step];
      expect(step, `step ${String(fan.step)}`).toBeDefined();
      // Every other id of the event is a thread, a lane of the drawing, or counted on a tuft: as the API counts them.
      expect(fan.threads.length + fan.tuft + fan.onDrawing).toBe((step?.splits ?? 0) + (step?.merges ?? 0));
      expect(fan.threads.length).toBeLessThanOrEqual(isPhone(info) ? 8 : 24);
      for (const thread of fan.threads) {
        const index = family.ids.indexOf(thread.id);
        expect(index, thread.id).toBeGreaterThanOrEqual(0);
        // Its runs are its active releases as the family gives them...
        const runs = (family.active[index] ?? []).map((run) => `${String(run[0])}-${String(run[run.length - 1])}`);
        expect(thread.active).toBe(runs.join(","));
        // ...and on the wide drawing its far end is the edge of its last (or first) release's column.
        const releases = family.active[index]?.flat() ?? [];
        if (!x || !thread.box) continue;
        const end = thread.side === "passed" ? Math.max(...releases) : Math.min(...releases);
        // Where the axis labels the release and the next (every release where they have room).
        const at = x.get(end);
        const next = x.get(end + 1);
        if (at === undefined || next === undefined) continue;
        const pitch = next - at;
        if (thread.side === "passed") expect(Math.abs(thread.box.right - (at + pitch / 2))).toBeLessThan(2.5);
        else expect(Math.abs(thread.box.left - (at - pitch / 2))).toBeLessThan(2.5);
      }
    }
    // No "+n" is written but on a tuft.
    await expect(page.locator(".pv-stubs__count")).toHaveCount(0);
    // A relative is named on pointing: its id and its releases, and the way to convert it.
    const first = fans[0]?.threads[0];
    if (first && !isPhone(info)) {
      await page.locator(`[data-relative="${first.id}"] .pv-hit--relative`).first().hover({ force: true });
      const tip = page.getByRole("tooltip");
      await expect(tip).toContainText(first.id);
      await expect(tip).toContainText("Convert it");
    }
    await expectAccessible(page);
  });

  test("where the family cannot be read the path is drawn with its counted stubs, and nothing false is said", async ({
    page,
  }) => {
    test.skip(!human && !pig, "an answer whose path holds splits and merges");
    await page.route("**/api/v1/organisms/*/lineages?id=*", (route) =>
      route.fulfill({ status: 503, contentType: "application/json", body: '{"error":{"code":"server_busy"}}' }),
    );
    await open(page, human ? "id=ENSG00000258574&from=64&to=48" : "id=ENSSSCG00000055130&from=115&to=56");
    const drawing = page.getByRole("group", { name: /^Path of/ });
    await expect(drawing).toBeVisible();
    await expect(page.locator(".pv-stubs path").first()).toBeAttached();
    await expect(page.locator(".pv-relative")).toHaveCount(0);
    await expect(page.locator(".result__path")).not.toContainText(/lineages|503|family/);
  });

  test("an answer read and answered at one release draws its gene's own thread: its runs and its versions", async ({
    page,
  }) => {
    test.skip(!human, "TP53 of the human graph");
    const family = (await (
      await page.request.get(`/api/v1/organisms/homo_sapiens/lineages?id=ENSG00000141510`)
    ).json()) as LineageAnswer;
    const index = family.ids.indexOf("ENSG00000141510");
    await open(page, "id=TP53");
    const plate = page.locator(".gene-thread figure.plate");
    await expect(plate).toBeVisible();
    await expect(plate.locator("figcaption")).toContainText(
      "GET /api/v1/organisms/homo_sapiens/lineages?id=ENSG00000141510",
    );
    const runs = await plate
      .locator(".gene-thread__line")
      .evaluateAll((ls) => ls.map((l) => l.getAttribute("data-run")));
    expect(runs).toEqual((family.active[index] ?? []).map((r) => `${String(r[0])}-${String(r[r.length - 1])}`));
    const ticks = await plate
      .locator(".gene-thread__version")
      .evaluateAll((gs) => gs.map((g) => Number(g.getAttribute("data-release"))));
    expect(ticks).toEqual(family.versions[index]);
    // No pen runs over it: nothing was walked.
    await expect(plate.locator(".pen")).toHaveCount(0);
    // One press on the link under it shows the walked path.
    await page.getByRole("link", { name: /^Follow it from release 48/ }).click();
    await waitForResult(page);
    await expect(page.getByRole("group", { name: /^Path of ENSG00000141510 from release 48 to 115/ })).toBeVisible();
  });

  test("what left the surface is one gesture away: the settings in Edit, a lane's kind in its note", async ({
    page,
  }, info) => {
    await page.goto(convertUrl(data.long));
    await waitForResult(page);
    // The defaults are not under the query; Edit opens every setting.
    await expect(page.locator(".answer__asked-words")).toHaveCount(0);
    await page.getByRole("button", { name: "Edit the conversion" }).click();
    await page.locator(".convert-form__settings-toggle").click();
    await expect(page.getByRole("switch", { name: "Allow bridges" })).toBeChecked();
    // A lane is named by its id alone; its kind is in its element's note.
    test.skip(isPhone(info), "the phone's timeline names its lanes beside them");
    for (const text of await page.locator(".pv-rows").allTextContents()) expect(text).not.toContain("Ensembl gene");
    const lane = page.locator(".pv-node-group").first();
    await lane.focus();
    await expect(page.getByRole("tooltip")).toContainText("Ensembl gene");
  });

  test("under reduced motion the answer stands finished in its first frame, the verdict before any drawing", async ({
    browser,
  }) => {
    const context = await browser.newContext({ reducedMotion: "reduce" });
    const page = await context.newPage();
    await page.goto(convertUrl(data.long));
    await page.locator(".pv-svg").waitFor({ state: "attached" });
    expect(await page.locator(".answer__target").count()).toBeGreaterThan(0);
    expect(await page.evaluate(() => document.getAnimations().filter((a) => a.playState === "running").length)).toBe(0);
    await context.close();
  });
});

test("while an answer is on its way, Edit stands where the answer's Edit stands", async ({ page }) => {
  // The answer is held back a moment, so that the waiting verdict can be measured before it comes.
  let release: () => void = () => undefined;
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route("**/api/v1/organisms/*/convert?*", async (route) => {
    await held;
    await route.continue();
  });
  await page.goto(convertUrl(data.long));
  const edit = page.getByRole("button", { name: /^Edit/ });
  await expect(page.locator(".result--loading")).toBeVisible();
  // At the right end of the verdict's line, as far under its hairline (on a phone: in the row under the verdict, at
  // the column's left edge, under the query).
  const place = async () => {
    const [box, panel, query] = await Promise.all([
      edit.boundingBox(),
      page.locator(".answer-panel").first().boundingBox(),
      page.locator(".answer__query-id").first().boundingBox(),
    ]);
    return {
      x: box?.x ?? -1,
      dy: (box?.y ?? 0) - (panel?.y ?? 0),
      under: (box?.y ?? 0) - ((query?.y ?? 0) + (query?.height ?? 0)),
    };
  };
  const waiting = await place();
  release();
  await waitForResult(page);
  const answered = await place();
  expect(Math.abs(waiting.x - answered.x), "the same place across the line").toBeLessThan(2);
  if (isPhone(test.info())) {
    expect(waiting.under, "under the query").toBeGreaterThan(0);
    expect(answered.under, "under the query").toBeGreaterThan(0);
  } else expect(Math.abs(waiting.dy - answered.dy), "the same place under the verdict's hairline").toBeLessThan(2);
});
