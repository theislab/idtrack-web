// A gene ID's page (`/organisms/<organism>/genes/<gene ID>`): its head, and one plate with its places, its symbols, its
// versions, the gene IDs its events join and every other name under one rule; the same as tables, by a press and first
// by keyboard; reached from an answer's gene IDs; an ID the graph does not hold and a version it never had said with the
// way on. The graph's test data names the gene (`gene`: one with versions, events before and after it, and names).
import { expect, test, type Page } from "@playwright/test";
import { boxesOf, convertUrl, data, expectAccessible, isPhone, lifeOf, shot, waitForResult } from "./helpers";

const gene = data.gene?.identifier ?? "";
const pageOf = (id: string) => `/organisms/${data.organism}/genes/${encodeURIComponent(id)}`;

interface Place {
  assembly: number;
  region: string;
  start: number;
  end: number;
  releases: [number, number][];
}

interface Life {
  gene: string;
  versions: { gene: string; places: Place[] }[];
  names: { name: string; database: string; synonym: boolean }[];
  before: { source: string | null; target: string }[];
  after: { source: string | null; target: string }[];
}

async function pageLifeOf(page: Page, id: string): Promise<Life> {
  const response = await page.request.get(`/api/v1/organisms/${data.organism}/genes/${encodeURIComponent(id)}`);
  expect(response.status()).toBe(200);
  return (await response.json()) as Life;
}

async function drawn(page: Page): Promise<void> {
  await expect(page.locator(".page--gene")).not.toHaveAttribute("aria-busy", "true");
  await expect(lifeOf(page)).toBeVisible();
}

/** What the first screen holds of the page's own content (the masthead and the footer apart), as the first-sight
 *  counting rule counts it (as e2e/api.spec.ts): its words, its numbers and its controls, the drawing's own (its texts,
 *  its groups' titles, and the link each gene's ID is) apart; its boxes are `boxesOf`'s. */
async function firstScreen(page: Page): Promise<{ words: number; numbers: number; controls: number }> {
  return page.evaluate(() => {
    const root = document.querySelector("main") ?? document.body;
    const seen = (r: DOMRect) => r.width > 0 && r.height > 0 && r.top < innerHeight && r.bottom > 0;
    const apart = ".visually-hidden, .first-stop, svg, .life, header.mast, footer.foot";
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    let words = 0;
    let numbers = 0;
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const parent = node.parentElement;
      if (!parent || parent.closest(apart)) continue;
      const style = getComputedStyle(parent);
      if (style.visibility === "hidden" || style.display === "none") continue;
      const range = document.createRange();
      range.selectNodeContents(node);
      if (!seen(range.getBoundingClientRect())) continue;
      const runs = (node.textContent ?? "").split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w));
      words += runs.length;
      numbers += runs.filter((w) => /^[(]?\d[\d,.]*[)]?[,.:;]?$/.test(w)).length;
    }
    const controls = [
      ...root.querySelectorAll("a[href], button, summary, input, select, textarea, [tabindex='0']"),
    ].filter((e) => !e.closest(".life, .first-stop, header.mast, footer.foot") && seen(e.getBoundingClientRect()));
    return { words, numbers, controls: controls.length };
  });
}

/** The rows of the drawing: every name but the symbols over the line. */
const rowsOf = (page: Page) => page.locator(".gene-rows .life__hit");
const asTables = (page: Page) => page.getByRole("button", { name: "As a table", exact: true });

test.beforeEach(() => {
  test.skip(!gene, "this graph's test data names no gene for its page");
});

test("a gene's page: its head, then one plate with its places, its versions, the genes its events join and its names", async ({
  page,
}, info) => {
  const life = await pageLifeOf(page, gene);
  await page.goto(pageOf(gene));
  await drawn(page);
  await expect(page.getByRole("heading", { level: 1 })).toContainText(gene);
  // One plate, and one rule on it.
  await expect(page.locator("main figure.plate")).toHaveCount(1);
  await expect(page.locator("main .rule__head")).toHaveCount(1);
  // The genes it comes from and passes to stand on either side of it, each ID the link to its page, its own none.
  const links = page.locator(".life__gene a");
  expect(await links.count()).toBeGreaterThan(1);
  for (const href of await links.evaluateAll((all) => all.map((a) => a.getAttribute("href") ?? ""))) {
    expect(href).toMatch(new RegExp(`^/organisms/${data.organism}/genes/ENS[A-Z]*G\\d{11}$`));
    expect(href).not.toContain(gene);
  }
  // On the rule the last place on the last assembly that lists it, to the base.
  const places = life.versions.flatMap((v) => v.places);
  const until = (place: Place) => Math.max(...place.releases.map(([, last]) => last));
  const last = places.sort((a, b) => until(b) - until(a))[0];
  const digits = (n: number) => String(n);
  const said = (await page.locator("main .rule__head text").allTextContents()).map((t) => t.replace(/\s/g, ""));
  expect(said).toContain(digits(last?.start ?? 0));
  expect(said).toContain(digits(last?.end ?? 0));
  // Every name the answer has is the gene's symbol, or a row of its own.
  const symbols = await page
    .locator(".life__box .life__hit")
    .evaluateAll((all) => all.map((e) => e.ariaLabel?.split(": ")[0]));
  const rows = await rowsOf(page).evaluateAll((all) => all.map((e) => e.ariaLabel?.split(": ")[0]));
  for (const name of new Set(life.names.map((n) => n.name))) expect([...symbols, ...rows]).toContain(name);
  // The first screen: the head and the figure, inside the first-sight limits (1440 and 390).
  await page.evaluate(() => {
    window.scrollTo(0, 0);
  });
  if (info.project.name.endsWith("light")) {
    const phone = isPhone(info);
    const counts = await firstScreen(page);
    const boxes = (await boxesOf(page, "main")).filter(({ name }) => !name.startsWith("a.way-key"));
    expect(counts.words).toBeLessThanOrEqual(phone ? 70 : 125);
    expect(counts.numbers).toBeLessThanOrEqual(phone ? 8 : 16);
    // Beside the three ways of Explore, which stand at the head of each of its pages as keys: controls, each a box.
    await expect(page.locator(".ways-head").getByRole("link")).toHaveCount(3);
    expect(counts.controls - 3).toBeLessThanOrEqual(phone ? 4 : 7);
    expect(boxes.length).toBeLessThanOrEqual(phone ? 5 : 8);
  }
  await expectAccessible(page);
  await shot(page, info, "60-gene-page");
});

test("the plate as tables holds every version, name and event, and the drawing comes back", async ({ page }, info) => {
  const life = await pageLifeOf(page, gene);
  await page.goto(pageOf(gene));
  await drawn(page);
  await asTables(page).click();
  await expect(lifeOf(page)).toHaveCount(0);
  const table = (name: string) => page.getByRole("region", { name, exact: true }).getByRole("table");
  await expect(table("Versions of the ID").locator("tbody tr")).toHaveCount(life.versions.length);
  const both = [table("Names"), table("In other databases")];
  let rows = 0;
  for (const one of both) rows += await one.locator("tbody tr").count();
  expect(rows).toBe(new Set(life.names.map((n) => `${n.name}|${n.database}|${String(n.synonym)}`)).size);
  const events = table("Events with other gene IDs");
  await expect(events.locator("tbody tr")).toHaveCount(life.before.length + life.after.length);
  for (const other of [...life.before.map((e) => e.source), ...life.after.map((e) => e.target)])
    await expect(events.getByRole("link", { name: other ?? "", exact: true }).first()).toBeAttached();
  await expectAccessible(page);
  await shot(page, info, "62-gene-tables");
  await page.getByRole("button", { name: "As a drawing", exact: true }).click();
  await expect(lifeOf(page)).toBeVisible();
});

test("by keyboard: the tables are offered before the drawing, the rows are one tab stop, a note says what is given", async ({
  page,
}, info) => {
  test.skip(isPhone(info), "a keyboard");
  await page.goto(pageOf(gene));
  await drawn(page);
  const first = page.getByRole("button", { name: "Read the drawing as tables" });
  // After the ways of the page's head.
  await page.locator(".ways-head").getByRole("link").last().focus();
  await page.keyboard.press("Tab");
  await expect(first).toBeFocused();
  await expect(first).toBeInViewport();
  const rows = rowsOf(page);
  let reached = false;
  for (let i = 0; i < 20 && !reached; i++) {
    await page.keyboard.press("Tab");
    reached = await rows.first().evaluate((e) => e === document.activeElement);
  }
  expect(reached).toBe(true);
  await expect(page.locator(".gene-rows .fig-note")).toContainText(/releases? \d/);
  await page.keyboard.press("End");
  await expect(rows.last()).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(page.locator(".gene-rows .fig-note")).toHaveCount(0);
  // Back at its beginning, and into the tables: the focus goes with it.
  await first.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { name: `${gene} as tables` })).toBeFocused();
});

test("the plate fits every window, and its rule stands still while the answer is awaited", async ({ page }, info) => {
  test.skip(!info.project.name.startsWith("desktop-light"), "the widths are set here");
  let answer: () => void = () => undefined;
  const asked = new Promise<void>((resolve) => {
    answer = resolve;
  });
  await page.route(`**/api/v1/organisms/*/genes/*`, async (route) => {
    await asked;
    await route.continue();
  });
  await page.goto(pageOf(gene));
  const rule = page.locator("main .rule__svg");
  await expect(rule.locator("text").first()).toBeVisible();
  const awaited = await rule.boundingBox();
  answer();
  await drawn(page);
  // The signature line stood at the plate's head from the first moment, so nothing comes over the rule.
  await expect.poll(() => rule.boundingBox()).toEqual(awaited);
  for (const width of [320, 390, 640, 768, 900, 1024, 1440, 1920, 2560]) {
    await page.setViewportSize({ width, height: 900 });
    const drawing = page.locator(".gene-rows");
    await expect
      .poll(() =>
        drawing.evaluate((box) =>
          Math.round(
            Number(box.querySelector("svg.life__svg")?.getAttribute("width")) - box.getBoundingClientRect().width,
          ),
        ),
      )
      .toBe(0);
    const out = await page.locator(".gene-plate").evaluate((box) => {
      const { left, right } = box.getBoundingClientRect();
      return [...box.querySelectorAll("svg text, .life__gene, .gene-group__head > *")]
        .map((t) => {
          const at = t.getBoundingClientRect();
          // The words themselves: Firefox gives a drawn text a box a little wider than they are.
          const spare = t instanceof SVGTextElement ? Math.max(0, (at.width - t.getComputedTextLength()) / 2) : 0;
          return { text: t.textContent, from: at.left + spare, to: at.right - spare };
        })
        .filter(({ from, to }) => from < left - 1 || to > right + 1)
        .map(({ text }) => text);
    });
    expect(out, `${String(width)} px`).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  }
});

test("a version in the address is marked, in the drawing and in its tables; the page is the ID's", async ({ page }) => {
  const life = await pageLifeOf(page, gene);
  const version = life.versions[life.versions.length - 1]?.gene ?? gene;
  await page.goto(pageOf(version));
  await drawn(page);
  await expect(page.getByRole("heading", { level: 1 })).toContainText(gene);
  await expect(page.locator(".life__box svg text.life-fill--asked-text")).toHaveText(version.split(".")[1] ?? "-");
  await asTables(page).click();
  await expect(page.locator("tr[aria-current='true'] th").first()).toHaveText(version);
});

test("a gene id of an answer opens its page, whose title keeps the focus as its data come", async ({ page }) => {
  await page.goto(convertUrl({ identifier: gene }));
  await waitForResult(page);
  const link = page.locator(`[data-result] a[href^='/organisms/${data.organism}/genes/']`).first();
  await expect(link).toBeVisible();
  const href = (await link.getAttribute("href")) ?? "";
  await link.focus();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(new RegExp(`${href.replace(/[.]/g, "\\.")}$`));
  await drawn(page);
  const asked = decodeURIComponent(href.split("/").pop() ?? "");
  const title = page.getByRole("heading", { level: 1 });
  await expect(title).toContainText(asked.replace(/\.\d+$/, ""));
  await expect(title).toBeFocused();
  // The tab says the name first, where the gene has one.
  const symbol = page.locator(".gene-head__symbol");
  const name = (await symbol.count()) ? `${await symbol.innerText()} · ` : "";
  await expect(page).toHaveTitle(`${name}${asked} · IDTrack`);
});

test("an id the graph does not hold: said as an answer, with where to look instead", async ({ page }, info) => {
  // An id of the gene's form with every digit a 9 (the highest of its form: no graph holds it yet), and a name.
  for (const asked of [gene.replace(/\d/g, "9"), data.name]) {
    const answer = await page.request.get(`/api/v1/organisms/${data.organism}/genes/${encodeURIComponent(asked)}`);
    expect(answer.status()).toBe(404);
    const { error } = (await answer.json()) as { error: { code: string } };
    expect(error.code).toBe("unknown_gene");
    await page.goto(pageOf(asked));
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(asked);
    await expect(page.locator(".gene-head .lede")).toContainText("data has no such gene ID");
    await expect(page.getByRole("alert")).toHaveCount(0);
    const [name, href] =
      asked === data.name
        ? [`Convert ${asked} instead`, new RegExp(`/convert\\?.*id=${encodeURIComponent(asked)}`)]
        : [`Look for ${asked} at Ensembl`, new RegExp(`ensembl\\.org/.*g=${asked}$`)];
    await expect(page.getByRole("link", { name })).toHaveAttribute("href", href);
  }
  await expectAccessible(page);
  await shot(page, info, "61-gene-unknown");
});

test("a version the id never had: the versions the data has, and the id's page", async ({ page }) => {
  await page.goto(pageOf(`${gene}.99`));
  await expect(page.locator(".gene-head .lede")).toContainText(`data has ${gene} in version`);
  await expect(page.locator(".gene-head .lede")).toContainText("not in version 99.");
  await expect(page.getByRole("link", { name: `The page of ${gene}, every version` })).toHaveAttribute(
    "href",
    pageOf(gene),
  );
});
