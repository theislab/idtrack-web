// Explore's first figure, the journeys of the graph (components/explore/Journeys.tsx), against the real server: its
// caption names the endpoint and its More says every journey; every row drawn is a journey of the showcase, the most
// convoluted of its set first, a link to its answer, lit by pointing (nothing else) and opened by Enter; at every
// common window every row it draws has its name and the figure keeps its drawing and caption inside its frame; every
// text stands inside its drawing and over no mark, for every organism; a showcase the server refuses is said in the
// figure's place, with its wait. The page converts nothing by itself.
import { expect, test, type Page } from "@playwright/test";
import type { GraphDescription, ShowcaseResponse } from "../src/api/types";
import { answerText } from "../src/lib/home/journeyModel";
import { journeyList, journeySets, setReading } from "../src/lib/home/journeys";
import { rankedSets, setWords } from "../src/lib/home/useJourneys";
import { data, expectAccessible, isPhone, journeysAnswered, NO_JOURNEY_ANSWERED, shot, waitForResult } from "./helpers";

async function organisms(page: Page): Promise<GraphDescription[]> {
  return ((await (await page.request.get("/api/v1/organisms")).json()) as { organisms: GraphDescription[] }).organisms;
}

async function showcaseOf(page: Page, organism: string): Promise<ShowcaseResponse> {
  return (await (await page.request.get(`/api/v1/organisms/${organism}/showcase`)).json()) as ShowcaseResponse;
}

/** The api requests a page makes that convert (Explore converts nothing itself but the lives of its retired cases). */
function conversionsAsked(page: Page): string[] {
  const asked: string[] = [];
  page.on("request", (r) => {
    if (!/\/api\/v1\/organisms\/[^/]+\/convert(\?|$)/.test(r.url())) return;
    // A life: the identifier converted at the one release it is read at, without inference (the answer page's request).
    const query = new URL(r.url()).searchParams;
    const life =
      query.get("from_release") !== null &&
      query.get("from_release") === query.get("to_release") &&
      query.get("inference") === "false";
    if (!life) asked.push(r.url());
  });
  return asked;
}

/** Wait until the journeys' figure is drawn (or says why it is not). */
async function figureDrawn(page: Page): Promise<void> {
  await expect(page.locator(".journeys-story .plate__sign")).not.toContainText("drawn when they arrive");
}

/** Every text of the journeys' figure lies inside its drawing and over none of its marks (the figure grammar's rule). */
async function textsWholeAndClear(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const found: string[] = [];
    for (const svg of document.querySelectorAll<SVGSVGElement>(".journeys-story .jr-row svg.pd")) {
      const frame = svg.getBoundingClientRect();
      const texts = [...svg.querySelectorAll<SVGTextElement>("text")].filter(
        (t) => t.getBoundingClientRect().width > 0,
      );
      const marks = [...svg.querySelectorAll<SVGGraphicsElement>("[data-glyph], .pd-knot")].map((m) =>
        m.getBoundingClientRect(),
      );
      for (const t of texts) {
        const box = t.getBoundingClientRect();
        if (
          box.left < frame.left - 1 ||
          box.right > frame.right + 1 ||
          box.top < frame.top - 1 ||
          box.bottom > frame.bottom + 1
        )
          found.push(`a text runs out of the figure: ${t.textContent}`);
        for (const m of marks) {
          const x = Math.min(box.right, m.right) - Math.max(box.left, m.left);
          const y = Math.min(box.bottom - 2, m.bottom) - Math.max(box.top + 2, m.top);
          if (x > 1 && y > 1) {
            found.push(`a text lies over a mark: ${t.textContent}`);
            break;
          }
        }
      }
    }
    return found;
  });
}

test("Explore's journeys: the caption names the endpoint, the list says every journey", async ({ page }, info) => {
  test.skip(!(await journeysAnswered(page.request, data.organism)), NO_JOURNEY_ANSWERED);
  const asked = conversionsAsked(page);
  await page.goto(`/organisms?organism=${data.organism}`);
  await figureDrawn(page);
  const showcase = await showcaseOf(page, data.organism);
  const list = journeyList(rankedSets(journeySets(showcase)));
  if (list.length) {
    // The signature line names the request; "More" says how to read the figure and changes nothing it draws.
    await expect(page.locator(".journeys-story .plate__sign")).toContainText(
      `GET /api/v1/organisms/${data.organism}/showcase`,
    );
    const drawn = async () =>
      page.evaluate(() => ({
        rows: document.querySelectorAll(".journeys-story .jr-row").length,
        height: Math.round(
          document.querySelector(".journeys-story .journeys__plot")?.getBoundingClientRect().height ?? 0,
        ),
      }));
    const before = await drawn();
    await page.locator(".journeys-story").getByRole("button", { name: "More about this figure" }).click();
    await expect(page.locator(".journeys-story .plate__more")).toBeVisible();
    await page.waitForTimeout(400);
    expect(await drawn(), "opening More changes nothing the figure draws").toEqual(before);
    const words = page.locator(".journeys-story .journeys-story__list > li");
    await expect(words).toHaveCount(list.length);
    for (const [j, journey] of list.entries())
      if (journey.model) await expect(words.nth(j)).toContainText(answerText(journey.model).replace(/ \+\d+$/, ""));
  }
  expect(await textsWholeAndClear(page)).toEqual([]);
  await expectAccessible(page);
  await shot(page, info, "44-explore-journeys");
  expect(asked, "Explore converts nothing by itself").toEqual([]);
});

test("the journeys: every row the showcase's answer, a link lit by pointing, opened by Enter", async ({
  page,
}, info) => {
  test.skip(!(await journeysAnswered(page.request, data.organism)), NO_JOURNEY_ANSWERED);
  const showcase = await showcaseOf(page, data.organism);
  test.skip(showcase.journeys.length === 0, "the server's showcase holds no journeys for this graph");
  await page.goto(`/organisms?organism=${data.organism}`);
  await figureDrawn(page);
  const asked = conversionsAsked(page);
  const list = journeyList(rankedSets(journeySets(showcase)));
  const ids = list.map((j) => (j.model ? j.model.result.query_id : j.identifier));
  // Every row drawn is a journey of the showcase, in the ranked order (the most convoluted of its set first), a link
  // named by its identifier.
  const rows = page.locator(".journeys-story a.jr-row__link");
  const labels = await rows.evaluateAll((gs) => gs.map((g) => g.getAttribute("aria-label") ?? ""));
  expect(labels.length).toBeGreaterThan(0);
  let at = -1;
  for (const label of labels) {
    const k = ids.findIndex((id, i) => i > at && (label.startsWith(`${id}, `) || label.startsWith(`${id} `)));
    expect(k, label).toBeGreaterThan(at);
    at = k;
  }
  const drawn = labels.flatMap((label, k) => (label.includes(", read at release ") ? [k] : []));
  const [first, second] = drawn;
  test.skip(first === undefined || second === undefined, "fewer than two journeys with an answer drawn");
  if (first === undefined || second === undefined) return;
  const idOf = (k: number) => labels[k]?.split(/[, ]/)[0] ?? "-";
  if (isPhone(info)) {
    // A row is a link to its answer: a tap opens it.
    await rows.nth(first).tap();
    await waitForResult(page);
    await expect(page).toHaveURL(new RegExp(`id=${encodeURIComponent(idOf(first))}`));
    expect(asked.length).toBe(1);
    return;
  }
  // Pointing lights a row and nothing more: no note; the others recede and its ids are written on it.
  await rows.nth(first).hover();
  await expect(page.locator(".journeys-story .jr-row.is-lit")).toHaveCount(1);
  await expect(page.locator(".journeys-story .jr-row svg.pd--dimmed")).not.toHaveCount(0);
  await expect(page.getByRole("tooltip")).toHaveCount(0);
  await expect(page.locator(".journeys-story .jr-row.is-lit .pd-label")).not.toHaveCount(0);
  await page.mouse.move(0, 0);
  await rows.nth(second).focus();
  await expect(page.locator(".journeys-story .jr-row.is-lit")).toHaveCount(1);
  await expectAccessible(page);
  await shot(page, info, "02-start-journey-focused");
  // The full-page capture resizes the window for a moment (the figure is laid out again in it): the row is focused
  // again before its Enter.
  await rows.nth(second).focus();
  await page.keyboard.press("Enter");
  await waitForResult(page);
  await expect(page).toHaveURL(new RegExp(`id=${encodeURIComponent(idOf(second))}`));
  expect(asked.length).toBe(1);
  // The answer a press opened is followed as Convert's own: its sentence said, its heading focused.
  await expect(page.locator("[data-result] h2").first()).toBeFocused();
  await expect(page.locator("[role=status][data-said]")).not.toHaveText("");
});

/** The journeys' figure at a window: every row it draws has its name (its accessible name; its ids are written on the
 *  row in focus, none at rest), and it keeps its drawing and caption apart inside its frame. */
async function figureAt(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const found: string[] = [];
    const box = (s: string) => document.querySelector(s)?.getBoundingClientRect() ?? null;
    const svg = box(".journeys-story .journeys__plot");
    const caption = box(".journeys-story .plate__sign");
    const frame = box(".journeys-story__room");
    if (!svg || !caption || !frame) return ["the figure is not drawn"];
    const rows = [...document.querySelectorAll(".journeys-story a.jr-row__link")];
    const named = rows.filter((g) => (g.getAttribute("aria-label") ?? "").trim().length > 0).length;
    const written = document.querySelectorAll(".journeys-story .jr-row:not(.is-lit) .pd-label--lane").length;
    if (rows.length < 1) found.push("no row drawn");
    if (named !== rows.length) found.push(`${rows.length} rows drawn, ${named} named`);
    if (written > 0) found.push(`${written} ids written at rest`);
    if (svg.bottom > caption.top + 0.5) found.push("the drawing runs into its caption");
    if (caption.bottom > frame.bottom + 1) found.push("the caption runs out of the figure's frame");
    if (svg.top < frame.top - 1) found.push("the drawing runs out of the top of its frame");
    // The plate stands at the height of its rows: no reserve left between its last row and its caption.
    if (caption.top - svg.bottom > 49)
      found.push(`${Math.round(caption.top - svg.bottom)} px of paper between the rows and the caption`);
    // The figure's accessible name says the caption's count.
    const label = document.querySelector(".journeys-story .journeys__plot")?.getAttribute("aria-label") ?? "";
    const claim = document.querySelector(".journeys-story .plate__claim")?.textContent ?? "";
    const numbers = (t: string) => (t.match(/\d+/g) ?? []).slice(0, 2).join(" ");
    if (numbers(label) !== numbers(claim))
      found.push(`the label counts "${numbers(label)}", the caption "${numbers(claim)}"`);
    return found;
  });
}

test("at every common window every journey drawn has its name, and the figure keeps inside its frame", async ({
  page,
}, info) => {
  test.skip(!(await journeysAnswered(page.request, data.organism)), NO_JOURNEY_ANSWERED);
  test.skip(isPhone(info), "the windows are set here, on the desktop project");
  const showcase = await showcaseOf(page, data.organism);
  test.skip(showcase.journeys.length === 0, "the server's showcase holds no journeys for this graph");
  const windows: [number, number][] = [
    [1440, 900],
    [1366, 768],
    [1280, 800],
    [1280, 720],
    [1024, 768],
    [820, 1180],
    [768, 1024],
    [390, 844],
    [2560, 1440],
  ];
  for (const [width, height] of windows) {
    await page.setViewportSize({ width, height });
    await page.goto(`/organisms?organism=${data.organism}`);
    await figureDrawn(page);
    await page.evaluate(async () => {
      await document.fonts.ready;
    });
    await expect.poll(() => figureAt(page), { message: `${width}x${height}` }).toEqual([]);
    expect(await textsWholeAndClear(page), `${width}x${height}`).toEqual([]);
  }
});

test("the figure's texts stand inside it and over no mark, for every organism", async ({ page }, info) => {
  test.skip(isPhone(info), "the windows of every size are checked on the desktop project");
  for (const graph of await organisms(page)) {
    // A graph whose showcase answers no journey draws none (its sentence is checked below).
    if (!(await journeysAnswered(page.request, graph.organism))) continue;
    await page.goto(`/organisms?organism=${graph.organism}`);
    await figureDrawn(page);
    await page.evaluate(async () => {
      await document.fonts.ready;
    });
    expect(await textsWholeAndClear(page), graph.organism).toEqual([]);
  }
});

test("Explore's journeys: a showcase the server refuses is said in their place, with its wait", async ({
  page,
}, info) => {
  await page.route("**/api/v1/organisms/*/showcase", (route) =>
    route.fulfill({
      status: 429,
      headers: { "content-type": "application/json", "retry-after": "30" },
      body: JSON.stringify({
        error: {
          code: "rate_limited",
          message: "Too many requests from this client: wait 30 seconds.",
          argument: null,
          allowed: null,
          details: null,
          request_id: "e2e",
        },
      }),
    }),
  );
  await page.goto(`/organisms?organism=${data.organism}`);
  const place = page.locator(".journeys-story__failed");
  await expect(place).toBeVisible();
  await expect(place.getByRole("button", { name: /Try again in \d+ s/ })).toBeDisabled();
  await expect(page.locator(".journeys-story .plate__sign")).toContainText("not drawn");
  await expectAccessible(page);
  await shot(page, info, "44b-explore-showcase-refused");
});

test("the journeys: no two rows drawn alike; a row of one shape counts its journeys beside its id", async ({
  page,
}) => {
  test.skip(!(await journeysAnswered(page.request, data.organism)), NO_JOURNEY_ANSWERED);
  const showcase = await showcaseOf(page, data.organism);
  test.skip(showcase.journeys.length === 0, "the server's showcase holds no journeys for this graph");
  await page.goto(`/organisms?organism=${data.organism}`);
  await figureDrawn(page);
  const rows = page.locator(".journeys-story a.jr-row__link");
  const names = await rows.evaluateAll((gs) => gs.map((g) => g.getAttribute("aria-label") ?? ""));
  // No two rows drawn alike: their names differ.
  expect(new Set(names).size).toBe(names.length);
  const k = names.findIndex((n) => n.includes("of this shape"));
  if (k < 0) return;
  const count = 1 + Number(/and (\d+) other journeys? of this shape/.exec(names[k] ?? "")?.[1] ?? 0);
  expect(count).toBeGreaterThan(1);
  // The row says its count beside its identifier; every journey of it is listed in the figure's More.
  await expect(rows.nth(k).locator(".jr-row__others")).toContainText(`${String(count)} journeys`);
});

test("the journeys: a set's words stay inside the figure under a reader's own text spacing (WCAG 1.4.12)", async ({
  browser,
  baseURL,
  request,
}) => {
  test.skip(!(await journeysAnswered(request, data.organism)), NO_JOURNEY_ANSWERED);
  // The reader's own style sheet, as a browser extension applies it (the page's policy allows no inline style of its own).
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    bypassCSP: true,
    ...(baseURL ? { baseURL } : {}),
  });
  const page = await context.newPage();
  await page.goto(`/organisms?organism=${data.organism}`);
  await figureDrawn(page);
  await page.addStyleTag({
    content:
      "* { line-height: 1.5 !important; letter-spacing: 0.12em !important; word-spacing: 0.16em !important; } p { margin-bottom: 2em !important; }",
  });
  await expect
    .poll(() =>
      page.evaluate(() => {
        const svg = document.querySelector(".journeys-story .journeys__plot")?.getBoundingClientRect();
        const words = [...document.querySelectorAll(".journeys-story .jr-set__name")].map(
          (t) => t.getBoundingClientRect().right,
        );
        return svg && words.length ? Math.max(...words) - svg.right : 99;
      }),
    )
    .toBeLessThanOrEqual(0.5);
  await context.close();
});

test("the journeys: each set labelled by its difference, its whole wording in its rows' names; pointing lights a row", async ({
  page,
}, info) => {
  test.skip(!(await journeysAnswered(page.request, data.organism)), NO_JOURNEY_ANSWERED);
  const showcase = await showcaseOf(page, data.organism);
  test.skip(showcase.journeys.length === 0 || isPhone(info), "no journeys, or a phone (no pointer)");
  await page.goto(`/organisms?organism=${data.organism}`);
  await figureDrawn(page);
  // Each set's label in at most four words, each set apart.
  const labels = (await page.locator(".jr-set__name").allTextContents()).map((t) => t.replace(/\s+/g, " ").trim());
  expect(labels.length).toBeGreaterThan(0);
  expect(new Set(labels).size).toBe(labels.length);
  for (const label of labels) expect(label.split(" ").length, label).toBeLessThanOrEqual(4);
  // Pointing lights a journey and nothing more. Its accessible name ends with its set's whole wording.
  // (a row with an answer to draw: its name says the release read)
  const row = page.locator('.journeys-story a.jr-row__link[aria-label*=", read at release "]').first();
  test.skip((await row.count()) === 0, "no journey of this graph has an answer to draw");
  await row.hover();
  await expect(page.getByRole("tooltip")).toHaveCount(0);
  await expect(page.locator(".journeys-story .jr-row.is-lit")).toHaveCount(1);
  const graph = (await organisms(page)).find((g) => g.organism === data.organism);
  const wordings = rankedSets(journeySets(showcase)).map((set) =>
    setWords(
      set,
      graph?.snapshot_release ?? 115,
      setReading(set),
      set.journeys.every((j) => j.model?.backward ?? false),
    ),
  );
  const name = (await row.getAttribute("aria-label")) ?? "";
  expect(
    wordings.some((w) => name.endsWith(`of the set ${w}`)),
    name,
  ).toBe(true);
  // Pointing away: nothing lit.
  await page.mouse.move(2, 2);
  await expect(page.locator(".journeys-story .jr-row.is-lit")).toHaveCount(0);
  await expectAccessible(page);
});

test("a graph whose showcase answers none of its journeys says so in one sentence, and draws no figure", async ({
  page,
}) => {
  test.skip(await journeysAnswered(page.request, data.organism), "this graph's showcase answers its journeys");
  await page.goto(`/organisms?organism=${data.organism}`);
  const story = page.locator(".journeys-story");
  await expect(story.locator(".journeys-story__none")).toHaveText(
    /^No journey of the .+ graph's showcase has a best answer to draw\.$/,
  );
  await expect(story.locator("figure.plate")).toHaveCount(0);
  await expectAccessible(page);
});
