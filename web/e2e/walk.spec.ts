// A walk over the widths between a phone and a wide window, 641 to 1281 px in steps of 40 px (DESIGN.md, "Windows"):
// at every step of every state no text is cut without a sign or runs into another, no gene ID is broken over two lines,
// the page does not scroll sideways, no drawing jumps in height from one step to the next, and nothing moves while
// nothing happens.
import { expect, test, type Page } from "@playwright/test";
import {
  appDrawn,
  chosenCases,
  convertButton,
  convertUrl,
  data,
  examplesHere,
  listField,
  organismsOf,
  settled,
  waitForResult,
  withLoad,
} from "./helpers";

const WIDTHS = Array.from({ length: 17 }, (_, i) => 641 + 40 * i);

/** The most a drawing's height may change between two steps (times the smaller of the two). */
const JUMP = 1.5;

/** A page at an address. */
const at = (path: string) => async (page: Page) => {
  await page.goto(path);
};

const answered = async (page: Page, organism: string, id: string) => {
  await page.goto(`/convert?${new URLSearchParams({ organism, id }).toString()}`);
  await waitForResult(page);
};

const STATES: [string, (page: Page) => Promise<void>][] = [
  ["the home", at(`/?organism=${data.organism}`)],
  ["Convert", at(`/convert?organism=${data.organism}`)],
  ["an answer to a symbol", (page) => answered(page, data.organism, data.symbol.identifier)],
  [
    "an answer in another database",
    async (page) => {
      await page.goto(convertUrl(data.long));
      await waitForResult(page);
    },
  ],
  [
    "an answer back in time",
    async (page) => {
      await page.goto(convertUrl(data.backward));
      await waitForResult(page);
    },
  ],
  ["no answer", (page) => answered(page, data.organism, data.notFound.identifier)],
  ["A list", at(`/batch?organism=${data.organism}`)],
  [
    "a list converted",
    async (page) => {
      await page.goto(`/batch?organism=${data.organism}`);
      await appDrawn(page);
      await listField(page).fill(data.batch.join("\n"));
      await convertButton(page).click();
      await expect(page.locator(".list-table")).toBeVisible();
    },
  ],
  ["Several lists", at(`/join?organism=${data.organism}`)],
  [
    "two lists joined",
    async (page) => {
      const { pair } = await examplesHere(page);
      await page.goto(`/join?organism=${data.organism}`);
      await appDrawn(page);
      if (pair) await page.getByRole("button", { name: "Use these lists" }).click();
      else
        for (const side of ["A", "B"])
          await page.getByLabel(`List ${side}`, { exact: true }).fill(data.batch.join("\n"));
      await page.getByRole("button", { name: "Join the lists" }).click();
      await expect(page.locator("figure.bridge")).toBeVisible();
    },
  ],
  ["A gene or a name", at(`/names?organism=${data.organism}`)],
  ["a name's genes", at(`/names?organism=${data.organism}&name=${data.symbol.identifier}`)],
  ["Explore", at(`/organisms?organism=${data.organism}`)],
  ["a graph's page", at(`/organisms/${data.organism}`)],
  ["Docs", at("/docs")],
  ["the API", at("/docs/api")],
  ["an endpoint", at("/docs/api/reference/convert")],
  ["About", at("/about")],
  ["Licences", at("/licences")],
  ["no page", at("/no/such/page")],
];

/** What is wrong with the text of the page as it stands: a run cut by a box that shows no sign of it (an ellipsis, a
 *  scroll), two runs over one another. */
const textFaults = (page: Page) =>
  page.evaluate(() => {
    interface Run {
      element: Element;
      text: string;
      left: number;
      right: number;
      top: number;
      bottom: number;
    }
    const faults = new Set<string>();
    const runs: Run[] = [];
    /** The box that cuts an element; null where the element is not shown at all. */
    const cutBy = (
      element: Element,
    ): { left: number; right: number; top: number; bottom: number; signed: boolean } | null => {
      let left = -Infinity;
      let right = Infinity;
      let top = -Infinity;
      let bottom = Infinity;
      let signed = false;
      for (let e: Element | null = element; e && e !== document.documentElement; e = e.parentElement) {
        const style = getComputedStyle(e);
        if (style.overflowX === "visible") continue;
        const box = e.getBoundingClientRect();
        if (box.width < 2 || box.height < 2) return null;
        left = Math.max(left, box.left);
        right = Math.min(right, box.right);
        if (style.overflowY !== "visible") {
          top = Math.max(top, box.top);
          bottom = Math.min(bottom, box.bottom);
        }
        if (/auto|scroll/.test(style.overflowX) || style.textOverflow === "ellipsis" || e.tagName === "svg")
          signed = true;
        if (style.webkitLineClamp !== "none") signed = true;
      }
      return { left, right, top, bottom, signed };
    };
    /** The boxes of a text: its lines, or, set along a curve, its glyphs (of which a range tells only in some engines). */
    const boxesOf = (node: Node, element: Element): DOMRect[] => {
      const along = element.closest<SVGTextPathElement>("textPath");
      const drawn = along?.getScreenCTM();
      if (along && drawn)
        return Array.from({ length: along.getNumberOfChars() }, (_, i) => {
          const from = along.getStartPositionOfChar(i).matrixTransform(drawn);
          const to = along.getEndPositionOfChar(i).matrixTransform(drawn);
          return DOMRect.fromRect({
            x: Math.min(from.x, to.x),
            y: Math.min(from.y, to.y),
            width: Math.abs(to.x - from.x),
            height: Math.abs(to.y - from.y),
          });
        });
      const range = document.createRange();
      range.selectNodeContents(node);
      return [...range.getClientRects()];
    };
    /** Whether a bar that stays in the window covers a place of an element that passes under it, on a ground of its own:
     *  the masthead, the button at a form's foot. */
    const coveredAt = (element: Element, x: number, y: number): boolean => {
      for (let e = document.elementFromPoint(x, y); e && !e.contains(element); e = e.parentElement) {
        const { position, backgroundColor } = getComputedStyle(e);
        if (e.matches(".mast") || (/^(sticky|fixed)$/.test(position) && !/^transparent$|, 0\)$/.test(backgroundColor)))
          return true;
      }
      return false;
    };
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const text = node.textContent?.trim();
      const element = node.parentElement;
      if (!text || !element || /^(script|style|noscript|title|desc)$/i.test(element.tagName)) continue;
      // The outline of a word along a ring lies under the word: one text to the reader.
      if (element.closest(".visually-hidden, [inert], .rings__outline")) continue;
      if (!element.checkVisibility({ contentVisibilityAuto: true, opacityProperty: true, visibilityProperty: true }))
        continue;
      const box = cutBy(element);
      if (!box) continue;
      const size = parseFloat(getComputedStyle(element).fontSize);
      for (const r of boxesOf(node, element)) {
        if (r.width < 1) continue;
        if (!box.signed && (r.right > box.right + 1.5 || r.left < box.left - 1.5))
          faults.add(`"${text.slice(0, 40)}" is cut`);
        // A run's own height is its glyphs', not its line's.
        const middle = (r.top + r.bottom) / 2;
        const run = {
          element,
          text: text.slice(0, 40),
          left: Math.max(r.left, box.left),
          right: Math.min(r.right, box.right),
          top: middle - size * 0.36,
          bottom: middle + size * 0.36,
        };
        // What a box scrolls out of its sight, across or down, is not there to be seen.
        if (run.right <= run.left || run.bottom <= box.top || run.top >= box.bottom) continue;
        if (!coveredAt(element, (run.left + run.right) / 2, middle)) runs.push(run);
      }
    }
    runs.sort((a, b) => a.top - b.top);
    for (const [i, a] of runs.entries())
      for (let j = i + 1; j < runs.length; j++) {
        const b = runs[j];
        if (!b || b.top >= a.bottom) break;
        if (a.element === b.element) continue;
        const across = Math.min(a.right, b.right) - Math.max(a.left, b.left);
        const down = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
        if (across > 1 && down > 2) faults.add(`"${a.text}" and "${b.text}" run into one another`);
      }
    return [...faults];
  });

/** The heights of the page's drawings (the tallest picture of each plate), by their claims. What runs behind the rows of
 *  a list is as tall as its rows, which stand on two lines each where the plate has no gutter. */
const drawings = (page: Page) =>
  page.evaluate(
    () =>
      Object.fromEntries(
        [...document.querySelectorAll(".plate")]
          .filter((p) => p.checkVisibility({ contentVisibilityAuto: true }))
          .map((p, i) => {
            // Where its answer moves from under the line to beside it, a drawing is laid out anew: compared are two
            // steps of one layout.
            const beside = p.querySelector<HTMLElement>(".answer-end")?.style.left ? ", its answer beside it" : "";
            return [
              `${String(i)} ${p.querySelector(".plate__claim")?.textContent.slice(0, 40) ?? ""}${beside}`,
              Math.max(
                0,
                ...[...p.querySelectorAll(".plate__drawing :is(svg:not(svg svg), canvas)")]
                  .filter((d) => !d.matches(".rule__through") || !p.querySelector(".list-table"))
                  .map((d) => d.getBoundingClientRect().height),
              ),
            ];
          }),
      ) as Record<string, number>,
  );

/** The gene IDs broken over two lines (an identifier is read whole). A word of a drawing has no lines to break over; one
 *  that follows a ring of the home's has a box for every letter. */
const broken = (page: Page) =>
  page.evaluate(() => {
    const lines = new Set<string>();
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const text = node.textContent?.trim() ?? "";
      if (!/^ENS[A-Z]*\d{11}(\.\d+)?$/.test(text) || !node.parentElement?.checkVisibility()) continue;
      if (node.parentElement.closest("svg")) continue;
      const range = document.createRange();
      range.selectNodeContents(node);
      const tops = new Set([...range.getClientRects()].filter((r) => r.width > 1).map((r) => Math.round(r.top)));
      if (tops.size > 1) lines.add(text);
    }
    return [...lines];
  });

/** What moves over 60 frames in which nothing happens: the elements whose box changes, by their class. The histories
 *  that the home's rings follow are meant to move, and have a press that stops them (histories.spec.ts). */
const restless = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<string[]>((resolve) => {
        const all = [...document.querySelectorAll("#root *")]
          .filter((e) => !(e instanceof SVGElement) && !e.closest(".rings__tour"))
          // What a closed fold holds is not laid out until it is asked for, and nobody sees it.
          .filter((e) => e.checkVisibility({ contentVisibilityAuto: true }))
          .slice(0, 4000);
        const read = () =>
          all.map((e) => {
            const r = e.getBoundingClientRect();
            return `${String(Math.round(r.left))} ${String(Math.round(r.top))} ${String(Math.round(r.width))} ${String(Math.round(r.height))}`;
          });
        const first = read();
        const moved = new Set<string>();
        let frames = 0;
        const step = () => {
          for (const [i, now] of read().entries()) if (now !== first[i]) moved.add(all[i]?.className.toString() ?? "");
          frames += 1;
          if (frames < 60) requestAnimationFrame(step);
          else resolve([...moved].slice(0, 6));
        };
        requestAnimationFrame(step);
      }),
  );

/** The faults of the page as it stands at every width; `atRest`: also what moves at each while nothing happens. */
async function walk(page: Page, atRest = true): Promise<string[]> {
  const wrong: string[] = [];
  let before: Record<string, number> = {};
  for (const width of WIDTHS) {
    await page.setViewportSize({ width, height: 800 });
    await settled(page);
    const step = `${String(width)} px`;
    const sideways = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    if (sideways > 0) wrong.push(`${step}: the page scrolls ${String(sideways)} px sideways`);
    for (const fault of await textFaults(page)) wrong.push(`${step}: ${fault}`);
    for (const id of await broken(page)) wrong.push(`${step}: ${id} is broken over two lines`);
    const now = await drawings(page);
    for (const [drawing, height] of Object.entries(now)) {
      const was = before[drawing];
      if (was && height && Math.max(was, height) / Math.min(was, height) > JUMP)
        wrong.push(
          `${step}: the drawing "${drawing}" is ${String(Math.round(height))} px tall, ${String(Math.round(was))} a step before`,
        );
    }
    before = now;
    if (atRest) for (const what of await restless(page)) wrong.push(`${step}: "${what}" moves at rest`);
  }
  return wrong;
}

test.describe("from 641 to 1281 px", () => {
  test.beforeEach(async ({ page }, info) => {
    test.skip(info.project.name !== "desktop-light", "the widths are set here; the theme changes none");
    test.setTimeout(180_000);
    await page.setViewportSize({ width: 641, height: 800 });
    // "Server busy" comes and goes with what else the server does (its own test: masthead.spec.ts).
    await withLoad(page, () => undefined);
  });

  for (const [name, open] of STATES)
    test(name, async ({ page }) => {
      await open(page);
      await appDrawn(page);
      await page.waitForLoadState("networkidle");
      expect(await walk(page)).toEqual([]);
    });

  // The answer's own line grows with the identifier: the shortest and the longest that each graph's cases ask. That an
  // answer rests is asked above.
  test("answers to the shortest and the longest identifier of every graph", async ({ page }) => {
    const wrong: string[] = [];
    for (const organism of await organismsOf(page.request)) {
      const ids = chosenCases(organism)
        .map((c) => String(c.query["identifier"]))
        .sort((a, b) => a.length - b.length);
      for (const id of new Set([ids[0], ids[ids.length - 1]])) {
        if (id === undefined) continue;
        await answered(page, organism, id);
        await page.waitForLoadState("networkidle");
        wrong.push(...(await walk(page, false)).map((fault) => `${id}: ${fault}`));
      }
    }
    expect(wrong).toEqual([]);
  });
});
