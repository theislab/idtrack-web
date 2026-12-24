// The forms of Convert and Explore together: one main action, the switches of an address, and a window resized.
import { expect, test } from "@playwright/test";
import { appDrawn, convertUrl, data, isPhone } from "./helpers";

test("the four forms draw their main action at one height and one step of type", async ({ page }) => {
  const look = async (path: string) => {
    await page.goto(path);
    // The app's own form, not the one of the page as it was sent, which gives way to it.
    await appDrawn(page);
    const button = page.locator("form button.button--primary[type=submit]").first();
    await expect(button).toBeVisible();
    return button.evaluate((e) => {
      const s = getComputedStyle(e);
      return { height: Math.round(e.getBoundingClientRect().height), size: s.fontSize, weight: s.fontWeight };
    });
  };
  const names = await look(`/names?organism=${data.organism}`);
  expect(await look(`/batch?organism=${data.organism}`)).toEqual(names);
  expect(await look(`/convert?organism=${data.organism}`)).toEqual(names);
  expect(await look(`/join?organism=${data.organism}`)).toEqual(names);
  expect(names.height).toBe(48);
});

test("a switch in the address that is neither true nor false is said, and nothing is asked of the API", async ({
  page,
}) => {
  const asked: string[] = [];
  page.on("request", (r) => {
    if (/\/api\/v1\/organisms\/[^/]+\/convert/.test(r.url())) asked.push(r.url());
  });
  await page.goto(`/convert?organism=${data.organism}&id=${data.symbol.identifier}&inference=maybe`);
  await expect(page.getByText("Not a value of inference: maybe")).toBeVisible();
  await expect(page.getByRole("alert")).toBeVisible();
  expect(asked).toEqual([]);
});

test("Convert and Names follow a resize of a loaded page: never wider than the window", async ({ page }, info) => {
  test.skip(isPhone(info), "a window narrowed on a desktop");
  for (const path of [`/convert?organism=${data.organism}`, `/names?organism=${data.organism}&name=${data.name}`]) {
    await page.setViewportSize({ width: 1279, height: 900 });
    await page.goto(path);
    await expect(page.locator("h1")).toBeVisible();
    for (const width of [1100, 860, 390]) {
      await page.setViewportSize({ width, height: 900 });
      await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
      const right = await page.evaluate(() =>
        Math.max(0, ...[...document.querySelectorAll("figure.plate")].map((f) => f.getBoundingClientRect().right)),
      );
      expect(right).toBeLessThanOrEqual(width);
    }
  }
});

test("a link in a line of its own answers a finger over 40 px", async ({ page }, info) => {
  test.skip(!isPhone(info), "a finger's pointer");
  for (const [path, links] of [
    [`/?organism=${data.organism}`, ".hero__more a"],
    [convertUrl(data.symbol), ".answer-end__id a, .signature__cite"],
  ] as const) {
    await page.goto(path);
    await expect(page.locator(links).first()).toBeVisible();
    const missed = await page.locator(links).evaluateAll((all) =>
      all.flatMap((link) => {
        link.scrollIntoView({ block: "center" });
        const box = link.getClientRects()[0];
        if (!box) return [];
        const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
        // The height at which the link answers, its middle among it: a press right under one takes its own part.
        const answers = (off: number) => link.contains(document.elementFromPoint(x, y + off));
        let [up, down] = [0, 0];
        while (up < 40 && answers(-up - 1)) up++;
        while (down < 40 && answers(down + 1)) down++;
        const height = answers(0) ? up + down + 1 : 0;
        return height >= 40 ? [] : [`${link.textContent}: ${String(height)} px`];
      }),
    );
    expect(missed, path).toEqual([]);
  }
});

test("on a phone held on its side the home shows the whole question", async ({ page }, info) => {
  test.skip(!isPhone(info), "a phone's window");
  await page.setViewportSize({ width: 844, height: 390 });
  await page.goto(`/?organism=${data.organism}`);
  await expect(page.locator(".hero__ask .ask__go")).toBeInViewport({ ratio: 1 });
  await expect(page.locator(".hero__title")).toBeInViewport({ ratio: 1 });
});

test("the press of a form of lists stands over no other control, however low the window", async ({ page }, info) => {
  const widths = isPhone(info) ? [360, 390, 640] : [768, 900, 1024, 1366];
  for (const path of ["/batch", "/join"]) {
    await page.goto(`${path}?organism=${data.organism}`);
    await appDrawn(page);
    for (const text of ["", data.batch.join("\n")]) {
      await page.locator("form.list-form textarea").first().fill(text);
      for (const width of widths)
        for (let height = 360; height <= 900; height += 20) {
          await page.setViewportSize({ width, height });
          const covered = await page.evaluate(async () => {
            window.scrollTo({ top: 0, behavior: "instant" });
            await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
            const press = document.querySelector(".list-form__do");
            const row = press?.parentElement;
            const foot = row && getComputedStyle(row).display !== "contents" ? row : press;
            if (!foot) return ["no press"];
            const at = foot.getBoundingClientRect();
            return [...document.querySelectorAll<HTMLElement>("main :is(a[href], button, input:not([type=file]))")]
              .filter((control) => !foot.contains(control) && control.checkVisibility())
              .filter((control) => {
                const { top, bottom } = control.getBoundingClientRect();
                return top < at.bottom - 0.5 && bottom > at.top + 0.5;
              })
              .map((control) => control.ariaLabel ?? control.textContent);
          });
          expect(covered, `${path}, ${text ? "filled" : "empty"}, ${String(width)} by ${String(height)}`).toEqual([]);
        }
    }
  }
});

test("on a phone the press of a form of lists stands right under its field, in the first screen", async ({
  page,
}, info) => {
  test.skip(!isPhone(info), "a phone's window");
  for (const [width, height] of [
    [360, 560],
    [390, 664],
  ] as const) {
    await page.setViewportSize({ width, height });
    await page.goto(`/batch?organism=${data.organism}`);
    await appDrawn(page);
    const [field, press] = [
      page.locator("form.list-form textarea"),
      page.locator(".list-form__do button[type=submit]"),
    ];
    await expect(press).toBeInViewport({ ratio: 1 });
    const [above, under] = [await field.boundingBox(), await press.boundingBox()];
    const gap = (under?.y ?? 0) - ((above?.y ?? 0) + (above?.height ?? 0));
    expect(gap).toBeGreaterThanOrEqual(8);
    expect(gap).toBeLessThanOrEqual(24);
  }
});

test("a field takes text of 16 px at least where a finger types, so that no phone enlarges the page for it", async ({
  page,
}, info) => {
  test.skip(!isPhone(info), "a finger's pointer");
  for (const path of [
    `/?organism=${data.organism}`,
    `/convert?organism=${data.organism}`,
    `/batch?organism=${data.organism}`,
    `/join?organism=${data.organism}`,
    `/names?organism=${data.organism}`,
    "/docs/api/reference/convert",
  ]) {
    await page.goto(path);
    const fields = page.locator(
      "main :is(input:not([type=checkbox], [type=radio], [type=file], [type=hidden], [type=range]), textarea, select)",
    );
    await expect(fields.first()).toBeVisible();
    const small = await fields.evaluateAll((all) =>
      all.filter((e) => parseFloat(getComputedStyle(e).fontSize) < 16).map((e) => e.outerHTML.slice(0, 120)),
    );
    expect(small, path).toEqual([]);
  }
});
