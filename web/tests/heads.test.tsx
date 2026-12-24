// @vitest-environment jsdom
// The head of every page that works: the way in use is the page's title, with what it does under it, and the two others of
// its section are keys at their places, each named by its way and described by what it does. Over an answer all three are
// keys folded to their names.
import { render, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Ways } from "../src/components/shell/Ways";
import { OrganismsProvider } from "../src/lib/organisms";
import { pageNamed, SECTIONS, sectionOf, waysOf, type PageName } from "../src/lib/pages";
import { BatchHead } from "../src/pages/BatchPage";
import { ConvertHead } from "../src/pages/ConvertPage";
import { ExploreHead } from "../src/pages/ExplorePage";
import { JoinHead } from "../src/pages/JoinPage";
import { NamesHead } from "../src/pages/NamesPage";

const HEADS: [PageName, React.ComponentType][] = [
  ["convert", ConvertHead],
  ["batch", BatchHead],
  ["join", JoinHead],
  ["names", NamesHead],
  ["organisms", ExploreHead],
];

function keysOf(page: PageName, container: HTMLElement) {
  const row = pageNamed(page);
  const section = row && sectionOf(row);
  if (!section) throw new Error("no section");
  const links = within(within(container).getByRole("navigation", { name: section.label })).getAllByRole("link");
  return { row, ways: waysOf(section), links };
}

describe("the heads of the pages", () => {
  for (const [page, Head] of HEADS)
    it(`${page}: the way in use is the page's one title, the two others of its section are keys`, () => {
      const { container } = render(
        <OrganismsProvider>
          <Head />
        </OrganismsProvider>,
      );
      const { row, ways, links } = keysOf(page, container);
      expect(ways).toHaveLength(3);
      expect(links.map((link) => link.querySelector(".way-key__name")?.textContent)).toEqual(
        ways.filter((way) => way.page !== page).map((way) => way.name),
      );
      // Its place in the row is the one its key has beside another title.
      expect(container.querySelector("header")?.getAttribute("data-at")).toBe(
        String(ways.findIndex((way) => way.page === page) + 1),
      );
      for (const link of links) {
        const said = document.getElementById(link.getAttribute("aria-describedby") ?? "")?.textContent ?? "";
        expect(said).toMatch(/^[A-Z][^.;:!?{}]*\.$/);
        expect(link.querySelector("svg")).not.toBeNull();
      }
      const [title, ...more] = container.querySelectorAll("h1");
      expect([title?.textContent, more]).toEqual([row.name, []]);
      expect(title?.nextElementSibling?.textContent).toMatch(/^[A-Z].*\.$/);
    });

  it("folds the keys to their names over an answer", () => {
    const { container } = render(
      <OrganismsProvider>
        <Ways page="convert" />
      </OrganismsProvider>,
    );
    const { ways, links } = keysOf("convert", container);
    expect(links.map((link) => link.textContent)).toEqual(ways.map((way) => way.name));
    expect(container.querySelector("svg")).toBeNull();
  });
});

describe("the ways of working", () => {
  const ways = SECTIONS.flatMap(waysOf);

  it("are six, each with a drawing of its own", () => {
    expect(ways).toHaveLength(6);
    expect(new Set(ways.map((way) => way.way.drawing)).size).toBe(6);
  });

  it("say what each does in one sentence that fits its key", () => {
    // A key's width at the column's widest, less its padding, in letters of 13.5 px.
    for (const { way } of ways) expect(way.line.length, way.line).toBeLessThanOrEqual(56);
  });
});
