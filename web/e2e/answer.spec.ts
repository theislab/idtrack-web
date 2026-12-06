// The answer's rules checked on the page: every warning of IDTrack's answer stands on the verdict once, by its title
// in IDTrack's words with its way on, a tie of genes is said as IDTrack says it, what decided is the Decision tab's one
// claim, an identifier not found is told what its form is and where another graph holds it (on the real graphs, by
// the cases IDTrack's documentation names); and on any graph, the layout rules of the answer: the card
// of a candidate on a phone sets each value beside its column's name, the places' drawing sets no text on a bar, and
// the answer comes before its actions on a phone.
import { expect, test, type Page } from "@playwright/test";
import { convertUrl, data, expectAccessible, isPhone, pressEdit, waitForResult } from "./helpers";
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

interface Note {
  code: string;
  tone: string;
  text: string;
  genes: string[];
}

interface Warning {
  code: string;
  texts: string[];
}

/** The warnings of the api's answer to the page's query (`id`, `from`, `to`, `db` as the page's address names them),
 *  one for each code in IDTrack's order, with the text of each of its notes as the page writes it (an identifier in
 *  backticks is set as code, without them); a note that explains a status without an answer heads the verdict, not
 *  its warnings. */
async function warningsOf(page: Page, query: string): Promise<Warning[]> {
  const asked = new URLSearchParams(query);
  const parameters = new URLSearchParams({ identifier: asked.get("id") ?? "", explain: "true" });
  for (const [from, to] of [
    ["from", "from_release"],
    ["to", "to_release"],
    ["db", "to_database"],
    ["inference", "inference"],
  ] as const) {
    const value = asked.get(from);
    if (value !== null) parameters.set(to, value);
  }
  const response = await page.request.get(`/api/v1/organisms/${data.organism}/convert?${parameters.toString()}`);
  const answer = (await response.json()) as { notes: Note[]; candidates: { best: boolean }[] };
  const vocabulary = (await (await page.request.get("/api/v1/vocabulary")).json()) as {
    notes: { code: string; explains_status: boolean }[];
  };
  const explains = new Set(vocabulary.notes.filter((n) => n.explains_status).map((n) => n.code));
  const answered = answer.candidates.some((c) => c.best);
  const heading = answered ? undefined : answer.notes.find((n) => explains.has(n.code))?.code;
  const warnings: Warning[] = [];
  for (const note of answer.notes) {
    if (note.tone !== "warning" || note.code === heading) continue;
    const known = warnings.find((w) => w.code === note.code);
    const text = note.text.replace(/`/g, "");
    if (known) known.texts.push(text);
    else warnings.push({ code: note.code, texts: [text] });
  }
  return warnings;
}

/** The verdict writes every warning of the api's answer once, each its own line: IDTrack's sentence where the code has
 *  one note, its notes counted where it has several (each written out on the Evidence tab). */
async function expectWarningLines(page: Page, query: string): Promise<Warning[]> {
  const warnings = await warningsOf(page, query);
  const lines = page.getByRole("list", { name: "Warnings to weigh" }).locator(".answer__caution");
  await expect(lines).toHaveCount(warnings.length);
  for (const warning of warnings) {
    const [only] = warning.texts;
    if (warning.texts.length === 1 && only !== undefined) await expect(lines.filter({ hasText: only })).toHaveCount(1);
    else await expect(lines.filter({ hasText: "written out on the Evidence tab" })).not.toHaveCount(0);
  }
  return warnings;
}

test("each warning of an answer across assemblies stands once on the verdict, in IDTrack's words", async ({ page }) => {
  test.skip(!pig, "the pig graph's answers across assemblies");
  for (const query of ["id=ENSSSCP00000069370.1&to=56", "id=XM_001925116&to=56"]) {
    await open(page, query);
    const warnings = await expectWarningLines(page, query);
    // One line for each code, however many notes it has.
    expect(new Set(warnings.map((w) => w.code)).size).toBe(warnings.length);
  }
});

test("the warnings of an answer lead its Evidence tab, each with the limitation it falls under", async ({ page }) => {
  test.skip(!pig, "the pig graph's IDTrack's documented example");
  const query = "id=ENSSSCG00000014532&from=56&to=98";
  await open(page, query);
  const warnings = await expectWarningLines(page, query);
  // Each line is its title and IDTrack's sentence (no card on it); what it rests on is on the Evidence tab.
  await expect(page.getByRole("list", { name: "Warnings to weigh" }).getByRole("button")).toHaveCount(0);
  await page.getByRole("tab", { name: /^Evidence/ }).click();
  const items = page.getByRole("list", { name: "Evidence to weigh" }).locator(".evidence-list__item--warning");
  await expect(items).toHaveCount(warnings.length);
  for (const [i, warning] of warnings.entries())
    await expect(items.nth(i).locator(".evidence__card-code")).toHaveText(
      `Read from the API's answer: notes[].code = ${warning.code}`,
    );
  await expectAccessible(page);
});

test("a name another source gives another gene, and a retired id answered by its content, say so on the verdict", async ({
  page,
}) => {
  test.skip(!human, "the human graph's documented cases");
  const query = "id=HLA-DRB3&from=70&to=70&db=HGNC%20Symbol";
  await open(page, query);
  const warnings = await expectWarningLines(page, query);
  expect(warnings.map((w) => w.code)).toContain("name_elsewhere");
  await expectAccessible(page);
  // The retired MIR21 id: answered by the content of its transcripts; the Decision tab says what decided.
  await open(page, "id=ENSG00000199004&from=84");
  await expectWarningLines(page, "id=ENSG00000199004&from=84");
  await page.getByRole("tab", { name: /^Decision/ }).click();
  // The gene by its id, with the symbol IDTrack gives it where it gives one (its database said to a reader alone).
  await expect(page.locator(".decision__sentence")).toHaveText(
    /^Decided by [^:]+: ENSG\d+\.\d+(?: , [^:]+: [\w.-]+)?\. /,
  );
});

test("a tie of genes of different entry genes is said as a tie of its genes, a note for each gene", async ({
  page,
}) => {
  test.skip(!human, "the human graph's MAT1");
  await open(page, "id=MAT1&from=60");
  // What a tie of genes means for a list stands with the status; the decision is the Decision tab's.
  await expect(page.locator(".answer__guidance")).toContainText("For a list or a count matrix");
  await expect(page.getByRole("list", { name: "Warnings to weigh" })).toContainText("one note for each of 2 genes");
  await page.getByRole("tab", { name: /^Decision/ }).click();
  await expect(page.locator(".decision__sentence")).toHaveText(/^A .+ of 2 genes: /);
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

test("on a phone each card sets its values beside their column's names; the verdict's one menu leaves the answer its line", async ({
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
  // Edit, Copy and Cite are one menu, "⋯", at the right end of the query's row; the answer below has the line's width.
  const actions = page.locator(".answer__actions");
  await expect(actions.getByRole("button")).toHaveCount(1);
  await expect(actions.getByRole("button", { name: /^This answer: edit/ })).toBeVisible();
  const [menu, panel, to] = await Promise.all([
    actions.boundingBox(),
    page.locator(".answer-panel").first().boundingBox(),
    page.locator(".answer__to").first().boundingBox(),
  ]);
  if (!menu || !panel || !to) throw new Error("the verdict is not drawn");
  expect(Math.abs(menu.x + menu.width - (panel.x + panel.width)), "at the column's right edge").toBeLessThan(2);
  expect(to.y, "the answer under the menu").toBeGreaterThan(menu.y + menu.height - 1);
  expect(to.width, "the answer's line is the column's").toBeGreaterThan(panel.width - 2);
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
  test("is named by a sentence of its path, sets no style its policy blocks, and is drawn by the pen once", async ({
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
    const drawing = page.getByRole("group", { name: /^The path of .+\.$/ });
    await expect(drawing).toBeVisible();
    // The pen's draw ends; no style was blocked on the way (every engine reports one it blocks).
    await expect(drawing).not.toHaveAttribute("data-pen-state", /./, { timeout: 5_000 });
    expect(await page.evaluate(() => (window as unknown as { violations: string[] }).violations)).toEqual([]);
    // Shown again (another tab, then Path), the drawing stands finished at once.
    await page.getByRole("tab", { name: /^Decision/ }).click();
    await page.getByRole("tab", { name: /^Path/ }).click();
    await expect(drawing).toBeVisible();
    expect(await drawing.getAttribute("data-pen-state")).toBeNull();
  });

  test("counts a split's or merge's other ids beyond those drawn, every lane named in the monospaced face", async ({
    page,
  }) => {
    await page.goto(convertUrl(data.long));
    await waitForResult(page);
    const drawing = page.getByRole("group", { name: /^The path of/ });
    await expect(drawing).toBeVisible();
    for (const count of await drawing.locator(".pd-label--count").allTextContents())
      expect(Number(count.replace("+", ""))).toBeGreaterThanOrEqual(1);
    const lanes = drawing.locator(".pd-label--lane");
    expect(await lanes.count()).toBeGreaterThan(0);
    for (const family of await lanes.evaluateAll((ids) => ids.map((id) => getComputedStyle(id).fontFamily)))
      expect(family).toMatch(/mono/i);
  });
});

test.describe("the answer's panels say each fact once", () => {
  test("Decision: what decided and how the evidence agreed are the one claim; the statements are one flat fold", async ({
    page,
  }) => {
    test.skip(!human, "the human graph's split of ENSG00000239975");
    await open(page, "id=ENSG00000239975&from=115&to=48&tab=decision");
    const panel = page.locator(".decision");
    // No table on the surface: the sentence says what decided and the genes it gives.
    await expect(panel.locator("tr.compare__row")).toHaveCount(0);
    await expect(page.locator(".decision__sentence")).toHaveText(/^A .+ of \d+ genes: /);
    // One fold opens every kind of statement in IDTrack's order, flat: nothing opens again in it.
    await page.getByRole("button", { name: /^Statement by statement/ }).click();
    const vocabulary = (await (await page.request.get("/api/v1/vocabulary")).json()) as {
      statements: { code: string; title: string }[];
    };
    const kinds = [...new Set([...vocabulary.statements.map((s) => s.code), "shared_identifier"])];
    await expect(panel.locator("tr.compare__row")).toHaveCount(kinds.length);
    await expect(panel.locator("tr.compare__row--decided")).toHaveCount(1);
    await expect(page.locator(".decision__meanings")).toContainText("Each kind of statement IDTrack reads");
    await expect(
      panel.locator(".decision__compare-fold .expandable__frame .expandable, .decision__compare-fold details"),
    ).toHaveCount(0);
    // Every candidate is one row a press away, the rows flat: nothing in what that press opened opens again (a row's
    // button acts: it draws its candidate strong on the path).
    await page.getByRole("button", { name: /^Every candidate/ }).click();
    const rows = page.getByRole("region", { name: "Every candidate" }).locator("tbody tr");
    await expect(rows.first()).toBeVisible();
    expect(await rows.count()).toBeGreaterThan(1);
    await expect(
      page
        .getByRole("region", { name: "Every candidate" })
        .locator("tbody")
        .locator("details, [aria-expanded], [aria-haspopup], [role='tab']"),
    ).toHaveCount(0);
    await expectAccessible(page);
  });

  test("Evidence: each warning once in IDTrack's words, its facts a press away, codes for programs", async ({
    page,
  }) => {
    test.skip(!human, "the human graph's ENSG00000258574 back in time");
    const query = "id=ENSG00000258574&from=64&to=48";
    await open(page, `${query}&tab=evidence`);
    const warnings = await warningsOf(page, query);
    const list = page.getByRole("list", { name: "Evidence to weigh" });
    // Each warning is written out once, with every sentence of IDTrack's of its code.
    const items = list.locator(".evidence-list__item--warning");
    await expect(items).toHaveCount(warnings.length);
    for (const [i, warning] of warnings.entries())
      for (const text of warning.texts) await expect(items.nth(i)).toContainText(text);
    // The code it is read from closes each warning's card, written flat (nothing opens inside the tab's one level).
    const codes = items.locator(".evidence__card-code");
    await expect(codes).toHaveCount(await items.count());
    await expect(codes.first()).toHaveText(/^Read from the API's answer: notes\[\]\.code = [a-z_]+$/);
    await expect(items.locator("button, details, summary")).toHaveCount(0);
    // A fact opens on a press, its card flat inside.
    const fact = list.locator(".evidence-list__fact > .expandable__summary").first();
    await expect(fact).toHaveAttribute("aria-expanded", "false");
    await fact.click();
    await expect(list.locator(".evidence-list__item--fact .evidence__card-code").first()).toBeVisible();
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
    // The Walked stage says its kinds of step and the links through a shared identifier considered, each a line:
    // nothing in it opens.
    const walked = page.locator(".anatomy__stage", { hasText: "Walked" });
    await expect(walked).toContainText("links through a shared identifier considered");
    await expect(walked.locator("button, [aria-expanded]")).toHaveCount(0);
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
    await pressEdit(page);
    const grown = await heights;
    const whole = Math.max(...grown);
    expect(whole).toBeGreaterThan(40);
    expect(
      grown.some((h) => h > 2 && h < whole - 2),
      "a height between none and whole",
    ).toBe(true);
    for (let k = 1; k < grown.length; k++) expect(grown[k]).toBeGreaterThanOrEqual((grown[k - 1] ?? 0) - 0.5);
    expect(await answerX(), "the answer's column does not move").toBe(before);
    // While the form is open its rule is the one boundary over the verdict: the verdict's upper hairline is not drawn.
    expect(
      await page
        .locator(".answer-panel")
        .first()
        .evaluate((e) => getComputedStyle(e).borderTopColor),
    ).toBe("rgba(0, 0, 0, 0)");
    await pressEdit(page, "Close");
    await expect(page.locator(".convert-edit")).toHaveCount(0);
    expect(await answerX()).toBe(before);
    expect(
      await page
        .locator(".answer-panel")
        .first()
        .evaluate((e) => getComputedStyle(e).borderTopColor),
    ).not.toBe("rgba(0, 0, 0, 0)");
    // Edit's target (on a phone the verdict's one menu) is at least 32 px each way.
    const edit = await page.locator(".answer__actions > *").first().boundingBox();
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

  test("the case tour is one row: the case and one arrow to the next; the arrow keys step through the cases", async ({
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
    const here = tour.locator(".case-tour__here");
    const next = tour.getByRole("link", { name: /^Next case: / });
    await expect(here).toBeVisible();
    await expect(here).toContainText(`Case 2 of ${cases.length}`);
    // One arrow: the tour's one control (the previous case is the left arrow key, and Back).
    await expect(tour.getByRole("link")).toHaveCount(1);
    const [h, n] = await Promise.all([here, next].map((l) => l.boundingBox()));
    if (!h || !n) throw new Error("the tour's parts are not drawn");
    // One row, in reading order, the arrow a 44 px target; the words begin at the verdict's edge.
    expect(Math.abs(n.y + n.height / 2 - (h.y + h.height / 2))).toBeLessThan(4);
    expect(h.x + h.width).toBeLessThanOrEqual(n.x + 1);
    expect(Math.min(n.width, n.height)).toBeGreaterThanOrEqual(44);
    const edge = await page.locator(".answer-panel").first().boundingBox();
    expect(Math.abs(h.x - (edge?.x ?? 0))).toBeLessThan(1);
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
    await page.getByRole("button", { name: /^This answer: / }).click();
    const items = page.locator(".answer__more-item");
    const at = (await items.allTextContents()).findIndex((t) => t.startsWith("A link"));
    const item = items.nth(at);
    await item.click();
    await expect(page.locator(".answer__more .copied-check")).toBeVisible();
    await expect(item).toContainText("Copied");
    await expect(item).toBeHidden({ timeout: 3000 });
    expect(await page.evaluate(() => navigator.clipboard.readText())).toContain("/convert?");
  });

  test("an answer read and answered at one release leads to its gene's history from its one menu", async ({ page }) => {
    test.skip(!human, "TP53 of the human graph");
    await open(page, "id=TP53");
    await page.getByRole("button", { name: /^This answer: / }).click();
    const follow = page.getByRole("link", { name: /^Follow it from release \d+/ });
    await expect(follow).toBeVisible();
    await follow.click();
    await waitForResult(page);
    // Followed to the graph's last release.
    const { snapshot_release: top } = (await (await page.request.get("/api/v1/organisms/homo_sapiens")).json()) as {
      snapshot_release: number;
    };
    await expect(page).toHaveURL(new RegExp(`id=ENSG00000141510&from=48&to=${String(top)}$`));
    // The answer followed walks Ensembl's history of the gene.
    const answer = (await (
      await page.request.get(
        `/api/v1/organisms/homo_sapiens/convert?identifier=ENSG00000141510&from_release=48&to_release=${String(top)}&explain=true`,
      )
    ).json()) as { candidates: { best: boolean; path: number[] }[]; path: { steps: { kind: string }[] } };
    const walked = answer.candidates.find((c) => c.best)?.path ?? [];
    expect(walked.filter((i) => answer.path.steps[i]?.kind === "history").length).toBeGreaterThan(0);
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
/** A step of a path, as the api sends it (the fields a split's or merge's other ids are read by). */
interface Step {
  kind: string;
  source: string | null;
  target: string;
  splits: number;
  merges: number;
  old_release: number | null;
  new_release: number | null;
}
interface PathAnswer {
  path: { steps: { kind: string; splits: number; merges: number; old_release: number | null }[] } | null;
}

test.describe("the answer on the paper", () => {
  test("the Evidence tab's count says what it counts, or the tab shows none", async ({ page }, info) => {
    await page.goto(convertUrl(data.long));
    await waitForResult(page);
    const tab = page.getByRole("tab", { name: /^Evidence/ });
    test.skip((await tab.count()) === 0, "this answer holds no evidence");
    const shown = (await tab.innerText()).replace(/\s+/g, " ").trim();
    // Never a bare number: its words name warnings or facts beside every number, or (on a phone) no count is shown.
    if (isPhone(info)) expect(shown).toBe("Evidence");
    else expect(shown).toMatch(/^Evidence \d+ (warnings?|facts?)( · \d+ facts?)?$/);
  });

  test("the verdict has no card: no background, no frame, no shadow but its boxed buttons; its id no control of its own; axe clean", async ({
    page,
  }) => {
    await page.goto(convertUrl(data.long));
    await waitForResult(page);
    const verdict = page.getByRole("region", { name: /^The answer: / });
    await expect(verdict).toBeVisible();
    const { marks, boxed } = await verdict.evaluate((root) => {
      const found: string[] = [];
      // The interaction rule's boxed buttons (Edit, the verdict's menu, a long list's "Show all n") are the one
      // hairline box it may hold.
      const boxedButtons: string[] = [];
      const transparent = (c: string) => c === "transparent" || /rgba\(.*,\s*0\)$/.test(c);
      for (const element of [root, ...root.querySelectorAll<HTMLElement>("*")]) {
        if (element.closest("svg, .hovercard__card")) continue;
        // A box is a container of 1 500 px² or more (the size a first screen's boxes are counted from); a glyph's ring is no box.
        const box = element.getBoundingClientRect();
        if (box.width * box.height < 1500) continue;
        const s = getComputedStyle(element);
        const sides = ["top", "right", "bottom", "left"].filter(
          (k) =>
            parseFloat(s.getPropertyValue(`border-${k}-width`)) > 0 &&
            s.getPropertyValue(`border-${k}-style`) !== "none",
        ).length;
        const parent = getComputedStyle(element.parentElement ?? element).backgroundColor;
        const control = element.matches("button.button, button.plate__key");
        if (sides >= 3)
          if (control) boxedButtons.push(`${element.getAttribute("class") ?? ""} | ${element.textContent.trim()}`);
          else found.push(`${element.getAttribute("class") ?? ""} border`);
        if (!transparent(s.backgroundColor) && s.backgroundColor !== parent)
          found.push(`${element.getAttribute("class") ?? ""} fill`);
        if (s.boxShadow !== "none") found.push(`${element.getAttribute("class") ?? ""} shadow`);
      }
      return { marks: found, boxed: boxedButtons };
    });
    expect(marks).toEqual([]);
    // The boxes it holds are buttons alone: its actions (Edit and the one menu; on a phone the one "⋯") and, where the
    // answer is a long list of ids, the list's "Show all n"; the miniature has no Key of its own (the full figure's
    // Key serves it).
    expect(boxed.filter((b) => /answer__(edit|action)/.test(b)).length).toBeGreaterThanOrEqual(1);
    for (const b of boxed) expect(b).toMatch(/answer__(edit|action)| \| Show (all [\d ]+|the first [\d ]+)$/);
    expect(boxed.length).toBeLessThanOrEqual(3);
    await expect(verdict.locator(".plate__key")).toHaveCount(0);
    // The answer's identifier is no box and no control of its own: an Ensembl gene id is one link, to the gene's page
    // (its link's one underline), any other id plain text.
    const target = verdict.locator(".answer__target").first();
    await expect(target.locator("button, [tabindex]")).toHaveCount(0);
    const links = target.locator("a");
    expect(await links.count()).toBeLessThanOrEqual(1);
    if ((await links.count()) === 1)
      await expect(links).toHaveAttribute("href", new RegExp(`^/organisms/${data.organism}/genes/ENS[A-Z]*G\\d{11}`));
    const idStyle = await target.evaluate((t) => {
      const s = getComputedStyle(t);
      return { line: s.textDecorationLine, border: s.borderBottomStyle };
    });
    expect(idStyle).toEqual({ line: "none", border: "none" });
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

  test("Edit carries its key's sign, '/', where a keyboard is likely (from 1280 px), and only there", async ({
    page,
  }, info) => {
    await page.goto(convertUrl(data.long));
    await waitForResult(page);
    const kbd = page.locator(".answer__edit kbd.answer__kbd");
    if (isPhone(info)) {
      await expect(kbd.filter({ visible: true })).toHaveCount(0);
      return;
    }
    await expect(kbd).toBeVisible();
    await expect(kbd).toHaveText("/");
    await expect(kbd).toHaveAttribute("aria-hidden", "true");
    // The key itself is named for a screen reader on the button (its press is the verdict's test above).
    await expect(page.locator(".answer__edit")).toHaveAttribute("aria-keyshortcuts", "/");
  });

  test("every answer's identifiers begin at the answer's column: one id, a list of one gene's ids, a tie", async ({
    page,
  }) => {
    const asked = [convertUrl(data.long), ...(human ? ["/convert?organism=homo_sapiens&id=MLL2"] : [])];
    for (const address of asked) {
      await page.goto(address);
      await waitForResult(page);
      const { label, ids } = await page.locator(".answer__to").evaluate((to) => ({
        label: to.querySelector(".answer__label")?.getBoundingClientRect().left ?? -1,
        ids: [...to.querySelectorAll(".answer__target .mono")].map((e) => e.getBoundingClientRect().left),
      }));
      expect(ids.length, address).toBeGreaterThan(0);
      // A tie's or a list's bar stands in the gutter, left of the column.
      for (const x of ids) expect(Math.abs(x - label), address).toBeLessThanOrEqual(1);
    }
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
    // 40 px from 1280 px wide, 28 px where an answer is several ids and on a phone, where its line holds it (a longer
    // id's type shrinks to its line).
    const several = (await page.locator(".answer__targets--many").count()) > 0;
    if (isPhone(info)) expect(sizes.answer).toBeLessThanOrEqual(28);
    else expect(sizes.answer).toBe(several ? 28 : 40);
    const fits = await page
      .locator(".answer__target .mono")
      .first()
      .evaluate(
        (e) => e.getBoundingClientRect().right <= (e.closest(".answer")?.getBoundingClientRect().right ?? 0) + 0.5,
      );
    expect(fits, "the identifier stays in its line").toBe(true);
  });

  test("a split's or merge's other ids are loose ends at their knot, as many as the API counts, the rest counted", async ({
    page,
  }) => {
    test.skip(!human && !pig, "the showcase's merge (human) or a walk back through four splits and merges (pig)");
    const query = human ? "id=ENSG00000258574&from=64&to=48" : "id=ENSSSCG00000055130&from=115&to=56";
    const params = human
      ? "identifier=ENSG00000258574&from_release=64&to_release=48"
      : "identifier=ENSSSCG00000055130&from_release=115&to_release=56";
    const answer = (await (
      await page.request.get(`/api/v1/organisms/${data.organism}/convert?${params}&explain=true`)
    ).json()) as PathAnswer & { candidates: { best: boolean; path: number[]; final_path: number[] }[] };
    await open(page, query);
    const drawing = page.getByRole("group", { name: /^The path of/ });
    await expect(drawing).toBeVisible();
    const best = answer.candidates.find((c) => c.best);
    const steps = best ? [...best.path, ...best.final_path] : [];
    const knots = await drawing.locator(".pd-knot").evaluateAll((ks) =>
      ks.map((k) => ({
        key: k.getAttribute("data-knot") ?? "",
        steps: (k.getAttribute("data-steps") ?? "").split(" ").filter(Boolean).map(Number),
      })),
    );
    const ends = await drawing.locator(".pd-loose").count();
    const counted = (await drawing.locator(".pd-label--count").allTextContents()).reduce(
      (n, t) => n + Number(t.replace("+", "")),
      0,
    );
    const candidates = await drawing.locator("[data-candidate]").count();
    // Every other id of the best path's splits and merges is a loose end, counted, or a candidate drawn from its knot.
    const others = knots
      .flatMap((k) => k.steps)
      .map((i) => answer.path?.steps[steps[i] ?? -1])
      .reduce((n, st) => n + (st?.splits ?? 0) + (st?.merges ?? 0), 0);
    expect(ends + counted).toBeLessThanOrEqual(others);
    expect(ends + counted + candidates).toBeGreaterThanOrEqual(others);
    await expectAccessible(page);
  });

  test("every other id of every split and merge of the showcase's first case is named in words, at its release", async ({
    page,
  }) => {
    test.skip(!human && !pig, "the showcase's first case of the human or the pig graph");
    test.setTimeout(180_000);
    const queries = (await (await page.request.get(`/api/v1/organisms/${data.organism}/showcase/queries`)).json()) as {
      cases: { kind: string; query: ShowcaseQuery }[];
    };
    const first = queries.cases[0];
    test.skip(!first, "no case");
    if (!first) return;
    const q = first.query;
    const params = new URLSearchParams({ identifier: q.identifier, explain: "true" });
    if (q.from_release !== null) params.set("from_release", String(q.from_release));
    if (q.to_release !== null) params.set("to_release", String(q.to_release));
    if (q.to_database !== null) params.set("to_database", q.to_database);
    const answer = (await (await page.request.get(`/api/v1/organisms/${data.organism}/convert?${params}`)).json()) as {
      read_at: { first: number; last: number };
      to_release: number;
      path: { steps: Step[] } | null;
      candidates: { best: boolean; path: number[]; final_path: number[] }[];
    };
    const best = answer.candidates.find((c) => c.best);
    const steps = (best ? [...best.path, ...best.final_path] : [])
      .map((i) => answer.path?.steps[i])
      .filter((st): st is Step => st?.kind === "history" && st.splits + st.merges > 0);
    expect(steps.length, "the case holds a split or a merge").toBeGreaterThan(0);
    // The other ids, from the graph's lineages (not the page's own way of asking): a split's are the ids the earlier
    // id passed to at the step's old release, a merge's those that passed to the later id at its new release.
    const back = answer.to_release < answer.read_at.first;
    const stable = (id: string) => id.replace(/\.\d+$/, "");
    const expected: { release: number; ids: string[] }[] = [];
    for (const st of steps) {
      const [earlier, later] = (back ? [st.target, st.source] : [st.source, st.target]).map((id) => stable(id ?? ""));
      const family = (await (
        await page.request.get(`/api/v1/organisms/${data.organism}/lineages?id=${earlier ?? ""}`)
      ).json()) as LineageAnswer & { edges: (number | null)[][] };
      const e = family.ids.indexOf(earlier ?? "");
      const l = family.ids.indexOf(later ?? "");
      const splits = family.edges.filter((x) => x[0] === e && x[2] === st.old_release && x[1] !== l);
      const merges = family.edges.filter((x) => x[1] === l && x[3] === st.new_release && x[0] !== e);
      expect(splits).toHaveLength(st.splits);
      expect(merges).toHaveLength(st.merges);
      if (st.splits)
        expected.push({ release: st.new_release ?? 0, ids: splits.map((x) => family.ids[x[1] ?? -1] ?? "") });
      if (st.merges)
        expected.push({ release: st.old_release ?? 0, ids: merges.map((x) => family.ids[x[0] ?? -1] ?? "") });
    }
    await page.goto(caseHref(caseQueryOf(data.organism, q)));
    await waitForResult(page);
    // The knot's hint says where they are named.
    const drawing = page.getByRole("group", { name: /^The path of/ });
    await expect(drawing.locator(".pd-knot[aria-label*='Each is named in']").first()).toBeAttached();
    await page.getByRole("radio", { name: "In words" }).click();
    const words = page.locator(".reading");
    // A path of more splits and merges names each on a press of its one fold.
    const closed = words.getByRole("button", { name: "Name them", expanded: false });
    while ((await closed.count()) > 0) await closed.first().click();
    await expect(words.locator(".steps__peers", { hasText: "asking…" })).toHaveCount(0, { timeout: 60_000 });
    const lists = await words.locator(".steps__peers").allTextContents();
    for (const { release, ids } of expected) {
      const list = lists.find((t) => t.includes(`release ${String(release)}: `) && ids.every((id) => t.includes(id)));
      expect(list, `the ${String(ids.length)} other ids at release ${String(release)}: ${ids.join(", ")}`).toBeTruthy();
    }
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
    // The answer's menu walks it.
    await page.getByRole("button", { name: /^This answer: / }).click();
    await page.getByRole("link", { name: /^Follow it from release 48/ }).click();
    await waitForResult(page);
    await expect(page.getByRole("group", { name: /^The path of ENSG00000141510/ })).toBeVisible();
  });

  test("what left the surface is one gesture away: the settings in Edit, a lane's kind in its note", async ({
    page,
  }, info) => {
    await page.goto(convertUrl(data.long));
    await waitForResult(page);
    // The defaults are not under the query; Edit shows every setting, open.
    await expect(page.locator(".answer__asked-words")).toHaveCount(0);
    await pressEdit(page);
    await expect(page.locator(".convert-form__settings-toggle")).toHaveCount(0);
    await expect(page.getByRole("switch", { name: "Allow inference" })).toBeChecked();
    // A lane is named by its id alone; a knot's reading is its hint.
    test.skip(isPhone(info), "the phone's drawing is read by the keyboard alike");
    for (const text of await page.locator(".pd-label--lane").allTextContents())
      expect(text).not.toContain("Ensembl gene");
    const drawing = page.getByRole("group", { name: /^The path of/ });
    await drawing.focus();
    await page.keyboard.press("ArrowRight");
    await expect(page.getByRole("tooltip")).toContainText(/release/);
  });

  test("under reduced motion the answer stands finished in its first frame, the verdict before any drawing", async ({
    browser,
  }) => {
    const context = await browser.newContext({ reducedMotion: "reduce" });
    const page = await context.newPage();
    await page.goto(convertUrl(data.long));
    await page.locator("svg.pd--full").waitFor({ state: "attached" });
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
  await expect(page.locator(".result--loading")).toBeVisible();
  // At the right end of the verdict's line, as far under its hairline (on a phone the answer's Edit is in its one
  // menu, "⋯", which ends where the waiting Edit ends).
  const place = async () => {
    const [box, panel] = await Promise.all([
      page.locator(".answer__actions").first().boundingBox(),
      page.locator(".answer-panel").first().boundingBox(),
    ]);
    return { right: (box?.x ?? 0) + (box?.width ?? 0), dy: (box?.y ?? 0) - (panel?.y ?? 0) };
  };
  const waitingEdit = await page.getByRole("button", { name: "Edit the conversion" }).boundingBox();
  const waiting = await place();
  release();
  await waitForResult(page);
  const answered = await place();
  if (isPhone(test.info())) expect(Math.abs(waiting.right - answered.right), "one right edge").toBeLessThan(2);
  else {
    const answeredEdit = await page.getByRole("button", { name: "Edit the conversion" }).boundingBox();
    expect(Math.abs((waitingEdit?.x ?? -1) - (answeredEdit?.x ?? -2)), "the same place across the line").toBeLessThan(
      2,
    );
    expect(Math.abs(waiting.dy - answered.dy), "the same place under the verdict's hairline").toBeLessThan(2);
  }
});

test("a long wait is one quiet line in the verdict's status row: it counts nothing and moves nothing", async ({
  page,
}) => {
  let release: () => void = () => undefined;
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route("**/api/v1/organisms/*/convert?*", async (route) => {
    await held;
    await route.continue();
  });
  await page.goto(convertUrl(data.long));
  const query = page.locator(".answer__query-id").first();
  await expect(query).toHaveText(data.long.identifier);
  const at1 = await query.boundingBox();
  expect(at1).not.toBeNull();
  const line = page.locator(".answer__waiting-line");
  await expect(line).toBeVisible({ timeout: 5000 });
  await expect(line).toHaveText(`Converting ${data.long.identifier} takes longer than usual. Cancel`);
  const at3 = await query.boundingBox();
  expect(at3?.y, "the query's line does not move when the wait is said").toBe(at1?.y);
  // No number counts up: the line is the same a second later.
  await page.waitForTimeout(1200);
  await expect(line).toHaveText(`Converting ${data.long.identifier} takes longer than usual. Cancel`);
  await expect(page.locator(".convert-waiting")).toHaveCount(0);
  await expectAccessible(page);
  await page.getByRole("button", { name: "Cancel" }).click();
  await expect(page.locator(".result-area .notice").getByText("was cancelled", { exact: false })).toBeVisible();
  release();
});

test("on a phone an address of a lower tab shows the tab with the answer it is about", async ({ page }, info) => {
  test.skip(!isPhone(info), "a phone's window");
  await page.goto(`${convertUrl(data.long)}&tab=record`);
  await waitForResult(page);
  const tabs = page.getByRole("tablist", { name: "The answer in detail" });
  await expect(tabs).toBeInViewport();
  const [answer, row] = await Promise.all([page.locator(".answer__to").first().boundingBox(), tabs.boundingBox()]);
  if (!answer || !row) throw new Error("no answer or tabs");
  const height = page.viewportSize()?.height ?? 0;
  // Where the answer's identifier line and the tab row fit in the window together, both are in it; where the verdict
  // is taller than the window (its warnings written out), the tab row stands at the top.
  if (row.y + row.height - answer.y <= height) {
    expect(answer.y, "the answer's identifier line in the window").toBeGreaterThanOrEqual(0);
    expect(answer.y + 24, "the answer's identifier line in the window").toBeLessThan(height);
  } else expect(row.y, "the tab row at the window's top").toBeLessThan(height / 4);
});
