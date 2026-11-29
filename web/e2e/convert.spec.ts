// Converting one identifier, and the path view with real data: what is drawn and read is what the api returned.
import { expect, test } from "@playwright/test";
import type { GraphDescription, ShowcaseResponse } from "../src/api/types";
import { examplesOf } from "../src/lib/home/examples";
import { sketchOf } from "../src/lib/path/sketch";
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
  await page.getByLabel("Identifier").fill(data.symbol.identifier);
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

  // The drawing: one element per drawn step, the best answer in the answer column with the deciding criterion.
  await page.getByRole("switch", { name: "In words" }).uncheck();
  const drawing = page.getByRole("group", { name: /^Path of/ });
  await expect(drawing).toBeVisible();
  const drawnSteps = drawing.locator("g.pv-step");
  expect(await drawnSteps.count()).toBeGreaterThan(0);
  const best = answer.candidates.find((c) => c.best);
  if (best) await expect(drawing.getByRole("button", { name: new RegExp(`^Candidate 1 \\(best\\)`) })).toBeVisible();

  // Focus and hover give the exact values.
  const firstStep = drawnSteps.first();
  await firstStep.hover();
  await expect(page.getByRole("tooltip")).toBeVisible();
  await shot(page, info, "03-path-long");
  await expectAccessible(page);
});

test("the path view by keyboard alone", async ({ page }, info) => {
  await page.goto(convertUrl(data.long));
  await waitForResult(page);
  const drawing = page.getByRole("group", { name: /^Path of/ });
  // Tab from the page's start until the drawing's one tab stop is reached.
  let reached = false;
  for (let i = 0; i < 80 && !reached; i++) {
    await page.keyboard.press("Tab");
    reached = await drawing.evaluate((svg) => svg.contains(document.activeElement));
  }
  expect(reached).toBe(true);
  const tip = page.getByRole("tooltip");
  await expect(tip).toBeVisible();
  const first = await tip.innerText();
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowRight");
  await expect(tip).not.toHaveText(first);
  await page.keyboard.press("Enter");
  await expect(tip).toContainText("Pinned");
  await page.keyboard.press("End");
  await expect(tip).toContainText("Candidate");
  await shot(page, info, "04-path-keyboard");
  await page.keyboard.press("Escape");
  // Escape unpins: no pinned tooltip remains (the tooltip may stay unpinned on focus, or close).
  await expect(tip.filter({ hasText: "Pinned" })).toHaveCount(0);
});

test("zoom and pan along the releases", async ({ page }, info) => {
  test.skip(isPhone(info), "the phone's timeline has its own scale buttons, checked below");
  await page.goto(convertUrl(data.long));
  await waitForResult(page);
  // The release labels on the axis say which releases are in view.
  const ticks = page.locator(".pv-axis text");
  const shown = async () => (await ticks.allTextContents()).join(",");
  // The other views are in the toolbar's popover, "View".
  await page.getByRole("button", { name: /^View/ }).click();
  await page.getByRole("button", { name: "All releases" }).click();
  await expect(page.getByRole("button", { name: "All releases" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: /^View/ })).toBeFocused();
  await expect.poll(shown).not.toBe("");
  const all = await shown();
  // The zoom is in the same popover, two matching icons.
  await page.getByRole("button", { name: /^View/ }).click();
  await page.getByRole("button", { name: "Zoom in" }).click();
  await page.keyboard.press("Escape");
  await expect.poll(shown).not.toBe(all);
  const zoomed = await shown();
  const svg = page.getByRole("group", { name: /^Path of/ });
  const box = await svg.boundingBox();
  if (!box) throw new Error("the drawing has no box");
  await page.mouse.move(box.x + box.width * 0.3, box.y + 40);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.6, box.y + 40, { steps: 8 });
  await page.mouse.up();
  await expect.poll(shown).not.toBe(zoomed);
  // The whole path again: a view of the same popover.
  await page.getByRole("button", { name: /^View/ }).click();
  await page.getByRole("button", { name: "Fit the path" }).click();
  await shot(page, info, "05-path-zoomed");
});

test("the phone's vertical timeline", async ({ page }, info) => {
  test.skip(!isPhone(info), "the vertical timeline is the phone's drawing");
  await page.goto(convertUrl(data.long));
  await waitForResult(page);
  const drawing = page.getByRole("group", { name: /as a timeline from top to bottom/ });
  await expect(drawing).toBeVisible();
  const height = (await drawing.boundingBox())?.height ?? 0;
  // The timeline's scale is in its toolbar's popover, "View".
  await page.getByRole("button", { name: /^View/ }).click();
  await page.getByRole("button", { name: "Spread the releases" }).click();
  await expect.poll(async () => (await drawing.boundingBox())?.height ?? 0).toBeGreaterThan(height);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await shot(page, info, "05-path-phone-timeline");
});

test("every note of the path view stands whole in the window, and every element says its state", async ({
  page,
}, info) => {
  await page.goto(convertUrl(data.long));
  await waitForResult(page);
  const drawing = page.getByRole("group", { name: /^Path of/ });
  await drawing.locator('[tabindex="0"]').first().focus();
  const tip = page.getByRole("tooltip");
  for (let i = 0; i < 30; i++) {
    await expect(tip).toBeVisible();
    // Whole: inside the window, and cut by no frame (what it holds can be scrolled to inside it).
    const box = await tip.evaluate((el) => {
      const b = el.getBoundingClientRect();
      let clipped = false;
      for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
        const style = getComputedStyle(p);
        const r = p.getBoundingClientRect();
        if (
          (style.overflowY !== "visible" || style.overflowX === "hidden") &&
          (b.bottom > r.bottom + 1 || b.top < r.top - 1)
        )
          clipped = true;
      }
      const mast = document.querySelector(".mast")?.getBoundingClientRect().bottom ?? 0;
      return {
        top: b.top,
        bottom: b.bottom,
        height: innerHeight,
        clipped,
        mast,
        scrolls: el.scrollHeight > el.clientHeight + 1,
      };
    });
    // Below the sticky masthead and inside the window.
    expect(box.top).toBeGreaterThanOrEqual(box.mast - 1);
    expect(box.bottom).toBeLessThanOrEqual(box.height + 1);
    expect(box.clipped).toBe(false);
    if (box.scrolls) {
      // A note longer than its room is read whole by keyboard: from its start (the last element is shown again as the
      // arrow stays on it, its note perhaps already scrolled), PageDown scrolls it on and PageUp back.
      await tip.evaluate((el) => {
        el.scrollTop = 0;
      });
      await page.keyboard.press("PageDown");
      await expect.poll(() => tip.evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
      const on = await tip.evaluate((el) => el.scrollTop);
      await page.keyboard.press("PageUp");
      await expect.poll(() => tip.evaluate((el) => el.scrollTop)).toBeLessThan(on);
    }
    // The element shown is named with its facts and described by the note.
    const focused = page.locator(":focus");
    await expect(focused).toHaveAttribute("aria-describedby", /.+/);
    await expect(focused).toHaveAttribute("aria-pressed", "false");
    await page.keyboard.press("ArrowRight");
  }
  await page.keyboard.press("Enter");
  await expect(page.locator(":focus")).toHaveAttribute("aria-pressed", "true");
  if (!isPhone(info)) {
    // The pinned note is let go first (it may stand over the toolbar).
    await page.keyboard.press("Escape");
    // The View popover says which view it set: the whole path, at first.
    const views = page.getByRole("button", { name: /^View/ });
    await views.click();
    await expect(page.getByRole("button", { name: "Fit the path" })).toHaveAttribute("aria-pressed", "true");
    await page.getByRole("button", { name: "All releases" }).click();
    await views.click();
    await expect(page.getByRole("button", { name: "Fit the path" })).toHaveAttribute("aria-pressed", "false");
    await expect(page.getByRole("button", { name: "All releases" })).toHaveAttribute("aria-pressed", "true");
    await page.keyboard.press("Escape");
  }
});

test("a note of the path view can be pointed at, and Escape hides it without moving focus (WCAG 1.4.13)", async ({
  page,
}, info) => {
  test.skip(isPhone(info), "a touch screen has no pointing");
  await page.goto(convertUrl(data.long));
  await waitForResult(page);
  const drawing = page.getByRole("group", { name: /^Path of/ });
  // An element of the path itself (the other ids of its splits and merges are threads that may run out of the view,
  // drawn first, under the path's marks).
  const item = drawing.locator('[role="button"]:not(.pv-relative)').first();
  await item.scrollIntoViewIfNeeded();
  const box = await item.boundingBox();
  if (!box) throw new Error("the element has no box");
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  const tip = page.getByRole("tooltip");
  await expect(tip).toBeVisible();
  // The pointer goes straight from the element onto its note (up or down, where the note stands), a few pixels at a
  // time: the note stays all the way.
  const note = await tip.boundingBox();
  if (!note) throw new Error("the note has no box");
  const x = box.x + box.width / 2;
  const from = box.y + box.height / 2;
  const to = note.y > from ? note.y + 12 : note.y + note.height - 12;
  for (let i = 1; i <= 8; i++) {
    await page.mouse.move(x, from + ((to - from) * i) / 8);
    await expect(tip).toBeVisible();
  }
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
  // The pressed view of the toolbar keeps its text: the highlight's colours, without the canvas's backplate.
  const pressed = page.locator('.pv-preset[aria-pressed="true"]').first();
  if (await pressed.count()) expect(await pressed.evaluate((b) => getComputedStyle(b).forcedColorAdjust)).toBe("none");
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

test("the candidate chosen in the decision is the one the path draws strong", async ({ page }) => {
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
  const strong = page.locator(".pv-answer.pv-strong");
  await expect(strong).toHaveCount(1);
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
  const xOf = (r: number) =>
    (x0 ?? 0) + ((x1 ?? 0) - (x0 ?? 0)) * (graph.releases.indexOf(r) / Math.max(1, graph.releases.length - 1));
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
    // One lane per stable id of the best path, every knot at its true release on the plate's one scale.
    const sketch = sketchOf(e.result);
    await expect(button.locator(".sketch__lane")).toHaveCount(sketch?.lanes.length ?? 0);
    const knots = await button.locator(".sketch__knot").evaluateAll((gs) =>
      gs.map((g) => {
        const r = g.getBoundingClientRect();
        return { step: Number(g.getAttribute("data-step")), x: r.x + r.width / 2 };
      }),
    );
    expect(knots.length).toBe(sketch?.knots.length ?? 0);
    for (const knot of knots) {
      const at = sketch?.knots.find((kn) => kn.index === knot.step)?.release ?? 0;
      // A step of Ensembl's history stands between its two releases (at a half release).
      const lo = Math.floor(at);
      const x = Number.isInteger(at) ? xOf(at) : (xOf(lo) + xOf(lo + 1)) / 2;
      expect(Math.abs(knot.x - x), `${e.query.identifier} knot ${String(knot.step)}`).toBeLessThan(2.5);
    }
    // At most 56 px a group (44 on a phone); no release number written on the drawing.
    const box = await button.locator(".sketch").boundingBox();
    expect(box?.height).toBeLessThanOrEqual(isPhone(info) ? 44 : 56);
    expect(await button.locator(".sketch text").count()).toBe(0);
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
  await expect(page.getByLabel("Source database")).toHaveValue("");
  await expect(page.getByLabel("From release")).toHaveValue("");
  // A choice that differs from its default is on the line.
  await page.getByRole("switch", { name: "Allow bridges" }).uncheck();
  await expect(line).toContainText("no bridges");
});
