// What the end-to-end tests share: the graph's test data, screenshots of each flow, the accessibility check.
import { AxeBuilder } from "@axe-core/playwright";
import {
  expect,
  type APIRequestContext,
  type JSHandle,
  type Locator,
  type Page,
  type TestInfo,
  type APIResponse,
  type Route,
} from "@playwright/test";
import { mkdirSync, readFileSync } from "node:fs";
import { createServer, request as ask } from "node:http";
import type { AddressInfo } from "node:net";
import { join, resolve } from "node:path";
import type { GraphDescription } from "../src/api/types";
import { examplesOf, type Examples } from "../src/lib/examples";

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

/** What measures a text of a figure in the page: the box of its ink in the window's coordinates, the same in every
 *  engine. The box an engine gives a text of an SVG is its own matter (Firefox's is as high as the line and holds the
 *  outline in the paper's colour round the letters), so the ink is measured: across, from the text's own box without its
 *  outline; down, from the letters' height over and under their base line. A text along a curve has a box for each of its
 *  letters: one box around them all would hold the room that the curve goes round. */
export async function inkOf(page: Page): Promise<JSHandle<(text: SVGTextContentElement) => DOMRect[]>> {
  return page.evaluateHandle(() => {
    const pen = document.createElement("canvas").getContext("2d");
    return (text: SVGTextContentElement) => {
      const matrix = text.getScreenCTM();
      const letters = text.getNumberOfChars();
      if (!pen || !matrix || letters === 0) return [text.getBoundingClientRect()];
      const boxOf = (corners: [number, number][]) => {
        const at = corners.map(([x, y]) => new DOMPoint(x, y).matrixTransform(matrix));
        const [xs, ys] = [at.map((c) => c.x), at.map((c) => c.y)];
        const [left, top] = [Math.min(...xs), Math.min(...ys)];
        return new DOMRect(left, top, Math.max(...xs) - left, Math.max(...ys) - top);
      };
      const { fontStyle, fontWeight, fontSize, fontFamily } = getComputedStyle(text);
      pen.font = `${fontStyle} ${fontWeight} ${fontSize} ${fontFamily}`;
      if (text.querySelector("textPath"))
        return Array.from({ length: letters }, (_, i) => {
          const ink = pen.measureText(text.textContent.charAt(i));
          const from = text.getStartPositionOfChar(i);
          const turn = (text.getRotationOfChar(i) * Math.PI) / 180;
          const placed = (x: number, y: number): [number, number] => [
            from.x + x * Math.cos(turn) - y * Math.sin(turn),
            from.y + x * Math.sin(turn) + y * Math.cos(turn),
          ];
          const [left, right] = [-ink.actualBoundingBoxLeft, ink.actualBoundingBoxRight];
          const [top, bottom] = [-ink.actualBoundingBoxAscent, ink.actualBoundingBoxDescent];
          return boxOf([placed(left, top), placed(right, top), placed(left, bottom), placed(right, bottom)]);
        });
      const ink = pen.measureText(text.textContent);
      const lines = Array.from({ length: letters }, (_, i) => text.getStartPositionOfChar(i).y);
      const box = text.getBBox();
      const top = Math.min(...lines) - ink.actualBoundingBoxAscent;
      const bottom = Math.max(...lines) + ink.actualBoundingBoxDescent;
      return [
        boxOf([
          [box.x, top],
          [box.x + box.width, top],
          [box.x, bottom],
          [box.x + box.width, bottom],
        ]),
      ];
    };
  });
}

/** What the page shows is whole and typed: no value cut by its box, a table wider than its frame announces that it
 *  scrolls, the page itself never scrolls sideways, no figure's text runs out of its figure or overlaps another, and
 *  no value is written in a programming language's spelling (but as code in a text of the documentation; not checked
 *  with `typed` false: the api's reference names JSON's own values). */
export async function expectWholeAndTyped(page: Page, typed = true): Promise<void> {
  const measure = await inkOf(page);
  const problems = await page.evaluate(
    ({ typed, measure }) => {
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
        // A cell that has no box of its own, as on a phone, lends its words to its row.
        let holder = value.closest("td, th, .readout, .answer");
        while (holder && getComputedStyle(holder).display === "contents") holder = holder.parentElement;
        const cell = holder?.getBoundingClientRect();
        if (cell && box.width > 0 && (box.right > cell.right + 1 || box.left < cell.left - 1)) {
          found.push(`a value is wider than its cell: ${value.textContent}`);
        }
      }
      // Every figure's text stands inside its figure and touches no other text of it (the figure grammar's rule).
      for (const svg of document.querySelectorAll<SVGSVGElement>("svg")) {
        // The drawing of two lists on its key writes the earlier list's names beside its lines, in its own margin.
        const frame = (svg.closest(".way-drawing") ?? svg).getBoundingClientRect();
        if (frame.width < 40 || frame.height < 20) continue;
        const texts = [...svg.querySelectorAll<SVGTextElement>("text")].filter((t) => {
          const box = t.getBoundingClientRect();
          const style = getComputedStyle(t);
          // A mark lit is the mark itself drawn once more over the rest, which recedes: one text to the reader.
          // So is the outline of a word along a ring, which lies under the word.
          if (t.closest(".life__lit, .rings__outline")) return false;
          return (
            box.width > 0 && style.visibility !== "hidden" && style.display !== "none" && Number(style.opacity) > 0
          );
        });
        const drawn = texts.map((t) => ({ words: t.textContent, boxes: measure(t) }));
        const over = (a: DOMRect, b: DOMRect) =>
          Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 &&
          Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1;
        drawn.forEach(({ words, boxes }, i) => {
          if (boxes.some((box) => box.left < frame.left - 1 || box.right > frame.right + 1))
            found.push(`a figure's text runs out of its figure: ${words}`);
          for (const other of drawn.slice(i + 1))
            if (boxes.some((box) => other.boxes.some((b) => over(box, b))))
              found.push(`two texts of a figure overlap: ${words} / ${other.words}`);
        });
      }
      if (!typed) return found;
      const clone = document.body.cloneNode(true) as HTMLElement;
      clone.querySelectorAll("pre.raw, .docs-text code, script, style").forEach((e) => {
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
    },
    { typed, measure },
  );
  await measure.dispose();
  expect(problems, problems.join("\n")).toEqual([]);
}

/** The highest picture a browser engine makes (WebKit's bound), in pixels. */
const HIGHEST = 32_767;

/** A picture of the page from its top, as high as the page is, up to what every engine can make. */
export async function wholePicture(page: Page, path: string): Promise<void> {
  const size = await page.evaluate((highest) => {
    const { clientWidth: width, scrollHeight: height } = document.documentElement;
    return { width, height, most: Math.floor(highest / devicePixelRatio) };
  }, HIGHEST);
  // Chromium's window is 1 by 1 px for a moment of a picture of the whole page. No window of a visitor is, so the page is
  // not told: it would close an open menu, as at any turn from a wide window to a phone's.
  await page.evaluate(() => {
    const kept = window as unknown as { pictured?: true };
    if (kept.pictured) return;
    kept.pictured = true;
    const momentary = (event: Event) => {
      if (window.innerWidth <= 1) event.stopImmediatePropagation();
    };
    window.addEventListener("resize", momentary, { capture: true });
  });
  await page.screenshot({
    path,
    fullPage: true,
    ...(size.height > size.most ? { clip: { x: 0, y: 0, width: size.width, height: size.most } } : {}),
    animations: "disabled",
  });
}

/** What a test opens to see a page as the server sent it, before any script of it. No theme is kept there: it is a
 *  script that would write and read it. */
export const WITHOUT_SCRIPT = { javaScriptEnabled: false, storageState: { cookies: [], origins: [] } };

/** A full-page screenshot of the flow's state, named by flow and project (width and theme), after checking that what
 *  it shows is whole and typed (`typed`: expectWholeAndTyped). */
export async function shot(page: Page, info: TestInfo, name: string, typed = true): Promise<void> {
  await expectWholeAndTyped(page, typed);
  mkdirSync(folder, { recursive: true });
  await page.evaluate(async () => {
    await document.fonts.ready;
    window.scrollTo(0, 0);
  });
  await wholePicture(page, join(folder, `${name}--${info.project.name}.png`));
}

/** The rules of axe-core the site does not hold to, each with why (empty: every rule holds). A rule enters only with a
 *  reason a reviewer can check, never to make a run pass. */
const AXE_ACCEPTED: Readonly<Record<string, string>> = {};

/** axe-core over the page: the rules of WCAG 2.0, 2.1 and 2.2 at levels A and AA and axe's best practices, and no
 *  violation of any impact (minor and moderate too) but a rule of {@link AXE_ACCEPTED}. */
const AXE_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22a", "wcag22aa", "best-practice"];

/** Every animation that runs to an end has run, and two frames have been drawn. */
export const settled = (page: Page): Promise<void> =>
  page.evaluate(async () => {
    await document.fonts.ready;
    const frame = () => new Promise((r) => requestAnimationFrame(r));
    await frame();
    await frame();
    await Promise.all(
      document
        .getAnimations()
        .filter((a) => a.playState === "running" && a.effect?.getTiming().iterations !== Infinity)
        // In a closed fold, and far below the window in what is drawn only near it, time stands still: what runs there
        // never ends (Firefox, WebKit).
        .filter(
          ({ effect }) =>
            !(effect instanceof KeyframeEffect) ||
            effect.target?.checkVisibility({ contentVisibilityAuto: true }) !== false,
        )
        .map((a) => a.finished.catch(() => undefined)),
    );
    await frame();
  });

export async function expectAccessible(page: Page): Promise<void> {
  // At rest: what fades in is read by its colour at that moment.
  await settled(page);
  // Whole: a part far from the window that the browser has left out of the layout until it comes near is measured too.
  await page.evaluate(() => {
    const whole = new CSSStyleSheet();
    whole.replaceSync("* { content-visibility: visible !important; }");
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, whole];
  });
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

/** The page as the app draws it, not the frame the server sent before its script ran: the footer says the release the
 *  graphs reach once the app has read it. */
export async function appDrawn(page: Page): Promise<void> {
  await expect(page.locator("footer.foot")).toContainText("Ensembl");
}

/** The server's own answer to a request a test holds back, packed as the test can read it: Firefox also takes Zstandard,
 *  which the test's own client does not unpack. */
export const answerTo = (route: Route): Promise<APIResponse> =>
  route.fetch({ headers: { ...route.request().headers(), "accept-encoding": "gzip" } });

/** The life line drawn on the page, by what every one of them is called. */
export function lifeOf(page: Page): Locator {
  return page.getByRole("group", { name: /The arrow keys go along its marks/ });
}

/** The answer of one identifier, as the page draws it. */
export const answerOf = (page: Page): Locator => page.locator("[data-result]");

/** Wait until a conversion's answer is shown (or its state without a gene). */
export async function waitForResult(page: Page): Promise<void> {
  await expect(page.locator(".result-area")).toHaveAttribute("aria-busy", "false");
  await expect(answerOf(page)).toBeVisible();
}

/** A choice of a form by its label ("Written at", "Convert to", "What you get back", "Source database", "At"): a button
 *  whose name goes on with what is chosen. */
export const choiceOf = (scope: Page | Locator, label: string): Locator =>
  scope.getByRole("button", { name: new RegExp(`^${label}\\b`) });

/** Choose in it as a visitor does: open it, type, and take the first option left. */
export async function choose(page: Page, label: string, typed: string): Promise<void> {
  await choiceOf(page, label).click();
  const field = page.locator(".picker__field");
  await field.fill(typed);
  await expect(page.getByRole("option").first()).toBeVisible();
  await field.press("Enter");
  await expect(field).toBeHidden();
}

export async function releasesOfGraph(page: Page): Promise<number[]> {
  const graph = (await (await page.request.get(`/api/v1/organisms/${data.organism}`)).json()) as { releases: number[] };
  return graph.releases;
}

/** The form's folded part: the source database and the inferred links. */
export async function openMoreSettings(page: Page): Promise<void> {
  await page.getByRole("button", { name: /^More settings/ }).click();
}

/** What the clipboard holds, pasted into a page of its own as a visitor pastes it: a page may read the clipboard only
 *  where its browser has a permission to give for it (Chromium's alone here). */
export async function clipboardText(page: Page): Promise<string> {
  const other = await page.context().newPage();
  await other.setContent("<textarea autofocus></textarea>");
  await other.locator("textarea").focus();
  await other.keyboard.press("ControlOrMeta+V");
  const text = await other.locator("textarea").inputValue();
  await other.close();
  await page.bringToFront();
  return text;
}

/** Put a text on the clipboard as a visitor does: selected in another page and copied. */
export async function putOnClipboard(page: Page, text: string): Promise<void> {
  const other = await page.context().newPage();
  await other.setContent("<textarea></textarea>");
  await other.locator("textarea").fill(text);
  await other.locator("textarea").selectText();
  await other.keyboard.press("ControlOrMeta+C");
  await other.close();
  await page.bringToFront();
}

/** The one main action of a form that converts ("Convert", "Convert 8"), beside the choice "Convert to" and the
 *  masthead's word. */
export const convertButton = (page: Page): Locator =>
  page.locator("main").getByRole("button", { name: /^Convert(?: [\d\s]+)?$/ });

/** The field of the page of a list. */
export const listField = (page: Page): Locator => page.getByLabel("Paste your list", { exact: true });

/** Open another way of the section in view, by its key at the head of the page. */
export const openWay = (page: Page, name: string): Promise<void> =>
  page.locator(".ways-head").getByRole("link", { name, exact: true }).click();

/** Open the keys of a section, Convert or Explore, by its word in the masthead; on a narrow window all six are in the
 *  sheet of the menu. */
export async function openKeys(page: Page, section: string): Promise<Locator> {
  const word = page.locator(".mast__nav").getByRole("button", { name: section, exact: true });
  await ((await word.isVisible()) ? word : page.getByRole("button", { name: "Menu", exact: true })).click();
  return page.locator(".ways-panel").getByRole("group", { name: section });
}

/** Go to any way of working from any page: its section's keys, then its own. */
export const goTo = async (page: Page, section: string, name: string): Promise<void> =>
  (await openKeys(page, section)).getByRole("link", { name }).click();

export const isPhone = (info: TestInfo) => info.project.name.startsWith("phone");

/** Unfold the form an answer was asked with, in the place of the line that says how it was asked. */
export async function pressEdit(page: Page): Promise<void> {
  await page.getByRole("button", { name: "Edit the conversion" }).click();
}

/** The site at another address, behind which every request that reaches it is counted (its path and query, in order). */
export async function countedServer(
  site: string,
): Promise<{ address: string; arrived: string[]; close: () => Promise<void> }> {
  const { hostname, port } = new URL(site);
  const arrived: string[] = [];
  const server = createServer((request, response) => {
    const { url: path = "/", method, headers } = request;
    arrived.push(path);
    const passed = ask({ hostname, port, path, method, headers }, (answer) => {
      response.writeHead(answer.statusCode ?? 502, answer.rawHeaders);
      answer.pipe(response);
    });
    passed.on("error", () => response.destroy());
    request.pipe(passed);
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  return {
    address: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
    arrived,
    close: () =>
      new Promise((resolve) => {
        server.close(() => resolve());
        server.closeAllConnections();
      }),
  };
}

/** Serve the page without the answers the server writes into it (`#idtrack-preload`), as a server or proxy that
 *  sends the built page as it is would: so that a test can see how the page asks those answers, and states their
 *  failures. */
export async function withoutPreload(page: Page): Promise<void> {
  await page.route("**/*", async (route) => {
    if (route.request().resourceType() !== "document") return route.continue();
    const response = await answerTo(route);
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

/** A press as Safari on a Mac makes it (an init script), which no other engine or system does: a button and a link
 *  take no focus from it, which goes to the nearest thing round them that takes one. */
export async function withoutFocusOnPress(page: Page): Promise<void> {
  await page.addInitScript(() => {
    window.addEventListener(
      "mousedown",
      (event) => {
        const pressed = event.target instanceof Element ? event.target.closest("a[href], button") : null;
        if (!pressed || pressed.hasAttribute("tabindex")) return;
        event.preventDefault();
        const round = pressed.parentElement?.closest<HTMLElement>("[tabindex]");
        if (round) round.focus({ preventScroll: true });
        else if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
      },
      true,
    );
  });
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

/** The organisms the server holds, in its order. */
export async function organismsOf(request: APIRequestContext): Promise<string[]> {
  const answer = (await (await request.get("/api/v1/organisms")).json()) as { organisms: { organism: string }[] };
  return answer.organisms.map((o) => o.organism);
}

/** The conversions chosen of an organism for what happens to its IDs in Ensembl's history, by its name (a split, a
 *  merge, a tie, a link through a shared identifier…): the `convert_case_*` of the recorded answers. */
export function chosenCases(organism: string): { kind: string; query: Record<string, string | number> }[] {
  const index = JSON.parse(
    readFileSync(join(import.meta.dirname, "..", "tests", "fixtures", organism, "index.json"), "utf8"),
  ) as { name: string; query: Record<string, string | number> }[];
  return index.flatMap(({ name, query }) =>
    name.startsWith("convert_case_") ? [{ kind: name.replace("convert_case_", ""), query }] : [],
  );
}

/** An organism's binomial as the page writes it (`mus_musculus`: `Mus musculus`). */
export const organismTitle = (organism: string) => {
  const name = organism.replace(/_/g, " ");
  return name.charAt(0).toUpperCase() + name.slice(1);
};

/** Choose an organism in the masthead's menu. */
export async function chooseOrganism(page: Page, organism: string): Promise<void> {
  await page.getByRole("button", { name: /the organism in view/ }).click();
  await page.locator(".organisms__option", { hasText: organismTitle(organism) }).click();
  await expect(page.getByRole("button", { name: /the organism in view/ })).toHaveAccessibleName(
    new RegExp(organismTitle(organism)),
  );
}

/** Open the card of the server's load, from the foot of the page, once what stands over the foot has come: it goes down
 *  as the page fills, and a press sent on its way lands beside it. */
export async function openServerLoad(page: Page): Promise<Locator> {
  await page.waitForLoadState("networkidle");
  await (await standing(page.locator("footer.foot").getByRole("button", { name: "Server load" }))).click();
  const card = page.getByRole("dialog", { name: "Server load" });
  await expect(card).toBeVisible();
  return card;
}

/** What of an answer of `/status` the tests set. */
export interface LoadStatus {
  workers_alive: number;
  cpu: { cores_used: number | null };
  requests: {
    searches_running: number;
    search_threads: number;
    searches_waiting: number;
    searches_queued?: number | null;
    connections_waiting?: number | null;
  };
}

/** Answer every `/status` with the server's own reading, no work waiting and `change` made to it. */
export async function withLoad(page: Page, change: (status: LoadStatus) => void): Promise<void> {
  const answer = await page.request.get("/api/v1/status");
  const headers = { "content-type": "application/json", "x-request-id": answer.headers()["x-request-id"] ?? "status" };
  const read = await answer.text();
  await page.route("**/api/v1/status", async (route) => {
    const status = JSON.parse(read) as LoadStatus;
    status.requests.searches_waiting = 0;
    if (typeof status.requests.searches_queued === "number") status.requests.searches_queued = 0;
    if (typeof status.requests.connections_waiting === "number") status.requests.connections_waiting = 0;
    change(status);
    await route.fulfill({ status: 200, headers, body: JSON.stringify(status) });
  });
}

/** The graph the tests run on, as the server describes it. */
export const graphOf = async (page: Page): Promise<GraphDescription> =>
  (await (await page.request.get(`/api/v1/organisms/${data.organism}`)).json()) as GraphDescription;

/** The site's examples of the graph the tests run on (lib/examples.ts; none where the server's graph is not the one
 *  they were checked on: the cut graph's). */
export const examplesHere = async (page: Page): Promise<Examples> => examplesOf(await graphOf(page));

/** What the examples of lists claim, in numbers (their `answer` in the api's own file). */
interface ExampleClaims {
  lists: Record<string, { answer: { dated: [number, number] | null; statuses: Record<string, number> } }>;
  pair: { answer: Record<"by_name" | "by_history", Record<"kept" | "another_gene" | "lost", number>> };
}
export const exampleClaims = (): ExampleClaims =>
  JSON.parse(
    readFileSync(join(import.meta.dirname, "../../api/idtrack_web_api/example_data", `${data.organism}.json`), "utf8"),
  ) as ExampleClaims;

/** Bring a control under an answer's record into view and wait until it stands still: the record is checked again when
 *  it comes near the window, and what stands under it moves once by the line that says so. */
export async function standing(control: Locator): Promise<Locator> {
  await control.scrollIntoViewIfNeeded();
  await expect(control.page().getByText("Checking the evidence again…")).toHaveCount(0);
  return control;
}
