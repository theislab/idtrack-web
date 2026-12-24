// The page on paper (DESIGN.md, "Print"): an answer is one A4 sheet, whole, with the site's name, the graph and the day at
// its head, and neither the masthead nor the footer; one of many IDs or genes goes on to a second.
import { expect, test, type Page } from "@playwright/test";
import { apiConvertUrl, appDrawn, convertUrl, data, examplesHere, waitForResult } from "./helpers";

type Paper = Pick<NonNullable<Parameters<Page["pdf"]>[0]>, "format" | "landscape">;

/** The sheets a browser prints the page on (the page objects of its PDF). */
async function sheets(page: Page, paper: Paper = { format: "A4" }): Promise<number> {
  const pdf = await page.pdf({ preferCSSPageSize: true, ...paper });
  return pdf.toString("latin1").match(/\/Type\s*\/Page\b(?!s)/g)?.length ?? 0;
}

/** What is printed, whatever its place: the page set for the sheet, at the sheet's width (182 by 265 mm). */
async function onTheSheet(page: Page): Promise<void> {
  await page.setViewportSize({ width: 688, height: 1001 });
  await page.emulateMedia({ media: "print" });
}

test.beforeEach(({ browserName }, info) => {
  test.skip(browserName !== "chromium", "only Chromium prints to a file here");
  test.skip(!info.project.name.startsWith("desktop"), "paper has one size, whatever the window's");
});

for (const [name, address] of [
  ["a symbol", convertUrl(data.symbol)],
  ["an identifier the data does not hold", convertUrl(data.notFound)],
] as const)
  test(`the answer to ${name} prints whole on one sheet, its citation last`, async ({ page }) => {
    await page.goto(address);
    await waitForResult(page);
    await page.waitForLoadState("networkidle");
    // The first print, as a visitor's: nothing has been set for the sheet before.
    expect(await sheets(page)).toBe(1);
    await onTheSheet(page);
    const cite = page.locator(".cite > section").last();
    await expect(cite).toBeVisible();
    // The browser moves what does not fit to a second sheet: the last line stands above this one's end.
    const box = await cite.boundingBox();
    expect((box?.y ?? Infinity) + (box?.height ?? 0)).toBeLessThanOrEqual(1001);
  });

test("an answer of many IDs prints every ID, and nothing wider than the sheet", async ({ page }) => {
  await page.goto(convertUrl(data.long));
  await waitForResult(page);
  await page.waitForLoadState("networkidle");
  await onTheSheet(page);
  const answer = (await (await page.request.get(apiConvertUrl(data.long))).json()) as {
    candidates: { best: boolean; target: string }[];
  };
  for (const { target } of answer.candidates.filter((c) => c.best))
    await expect(page.locator(".answer")).toContainText(target);
  const wide = await page.evaluate(() =>
    [...document.querySelectorAll("main *")]
      .filter((e) => !e.closest("svg") && e.getBoundingClientRect().right > document.documentElement.clientWidth + 1)
      .map((e) => e.className),
  );
  expect(wide).toEqual([]);
});

test("a figure whose Key reaches the sheet's end prints at the sheet's width, not shrunk", async ({ page }) => {
  await page.addInitScript(() => {
    // The page's width when the browser sets it for its sheets.
    const seen: number[] = [];
    (window as unknown as { __widths: number[] }).__widths = seen;
    window.matchMedia("print").addEventListener("change", ({ matches }) => {
      if (matches) seen.push(document.querySelector("main")?.getBoundingClientRect().width ?? 0);
    });
  });
  await page.goto(`/names?organism=${data.organism}&name=${encodeURIComponent(data.name)}`);
  await expect(page.locator("figure.plate:not([aria-busy]) .rrow").first()).toBeVisible();
  await page.waitForLoadState("networkidle");
  // The sheet's end comes to stand in the Key at one of these heights of the drawing over it, 40 px apart.
  for (let room = 0; room <= 600; room += 40) {
    await page.evaluate((height) => {
      const drawing = document.querySelector<HTMLElement>(".plate__drawing");
      if (drawing) drawing.style.paddingBottom = `${String(height)}px`;
    }, room);
    await sheets(page);
  }
  const widths = await page.evaluate(() => (window as unknown as { __widths: number[] }).__widths);
  expect(widths.length).toBeGreaterThan(0);
  for (const width of widths) expect(width).toBeLessThanOrEqual(690);
});

test("a printed page is ink on paper: its head in place of the masthead, the footer gone, the figure drawn for the sheet", async ({
  page,
}) => {
  await page.goto(convertUrl(data.symbol));
  await waitForResult(page);
  await page.waitForLoadState("networkidle");
  await page.emulateMedia({ media: "print" });
  await expect(page.locator(".print-head")).toBeVisible();
  await expect(page.locator(".print-head")).toContainText("IDTrack");
  await expect(page.locator(".mast")).toBeHidden();
  await expect(page.locator("footer.foot")).toBeHidden();
  expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe("rgb(255, 255, 255)");
  // Nothing of a figure is wider than the text of the sheet: an A4 one held upright (182 mm), US Letter held across.
  for (const [width, height, text] of [
    [688, 1001, 688],
    [1018, 673, 950],
  ] as const) {
    await page.setViewportSize({ width, height });
    const widths = await page
      .locator(".plate__drawing svg:visible")
      .evaluateAll((all) => all.map((svg) => svg.getBoundingClientRect().width));
    expect(widths.length).toBeGreaterThan(0);
    expect(Math.max(...widths)).toBe(text);
  }
});

/** The papers, with the text inside their margins (CSS px). */
const PAPERS: [string, Paper, { width: number; height: number }][] = [
  ["an A4 sheet held upright", { format: "A4" }, { width: 688, height: 1001 }],
  ["an A4 sheet held across", { format: "A4", landscape: true }, { width: 1018, height: 673 }],
  ["US Letter held upright", { format: "Letter" }, { width: 710, height: 935 }],
  ["US Letter held across", { format: "Letter", landscape: true }, { width: 950, height: 695 }],
];

/** What no sheet's end may cut: a disc, a life, a section, the flat rings, a row. */
const WHOLE =
  ".rings__disc, .years__row, .plate:not(.bridge) .life:not(.gene-rows), .gene-group, .layers, .flat, .rrow, .bridge-knot";

for (const [name, address] of [
  ["the home", "/"],
  ["an answer", convertUrl(data.symbol)],
  ["a gene", data.gene && `/organisms/${data.organism}/genes/${data.gene.identifier}`],
  ["an organism", `/organisms/${data.organism}`],
  ["a name", `/names?organism=${data.organism}&name=${encodeURIComponent(data.name)}`],
  ["two lists", `/join?organism=${data.organism}`],
] as const)
  test(`${name} prints on either paper, held either way: no drawing cut, no sheet blank`, async ({ page }) => {
    test.skip(!address, "the graph's data name none");
    await page.goto(address ?? "");
    if (name === "two lists") {
      test.skip(!(await examplesHere(page)).pair, "the graph has no example of two lists");
      await page.getByRole("button", { name: "Use these lists" }).click();
      await page.getByRole("button", { name: "Join the lists" }).click();
    }
    const whole = page.locator(`:is(${WHOLE}):visible`);
    await expect(whole.first()).toBeVisible();
    await page.waitForLoadState("networkidle");
    for (const [held, paper, text] of PAPERS) {
      // A sheet with words on it carries their face; the browser adds blank ones where it counted more than it fills.
      const last = await sheets(page, paper);
      const foot = await page.pdf({ preferCSSPageSize: true, ...paper, pageRanges: String(last) });
      expect(/\/Type\s*\/Font\b/.test(foot.toString("latin1")), `words on sheet ${String(last)}, ${held}`).toBe(true);
      // Its picture, and its second plate: whole on an upright sheet, on two held across.
      if (name === "the home") expect(last, held).toBe(paper.landscape ? 3 : 2);
      await page.setViewportSize(text);
      await page.emulateMedia({ media: "print" });
      await expect(whole.first()).toBeVisible();
      const parts = await whole.evaluateAll((all) =>
        all.map((e) => {
          const { top, height } = e.getBoundingClientRect();
          return { top, height, whole: getComputedStyle(e).breakInside };
        }),
      );
      expect(parts.length, held).toBeGreaterThan(0);
      for (const part of parts) {
        expect(part.whole, held).toBe("avoid");
        expect(part.height, held).toBeLessThanOrEqual(text.height);
      }
      // The first drawing stands on the first sheet (a gene's groups follow its own life).
      const [first] = parts;
      if (name !== "a gene")
        expect((first?.top ?? Infinity) + (first?.height ?? 0), held).toBeLessThanOrEqual(text.height);
      await page.emulateMedia({ media: null });
      await page.setViewportSize({ width: 1440, height: 900 });
    }
  });

test("the rings of the documentation print whole with their Key, on either paper held either way", async ({ page }) => {
  const { organisms } = (await (await page.request.get("/api/v1/organisms")).json()) as {
    organisms: { organism: string }[];
  };
  test.skip(!organisms.some(({ organism }) => organism === "homo_sapiens"), "the rings of the human data");
  await page.goto("/docs/graph");
  const plate = page.locator(".docs-rings");
  await expect(plate.getByRole("img")).toBeVisible();
  for (const [held, , text] of PAPERS) {
    await page.setViewportSize(text);
    await page.emulateMedia({ media: "print" });
    await expect(plate.getByRole("region")).toBeVisible();
    const { height, inside } = await plate.evaluate((e) => ({
      height: e.getBoundingClientRect().height,
      inside: getComputedStyle(e).breakInside,
    }));
    expect(inside, held).toBe("avoid");
    expect(height, held).toBeLessThanOrEqual(text.height);
    await page.emulateMedia({ media: null });
  }
});

test("two lists joined print with their dates, their lines under the title and none of them cut", async ({ page }) => {
  const { pair } = await examplesHere(page);
  test.skip(!pair, "the graph has no example of two lists");
  await page.goto(`/join?organism=${data.organism}`);
  await appDrawn(page);
  await page.getByRole("button", { name: "Use these lists" }).click();
  await page.getByRole("button", { name: "Join the lists" }).click();
  await expect(page.locator("figure.bridge")).toBeVisible();
  await page.waitForLoadState("networkidle");
  // The title and the twenty genes of the example fill no more than two sheets, because the lines begin on the first.
  expect(await sheets(page)).toBeLessThanOrEqual(2);
  await onTheSheet(page);
  await expect(page.locator(".bridge__heads")).toContainText(`read at release ${String(pair?.from_release_a)}`);
  await expect(page.locator(".bridge__heads")).toContainText(`read at release ${String(pair?.from_release_b)}`);
  await expect(page.locator(".bridge-line .fold__chevron").first()).toBeHidden();
  const [heads, first] = await Promise.all(
    [".bridge__heads", ".bridge-knot"].map((part) => page.locator(part).first().boundingBox()),
  );
  expect(heads?.y).toBeLessThan(500);
  expect(first?.y).toBeGreaterThan(heads?.y ?? Infinity);
});

for (const [name, address, words] of [
  ["how IDs change", `/organisms?organism=${data.organism}`, ".fate__name a"],
  ["an organism's page", `/organisms/${data.organism}`, ".rrow__label a"],
] as const)
  test(`${name} prints in its own size, its first plate under its title, and nothing that stands closed`, async ({
    page,
  }) => {
    test.skip(
      name === "how IDs change" && !(await examplesHere(page)).explore.length,
      "the page is its title alone on a graph without examples",
    );
    await page.goto(address);
    await expect(page.locator(words).first()).toBeVisible();
    await page.waitForLoadState("networkidle");
    // A part that breaks beyond the sheet's edge makes the browser print the whole page smaller: a link's box in the
    // file (in points, 3/4 of a pixel) is then narrower than on the page set for the sheet.
    const pdf = (await page.pdf({ preferCSSPageSize: true, format: "A4" })).toString("latin1");
    const printed = [...pdf.matchAll(/\/Rect\s*\[([\d. ]+)\]/g)].map(([, box = ""]) => {
      const [x0 = 0, , x1 = 0] = box.trim().split(/\s+/).map(Number);
      return (x1 - x0) / 0.75;
    });
    await onTheSheet(page);
    const set = await page
      .locator(`${words}:visible`)
      .evaluateAll((all) => all.map((a) => a.getBoundingClientRect().width));
    expect(set.length).toBeGreaterThan(0);
    for (const width of set)
      expect(Math.min(...printed.map((w) => Math.abs(w - width))), String(width)).toBeLessThan(2);
    // The title and the head of the first plate stand on one sheet.
    const rule = await page.locator(".rule").first().boundingBox();
    expect(rule?.y ?? Infinity).toBeLessThan(700);
    await expect(page.locator(".expandable:not(.expandable--open):visible")).toHaveCount(0);
  });
