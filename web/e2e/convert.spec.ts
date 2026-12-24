// Converting one identifier with real data: what is read is what the api returned (the drawing: life.spec.ts).
import { expect, test } from "@playwright/test";
import type { GraphDescription } from "../src/api/types";
import {
  apiConvertUrl,
  appDrawn,
  choiceOf,
  choose,
  convertButton,
  convertUrl,
  data,
  examplesHere,
  expectAccessible,
  lifeOf,
  openMoreSettings,
  releasesOfGraph,
  shot,
  waitForResult,
} from "./helpers";

interface Result {
  candidates: { best: boolean; target: string }[];
  evidence: unknown[];
  notes: { code: string }[];
  known_versions: string[];
}

test("convert a symbol from the form", async ({ page }, info) => {
  await page.goto(`/convert?organism=${data.organism}`);
  await appDrawn(page);
  await page.getByLabel("Identifier", { exact: true }).fill(data.symbol.identifier);
  await convertButton(page).click();
  await waitForResult(page);
  await expect(page).toHaveURL(new RegExp(`id=${data.symbol.identifier}`));
  const answer = (await (await page.request.get(apiConvertUrl(data.symbol))).json()) as Result;
  // The first targets of each gene of the answer stand in it (the rest on request).
  for (const best of answer.candidates.filter((c) => c.best).slice(0, 3))
    await expect(page.locator(".answer-end")).toContainText(best.target);
  await expectAccessible(page);
  await shot(page, info, "02-convert-symbol");
});

test("the answer's path is drawn, and described in words", async ({ page }) => {
  await page.goto(convertUrl(data.long));
  await waitForResult(page);
  await expect(lifeOf(page)).toBeVisible();
  await expect(lifeOf(page)).toHaveAccessibleDescription(/(^|\. )\S+ is read at release \d+/);
  await expectAccessible(page);
});

test("in forced colours, every text of the answer's figures is the system's text colour", async ({ browser }) => {
  const context = await browser.newContext({ forcedColors: "active", colorScheme: "dark" });
  const page = await context.newPage();
  await page.goto(convertUrl(data.long));
  await waitForResult(page);
  // The system's own colour, asked of the browser: each engine stands for another system.
  const others = await page.evaluate(() => {
    const probe = document.body.appendChild(document.createElement("span"));
    probe.style.color = "CanvasText";
    const system = getComputedStyle(probe).color;
    probe.remove();
    return [...document.querySelectorAll("[data-result] svg text")]
      .map((t) => ({ name: t.getAttribute("class") ?? "", fill: getComputedStyle(t).fill }))
      .filter(({ fill }) => fill !== system);
  });
  expect(others).toEqual([]);
  // A text drawn with a stroke (a halo of the canvas) draws it behind its glyphs, never over them.
  const eroded = await page.evaluate(() =>
    [...document.querySelectorAll("[data-result] svg text")]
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
  await expect(page.getByRole("heading", { level: 1 })).toContainText(data.backward.identifier.replace(/\.\d+$/, ""));
  await expect(page.locator(".asked")).toContainText(`release ${String(data.backward.to)}`);
  await expectAccessible(page);
  await shot(page, info, "06-path-backward");
});

test("the record checks the answer's evidence again once it is read, and says what it found", async ({
  page,
}, info) => {
  const asked: string[] = [];
  page.on("request", (request) => {
    if (request.url().includes("/convert/evidence-check")) asked.push(request.url());
  });
  await page.goto(convertUrl(data.long));
  await waitForResult(page);
  const answer = (await (await page.request.get(apiConvertUrl(data.long))).json()) as Result;
  test.skip(answer.evidence.length === 0, "this answer rests on no row of evidence");
  // The page can draw the record anew while it is scrolled to.
  await expect(async () => {
    await page.locator(".evidence-check").scrollIntoViewIfNeeded({ timeout: 2_000 });
  }).toPass();
  const line = page.locator(".evidence-check");
  await expect(line).toBeVisible();
  await expect(line).not.toContainText("Checking");
  expect(asked).toHaveLength(1);
  // The rows and IDTrack's sentences as the api gives them for the same arguments.
  const check = (await (await page.request.get(asked[0] ?? "")).json()) as { rows: number; problems: string[] };
  expect(check.rows).toBe(answer.evidence.length);
  if (check.problems.length) for (const problem of check.problems) await expect(line).toContainText(problem);
  else await expect(line).toContainText("found again");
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
    await expectAccessible(page);
    await shot(page, info, name);
  }
});

test("a link made on another graph says so over its answer; the server's own graph says nothing", async ({ page }) => {
  const notice = page.getByRole("heading", { name: "This link was made on other data" });
  await page.goto(`${convertUrl(data.long)}&graph=000000000000`);
  await waitForResult(page);
  await expect(notice).toBeVisible();
  await expectAccessible(page);
  const description = (await (await page.request.get(`/api/v1/organisms/${data.organism}`)).json()) as {
    content_digest: string | null;
  };
  test.skip(!description.content_digest, "a graph without a digest");
  await page.goto(`${convertUrl(data.long)}&graph=${description.content_digest?.slice(0, 12) ?? ""}`);
  await waitForResult(page);
  await expect(notice).toHaveCount(0);
});

test("the Convert page's head is laid out in its frame as the page lays it out: nothing moves when the code comes", async ({
  page,
}) => {
  await page.addInitScript(() => {
    const shifts: string[] = [];
    (window as unknown as { shifts: string[] }).shifts = shifts;
    new PerformanceObserver((list) => {
      for (const e of list.getEntries() as (PerformanceEntry & { sources: { node: Node | null }[] })[])
        for (const s of e.sources) if (s.node instanceof Element) shifts.push(s.node.getAttribute("class") ?? "");
    }).observe({ type: "layout-shift", buffered: true });
  });
  await page.goto(`/convert?organism=${data.organism}`);
  await expect(page.locator(".convert-form")).toBeVisible();
  await page.waitForTimeout(1500);
  // The head stands where the frame drew it.
  const shifted = await page.evaluate(() => (window as unknown as { shifts: string[] }).shifts);
  expect(shifted.filter((c) => c.includes("way-"))).toEqual([]);
});

test("a link that names a target keeps it, and the page starts at its top", async ({ page }) => {
  // A database's row of an organism's page leads to Convert with the database and a release it is held at.
  await page.goto(`/organisms/${data.organism}`);
  const link = page.locator('#databases a[href*="/convert"][href*="db="]').filter({ visible: true }).first();
  await expect(link).toBeAttached();
  const target = new URL((await link.getAttribute("href")) ?? "", page.url()).searchParams;
  await link.scrollIntoViewIfNeeded();
  expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
  // Pressed from the keyboard (the row's link is its one control).
  await link.focus();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/convert\?/);
  await expect(page.getByRole("heading", { level: 1, name: "One identifier" })).toBeVisible();
  // Another page starts at its top: the title is not under the masthead.
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
  for (const name of ["db", "to"]) expect(new URL(page.url()).searchParams.get(name), name).toBe(target.get(name));
});

test("under the form a dial says when it was written, and an example's way turns with it", async ({ page }, info) => {
  const { convert, placeholders } = await examplesHere(page);
  await page.goto(`/convert?organism=${data.organism}`);
  // The empty field shows an identifier in every graph: the example's, or the organism's plain name.
  await expect(page.getByLabel("Identifier", { exact: true })).toHaveAttribute("placeholder", placeholders.identifier);
  const plate = page.getByRole("region", { name: "An example" });
  if (!convert) {
    await expect(plate).toHaveCount(0);
    return;
  }
  const { example, beside, toTry } = convert;
  const releases = await releasesOfGraph(page);
  const [first = 0, last = 0] = [releases[0], releases.at(-1)];
  const dial = plate.getByRole("slider", { name: "Written at" });
  const written = choiceOf(page, "Written at");
  const link = plate.getByRole("link", { name: example.identifier });
  const target = plate.locator(".wd-id--now");
  // Nothing is chosen by being shown: the sentence and the dial say so with the same words, both dashed, and the example
  // stands at its own release.
  await expect(dial).toHaveAttribute("aria-valuetext", "not chosen");
  await expect(written).toContainText("not known");
  await expect(plate.locator(".dial__idle")).toContainText("not known");
  await expect(written).toHaveCSS("border-top-style", "dashed");
  await expect(plate).toContainText(`written at ${String(example.from_release)}`);
  await expect(target).toHaveText(example.targets[0] ?? "");
  await expect(plate.locator("dt")).toHaveText(beside.map(({ label }) => label));
  await expect(plate.locator("li a")).toHaveText(toTry.map(({ identifier }) => identifier));
  await expectAccessible(page);
  await shot(page, info, "02b-convert-example");
  // Turned by the keyboard: the sentence says the release, the way starts there, and nothing around it moves.
  const places = () =>
    page.evaluate(() =>
      [".dial", ".convert-example__way", ".convert-example__columns"].map((one) => {
        const { top, height } = document.querySelector(one)?.getBoundingClientRect() ?? { top: 0, height: 0 };
        return [Math.round(top + window.scrollY), Math.round(height)];
      }),
    );
  const before = await places();
  await dial.focus();
  await page.keyboard.press("End");
  await expect(written).toContainText(`release ${String(last)}`);
  await expect(written).toHaveCSS("border-top-style", "solid");
  await expect(plate).toContainText(`written at ${String(last)}, read at `);
  expect(await places()).toEqual(before);
  await page.keyboard.press("Home");
  await expect(written).toContainText(`release ${String(first)}`);
  await expect(plate).toContainText(`written at ${String(first)}`);
  expect(await places()).toEqual(before);
  // The answer is the same from every release; the link asks it as the drawing says it.
  await expect(target).toHaveText(example.targets[0] ?? "");
  await expectAccessible(page);
  await link.click();
  await waitForResult(page);
  const asked = new URL(page.url()).searchParams;
  expect(asked.get("id")).toBe(example.identifier);
  expect(asked.get("from")).toBe(String(first));
  for (const one of example.targets) await expect(page.locator("main")).toContainText(one);
});

test("a release chosen in the sentence turns the dial and the example under it", async ({ page }) => {
  const { convert } = await examplesHere(page);
  test.skip(!convert, "a graph without examples has no dial");
  await page.goto(`/convert?organism=${data.organism}`);
  const releases = await releasesOfGraph(page);
  const release = releases[Math.floor(releases.length / 3)] ?? 0;
  const plate = page.getByRole("region", { name: "An example" });
  await choose(page, "Written at", String(release));
  await expect(choiceOf(page, "Written at")).toContainText(`release ${String(release)}`);
  await expect(plate.getByRole("slider", { name: "Written at" })).toHaveValue(String(releases.indexOf(release)));
  await expect(plate).toContainText(`written at ${String(release)}`);
});

test("what stands under the dial keeps to its columns at every width", async ({ page }) => {
  await page.goto(`/convert?organism=${data.organism}`);
  await appDrawn(page);
  const cells = page.locator(".convert-example__columns > *");
  test.skip((await cells.count()) === 0, "the graph has no example");
  for (const width of [360, 390, 640, 768, 801, 921, 1024, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    const over = await cells.evaluateAll((all) =>
      all.flatMap((cell) => {
        const text = document.createRange();
        text.selectNodeContents(cell);
        return text.getBoundingClientRect().right > cell.getBoundingClientRect().right + 0.5 ? [cell.textContent] : [];
      }),
    );
    expect(over, `${String(width)} px`).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  }
});

test("the dial is turned by a press on its scale, and the conversion asked is read there", async ({ page }) => {
  const { convert, placeholders } = await examplesHere(page);
  test.skip(!convert, "a graph without examples has no dial");
  await page.goto(`/convert?organism=${data.organism}`);
  const releases = await releasesOfGraph(page);
  const dial = page.getByRole("slider", { name: "Written at" });
  await dial.scrollIntoViewIfNeeded();
  const box = await dial.boundingBox();
  if (!box) throw new Error("no dial");
  await page.mouse.click(box.x + box.width * 0.52, box.y + box.height / 2);
  await expect(dial).not.toHaveAttribute("aria-valuetext", "not chosen");
  const chosen = String(releases[Number(await dial.inputValue())]);
  await expect(choiceOf(page, "Written at")).toContainText(`release ${chosen}`);
  await page.getByLabel("Identifier", { exact: true }).fill(placeholders.identifier);
  await convertButton(page).click();
  await waitForResult(page);
  expect(new URL(page.url()).searchParams.get("from")).toBe(chosen);
});

test("the sentence under the field says how it is read and what comes back; More settings says what is no default", async ({
  page,
}) => {
  const graph = (await (await page.request.get(`/api/v1/organisms/${data.organism}`)).json()) as GraphDescription;
  await page.goto(`/convert?organism=${data.organism}`);
  await expect(choiceOf(page, "Written at")).toContainText("not known");
  await expect(choiceOf(page, "Convert to")).toContainText(`release ${String(graph.snapshot_release)}`);
  await expect(choiceOf(page, "What you get back")).toContainText("Ensembl gene ID");
  await expect(page.getByText(/^Read as it means today/)).toBeVisible();
  // What few conversions need is one press away, at its defaults, and the line says a choice that is none.
  const more = page.getByRole("button", { name: /^More settings/ });
  await expect(more).toHaveText("More settings");
  await openMoreSettings(page);
  await expect(choiceOf(page, "Source database")).toContainText("Any database");
  await page.getByRole("switch", { name: "Inferred links" }).uncheck();
  await expect(more).toHaveText(/inferred links off$/);
  // A database is found by typing, each with what it returns.
  await choiceOf(page, "What you get back").click();
  await expect(page.getByRole("option").first()).toContainText("with its version");
  await page.locator(".picker__field").fill("ncbi");
  await page.locator(".picker__field").press("Enter");
  await expect(choiceOf(page, "What you get back")).toContainText("EntrezGene");
});
