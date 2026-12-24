// The documentation (DESIGN.md, "The documentation"): a page reads from the server's own answer, its places have
// addresses that lead to them and can be copied, the list of its pages follows the reading, the search finds a word of
// it; and everything a text says a server answers is what this one answers (src/generated/docs/facts.json).
import { expect, test, type APIRequestContext } from "@playwright/test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { appDrawn, clipboardText, expectAccessible, isPhone, pageDrawn, shot, WITHOUT_SCRIPT } from "./helpers";
import { DOCS_ORDER } from "../src/docs/order";
import type { DocList, DocName, DocRequest } from "../src/lib/docs/types";
import { requestKey, type Fact } from "../scripts/docs/parse";

const generated = join(import.meta.dirname, "..", "src", "generated", "docs");
const { facts, examples, names, lists } = JSON.parse(readFileSync(join(generated, "facts.json"), "utf8")) as {
  facts: Fact[];
  examples: DocRequest[];
  names: DocName[];
  lists: DocList[];
};
const pages = DOCS_ORDER;
const texts = pages.map(({ file }) => readFileSync(join(import.meta.dirname, "../src/docs", file), "utf8")).join("\n");

/** The organisms the server holds. */
const held = async (request: APIRequestContext) => {
  const answer = await request.get("/api/v1/organisms");
  return ((await answer.json()) as { organisms: { organism: string }[] }).organisms.map((o) => o.organism);
};

interface Answered {
  status: string;
  change: string | null;
  route: string | null;
  decided_by: string | null;
  agreement: string | null;
  notes: { code: string }[];
  candidates: { best: boolean; gene: string | null }[];
  other_readings: { reason: string }[];
}

const stable = (id: string) => id.replace(/\.\d+$/, "");

for (const { page: name, path, title } of pages) {
  test(`${title}: whole and accessible`, async ({ page }, info) => {
    await page.goto(path);
    await pageDrawn(page);
    await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
    await page.waitForLoadState("networkidle");
    await shot(page, info, name, !path.startsWith("/docs/api"));
    await expectAccessible(page);
  });
}

test.describe("what the server sends", () => {
  test.use(WITHOUT_SCRIPT);
  test("a page of the documentation is read whole without script, and its places lead", async ({ page }) => {
    await page.goto("/docs/codes#note-contested");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Every code");
    const row = page.locator("#note-contested");
    await expect(row).toBeInViewport();
    await expect(row).toContainText("contested");
    expect((await page.locator(".docs-text").innerText()).split(/\s+/).length).toBeGreaterThan(3000);
  });
});

for (const path of ["/docs", "/docs/answers"])
  test(`nothing of ${path} moves when its code arrives`, async ({ page }) => {
    await page.addInitScript(() => {
      const w = window as Window & { moved?: number };
      w.moved = 0;
      new PerformanceObserver((list) => {
        for (const e of list.getEntries()) w.moved = (w.moved ?? 0) + (e as PerformanceEntry & { value: number }).value;
      }).observe({ type: "layout-shift", buffered: true });
    });
    await page.goto(path);
    await pageDrawn(page);
    await expect(page.locator(".docs-example svg.life__svg").first()).toBeVisible();
    await page.waitForLoadState("networkidle");
    expect(await page.evaluate(() => (window as Window & { moved?: number }).moved ?? 0)).toBeLessThan(0.05);
  });

test("a place's mark copies its address and says so; the page stays", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop-light", "once");
  await page.goto("/docs/lists");
  await pageDrawn(page);
  const heading = page.locator(".docs-heading", { has: page.locator("#paste") });
  await heading.scrollIntoViewIfNeeded();
  await heading.hover();
  const before = await page.evaluate(() => window.scrollY);
  await heading.getByRole("link", { name: "Copy the address of “What can I paste?”" }).click();
  await expect(heading.locator(".docs-mark")).toHaveText("Copied");
  expect(await clipboardText(page)).toBe(new URL("/docs/lists#paste", page.url()).href);
  await expect(page).toHaveURL(/\/docs\/lists#paste$/);
  expect(await page.evaluate(() => window.scrollY)).toBe(before);
  await expect(heading.locator(".docs-mark")).toHaveText("§");
});

test("a link to a place brings it under the masthead with the focus, on this page and on another", async ({ page }) => {
  await page.goto("/docs/answers");
  await pageDrawn(page);
  const landed = async (id: string) => {
    const place = page.locator(`#${id}`);
    await expect(place).toBeFocused();
    const top = await place.evaluate((e) => e.getBoundingClientRect().top);
    // A phone's masthead goes as the page is scrolled down; the room for it is kept.
    const [bottom, height] = await page
      .locator("header")
      .first()
      .evaluate((e) => [e.getBoundingClientRect().bottom, e.getBoundingClientRect().height] as const);
    expect(top).toBeGreaterThan(bottom);
    expect(top).toBeLessThan(height + 120);
  };
  await page.locator(".docs-text").getByRole("link", { name: "the evidence", exact: true }).click();
  await landed("evidence");
  await page.locator(".docs-text").getByRole("link", { name: "its identifiers can often tell" }).click();
  await expect(page).toHaveURL(/\/docs\/lists#dating$/);
  await landed("dating");
});

test("the list of pages marks the section in view; on a narrow window it is one line that opens over the page", async ({
  page,
}, info) => {
  await page.goto("/docs/lists");
  await pageDrawn(page);
  if (!isPhone(info)) {
    const rail = page.locator(".docs-rail");
    await rail.getByRole("link", { name: "Why join by gene, not by name?" }).click();
    await expect(page).toHaveURL(/#join$/);
    await expect(rail.locator('[aria-current="location"]')).toHaveText("Why join by gene, not by name?");
    await expect(rail.locator('[aria-current="page"]')).toHaveText("Lists and their dates");
    return;
  }
  const line = page.locator(".docs-line");
  await expect(line.locator("summary")).toContainText("Lists and their dates");
  await line.locator("summary").click();
  await expect(line.getByRole("link", { name: "Glossary" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(line.getByRole("link", { name: "Glossary" })).toBeHidden();
  await line.locator("summary").click();
  await line.getByRole("link", { name: "Why join by gene, not by name?" }).click();
  await expect(line.getByRole("link", { name: "Glossary" })).toBeHidden();
  await expect(line.locator("summary")).toContainText("Why join by gene, not by name?");
});

test("the search opens from the list of pages and leads to a word of the glossary", async ({ page }, info) => {
  test.skip(isPhone(info), "the list's search on a wide window");
  await page.goto("/docs");
  await pageDrawn(page);
  await page
    .locator(".docs-rail")
    .getByRole("button", { name: /^Search/ })
    .click();
  await page.getByRole("combobox", { name: /^Search/ }).fill("synonym");
  const first = page.locator(".palette__option").first();
  await expect(first).toContainText("Synonym");
  await expect(first).toContainText("A name that a database records for a gene beside its own name for it.");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/docs\/glossary#synonym$/);
  await expect(page.locator("#synonym")).toBeFocused();
});

test("a printed page is its text, without what only a screen can use", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop-light", "paper is one");
  await page.goto("/docs/answers");
  await pageDrawn(page);
  await page.waitForLoadState("networkidle");
  await page.emulateMedia({ media: "print" });
  for (const hidden of [".docs-rail", ".docs-line", ".docs-mark", ".mast"])
    await expect(page.locator(hidden).first(), hidden).toBeHidden();
  await expect(page.locator(".docs-table thead").first()).toBeVisible();
});

test("a page about a way opens with its drawing, and a press opens the way with that example", async ({
  page,
  request,
}) => {
  test.skip(!(await held(request)).includes("homo_sapiens"), "the texts' examples are of human data");
  for (const [path, press, address] of [
    ["/docs", "Open this name", /\/names\?.*name=NAA38/],
    ["/docs/answers", "Open this answer", /\/convert\?.*id=ENSG00000117289/],
    ["/docs/graph", "Open this name", /\/names\?.*name=MEG8/],
    ["/docs/lists", "Open this list", /\/batch\?/],
  ] as const) {
    await page.goto(path);
    const opens = page.getByRole("link", { name: press }).first();
    // A list's address holds the list, which is packed once the page is drawn.
    if (path === "/docs/lists") await expect(opens).toHaveAttribute("href", /#list=/);
    await opens.click();
    await expect(page, path).toHaveURL(address);
  }
  await expect(page.locator(".list-result")).toContainText("RACK1");
});

test("the documentation draws the rows of a list, and two lists joined", async ({ page }) => {
  await page.goto("/docs/lists");
  const rows = page.locator(".docs-example", { has: page.locator(".list-rows") });
  await expect(rows).toContainText("SELENOT");
  const joined = page.locator(".docs-example", { has: page.locator(".bridge") });
  await expect(joined).toContainText("NAA38 and NAA38 are two genes");
  await expect(joined.getByRole("link", { name: "Several lists" })).toHaveAttribute("href", /\/join/);
});

test.describe("what the texts say a server answers", () => {
  test("every conversion and every date written in a text is what this server gives", async ({ request }, info) => {
    test.skip(info.project.name !== "desktop-light", "one server");
    test.skip(!(await held(request)).includes("homo_sapiens"), "the texts' examples are of human data");
    const faults: string[] = [];
    for (const fact of facts) {
      if (fact.kind === "date") {
        const answer = await request.post("/api/v1/organisms/homo_sapiens/dating", {
          data: { identifiers: fact.identifiers, ...(fact.written === null ? {} : { written: fact.written }) },
        });
        const { dating } = (await answer.json()) as {
          dating: { range: { first: number; last: number } | null; datable: boolean };
        };
        const given = `${String(dating.range?.first)}-${String(dating.range?.last)} ${dating.datable ? "dated" : "undated"}`;
        const said = `${String(fact.first)}-${String(fact.last)} ${fact.dated ? "dated" : "undated"}`;
        if (given !== said) faults.push(`${fact.identifiers.join(" ")}: said ${said}, given ${given}`);
        continue;
      }
      const { organism, ...query } = fact.request;
      const answer = await request.get(`/api/v1/organisms/${organism}/convert`, { params: { ...query } });
      const r = (await answer.json()) as Answered;
      const genes = new Set(r.candidates.filter((c) => c.best && c.gene !== null).map((c) => stable(c.gene ?? "")));
      const codes = new Set([
        ...r.notes.map((n) => n.code),
        ...r.other_readings.map((o) => o.reason),
        r.change,
        r.route,
        r.decided_by,
        r.agreement,
      ]);
      const name = requestKey(fact.request);
      if (r.status !== fact.status) faults.push(`${name}: said ${fact.status}, given ${r.status}`);
      const answered = [...genes].sort().join(" ");
      if (fact.genes.length && answered !== [...fact.genes].sort().join(" "))
        faults.push(`${name}: said ${fact.genes.join(" ")}, given ${answered}`);
      for (const code of fact.codes) if (!codes.has(code)) faults.push(`${name}: no ${code} in the answer`);
    }
    expect(faults).toEqual([]);
  });

  test("a name drawn passed from gene to gene in the month its text says", async ({ request }, info) => {
    test.skip(info.project.name !== "desktop-light", "one server");
    test.skip(!(await held(request)).includes("homo_sapiens"), "the texts' examples are of human data");
    const { releases } = (await (await request.get("/api/v1/releases")).json()) as {
      releases: { release: number; year: number; month: number }[];
    };
    for (const { organism, name } of names) {
      const answer = await request.get(`/api/v1/organisms/${organism}/genes-named`, { params: { name } });
      const { lives } = (await answer.json()) as {
        lives: { names: { name: string; releases: [number, number][] }[] }[];
      };
      const runs = lives
        .flatMap((life) => life.names.filter((n) => n.name === name).flatMap((n) => n.releases))
        .sort(([a], [b]) => a - b);
      expect(runs, name).toHaveLength(2);
      const passed = releases.find((r) => r.release === runs[1]?.[0]);
      expect(runs[0]?.[1], name).toBe((passed?.release ?? 0) - 1);
      const month = new Date(Date.UTC(passed?.year ?? 0, (passed?.month ?? 0) - 1));
      const said = month.toLocaleString("en", { month: "long", year: "numeric", timeZone: "UTC" });
      expect(texts, name).toContain(`\`\`\`named\n${name}\n`);
      expect(
        texts.split("\n").filter((line) => line.includes(`symbol ${name} `) && line.includes(said)),
        `${name}, ${said}`,
      ).not.toEqual([]);
    }
  });

  test("every example drawn is recorded as this server's graph answers it", async ({ request }, info) => {
    test.skip(info.project.name !== "desktop-light", "one server");
    const recorded = JSON.parse(
      readFileSync(join(import.meta.dirname, "..", "src", "docs", "recorded.json"), "utf8"),
    ) as {
      graphs: Record<string, { content_digest: string }>;
      answers: Record<string, unknown>;
      names: Record<string, unknown>;
      dates: Record<string, unknown>;
    };
    test.skip(!(await held(request)).includes("homo_sapiens"), "the texts' examples are of human data");
    for (const example of examples) {
      const { organism, ...query } = example;
      const answer = await request.get(`/api/v1/organisms/${organism}/convert`, {
        params: { ...query, explain: true },
      });
      test.skip(
        answer.headers()["idtrack-graph-digest"] !== recorded.graphs[organism]?.content_digest,
        "another graph",
      );
      expect(await answer.json(), requestKey(example)).toEqual(recorded.answers[requestKey(example)]);
    }
    for (const { organism, name } of names) {
      const answer = await request.get(`/api/v1/organisms/${organism}/genes-named`, { params: { name } });
      expect(await answer.json(), name).toEqual(recorded.names[name]);
    }
    for (const { organism, key, identifiers } of lists) {
      const answer = await request.post(`/api/v1/organisms/${organism}/dating`, {
        data: { identifiers, each_identifier: true },
      });
      expect(await answer.json(), key).toEqual(recorded.dates[key]);
    }
  });
});

test("the search is opened by the same keys in the rail as in the masthead, as the reader's keyboard names them", async ({
  page,
}, info) => {
  test.skip(isPhone(info), "a keyboard's shortcut");
  await page.goto("/docs/lists");
  await appDrawn(page);
  const keys = await page.locator(".mast__kbd").innerText();
  expect(keys).toMatch(/^(⌘|Ctrl) K$/);
  await expect(page.locator(".docs-search kbd").first()).toHaveText(keys);
});

test("the home's rings stand under the words that read them, with their Key, and are saved from there", async ({
  page,
  request,
}, info) => {
  test.skip(!(await held(request)).includes("homo_sapiens"), "the rings of the human data");
  await page.goto("/docs/graph#rings");
  const plate = page.locator(".docs-rings");
  await expect(plate.getByRole("img")).toHaveAccessibleName(/^Each Ensembl release from \d+ .* is one ring/);
  // Its words within its drawing, and the page no wider than the window.
  const out = await plate.locator("svg.life__svg").evaluate((svg) => {
    const frame = svg.getBoundingClientRect();
    return [...svg.querySelectorAll("text")].flatMap((text) => {
      const b = text.getBoundingClientRect();
      return b.left < frame.left - 1 ||
        b.right > frame.right + 1 ||
        b.top < frame.top - 1 ||
        b.bottom > frame.bottom + 1
        ? [text.textContent]
        : [];
    });
  });
  expect(out).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  await plate.getByRole("button", { name: "Key", exact: true }).click();
  await expect(plate.getByRole("region")).toContainText("new, to the right of the upright line");
  await expectAccessible(page);
  await shot(page, info, "docs-rings");
  await plate.getByRole("button", { name: /^Picture/ }).click();
  const [file] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: /^Save as SVG/ }).click(),
  ]);
  expect(file.suggestedFilename()).toMatch(/^idtrack_homo_sapiens_ensembl\d+_rings\.svg$/);
  const svg = readFileSync(await file.path(), "utf8");
  expect(svg).toContain("/docs/graph#rings</text>");
});
