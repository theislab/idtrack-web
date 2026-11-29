// Converting one identifier, and the path view with real data: what is drawn and read is what the api returned.
import { expect, test } from "@playwright/test";
import type { GraphDescription, ShowcaseResponse } from "../src/api/types";
import { examplesOf } from "../src/lib/home/examples";
import { lineageOf } from "../src/lib/path/lineage";
import { apiConvertUrl, convertUrl, data, expectAccessible, isPhone, shot, waitForResult } from "./helpers";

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
  reason: string | null;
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
  await page.getByRole("switch", { name: "In words" }).check();
  const reading = page.locator(".reading");
  const best0 = answer.candidates.find((c) => c.best);
  const bestSteps = [...(best0?.path ?? []), ...(best0?.final_path ?? [])];
  // On a phone the first steps are shown, the rest on a press.
  const everyStep = reading.getByRole("button", { name: /^Show all \d+ steps$/ });
  if (await everyStep.count()) await everyStep.click();
  await expect(reading.locator(".steps__row")).toHaveCount(bestSteps.length);
  const weights = [...raw.slice(raw.indexOf('"steps":')).matchAll(/"weight":(null|[-0-9.eE+]+)/g)].map((m) => m[1]);
  const readingText = await reading.innerText();
  for (const index of bestSteps) {
    const token = weights[index];
    if (token && token !== "null") expect(readingText).toContain(token);
  }

  // The drawing: one knot per mark of the best path, every step of it at a knot in the order of the walk.
  await page.getByRole("switch", { name: "In words" }).uncheck();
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

test("a conversion back in time, through bridges", async ({ page }, info) => {
  await page.goto(convertUrl(data.backward));
  await waitForResult(page);
  await page.getByRole("switch", { name: "In words" }).check();
  // Each step of Ensembl's history in Ensembl's direction (the releases ascending), the walk's direction marked apart.
  await expect(page.locator(".reading")).toContainText("walked backward");
  for (const when of await page.locator(".reading .steps__when").allInnerTexts()) {
    const [a, b] = when.split("→").map((t) => Number(t.trim()));
    if (a !== undefined && b !== undefined && !Number.isNaN(b)) expect(a).toBeLessThanOrEqual(b);
  }
  await expectAccessible(page);
  await shot(page, info, "06-path-backward");
});

test("the states of an answer without a target", async ({ page }, info) => {
  const cases = [
    ["07-not-found", data.notFound],
    ["08-unknown-version", data.unknownVersion],
    ["09-no-target", data.noTarget],
    ["10-no-conversion", data.noConversion],
  ] as const;
  for (const [name, query] of cases) {
    await page.goto(convertUrl(query));
    await waitForResult(page);
    const answer = (await (await page.request.get(apiConvertUrl(query))).json()) as Result;
    // The api's answer as sent, with its reason as the api writes it, is in the answer's record.
    await page.getByRole("tab", { name: "Record" }).click();
    await page.getByRole("button", { name: /^The API's answer, as sent/ }).click();
    if (answer.reason) await expect(page.locator(".result")).toContainText(answer.reason);
    for (const version of answer.known_versions) await expect(page.locator(".result")).toContainText(version);
    await expectAccessible(page);
    await shot(page, info, name);
  }
});

test("the candidate chosen in the decision is the one the path draws strong", async ({ page }, info) => {
  await page.goto(convertUrl(data.long));
  await waitForResult(page);
  await page.getByRole("tab", { name: /^Decision/ }).click();
  // Under the comparison, every candidate is one row a press away.
  await page.getByRole("button", { name: /^Every candidate, ranked/ }).click();
  const rows = page.getByRole("region", { name: "Candidates, ranked" }).locator("tbody tr.cand__row");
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
  await page.goto(`/convert?organism=${data.organism}&id=${data.long.identifier}&bridges=false&explain=false`);
  await waitForResult(page);
  await expect(page.getByText("The path was not asked for", { exact: false })).toBeVisible();
  // The verdict's query says the options away from their defaults; Edit unfolds the form, whose one line says every
  // setting and opens on a press to all their fields.
  await expect(page.locator(".answer__asked")).toContainText("no bridges · no path asked");
  await page.getByRole("button", { name: "Edit the conversion" }).click();
  const fold = page.getByRole("button", { name: /^Settings/ });
  await expect(fold).toContainText("no bridges · no path");
  await fold.click();
  await expect(page.getByRole("switch", { name: "Allow bridges" })).not.toBeChecked();
  await expect(page.getByRole("switch", { name: "Show the path" })).not.toBeChecked();
  await page.goBack();
});

test("every id of an answer is a way on, and a link made on another graph says so", async ({ page }, info) => {
  await page.goto(convertUrl(data.long));
  await waitForResult(page);
  // The answer's id opens a menu of where to go from it; its links are this site's addresses.
  const id = page.locator(".answer__id .toggletip__term").first();
  await id.click();
  const menu = page.locator(".answer__id .idmenu__card");
  await expect(menu).toBeVisible();
  await expect(menu.getByRole("link", { name: /^Open it in Convert/ })).toHaveAttribute(
    "href",
    /^\/convert\?organism=/,
  );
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

test("the examples are one plate under the form: the showcase's most convoluted, each at its true releases on one rule", async ({
  page,
}, info) => {
  const showcase = (await (
    await page.request.get(`/api/v1/organisms/${data.organism}/showcase`)
  ).json()) as ShowcaseResponse;
  const graph = (await (await page.request.get(`/api/v1/organisms/${data.organism}`)).json()) as GraphDescription;
  const examples = examplesOf(showcase, data.organism);
  await page.goto(`/convert?organism=${data.organism}`);
  const group = page.getByRole("group", { name: "Examples from this graph's showcase", exact: true });
  if (!examples.length) {
    await expect(group).toHaveCount(0);
    return;
  }
  // Its order is its description: the most convoluted first, by the stated measure.
  await expect(group).toHaveAccessibleDescription(/^The most convoluted first: ranked by /);
  // One plate: one figure, its drawing on the paper, one release rule, its signature line naming its request.
  const plate = group.locator("figure.plate");
  await expect(plate).toHaveCount(1);
  await expect(plate.locator("figcaption")).toContainText("of the most convoluted answers of the");
  await expect(plate.locator("figcaption")).toContainText(`GET /api/v1/organisms/${data.organism}/showcase`);
  await expect(plate.locator(".plate__rule .fig-axis")).toHaveCount(1);
  // The first screen's controls are the form's and the examples': no Key on the plate.
  await expect(plate.getByRole("button", { name: /Key/ })).toHaveCount(0);
  const buttons = group.locator(".convert-example");
  await expect(buttons).toHaveCount(examples.length);
  // The rule's first and last labels give the plate's one scale on the screen.
  const labelX = async (release: number) => {
    const box = await plate
      .locator(".plate__rule .fig-axis__label", { hasText: new RegExp(`^${String(release)}$`) })
      .boundingBox();
    return box ? box.x + box.width / 2 : null;
  };
  const first = graph.releases[0] ?? 0;
  const last = graph.releases[graph.releases.length - 1] ?? 0;
  const [x0, x1] = [await labelX(first), await labelX(last)];
  expect(x0).not.toBeNull();
  expect(x1).not.toBeNull();
  for (const [k, e] of examples.entries()) {
    expect(e.from).not.toBe(e.to);
    const button = buttons.nth(k);
    // Its identifier and its kind stand in the gutter; the clause of its path and its releases are in its name.
    await expect(button.locator(".convert-example__id")).toHaveText(e.query.identifier);
    await expect(button.locator(".convert-example__kind")).toHaveText(e.title);
    await expect(button).toHaveAccessibleName(
      new RegExp(`${e.query.identifier}.*${e.clause}.*release ${String(e.from)}.*release ${String(e.to)}`),
    );
    // No fact of its answer and no clause on the surface: each is in the description and the row's card.
    const visible = await button.evaluate((b) => {
      const seen = b.cloneNode(true) as HTMLElement;
      for (const hidden of seen.querySelectorAll(".visually-hidden")) hidden.remove();
      return seen.textContent;
    });
    expect(visible).not.toContain(e.clause);
    for (const fact of e.facts) expect(visible.replace(e.title, "")).not.toContain(fact.text);
    for (const fact of e.facts) await expect(button).toHaveAccessibleDescription(new RegExp(`${fact.text}: `));
    // The path in miniature: a knot for each mark of its lineage, in the order of time, apart from each other.
    const lineage = lineageOf(e.result);
    const knots = await button.locator(".pd-knot").evaluateAll((gs) =>
      gs.map((g) => {
        const r = g.getBoundingClientRect();
        return { key: g.getAttribute("data-knot"), x: r.x + r.width / 2 };
      }),
    );
    expect(knots.map((k) => k.key)).toEqual(lineage?.knots.map((k) => k.key));
    const xs = knots.map((k) => k.x);
    const sorted = [...xs].sort((p, q) => (lineage?.back ? q - p : p - q));
    expect(xs).toEqual(sorted);
    // At most 56 px a group (44 on a phone); no release number written on the drawing.
    const box = await button.locator("svg.sketch").boundingBox();
    expect(box?.height).toBeLessThanOrEqual(isPhone(info) ? 44 : 56);
    expect(await button.locator("svg.sketch text").count()).toBe(0);
  }
  // Pointing at an example brings it to full ink, the others to 40 %, and shows its card: its releases and each fact
  // with its meaning.
  const head = examples[0];
  if (head && !isPhone(info) && examples.length > 1) {
    await buttons.nth(0).hover();
    await expect.poll(async () => buttons.nth(1).evaluate((b) => getComputedStyle(b).opacity)).toBe("0.4");
    expect(await buttons.nth(0).evaluate((b) => getComputedStyle(b).opacity)).toBe("1");
    const card = page.locator(".convert-example-card .hovercard__card");
    await expect(card).toBeVisible();
    // The row names the identifier; the card does not say it again, and opens clear of the title and the field.
    await expect(card).not.toContainText(head.query.identifier);
    const cardBox = await card.boundingBox();
    for (const above of [page.locator("h1"), page.getByLabel("Identifier", { exact: true })]) {
      const b = await above.boundingBox();
      if (cardBox && b) expect(cardBox.y, "the card opens under the form").toBeGreaterThanOrEqual(b.y + b.height);
    }
    // Its key draws the marks as the plate draws them: the release read an open ring (filled with its ground, the
    // card's surface as the plate's is the paper), the answer's square in the same ink.
    const fill = (locator: ReturnType<typeof page.locator>) =>
      locator.first().evaluate((e) => getComputedStyle(e).fill);
    expect(await fill(card.locator(".fig-glyph--form"))).toBe(
      await card.evaluate((e) => getComputedStyle(e).backgroundColor),
    );
    expect(await fill(buttons.nth(0).locator(".fig-glyph--form"))).toBe(
      await page.locator("body").evaluate((e) => getComputedStyle(e).backgroundColor),
    );
    expect(await fill(card.locator(".fig-glyph--final .fig-glyph__shape"))).toBe(
      await fill(buttons.nth(0).locator(".fig-glyph--final .fig-glyph__shape")),
    );
    await expect(card).toContainText(`Read at release ${String(head.from)}, answered at ${String(head.to)}.`);
    for (const fact of head.facts) await expect(card).toContainText(fact.meaning);
    // The plate has no Key of its own: the card names the marks its thread draws (the card is a pointer's view, hidden
    // from assistive technology: the example's words describe its button).
    await expect(card.locator('ul.fig-legend[aria-label="The marks of its thread"]')).toContainText(
      "The answer, at the release asked",
    );
    await page.mouse.move(0, 0);
    await expect(card).toBeHidden();
  }
  await expectAccessible(page);
  await shot(page, info, "02b-convert-plate");
  if (!head) return;
  await buttons.nth(0).click();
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
  // The defaults (each identifier read at its own release, in any database, bridges allowed) are not on the line...
  await expect(line).not.toContainText("read in any database");
  await expect(line).not.toContainText("bridges allowed");
  await expect(line).not.toContainText("own release");
  // ...and are one press away, in their fields.
  await line.click();
  await expect(page.getByRole("switch", { name: "Allow bridges" })).toBeChecked();
  await expect(page.getByLabel("Source database", { exact: true })).toHaveValue("");
  await expect(page.getByLabel("From release", { exact: true })).toHaveValue("");
  // A choice that differs from its default is on the line.
  await page.getByRole("switch", { name: "Allow bridges" }).uncheck();
  await expect(line).toContainText("no bridges");
});
