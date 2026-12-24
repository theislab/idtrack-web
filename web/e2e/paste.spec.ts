// A column pasted into a field of one identifier, on the three pages that have one: the offer to convert it as a list
// stands under the field, in the window, and the list is asked for with the release and the database chosen there.
import { expect, test } from "@playwright/test";
import { choiceOf, choose, data, expectAccessible, putOnClipboard, releasesOfGraph } from "./helpers";

const LINES = data.batch.slice(0, 3);

/** The windows a column is pasted in: a phone, a small laptop and a desktop. */
const SIZES: [number, number][] = [
  [390, 844],
  [1000, 700],
  [1440, 900],
];

for (const from of ["the home", "Convert", "a gene or name"] as const)
  test(`a column pasted on ${from} is offered as a list under the field, and converted as was chosen there`, async ({
    page,
  }, info) => {
    test.skip(info.project.name !== "desktop-light", "the windows are set here");
    const releases = await releasesOfGraph(page);
    const written = releases[Math.floor(releases.length / 3)] ?? 0;
    const to = releases[Math.floor((2 * releases.length) / 3)] ?? 0;
    const database = data.long.db ?? "";
    for (const [width, height] of SIZES) {
      const where = `${String(width)} px`;
      await page.setViewportSize({ width, height });
      if (from === "the home") {
        await page.goto(`/?organism=${data.organism}`);
        await choose(page, "Written at", String(written));
      } else if (from === "Convert") {
        await page.goto(
          `/convert?${new URLSearchParams({ organism: data.organism, from: String(written), to: String(to), db: database }).toString()}`,
        );
        await expect(choiceOf(page, "Written at"), where).toContainText(String(written));
      } else await page.goto(`/names?organism=${data.organism}`);
      const field = page.locator(".ask__pair input");
      await expect(field).toBeVisible();
      await putOnClipboard(page, LINES.join("\n"));
      await field.focus();
      await page.keyboard.press("ControlOrMeta+V");
      const offer = page.locator(".ask__pasted");
      await expect(offer).toContainText("You pasted 3 lines, and this field takes one.");
      await expect(field, "never joined into one identifier").toHaveValue("");
      await expect(offer, `${where}: whole in the window`).toBeInViewport({ ratio: 1 });
      const [above, under] = [await page.locator(".ask__pair").boundingBox(), await offer.boundingBox()];
      expect((under?.y ?? 0) - (above ? above.y + above.height : 0), `${where}: right under the field`).toBeLessThan(
        24,
      );
      if (width === 390) await expectAccessible(page);
      const sent = page.waitForRequest((r) => r.method() === "POST" && r.url().includes("/convert/batch"));
      await offer.getByRole("button", { name: /^Convert the 3 as a list/ }).click();
      const body = (await sent).postDataJSON() as Record<string, unknown>;
      expect(body["identifiers"], where).toEqual(LINES);
      if (from !== "a gene or name") expect(body["from_release"], where).toBe(written);
      if (from === "Convert") expect(body, where).toMatchObject({ to_release: to, to_database: database || null });
      await expect(page).toHaveURL(/\/batch\?/);
      await expect(page.locator('[data-view="all"]')).toContainText("3");
    }
  });
