// The six ways of working (DESIGN.md, "The six ways of working"): their drawings are of what the server answers.
import { expect, test } from "@playwright/test";
import type { DatingResponse, GraphDescription, JoinResponse } from "../src/api/types";
import { calledAt, countAt, DRAWN, LAST } from "../src/lib/ways/drawn";
import { countsOf, untrueIn } from "../src/lib/ways/record";
import { appDrawn } from "./helpers";

test("the drawings say what the server answers, at every release", async ({ request }, info) => {
  test.skip(info.project.name !== "desktop-light", "the answers are the same on every window");
  test.setTimeout(120_000);
  const of = `/organisms/${DRAWN.organism_name}`;
  const graph = await request.get(`/api/v1${of}`);
  const held = graph.ok() ? ((await graph.json()) as GraphDescription) : null;
  test.skip(held?.content_digest !== DRAWN.checked_on, "the server holds another graph");
  const asked = async <T>(path: string, data?: unknown): Promise<T> => {
    const url = `/api/v1${path}`;
    const response = await (data === undefined ? request.get(url) : request.post(url, { data }));
    expect(response.ok(), url).toBe(true);
    return (await response.json()) as T;
  };
  expect(await untrueIn(asked, DRAWN)).toEqual([]);
  const identifiers = DRAWN.list.names.map(([id]) => id);
  const { dating } = await asked<DatingResponse>(`${of}/dating`, { identifiers });
  expect([dating.range?.first, dating.range?.last]).toEqual(DRAWN.list.written);
  // The join at the releases of the two lists, at the first and where the page opens; the script asked all.
  const namesAt = (release: number) =>
    DRAWN.two.genes.map((gene) => calledAt(gene, release)).filter((name) => name !== null);
  for (const release of [DRAWN.releases[0] ?? 0, ...DRAWN.two.read, DRAWN.one.read]) {
    const [a, b] = [namesAt(release), namesAt(LAST)];
    const report = await asked<JoinResponse>(`${of}/join`, { a, b, from_release_a: release, from_release_b: LAST });
    expect(countsOf(report, a.length), String(release)).toEqual(countAt(DRAWN.two.joined, release));
  }
});

test("the bars of the list stand apart in the keys of a phone", async ({ page }, info) => {
  test.skip(!info.project.name.startsWith("phone"), "the keys are half as high on a phone");
  await page.goto("/convert");
  await appDrawn(page);
  const drawing = page.locator(".ways-head .way-drawing").first();
  await expect(drawing.locator(".wd-bar-used").first()).toBeVisible();
  const bars = await drawing.locator(".wd-bar-used").evaluateAll((all) =>
    all
      .map((bar) => bar.getBoundingClientRect())
      .filter(({ height }) => height > 0)
      .map(({ top, bottom }) => [top, bottom] as const)
      .sort(([a], [b]) => a - b),
  );
  // Of each two on another row a whole pixel of ground lies between, so that a screen of one dot a pixel shows it.
  const apart = bars.flatMap(([top], i) => {
    const before = bars[i - 1];
    return before && top > before[0] + 0.5 ? [top - before[1]] : [];
  });
  expect(apart.length).toBeGreaterThan(3);
  expect(Math.min(...apart)).toBeGreaterThanOrEqual(0.99);
});
