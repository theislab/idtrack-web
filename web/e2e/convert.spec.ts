// Converting one identifier, and the path view with real data: what is drawn and read is what the api returned.
import { expect, test } from "@playwright/test";
import type { GraphDescription, ShowcaseResponse } from "../src/api/types";
import { examplesOf } from "../src/lib/home/examples";
import { lineageOf } from "../src/lib/path/lineage";
import { apiConvertUrl, convertUrl, data, expectAccessible, isPhone, pressEdit, shot, waitForResult } from "./helpers";

interface Step {
  kind: string;
  weight: number | null;
}
interface Candidate {
  best: boolean;
  target: string;
  path: number[];
  final_path: number[];
}
interface Result {
  candidates: Candidate[];
  path: { steps: Step[] } | null;
  decided_by: string | null;
  status: string;
  notes: { code: string; text: string }[];
  known_versions: string[];
}

test("convert a symbol from the form", async ({ page }, info) => {
  await page.goto(`/convert?organism=${data.organism}`);
  await page.getByLabel("Identifier", { exact: true }).fill(data.symbol.identifier);
  await page.getByRole("button", { name: "Convert", exact: true }).click();
  await waitForResult(page);
  await expect(page).toHaveURL(new RegExp(`id=${data.symbol.identifier}`));
  const answer = (await (await page.request.get(apiConvertUrl(data.symbol))).json()) as Result;
  // The first targets of each gene of the best answer stand in the answer (the rest on request).
  for (const best of answer.candidates.filter((c) => c.best).slice(0, 3)) {
    await expect(page.locator(".answer__targets")).toContainText(best.target);
  }
  await expectAccessible(page);
  await shot(page, info, "02-convert-symbol");
});

test("the path view draws and reads the api's path, step for step", async ({ page }, info) => {
  await page.goto(convertUrl(data.long));
  await waitForResult(page);
  const raw = await (await page.request.get(apiConvertUrl(data.long))).text();
  const answer = JSON.parse(raw) as Result;
  const steps = answer.path?.steps ?? [];
  expect(steps.length).toBeGreaterThan(3);

  // The reading ("In words") lists every step of the best candidate, in order (the others on choice); each score as
  // the api wrote it.
  await page.getByRole("radio", { name: "In words" }).click();
  const reading = page.locator(".reading");
  const best0 = answer.candidates.find((c) => c.best);
  const bestSteps = [...(best0?.path ?? []), ...(best0?.final_path ?? [])];
  await expect(reading.locator(".steps__row")).toHaveCount(bestSteps.length);
  const weights = [...raw.slice(raw.indexOf('"steps":')).matchAll(/"weight":(null|[-0-9.eE+]+)/g)].map((m) => m[1]);
  const readingText = await reading.innerText();
  for (const index of bestSteps) {
    const token = weights[index];
    if (token && token !== "null") expect(readingText).toContain(token);
  }

  // The drawing: one knot per mark of the best path, every step of it at a knot in the order of the walk.
  await page.getByRole("radio", { name: "Drawn" }).click();
  const drawing = page.getByRole("group", { name: /^The path of/ });
  await expect(drawing).toBeVisible();
  const held = (
    await drawing.locator(".pd-knot").evaluateAll((ks) => ks.map((k) => k.getAttribute("data-steps") ?? ""))
  ).flatMap((t) => t.split(" ").filter(Boolean).map(Number));
  expect(held).toEqual(bestSteps.map((_, i) => i));

  // Pointing at a knot shows its reading as a hint.
  if (!isPhone(info)) {
    await drawing.locator(".pd-knot").nth(1).hover();
    await expect(page.getByRole("tooltip")).toBeVisible();
  }
  await shot(page, info, "03-path-long");
  await expectAccessible(page);
});

test("the path view by keyboard alone", async ({ page }, info) => {
  await page.goto(convertUrl(data.long));
  await waitForResult(page);
  const drawing = page.getByRole("group", { name: /^The path of/ });
  // Tab from the page's start until the drawing's one tab stop is reached.
  let reached = false;
  for (let i = 0; i < 80 && !reached; i++) {
    await page.keyboard.press("Tab");
    reached = await drawing.evaluate((svg) => svg === document.activeElement);
  }
  expect(reached).toBe(true);
  // The arrow keys go along the walk: each knot in turn is the drawing's active one, its reading the hint.
  await page.keyboard.press("ArrowRight");
  const tip = page.getByRole("tooltip");
  await expect(tip).toBeVisible();
  const first = await tip.innerText();
  await page.keyboard.press("ArrowRight");
  await expect(tip).not.toHaveText(first);
  const active = await drawing.getAttribute("aria-activedescendant");
  expect(await page.locator(`[id="${active ?? ""}"]`).getAttribute("aria-label")).toBe(await tip.innerText());
  await page.keyboard.press("End");
  await expect(tip).toContainText("The answer at release");
  // The hint stands whole in the window.
  const box = await tip.boundingBox();
  expect(box?.y ?? -1).toBeGreaterThanOrEqual(0);
  expect((box?.y ?? 0) + (box?.height ?? 0)).toBeLessThanOrEqual(page.viewportSize()?.height ?? 0 + 1);
  await shot(page, info, "04-path-keyboard");
  // Escape hides the hint; the focus stays on the drawing.
  await page.keyboard.press("Escape");
  await expect(tip).toHaveCount(0);
  await expect(drawing).toBeFocused();
});

test("on a phone the path runs down the page, its ids upright beside their lanes", async ({ page }, info) => {
  test.skip(!isPhone(info), "the drawing down the page is the phone's");
  await page.goto(convertUrl(data.long));
  await waitForResult(page);
  const drawing = page.getByRole("group", { name: /^The path of/ });
  await expect(drawing).toBeVisible();
  // Its rule stands upright at the left, its numbers at its left.
  const lines = await drawing
    .locator(".fig-axis__line")
    .evaluateAll((ls) => ls.map((l) => [l.getAttribute("x1"), l.getAttribute("x2")]));
  expect(lines.length).toBeGreaterThan(0);
  for (const [x1, x2] of lines) expect(x1).toBe(x2);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await shot(page, info, "05-path-phone");
});

test("a hint of the path view can be pointed at, and Escape hides it without moving focus (WCAG 1.4.13)", async ({
  page,
}, info) => {
  test.skip(isPhone(info), "a touch screen has no pointing");
  await page.goto(convertUrl(data.long));
  await waitForResult(page);
  const drawing = page.getByRole("group", { name: /^The path of/ });
  const item = drawing.locator(".pd-knot").nth(1);
  await item.scrollIntoViewIfNeeded();
  const box = await item.boundingBox();
  if (!box) throw new Error("the knot has no box");
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  const tip = page.getByRole("tooltip");
  await expect(tip).toBeVisible();
  // Escape hides it, wherever the focus is, and the focus does not move.
  await page.locator("body").focus();
  const focused = await page.evaluate(() => document.activeElement?.tagName ?? "");
  await page.keyboard.press("Escape");
  await expect(tip).toHaveCount(0);
  expect(await page.evaluate(() => document.activeElement?.tagName ?? "")).toBe(focused);
});

test("in forced colours, every text of the answer's figures is the system's text colour", async ({ browser }) => {
  const context = await browser.newContext({ forcedColors: "active", colorScheme: "dark" });
  const page = await context.newPage();
  await page.goto(convertUrl(data.long));
  await waitForResult(page);
  const dark = await page.evaluate(() =>
    [...document.querySelectorAll(".result svg text")]
      .map((t) => ({ name: t.getAttribute("class") ?? "", fill: getComputedStyle(t).fill }))
      .filter(({ fill }) => {
        const m = /rgb\((\d+), (\d+), (\d+)/.exec(fill);
        return m ? (Number(m[1]) + Number(m[2]) + Number(m[3])) / 3 < 128 : false;
      }),
  );
  expect(dark).toEqual([]);
  // A text drawn with a stroke (a halo of the canvas) draws it behind its glyphs, never over them.
  const eroded = await page.evaluate(() =>
    [...document.querySelectorAll(".result svg text")]
      .map((t) => ({ name: t.getAttribute("class") ?? "", style: getComputedStyle(t) }))
      .filter(({ style }) => style.stroke !== "none" && !style.paintOrder.startsWith("stroke"))
      .map(({ name }) => name),
  );
  expect(eroded).toEqual([]);
  await context.close();
});

test("a conversion back in time", async ({ page }, info) => {
  await page.goto(convertUrl(data.backward));
  await waitForResult(page);
  await page.getByRole("radio", { name: "In words" }).click();
  // Each step of Ensembl's history in Ensembl's direction (the releases ascending), the walk's direction marked apart.
  await expect(page.locator(".reading")).toContainText("walked backward");
  for (const when of await page.locator(".reading .steps__when").allInnerTexts()) {
    const [a, b] = when.split("→").map((t) => Number(t.trim()));
    if (a !== undefined && b !== undefined && !Number.isNaN(b)) expect(a).toBeLessThanOrEqual(b);
  }
  await expectAccessible(page);
  await shot(page, info, "06-path-backward");
});

test("the Evidence tab checks the answer's evidence again, asked only when the tab opens", async ({ page }, info) => {
  const asked: string[] = [];
  page.on("request", (request) => {
    if (request.url().includes("/convert/evidence-check")) asked.push(request.url());
  });
  await page.goto(convertUrl(data.long));
  await waitForResult(page);
  const answer = (await (await page.request.get(apiConvertUrl(data.long))).json()) as { evidence: unknown[] };
  test.skip(answer.evidence.length === 0, "this answer rests on no row of evidence");
  expect(asked).toHaveLength(0);
  await page.getByRole("tab", { name: /^Evidence/ }).click();
  const line = page.locator(".evidence-check");
  await expect(line).not.toHaveAttribute("aria-busy", "true");
  expect(asked).toHaveLength(1);
  // The rows and IDTrack's sentences as the api gives them for the same arguments.
  const check = (await (await page.request.get(asked[0] ?? "")).json()) as { rows: number; problems: string[] };
  expect(check.rows).toBe(answer.evidence.length);
  if (check.problems.length) for (const problem of check.problems) await expect(line).toContainText(problem);
  else
    await expect(line).toContainText(
      check.rows === 1 ? "its one row of evidence was found again" : "rows of evidence were found again",
    );
  await expectAccessible(page);
  await shot(page, info, "06-evidence-check");
});

test("the states of an answer without a target", async ({ page }, info) => {
  const cases = [
    ["07-not-found", data.notFound],
    ["08-unknown-version", data.unknownVersion],
    ["09-no-target", data.noTarget],
    ["10-unresolved", data.unresolved],
  ] as const;
  for (const [name, query] of cases) {
    await page.goto(convertUrl(query));
    await waitForResult(page);
    const answer = (await (await page.request.get(apiConvertUrl(query))).json()) as Result;
    // The api's answer as sent, with IDTrack's notes as it writes them, is in the answer's record.
    await page.getByRole("tab", { name: "Record" }).click();
    await page.getByRole("button", { name: /^The API's answer, as sent/ }).click();
    for (const note of answer.notes) await expect(page.locator(".result")).toContainText(note.code);
    for (const version of answer.known_versions) await expect(page.locator(".result")).toContainText(version);
    await expectAccessible(page);
    await shot(page, info, name);
  }
});

test("the candidate chosen in the decision is the one the path draws strong", async ({ page }, info) => {
  // The first of the long path and the cases whose answer has two candidates or more.
  let query = null;
  for (const asked of [data.long, ...(data.cases ?? []).map((c) => c.query)]) {
    const answer = (await (await page.request.get(apiConvertUrl(asked))).json()) as Result;
    if (answer.candidates.length > 1 && answer.path) {
      query = asked;
      break;
    }
  }
  test.skip(query === null, "this graph's test data name no answer of two candidates");
  if (query === null) return;
  await page.goto(convertUrl(query));
  await waitForResult(page);
  await page.getByRole("tab", { name: /^Decision/ }).click();
  // Under the decision, every candidate is one row a press away.
  await page.getByRole("button", { name: /^Every candidate/ }).click();
  const rows = page.getByRole("region", { name: "Every candidate" }).locator("tbody tr.cand__row");
  // The panel follows the tab a moment later.
  await expect(rows.nth(1)).toBeVisible();
  expect(await rows.count()).toBeGreaterThan(1);
  // Pointing at a row marks it; its "On the path" opens the Path tab with that candidate alone drawn strong.
  await rows.nth(1).hover();
  await expect(rows.nth(1)).toHaveClass(/is-highlighted/);
  await rows
    .nth(1)
    .getByRole("button", { name: /^Draw candidate 2, .* strong on the path$/ })
    .click();
  await expect(page.getByRole("tab", { name: /^Path/ })).toHaveAttribute("aria-selected", "true");
  // On a phone the candidates are counted under the drawing, not drawn.
  if (!isPhone(info)) {
    const strong = page.locator(".pd-candidate--strong");
    await expect(strong).toHaveCount(1);
    await expect(strong).toHaveAttribute("data-candidate", "1");
  }
  await expect(page.locator(".pv__chosen")).toContainText("Candidate 2");
  // Back to the best answer.
  await page.getByRole("button", { name: "Draw the best answer strong" }).click();
  await expect(page.locator(".pv__chosen")).toHaveCount(0);
});

test("the conversion's address holds every option and reloads", async ({ page }) => {
  await page.goto(`/convert?organism=${data.organism}&id=${data.long.identifier}&inference=false&explain=false`);
  await waitForResult(page);
  await expect(page.getByText("The path was not asked for", { exact: false })).toBeVisible();
  // The verdict's query says the options away from their defaults; Edit unfolds the form with every setting in its
  // field, flat: nothing in it opens again.
  await expect(page.locator(".answer__asked")).toContainText("no inference · no path asked");
  await pressEdit(page);
  await expect(page.locator(".convert-form__settings-toggle")).toHaveCount(0);
  await expect(page.getByRole("switch", { name: "Allow inference" })).not.toBeChecked();
  await expect(page.getByRole("switch", { name: "Show the path" })).not.toBeChecked();
  await page.goBack();
});

test("the answer's ways on are its one menu, and a link made on another graph says so", async ({ page }, info) => {
  await page.goto(convertUrl(data.long));
  await waitForResult(page);
  // The answer's id is plain text; the verdict's one menu holds where to go from it, as this site's addresses.
  await expect(page.locator(".answer__target").getByRole("button")).toHaveCount(0);
  await page.getByRole("button", { name: /^This answer: / }).click();
  const menu = page.locator(".menu__card");
  await expect(menu).toBeVisible();
  await expect(menu.getByRole("link", { name: /^Open it in Convert/ }).first()).toHaveAttribute(
    "href",
    /^\/convert\?organism=/,
  );
  // The menu as it stands once opened (its fade in done), as a reader sees it.
  await menu.evaluate((e) => Promise.all(e.getAnimations({ subtree: true }).map((a) => a.finished)));
  await expectAccessible(page);
  await page.keyboard.press("Escape");
  await expect(menu).toHaveCount(0);
  // A link that names another graph than the server's: said above the answer; the server's own: nothing said.
  await page.goto(`${convertUrl(data.long)}&graph=000000000000`);
  await waitForResult(page);
  await expect(page.getByRole("heading", { name: "This link was made on another graph" })).toBeVisible();
  const description = (await (await page.request.get(`/api/v1/organisms/${data.organism}`)).json()) as {
    content_digest: string | null;
  };
  if (description.content_digest) {
    await page.goto(`${convertUrl(data.long)}&graph=${description.content_digest.slice(0, 12)}`);
    await waitForResult(page);
    await expect(page.getByRole("heading", { name: "This link was made on another graph" })).toHaveCount(0);
  }
  await shot(page, info, "07-answer-hub");
});

test("the Convert page's head is laid out in its frame as the page lays it out: nothing moves when the code comes", async ({
  page,
}) => {
  await page.addInitScript(() => {
    const shifts: string[] = [];
    (window as unknown as { shifts: string[] }).shifts = shifts;
    new PerformanceObserver((list) => {
      for (const e of list.getEntries() as (PerformanceEntry & { sources: { node: Node | null }[] })[])
        for (const s of e.sources) if (s.node instanceof Element) shifts.push(s.node.className);
    }).observe({ type: "layout-shift", buffered: true });
  });
  await page.goto(`/convert?organism=${data.organism}`);
  await expect(page.locator(".convert-form")).toBeVisible();
  await page.waitForTimeout(1500);
  // The head (the title, its sentence, the form's room) stands where the frame drew it.
  const shifted = await page.evaluate(() => (window as unknown as { shifts: string[] }).shifts);
  expect(shifted.filter((c) => c.includes("convert-landing"))).toEqual([]);
});

test("a link that names a target keeps it: the page starts at its top, and an example converts into it", async ({
  page,
}) => {
  // A database's row of an organism's page leads to Convert with the database and a release it is held at.
  await page.goto(`/organisms/${data.organism}?tab=databases`);
  const link = page.locator('main a[href*="/convert"][href*="db="]').filter({ visible: true }).first();
  await expect(link).toBeAttached();
  const target = new URL((await link.getAttribute("href")) ?? "", page.url()).searchParams;
  await link.scrollIntoViewIfNeeded();
  expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
  // Pressed from the keyboard (the row's link is its one control).
  await link.focus();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/convert\?/);
  await expect(page.getByRole("heading", { level: 1, name: "Convert an identifier" })).toBeVisible();
  // Another page starts at its top: the title is not under the masthead.
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
  const examples = page.locator(".convert-example");
  if (!(await examples.count())) return;
  await examples.first().click();
  await waitForResult(page);
  const asked = new URL(page.url()).searchParams;
  expect(asked.get("db")).toBe(target.get("db"));
  if (target.get("to")) expect(asked.get("to")).toBe(target.get("to"));
});

test("the examples are one plate under the form: the showcase's most convoluted, rows on one elastic rule, each a link", async ({
  page,
}, info) => {
  const showcase = (await (
    await page.request.get(`/api/v1/organisms/${data.organism}/showcase`)
  ).json()) as ShowcaseResponse;
  // A phone shows the two most convoluted.
  const examples = examplesOf(showcase, data.organism).slice(0, isPhone(info) ? 2 : 3);
  await page.goto(`/convert?organism=${data.organism}`);
  const group = page.getByRole("group", { name: "Examples from this graph's showcase", exact: true });
  if (!examples.length) {
    await expect(group).toHaveCount(0);
    return;
  }
  // Its order is its description: the most convoluted first, by the stated measure.
  await expect(group).toHaveAccessibleDescription(/^The most convoluted first: ranked by /);
  // One plate: one figure, one rule drawn once under the rows, its signature line with the Key first and the request.
  const plate = group.locator("figure.plate");
  await expect(plate).toHaveCount(1);
  await expect(plate.locator("figcaption")).toContainText("The most convoluted answers of this graph");
  await expect(plate.locator("figcaption")).toContainText(`GET /api/v1/organisms/${data.organism}/showcase`);
  await expect(plate.locator(".plate__rule svg.pd-plate-rule")).toHaveCount(1);
  await expect(plate.locator("figcaption").getByRole("button", { name: /Key/ })).toHaveCount(1);
  // Each example is a link to its answer (its identifier underlined), never a card that opens on pointing.
  const links = group.getByRole("link");
  await expect(links).toHaveCount(examples.length);
  await expect(group.locator(".hovercard")).toHaveCount(0);
  const finals = new Map<number, number[]>();
  for (const [k, e] of examples.entries()) {
    expect(e.from).not.toBe(e.to);
    const link = links.nth(k);
    await expect(link).toHaveAttribute("href", new RegExp(`id=${encodeURIComponent(e.query.identifier)}`));
    await expect(link.locator(".convert-example__id")).toHaveText(e.query.identifier);
    expect(await link.locator(".convert-example__id").evaluate((n) => getComputedStyle(n).textDecorationLine)).toBe(
      "underline",
    );
    await expect(link.locator(".convert-example__kind")).toHaveText(e.title);
    await expect(link).toHaveAccessibleName(
      new RegExp(`${e.query.identifier}.*release ${String(e.from)}.*release ${String(e.to)}`),
    );
    await expect(link).toHaveAccessibleDescription(new RegExp(`^${e.claim}\\.`));
    // Its row of the path drawing: knots of its lineage in the order of time, the answer's mark last.
    const lineage = lineageOf(e.result);
    const knots = await link.locator(".pd-knot").evaluateAll((gs) =>
      gs.map((g) => {
        const r = g.getBoundingClientRect();
        return { key: g.getAttribute("data-knot"), x: r.x + r.width / 2 };
      }),
    );
    const keys = lineage?.knots.map((kn) => kn.key) ?? [];
    expect(knots.length).toBeGreaterThan(1);
    for (const kn of knots) expect(keys).toContain(kn.key);
    const xs = knots.map((kn) => kn.x);
    expect(xs).toEqual([...xs].sort((p, q) => (lineage?.back ? q - p : p - q)));
    const end = lineage?.back ? Math.min(...xs) : Math.max(...xs);
    finals.set(e.to, [...(finals.get(e.to) ?? []), end]);
  }
  // One rule: the answers at one release stand at one x on every row.
  for (const xs of finals.values()) expect(Math.max(...xs) - Math.min(...xs)).toBeLessThan(1);
  // Pointing at an example lights it: the others' drawings recede; every word keeps its ink; nothing opens.
  const head = examples[0];
  if (head && !isPhone(info) && examples.length > 1) {
    await links.nth(0).hover();
    await expect(links.nth(1).locator("svg.pd")).toHaveClass(/pd--dimmed/);
    await expect(links.nth(0).locator("svg.pd")).not.toHaveClass(/pd--dimmed/);
    expect(await links.nth(1).evaluate((b) => getComputedStyle(b).opacity)).toBe("1");
    await expect(page.locator(".hovercard__card")).toHaveCount(0);
    expect(head.claim.split(/\s+/).length).toBeLessThanOrEqual(20);
    await expectAccessible(page);
    await page.mouse.move(0, 0);
  }
  await expectAccessible(page);
  await shot(page, info, "02b-convert-plate");
  if (!head) return;
  await links.nth(0).click();
  await waitForResult(page);
  await expect(page).toHaveURL(new RegExp(`id=${encodeURIComponent(head.query.identifier)}`));
  if (head.query.from !== undefined) await expect(page).toHaveURL(new RegExp(`from=${String(head.query.from)}`));
});

test("Convert's settings line says the target and what differs from a default; the defaults are one press away", async ({
  page,
}) => {
  const graph = (await (await page.request.get(`/api/v1/organisms/${data.organism}`)).json()) as GraphDescription;
  await page.goto(`/convert?organism=${data.organism}`);
  const line = page.locator(".convert-form__settings-toggle");
  await expect(line).toContainText(`to release ${String(graph.snapshot_release)} · Ensembl gene`);
  // The defaults (each identifier read at its own release, in any database, inference allowed) are not on the line...
  await expect(line).not.toContainText("read in any database");
  await expect(line).not.toContainText("inference allowed");
  await expect(line).not.toContainText("own release");
  // ...and are one press away, in their fields.
  await line.click();
  await expect(page.getByRole("switch", { name: "Allow inference" })).toBeChecked();
  await expect(page.getByLabel("Source database", { exact: true })).toHaveValue("");
  await expect(page.getByLabel("From release", { exact: true })).toHaveValue("");
  // A choice that differs from its default is on the line.
  await page.getByRole("switch", { name: "Allow inference" }).uncheck();
  await expect(line).toContainText("no inference");
});
