// How the site's code is cut into files (scripts/chunks.ts): by which parts of the site need a module, never by a list of
// modules. The files of the real build are counted by scripts/build-size.ts.
import { describe, expect, it } from "vitest";
import { chunkGroups } from "../scripts/chunks";

const [A, B, C, D] = ["/web/src/pages/A.tsx", "/web/src/pages/B.tsx", "/web/src/pages/C.tsx", "/web/src/pages/D.tsx"];
const CONVERT = "/web/src/pages/ConvertPage.tsx";
const ANSWER = "/web/src/components/answer/AnswerView.tsx";
const RINGS = "/web/src/components/hero/Rings.tsx";
const PANEL = "/web/src/components/ways/WaysPanel.tsx";
const YEARS = "/web/src/components/home/Years.tsx";
const LOST = "/web/src/components/NotFound.tsx";
const PARTS = [A, B, C, D, CONVERT, ANSWER, RINGS, PANEL, YEARS, LOST];

/** The file each module goes to, in a site whose modules import as `uses` says (null: with its part, or on its own).
 *  `long`: the modules that are not small. */
function filesOf(uses: Record<string, string[]>, long: readonly string[] = []) {
  const ids = [...new Set(["main", ...PARTS, ...Object.keys(uses), ...Object.values(uses).flat()])];
  const graph = {
    getModuleInfo: (id: string) =>
      ids.includes(id)
        ? {
            isEntry: id === "main",
            code: "x".repeat(long.includes(id) ? 20_000 : 100),
            importers: ids.filter((by) => uses[by]?.includes(id)),
            dynamicImporters: PARTS.includes(id) ? ["main"] : [],
            importedIds: uses[id] ?? [],
          }
        : null,
  };
  const groups = [...chunkGroups()].sort((a, b) => b.priority - a.priority);
  return (id: string) => groups.map((group) => group.name(id, graph)).find((name) => name !== null) ?? null;
}

describe("the files of the site's code", () => {
  it("keep what every page loads in one, and each part on its own", () => {
    const file = filesOf({ main: ["shell"], shell: ["react"], [CONVERT]: ["react", "own"] });
    expect(["main", "shell", "react"].map(file)).toEqual(["site", "site", "site"]);
    expect([CONVERT, "own"].map(file)).toEqual([null, null]);
  });

  it("put together what most pages need, and apart what the page of a wrong address needs of it", () => {
    const uses = Object.fromEntries([A, B, C, D, CONVERT, ANSWER].map((page) => [page, ["life", "plate"]]));
    const file = filesOf({ ...uses, [LOST]: ["plate"] }, ["life", "plate"]);
    expect(["life", "plate"].map(file)).toEqual(["life", "plate"]);
  });

  it("give an answer one file of the small modules that it shares, and nothing that it does not use", () => {
    const shared = ["small", "long", "over"];
    const file = filesOf({ [ANSWER]: shared, [A]: [...shared, "others"], [B]: ["others"], over: ["long"] }, ["long"]);
    expect(file("small")).toBe("answer");
    // A long one is a file of its own, and so is what would bring it along.
    expect(["long", "over", "others"].map(file)).toEqual([null, null, null]);
  });

  it("let what follows the home fetch no file made for pages", () => {
    const file = filesOf({ [RINGS]: ["width", "drawing"], [CONVERT]: ["width", "drawing"] }, ["drawing"]);
    expect(["width", "drawing"].map(file)).toEqual(["site", null]);
  });

  it("give the panel and the home's second plate the ways of working without what else most pages need", () => {
    const pages = Object.fromEntries([A, B, C, D, CONVERT].map((page) => [page, ["drawing", "cite"]]));
    const file = filesOf({ ...pages, [ANSWER]: ["cite"], [PANEL]: ["drawing"], [YEARS]: ["drawing"] });
    expect(["drawing", "cite"].map(file)).toEqual(["ways", "life"]);
  });

  it("come to an end where modules import each other", () => {
    const file = filesOf({ [ANSWER]: ["one"], [A]: ["one"], one: ["two"], two: ["one"] });
    expect(["one", "two"].map(file)).toEqual([null, null]);
  });
});
