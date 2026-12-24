// About: readable before any code has run and while the api cannot answer; its example is what the api says of the
// gene; the reference with its copies; the way there from the pages that cite; and accessible at every size.
import { expect, test } from "@playwright/test";
import idtrack from "../src/generated/idtrack.json" with { type: "json" };
import { data, expectAccessible, shot } from "./helpers";

test("About states what IDTrack does, the citation, the people and the ways to the code", async ({ page }, info) => {
  await page.goto("/about");
  await expect(page.getByRole("heading", { level: 1, name: "About IDTrack" })).toBeVisible();
  const cite = page.getByRole("region", { name: "Cite", exact: true });
  await expect(cite).toContainText("Not published yet. Its reference will be here.");
  for (const copy of ["Copy text", "Copy BibTeX", "Copy RIS"])
    await expect(cite.getByRole("button", { name: copy })).toBeVisible();
  const text = page.locator("article");
  for (const [name, address] of [
    ["PyPI", "https://pypi.org/project/idtrack/"],
    ["IDTrack", "https://github.com/theislab/idtrack"],
  ] as const)
    await expect(text.getByRole("link", { name: new RegExp(`^${name}`) }).first()).toHaveAttribute("href", address);
  // The makers are reached by an issue: no address of a person stands on the page.
  await expect(page.locator('main a[href^="mailto:"]')).toHaveCount(0);
  await expect(text).not.toContainText("@");
  // Nothing is wider than the window.
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  await expectAccessible(page);
  await shot(page, info, "about");
});

test("About is whole without script and without the api", async ({ browser, page }) => {
  const context = await browser.newContext({ javaScriptEnabled: false });
  const plain = await context.newPage();
  await plain.goto("/about");
  await expect(plain.getByRole("heading", { level: 2 })).toHaveCount(6);
  // What the package has stands in words, every organism of it.
  const has = plain.locator("article").getByText(/^The Python package has human/);
  for (const { name } of idtrack.organisms) await expect(has).toContainText(new RegExp(name, "i"));
  await context.close();
  await page.route("**/api/v1/**", (route) => route.abort());
  await page.goto("/about#cite");
  await expect(page.getByRole("heading", { level: 2, name: "Cite" })).toBeInViewport();
  await expect(page.getByRole("heading", { level: 2 })).toHaveCount(6);
});

test("the gene About speaks of is renamed where the data say it is", async ({ request }) => {
  const read = await request.get("/api/v1/organisms/homo_sapiens/genes-named?name=GNB2L1");
  test.skip(!read.ok(), "a server without the human data");
  const { lives } = (await read.json()) as { lives: unknown };
  test.skip(!JSON.stringify(lives).includes("RACK1"), "a server of a part of the data");
  const symbol = async (release: number) => {
    const answer = await request.get(
      `/api/v1/organisms/homo_sapiens/convert?identifier=ENSG00000204628&from_release=${String(release)}&to_release=${String(release)}&to_database=HGNC%20Symbol`,
    );
    return JSON.stringify(await answer.json());
  };
  expect(await symbol(84)).toContain('"GNB2L1"');
  expect(await symbol(85)).toContain('"RACK1"');
});

test("the line that signs a name's genes opens its citation, which leads to About", async ({ page }) => {
  const name = data.symbol.identifier;
  await page.goto(`/names?organism=${data.organism}&name=${name}`);
  const line = page.locator(".signature");
  await expect(line).toContainText("graph");
  const button = line.getByRole("button", { name: "Cite" });
  await expect(button).toHaveAttribute("aria-expanded", "false");
  await button.click();
  const cite = page.getByRole("region", { name: "How to cite this" });
  await expect(cite).toContainText(`we looked up the name ${name} `);
  // And what the page found of it, as a sentence of its own.
  await expect(cite).toContainText(new RegExp(`\\)\\. ${name} (?:is|was|has) `));
  await cite.getByRole("link", { name: "About" }).click();
  await expect(page).toHaveURL(/\/about(?:\?[^#]*)?#cite$/);
  await expect(page.getByRole("heading", { level: 2, name: "Cite" })).toBeInViewport();
});
