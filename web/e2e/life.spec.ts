// The life line on the site's pages (components/life/, DESIGN.md, "The life line"), with real answers: the mark at an
// answer's end is called by the headline's ID; the drawing is one tab stop, a finger's tap keeps its note, and nothing
// in it leaves the page but the gene IDs; it fits its frame at every width and stands on whole device pixels; it is
// drawn along time once, in less than a second; the picture is saved as SVG and as PNG under the page's own policy;
// on paper the answer is one sheet.
import { expect, test, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";
import {
  apiConvertUrl,
  convertUrl,
  data,
  expectAccessible,
  inkOf,
  isPhone,
  lifeOf,
  shot,
  waitForResult,
} from "./helpers";

async function open(page: Page, query = data.long): Promise<void> {
  await page.goto(convertUrl(query));
  await waitForResult(page);
  await expect(lifeOf(page)).toBeVisible();
}

/** The drawing along time is over (or was never begun). */
async function finished(page: Page): Promise<void> {
  await expect(page.locator(".life__time")).toHaveCount(0, { timeout: 3_000 });
}

test("the mark at an answer's end is called by its ID, and only a gene ID leaves the page", async ({ page }, info) => {
  await open(page);
  await finished(page);
  const drawing = lifeOf(page);
  // The first of what the server returns: a gene's versioned ID, or an entry of the database asked.
  const answer = await page.request.get(apiConvertUrl(data.long));
  const { candidates } = (await answer.json()) as { candidates: { best: boolean; target: string }[] };
  const target = candidates.find((c) => c.best)?.target ?? "";
  const end = drawing.getByRole("button", { name: new RegExp(`^${target.replace(/[.]/g, "\\.")}`) });
  await expect(end.first()).toBeAttached();
  // A press on any mark stays on the page. Each is pressed itself: what one opens moves the page under a pointer.
  const address = new URL(page.url()).pathname;
  const marks = drawing.locator(".life__hit");
  for (let i = 0; i < Math.min(8, await marks.count()); i++) await marks.nth(i).dispatchEvent("click");
  expect(new URL(page.url()).pathname).toBe(address);
  await expect(drawing.locator("a")).toHaveCount(0);
  // A gene of the path is named in the gutter, the answer's own at the end of its line.
  const links = page.locator(".life__gene a, .answer-end a");
  expect(await links.count()).toBeGreaterThan(0);
  for (const href of await links.evaluateAll((all) => all.map((a) => a.getAttribute("href") ?? "")))
    // What a mark opened leads on to the page of its name, or to the databases of its gene.
    expect(href).toMatch(
      new RegExp(
        `^(/organisms/${data.organism}/genes/ENS[A-Z]*G\\d{11}(\\.\\d+)?|/names\\?\\S+|/convert\\?\\S+#databases)$`,
      ),
    );
  // Each can be pressed: 24 px high for a pointer.
  for (const height of await links.evaluateAll((all) => all.map((a) => a.getBoundingClientRect().height)))
    expect(height).toBeGreaterThanOrEqual(isPhone(info) ? 32 : 24);
  await expectAccessible(page);
  await shot(page, info, "03-life-long");
});

test("the drawing by keyboard alone: one tab stop, the arrow keys go along its marks, Escape hides the note", async ({
  page,
}, info) => {
  test.skip(isPhone(info), "a keyboard");
  await open(page);
  const drawing = lifeOf(page);
  let reached = false;
  for (let i = 0; i < 80 && !reached; i++) {
    await page.keyboard.press("Tab");
    reached = await drawing.evaluate((svg) => svg.contains(document.activeElement));
  }
  expect(reached).toBe(true);
  const note = page.locator(".life .fig-note");
  await expect(note).toBeVisible();
  const first = await note.innerText();
  await page.keyboard.press("ArrowRight");
  await expect(note).not.toHaveText(first);
  await page.keyboard.press("End");
  // The note stands whole in the window, over no edge of the page.
  const box = await note.boundingBox();
  expect(box?.x ?? -1).toBeGreaterThanOrEqual(0);
  expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(page.viewportSize()?.width ?? 0);
  await page.keyboard.press("Escape");
  await expect(note).toHaveCount(0);
  expect(await drawing.evaluate((svg) => svg.contains(document.activeElement))).toBe(true);
  // One tab stop: the next Tab leaves the drawing's marks.
  await page.keyboard.press("Tab");
  expect(await drawing.evaluate((svg) => svg.contains(document.activeElement))).toBe(false);
});

test("a finger's tap on a mark keeps its note until the next tap elsewhere", async ({ page }, info) => {
  test.skip(!isPhone(info), "a touch screen");
  await open(page);
  await finished(page);
  const mark = lifeOf(page).locator(".life__hit").first();
  await mark.scrollIntoViewIfNeeded();
  await mark.tap({ force: true });
  const note = page.locator(".life .fig-note");
  await expect(note).toBeVisible();
  await page.waitForTimeout(500);
  await expect(note).toBeVisible();
  await page.locator(".answer__said").tap();
  await expect(note).toHaveCount(0);
});

test("the drawing fits its frame at every width, and the page never scrolls sideways", async ({ page }, info) => {
  test.skip(!info.project.name.startsWith("desktop-light"), "the widths are set here");
  await open(page);
  for (const width of [320, 390, 640, 768, 900, 1024, 1280, 1440, 1920]) {
    await page.setViewportSize({ width, height: 900 });
    await expect
      .poll(async () =>
        page.locator(".life").evaluate((frame) => {
          const svg = frame.querySelector("svg.life__svg");
          return Math.round(Number(svg?.getAttribute("width")) - frame.getBoundingClientRect().width);
        }),
      )
      .toBe(0);
    const measure = await inkOf(page);
    const out = await page.locator(".life").evaluate((frame, measure) => {
      const { left, right } = frame.getBoundingClientRect();
      return [...frame.querySelectorAll("text, .life__gene")]
        .map((t) => ({
          text: t.textContent,
          boxes: t instanceof SVGTextContentElement ? measure(t) : [t.getBoundingClientRect()],
        }))
        .filter(({ boxes }) => boxes.some((box) => box.left < left - 1 || box.right > right + 1))
        .map(({ text }) => text);
    }, measure);
    expect(out, `${String(width)} px`).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  }
});

test("the drawing is drawn along time once, in 0.9 s at most, ended by a key, and not at all under reduced motion", async ({
  page,
  browser,
}) => {
  // Every report of the page's content security policy (a style attribute it blocks is one).
  await page.addInitScript(() => {
    const w = window as unknown as { violations: string[]; longest: number };
    w.violations = [];
    w.longest = 0;
    document.addEventListener("securitypolicyviolation", (e) => {
      w.violations.push(`${e.violatedDirective} ${e.sourceFile}:${String(e.lineNumber)}`);
    });
    document.addEventListener("animationstart", (e) => {
      if (e.animationName !== "life-time") return;
      const timing = (e.target as Element).getAnimations()[0]?.effect?.getComputedTiming();
      w.longest = Math.max(w.longest, Number(timing?.endTime ?? 0));
    });
  });
  await open(page);
  await finished(page);
  const seen = await page.evaluate(() => {
    const w = window as unknown as { violations: string[]; longest: number };
    return { violations: w.violations, longest: w.longest };
  });
  expect(seen.violations).toEqual([]);
  expect(seen.longest).toBeGreaterThan(0);
  expect(seen.longest).toBeLessThanOrEqual(900);
  // Left for another page and come back to, it stands finished at once.
  await page.getByRole("link", { name: "IDTrack, home" }).click();
  await expect(page.locator(".hero")).toBeVisible();
  await page.goBack();
  await waitForResult(page);
  await expect(lifeOf(page)).toBeVisible();
  await expect(page.locator(".life__time")).toHaveCount(0);

  const context = await browser.newContext({ reducedMotion: "reduce" });
  const still = await context.newPage();
  await open(still);
  expect(await still.evaluate(() => document.getAnimations().filter((a) => a.playState === "running").length)).toBe(0);
  await context.close();
});

test("the picture: SVG with its text as text, PNG 3,696 px wide, each with its title and its address", async ({
  page,
}, info) => {
  test.skip(!info.project.name.startsWith("desktop"), "a phone saves the same");
  await open(page);
  await finished(page);
  const blocked: string[] = [];
  page.on("console", (m) => {
    if (/Content Security Policy/i.test(m.text())) blocked.push(m.text());
  });
  const save = async (name: string) => {
    if (!(await page.locator(".actions__list").first().isVisible()))
      await page.getByRole("button", { name: "Picture: copy or save this drawing" }).click();
    const coming = page.waitForEvent("download");
    await page.getByRole("button", { name: new RegExp(`^${name}`) }).click();
    const file = await coming;
    return { name: file.suggestedFilename(), bytes: await readFile(await file.path()) };
  };
  const svg = await save("Save as SVG");
  expect(svg.name).toMatch(/^idtrack_.+\.svg$/);
  const text = svg.bytes.toString("utf8");
  expect(text).toContain(`<title id="title">${data.long.identifier}`);
  expect(text).toMatch(/· IDTrack \d+\.\d+\.\d+/);
  expect(text).toContain(new URL(page.url()).origin);
  const png = await save("Save as PNG");
  expect(png.name).toMatch(/^idtrack_.+\.png$/);
  // A PNG's header: its width in the bytes 16 to 19.
  expect(png.bytes.readUInt32BE(16)).toBe(3696);
  expect(blocked).toEqual([]);
});

test("on paper an answer is one sheet, its drawing laid out again for the page", async ({
  page,
  browserName,
}, info) => {
  test.skip(
    browserName !== "chromium" || !info.project.name.startsWith("desktop-light"),
    "one engine prints to a file",
  );
  await open(page, data.symbol);
  await finished(page);
  const pdf = (await page.pdf({ format: "A4" })).toString("latin1");
  expect(pdf.match(/\/Type\s*\/Page\b/g)).toHaveLength(1);
  await page.evaluate(() => window.dispatchEvent(new Event("beforeprint")));
  // Once for a sheet held upright and once for one held across, of which the sheet shows its own (print.spec.ts).
  const widths = () =>
    page.locator(".life svg.life__svg").evaluateAll((all) => all.map((svg) => svg.getAttribute("width")));
  await expect.poll(widths).toEqual(["688", "950"]);
  await page.evaluate(() => window.dispatchEvent(new Event("afterprint")));
  await expect(page.locator(".life svg.life__svg")).toHaveCount(1);
  for (const sheet of ["688", "950"]) expect(await widths()).not.toContain(sheet);
});

/** The rows of device pixels a 1 CSS px wide column of the page paints between `y0` and `y1` (CSS px) at `x`: each
 *  row's colour, read from a screenshot decoded in the page. */
async function paintedRows(page: Page, x: number, y0: number, y1: number): Promise<number[][]> {
  const png = await page.screenshot({ clip: { x, y: y0, width: 1, height: y1 - y0 }, animations: "disabled" });
  return page.evaluate(async (data) => {
    const image = new Image();
    image.src = `data:image/png;base64,${data}`;
    await image.decode();
    const canvas = document.createElement("canvas");
    canvas.width = image.width;
    canvas.height = image.height;
    const context = canvas.getContext("2d");
    if (!context) return [];
    context.drawImage(image, 0, 0);
    const pixels = context.getImageData(0, 0, image.width, image.height).data;
    const rows: number[][] = [];
    for (let r = 0; r < image.height; r++) {
      const i = r * image.width * 4;
      rows.push([pixels[i] ?? 0, pixels[i + 1] ?? 0, pixels[i + 2] ?? 0]);
    }
    return rows;
  }, png.toString("base64"));
}

/** Whether every row is the paper or the line's own ink (none between: the line stands on whole device pixels), and
 *  how many rows of ink there are. */
function crispness(rows: number[][]): { soft: number; ink: number } {
  const lum = rows.map(([r = 0, g = 0, b = 0]) => 0.2126 * r + 0.7152 * g + 0.0722 * b);
  const paper = Math.max(...lum);
  const ink = Math.min(...lum);
  const near = (v: number, to: number) => Math.abs(v - to) <= Math.max(10, (paper - ink) * 0.08);
  return {
    soft: lum.filter((v) => !near(v, paper) && !near(v, ink)).length,
    ink: lum.filter((v) => near(v, ink)).length,
  };
}

test.describe("the drawing's lines", () => {
  for (const dpr of [1, 2, 3]) {
    test(`stand on whole device pixels at a pixel ratio of ${String(dpr)}: the rule and the path, read from painted pixels`, async ({
      browser,
    }, info) => {
      test.skip(!info.project.name.startsWith("desktop-light"), "one wide window, light, at three ratios");
      const context = await browser.newContext({
        viewport: { width: 1440, height: 900 },
        deviceScaleFactor: dpr,
        reducedMotion: "reduce",
      });
      const page = await context.newPage();
      await open(page);
      const plate = page.locator(".life-plate").first();
      await plate.scrollIntoViewIfNeeded();
      // The longest level line of the path, and the rule's line, each at a place no mark stands on.
      const places = await plate.evaluate((root) => {
        const level = (selector: string) =>
          [...root.querySelectorAll<SVGLineElement>(selector)]
            .filter((l) => l.getAttribute("y1") === l.getAttribute("y2"))
            .map((l) => l.getBoundingClientRect())
            .sort((a, b) => b.width - a.width)[0];
        const marks = [...root.querySelectorAll(".life :is(circle, rect, .life-stroke--ink), text")].map((m) =>
          m.getBoundingClientRect(),
        );
        const out: { x: number; y: number; what: string }[] = [];
        for (const [what, line] of [
          ["path", level(".life__svg line.life-stroke--history")],
          ["rule", level(".rule__head line")],
        ] as const) {
          if (!line) continue;
          const y = line.top + line.height / 2;
          for (let x = Math.floor(line.left + 12); x < line.right - 12; x += 3) {
            const clear = [...marks].every(
              (m) => x < m.left - 3 || x > m.right + 3 || y < m.top - 6 || y > m.bottom + 6 || m.width > 200,
            );
            const ticks = [...root.querySelectorAll(".rule__head line")]
              .map((t) => t.getBoundingClientRect())
              .every((t) => t.width > 4 || Math.abs(t.left - x) > 2);
            if (clear && (what === "path" || ticks)) {
              out.push({ x, y, what });
              break;
            }
          }
        }
        return out;
      });
      expect(places.map((p) => p.what)).toEqual(["path", "rule"]);
      for (const p of places) {
        const rows = await paintedRows(page, p.x, Math.floor(p.y) - 4, Math.floor(p.y) + 5);
        const { soft, ink } = crispness(rows);
        expect(soft, `${p.what}: rows between paper and ink`).toBe(0);
        expect(ink, `${p.what}: rows of ink`).toBeGreaterThan(0);
      }
      await context.close();
    });
  }
});
