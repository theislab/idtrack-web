// What the end-to-end tests share: the graph's test data, screenshots of each flow, the accessibility check.
import { AxeBuilder } from "@axe-core/playwright";
import { expect, type APIRequestContext, type Locator, type Page, type TestInfo } from "@playwright/test";
import { mkdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";

interface Query {
  identifier: string;
  from?: number;
  to?: number;
  db?: string;
}

/** A real path of a kind of step or check (cases.spec.ts), with the status the graph gives it. */
interface Case {
  name: string;
  query: Query;
  status?: string;
}

export interface Data {
  organism: string;
  symbol: Query;
  long: Query;
  backward: Query;
  notFound: Query;
  unknownVersion: Query;
  noTarget: Query;
  /** An identifier IDTrack reads but takes to no gene at the target (status unresolved). */
  unresolved: Query;
  batch: string[];
  /** A list that IDTrack's dating dates: a range of releases to read it at. */
  dated?: string[];
  name: string;
  /** An identifier whose answer names genes on alternative loci (a graph with such genes only). */
  alternativeLoci?: Query;
  /** A very large answer (hundreds of candidates and steps). */
  large?: Query;
  /** Real paths of every kind of step and check (cases.spec.ts). */
  cases?: Case[];
  /** A gene id for its page (gene.spec.ts), found by one search of the graph: of every Ensembl gene id whose page has
   *  two versions or more, Ensembl's events with other ids before and after it, and names, the one with the fewest
   *  events with other ids, then the most versions, then the first id. */
  gene?: Query;
}

export const data = JSON.parse(
  readFileSync(join(import.meta.dirname, "data", `${process.env["E2E_DATA"] ?? "pig"}.json`), "utf8"),
) as Data;

/** IDTrack's titles of the codes of one table of the api's vocabulary (`/api/v1/vocabulary`, e.g. `notes`,
 *  `step_reasons`, `statuses`): the words the page shows for a code (its code spaced where the table lacks it). */
export async function titlesOf(request: APIRequestContext, table: string): Promise<(code: string) => string> {
  const vocabulary = (await (await request.get("/api/v1/vocabulary")).json()) as Record<
    string,
    { code: string; title: string }[]
  >;
  const titles = new Map((vocabulary[table] ?? []).map((e) => [e.code, e.title]));
  return (code: string) => titles.get(code) ?? code.replace(/_/g, " ");
}

/** The address of a conversion. */
export function convertUrl(query: Query): string {
  const parameters = new URLSearchParams({ organism: data.organism, id: query.identifier });
  if (query.from !== undefined) parameters.set("from", String(query.from));
  if (query.to !== undefined) parameters.set("to", String(query.to));
  if (query.db !== undefined) parameters.set("db", query.db);
  return `/convert?${parameters.toString()}`;
}

/** The api's query of the same conversion (explain on, as the page asks). */
export function apiConvertUrl(query: Query): string {
  const parameters = new URLSearchParams({ identifier: query.identifier, explain: "true" });
  if (query.from !== undefined) parameters.set("from_release", String(query.from));
  if (query.to !== undefined) parameters.set("to_release", String(query.to));
  if (query.db !== undefined) parameters.set("to_database", query.db);
  return `/api/v1/organisms/${data.organism}/convert?${parameters.toString()}`;
}

const folder = resolve(
  process.env["E2E_SCREENSHOTS"] ?? join(import.meta.dirname, "..", "test-results", "screenshots"),
);

/** What the page shows is whole and typed: no value cut by its box, a table wider than its frame announces that it
 *  scrolls, the page itself never scrolls sideways, no figure's text runs out of its figure or overlaps another, and
 *  no value is written in a programming language's spelling (not checked with `typed` false: the api's reference
 *  names JSON's own values). */
export async function expectWholeAndTyped(page: Page, typed = true): Promise<void> {
  const problems = await page.evaluate((typed) => {
    const found: string[] = [];
    const width = document.documentElement.clientWidth;
    if (document.documentElement.scrollWidth > width + 1) {
      found.push(`the page is ${document.documentElement.scrollWidth} px wide in a ${width} px window`);
    }
    for (const wrap of document.querySelectorAll<HTMLElement>(".table-wrap")) {
      // A table not shown (inside a closed disclosure) is laid out by no one: nothing of it can be cut.
      if (!wrap.checkVisibility({ contentVisibilityAuto: true })) continue;
      const outer = wrap.closest(".table-frame-outer");
      if (wrap.scrollWidth > wrap.clientWidth + 1 && !outer?.querySelector(".table-frame__cue")) {
        found.push(`table ${wrap.getAttribute("aria-label") ?? ""} is wider than its frame without the cue`);
      }
    }
    for (const value of document.querySelectorAll<HTMLElement>("td .mono, .answer .mono, .readout__value .mono")) {
      if (value.scrollWidth > value.clientWidth + 1 && getComputedStyle(value).overflow !== "visible") {
        found.push(`a value is cut: ${value.textContent}`);
      }
      const box = value.getBoundingClientRect();
      const cell = value.closest("td, .readout, .answer")?.getBoundingClientRect();
      if (cell && box.width > 0 && (box.right > cell.right + 1 || box.left < cell.left - 1)) {
        found.push(`a value is wider than its cell: ${value.textContent}`);
      }
    }
    // Every figure's text stands inside its figure and touches no other text of it (the figure grammar's rule).
    for (const svg of document.querySelectorAll<SVGSVGElement>("svg")) {
      const frame = svg.getBoundingClientRect();
      if (frame.width < 40 || frame.height < 20) continue;
      const texts = [...svg.querySelectorAll<SVGTextElement>("text")].filter((t) => {
        const box = t.getBoundingClientRect();
        const style = getComputedStyle(t);
        return box.width > 0 && style.visibility !== "hidden" && style.display !== "none" && Number(style.opacity) > 0;
      });
      const boxes = texts.map((t) => t.getBoundingClientRect());
      boxes.forEach((box, i) => {
        if (box.left < frame.left - 1 || box.right > frame.right + 1) {
          found.push(`a figure's text runs out of its figure: ${texts[i]?.textContent ?? ""}`);
        }
        for (let j = i + 1; j < boxes.length; j++) {
          const other = boxes[j];
          if (!other) continue;
          const x = Math.min(box.right, other.right) - Math.max(box.left, other.left);
          const y = Math.min(box.bottom, other.bottom) - Math.max(box.top, other.top);
          if (x > 1 && y > 3) {
            found.push(
              `two texts of a figure overlap: ${texts[i]?.textContent ?? ""} / ${texts[j]?.textContent ?? ""}`,
            );
          }
        }
      });
    }
    if (!typed) return found;
    const clone = document.body.cloneNode(true) as HTMLElement;
    clone.querySelectorAll("pre.raw, script, style").forEach((e) => {
      e.remove();
    });
    const text = [
      clone.innerText || clone.textContent || "",
      ...[...clone.querySelectorAll("[title]")].map((e) => e.getAttribute("title") ?? ""),
      ...[...clone.querySelectorAll("[aria-label]")].map((e) => e.getAttribute("aria-label") ?? ""),
    ].join(" ");
    const spelling = /\b(None|True|False|null|undefined|NaN)\b/.exec(text);
    if (spelling) found.push(`a value is spelt "${spelling[0]}"`);
    return found;
  }, typed);
  expect(problems, problems.join("\n")).toEqual([]);
}

/** A full-page screenshot of the flow's state, named by flow and project (width and theme), after checking that what
 *  it shows is whole and typed. */
export async function shot(page: Page, info: TestInfo, name: string): Promise<void> {
  await expectWholeAndTyped(page);
  mkdirSync(folder, { recursive: true });
  await page.evaluate(async () => {
    await document.fonts.ready;
    window.scrollTo(0, 0);
  });
  await page.screenshot({
    path: join(folder, `${name}--${info.project.name}.png`),
    fullPage: true,
    animations: "disabled",
  });
}

/** The rules of axe-core the site does not hold to, each with why (empty: every rule holds). A rule enters only with a
 *  reason a reviewer can check, never to make a run pass. */
const AXE_ACCEPTED: Readonly<Record<string, string>> = {};

/** axe-core over the page: the rules of WCAG 2.0, 2.1 and 2.2 at levels A and AA and axe's best practices, and no
 *  violation of any impact (minor and moderate too) but a rule of {@link AXE_ACCEPTED}. */
const AXE_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22a", "wcag22aa", "best-practice"];

export async function expectAccessible(page: Page): Promise<void> {
  // Every rule but the targets' size is checked on the page as it stands. The targets' size (WCAG 2.2, 2.5.8) is a
  // property of each target, not of a scroll position: a target that a scroll has moved partly under the sticky
  // masthead is measured by axe as its uncovered part. So it is checked with the page at its top, where nothing lies
  // under the masthead, and the scroll is put back.
  const results = await new AxeBuilder({ page }).withTags(AXE_TAGS).disableRules(["target-size"]).analyze();
  const scrolled = await page.evaluate(() => {
    const at = { x: window.scrollX, y: window.scrollY };
    window.scrollTo({ left: 0, top: 0, behavior: "instant" });
    return at;
  });
  const sizes = await new AxeBuilder({ page }).withTags(AXE_TAGS).withRules(["target-size"]).analyze();
  await page.evaluate((at) => {
    window.scrollTo({ left: at.x, top: at.y, behavior: "instant" });
  }, scrolled);
  const found = [...results.violations, ...sizes.violations]
    .filter((v) => !(v.id in AXE_ACCEPTED))
    .map(
      (v) =>
        `${v.id} (${v.impact ?? ""}): ${v.help} — ${v.nodes
          .map((n) => n.target.join(" "))
          .slice(0, 5)
          .join(" | ")}`,
    );
  expect(found, found.join("\n")).toEqual([]);
}

/** Wait until the page's own code has drawn it: the frame the server wrote (the masthead and the page's head) is
 *  replaced by the app's first render, which draws the footer, and the page's code, loaded lazily, replaces its loading
 *  frame. A page measured before then is measured between two drawings. */
export async function pageDrawn(page: Page): Promise<void> {
  await expect(page.locator("footer.foot")).toBeVisible();
  await expect(page.locator(".page--loading")).toHaveCount(0);
}

/** Wait until a conversion's answer is shown (or its state without answer). */
export async function waitForResult(page: Page): Promise<void> {
  await expect(page.locator(".result-area")).toHaveAttribute("aria-busy", "false");
  await expect(page.locator("article.result")).toBeVisible();
}

export const isPhone = (info: TestInfo) => info.project.name.startsWith("phone");

/** Press the verdict's Edit: on a wide screen it stands among the verdict's actions (also while the answer is on its
 *  way); on a phone an answer's Edit is the first item of its one menu, "⋯". */
export async function pressEdit(page: Page, word: "Edit" | "Close" = "Edit"): Promise<void> {
  const edit = page.getByRole("button", { name: `${word} the conversion` });
  if (!(await edit.isVisible())) await page.getByRole("button", { name: /^This answer: edit/ }).click();
  await edit.click();
}

/** Serve the page without the answers the server writes into it (`#idtrack-preload`), as a server or proxy that
 *  sends the built page as it is would: so that a test can see how the page asks those answers, and states their
 *  failures. */
export async function withoutPreload(page: Page): Promise<void> {
  await page.route("**/*", async (route) => {
    if (route.request().resourceType() !== "document") return route.continue();
    const response = await route.fetch();
    const body = (await response.text()).replace(
      /<script type="application\/json" id="idtrack-preload">[\s\S]*?<\/script>/,
      "",
    );
    return route.fulfill({ response, body });
  });
}

/** A box of the page (DESIGN.md, "Tidiness"): a visible container of 1,500 px² or more with a border on three sides,
 *  a background of its own or a shadow. */
interface Box {
  /** The element, as its tag and first two classes. */
  name: string;
  /** What makes it a box. */
  why: "border" | "background" | "shadow";
  area: number;
}

/** Every box in the first viewport (or within `scope`, a selector), as a first screen's boxes are counted: a
 *  field, a floating surface and a table are the three kinds the site allows; a figure's marks are not boxes. */
export async function boxesOf(page: Page, scope = "body"): Promise<Box[]> {
  return page.evaluate((selector) => {
    const root = document.querySelector(selector);
    if (!root) return [];
    const out: { name: string; why: "border" | "background" | "shadow"; area: number }[] = [];
    const transparent = (c: string) => c === "transparent" || /rgba\(.*,\s*0\)$/.test(c);
    for (const element of root.querySelectorAll<HTMLElement>("*")) {
      if (element.closest("svg, canvas")) continue;
      const r = element.getBoundingClientRect();
      const area = r.width * r.height;
      if (area < 1500 || r.bottom <= 0 || r.top >= window.innerHeight || r.right <= 0 || r.left >= window.innerWidth)
        continue;
      const s = getComputedStyle(element);
      if (s.visibility === "hidden" || s.display === "none" || Number(s.opacity) === 0) continue;
      const sides = (["Top", "Right", "Bottom", "Left"] as const).filter(
        (side) =>
          parseFloat(s.getPropertyValue(`border-${side.toLowerCase()}-width`)) > 0 &&
          s.getPropertyValue(`border-${side.toLowerCase()}-style`) !== "none",
      ).length;
      const why =
        sides >= 3
          ? "border"
          : !transparent(s.backgroundColor) &&
              s.backgroundColor !== getComputedStyle(element.parentElement ?? element).backgroundColor
            ? "background"
            : s.boxShadow !== "none"
              ? "shadow"
              : null;
      if (!why) continue;
      const classes = [...element.classList].slice(0, 2).join(".");
      out.push({
        name: `${element.tagName.toLowerCase()}${classes ? `.${classes}` : ""}`,
        why,
        area: Math.round(area),
      });
    }
    return out;
  }, scope);
}

/** The underline of each link and term within `scope` (DESIGN.md, "Tidiness": a link solid, a term dotted), for a
 *  test that each kind keeps its one style. */
export async function underlinesOf(
  page: Page,
  scope = "#main",
): Promise<{ kind: "link" | "term"; text: string; style: string; color: string }[]> {
  return page.evaluate((selector) => {
    const root = document.querySelector(selector);
    if (!root) return [];
    const kindOf = (e: Element): "link" | "term" | null =>
      e.matches(".term") ? "term" : e.matches("a[href]") ? "link" : null;
    return [...root.querySelectorAll(".term, a[href]")].flatMap((e) => {
      const kind = kindOf(e);
      if (!kind) return [];
      const s = getComputedStyle(e);
      return [
        {
          kind,
          text: e.textContent.trim().slice(0, 40),
          style: s.textDecorationStyle,
          color: s.textDecorationColor,
        },
      ];
    });
  }, scope);
}

/** Take the View Transitions API away from the page (an init script), as a browser without it is: every flow must
 *  pass, the page changing at once. */
export async function withoutViewTransitions(page: Page): Promise<void> {
  await page.addInitScript(() => {
    delete (Document.prototype as { startViewTransition?: unknown }).startViewTransition;
  });
}

/** The inked pixels of a 2D canvas under forced colours, sorted by colour: how many are inked, how many are of a colour
 *  that is no mix of the system's text, ground and grey text (a colour of the site's own, which forced colours
 *  replace), and how many are the grey text. */
export async function systemColoursOf(canvas: Locator): Promise<{ inked: number; coloured: number; greyText: number }> {
  return canvas.evaluate((element: HTMLCanvasElement) => {
    const system = (name: string) => {
      const probe = document.body.appendChild(document.createElement("span"));
      probe.style.color = name;
      const rgb = (getComputedStyle(probe).color.match(/\d+/g) ?? []).slice(0, 3).map(Number);
      probe.remove();
      return rgb;
    };
    const [text, ground, grey] = ["CanvasText", "Canvas", "GrayText"].map(system);
    // The distance of a colour from the mixes of two colours (the segment between them).
    const off = (p: number[], a: number[], b: number[]) => {
      const d = a.map((v, k) => (b[k] ?? 0) - v);
      const t = Math.max(
        0,
        Math.min(
          1,
          d.reduce((s, v, k) => s + v * ((p[k] ?? 0) - (a[k] ?? 0)), 0) / (d.reduce((s, v) => s + v * v, 0) || 1),
        ),
      );
      return Math.hypot(...p.map((v, k) => v - ((a[k] ?? 0) + t * (d[k] ?? 0))));
    };
    const data = element.getContext("2d")?.getImageData(0, 0, element.width, element.height).data ?? [];
    let inked = 0;
    let coloured = 0;
    let greyText = 0;
    for (let i = 0; i < data.length; i += 16) {
      if ((data[i + 3] ?? 0) < 30) continue;
      inked++;
      const p = [data[i] ?? 0, data[i + 1] ?? 0, data[i + 2] ?? 0];
      if (text && ground && grey) {
        if (Math.hypot(...p.map((v, k) => v - (grey[k] ?? 0))) < 24) greyText++;
        if (Math.min(off(p, ground, text), off(p, ground, grey), off(p, text, grey)) > 24) coloured++;
      }
    }
    return { inked, coloured, greyText };
  });
}

/** The data condition of a graph whose showcase answers none of its journeys (the cut test graph: its showcase is the
 *  whole pig graph's, whose journeys the cut does not hold), said where a spec of the drawn journeys skips. */
export const NO_JOURNEY_ANSWERED = "this graph's showcase answers none of its journeys: there is no journey to draw";

/** Whether some journey of the graph's showcase has a best answer to draw. */
export async function journeysAnswered(request: APIRequestContext, organism: string): Promise<boolean> {
  const showcase = (await (await request.get(`/api/v1/organisms/${organism}/showcase`)).json()) as {
    journeys: { result: { candidates: { best: boolean }[] } | null }[];
  };
  return showcase.journeys.some((j) => j.result?.candidates.some((c) => c.best) ?? false);
}
