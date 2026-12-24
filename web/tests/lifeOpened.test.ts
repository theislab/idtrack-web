// What a press on a drawing opens (src/lib/life/open.ts, opened.ts and steps.ts): on genes made for it, A split into B, C
// and D at release 20, F and G merged into B with it, and E the ID that C had before.
import { describe, expect, it } from "vitest";
import type { GeneAround, GenesAroundResponse, NameAround } from "../src/api/types";
import { widthOf } from "../src/components/figure/rule";
import { layoutLife, marksOf } from "../src/lib/life/layout";
import type { LifeMark } from "../src/lib/life/marks";
import { laneOf, namesOf, type LifeLink, type LifeModel } from "../src/lib/life/model";
import { withAround } from "../src/lib/life/known";
import {
  ADDED_MOST,
  leadsOn,
  openedBy,
  openedCaption,
  openedSentences,
  othersOf,
  pressesOn,
  stepsWithout,
  type Around,
  type Known,
  type Press,
} from "../src/lib/life/open";
import { withOpened } from "../src/lib/life/opened";
import { readSteps, sameStep, STEPS_MOST, withSteps, writeSteps, type Step } from "../src/lib/life/steps";

const RELEASES = Array.from({ length: 30 }, (_, i) => i + 1);
const FRAME = { releases: RELEASES, bands: [] };
const NOTHING: Known = { genes: new Map(), names: new Map(), held: new Map(), ids: new Map() };

type Held = [name: string, from: number, to: number];
type Passed = [release: number, before: string[], after: string[]];

/** What the api says of a gene: where it is listed, its symbols, its recorded links. */
const around = (gene: string, active: [number, number], symbols: Held[], events: Passed[] = []): GeneAround =>
  ({
    life: {
      gene,
      active: [active],
      versions: [{ version: 1, active: [active] }],
      names: symbols.map(([name, from, to]) => ({ name, database: "Symbol", releases: [[from, to]] })),
      asked: [],
      synonym: [],
    },
    events: events.map(([release, before, after]) => ({
      old_release: release - 1,
      new_release: release,
      before: before.map((one) => ({ gene: one, symbol: null })),
      after: after.map((one) => ({ gene: one, symbol: null })),
    })),
  }) as unknown as GeneAround;

const GENES: GeneAround[] = [
  around(
    "A",
    [1, 19],
    [
      ["OLD", 1, 9],
      ["ONE", 10, 19],
    ],
    [[20, [], ["B", "C", "D"]]],
  ),
  around("B", [20, 30], [["TWO", 20, 30]], [[20, ["A", "F", "G"], []]]),
  around("C", [20, 30], [["ONE", 20, 30]], [[20, ["A", "E"], []]]),
  around("D", [20, 30], [], [[20, ["A"], []]]),
  around("E", [1, 19], [["ONE", 1, 9]], [[20, [], ["C"]]]),
  around("F", [1, 19], [["TWO", 1, 19]], [[20, [], ["B"]]]),
  around("G", [1, 19], [["SIX", 1, 19]], [[20, [], ["B"]]]),
];

const NAMES: NameAround[] = [
  {
    name: "ONE",
    total: 4,
    genes: ["A", "C", "E", "H"].map((gene) => ({ gene, symbol: "ONE" })),
  },
];

type Text = Pick<Around, "name" | "identifier">;
/** No text sent with the genes, and a name looked up as such. */
const NONE: Text = { name: null, identifier: null };
const named = (name: string): Text => ({ name, identifier: null });

/** What is known once the api has said it of `genes`. */
const knownOf = (genes: readonly string[], known: Known = NOTHING, text: Text = NONE): Known =>
  withAround(
    known,
    { genes: GENES.filter((one) => genes.includes(one.life.gene)), names: NAMES } as unknown as GenesAroundResponse,
    text,
  );
const ALL = knownOf(["A", "B", "C", "D", "E", "F", "G"]);

const lane = (gene: string, role: "path" | "kin" = "path") => {
  const life = GENES.find((one) => one.life.gene === gene)?.life;
  if (!life) throw new Error(gene);
  return laneOf(life, role, { names: namesOf(life, null, null) });
};
const link = (from: number, to: number, splits: number, merges: number): LifeLink => ({
  kind: "recorded",
  from,
  to,
  left: 19,
  entered: 20,
  splits,
  merges,
  through: null,
  content: null,
  of: "transcripts",
  steps: [],
  followed: true,
});

/** An answer from A to B. */
const LIFE: LifeModel = {
  query: "A",
  identifier: null,
  read: { release: 5, label: "5" },
  asked: 30,
  database: null,
  lanes: [lane("A"), lane("B")],
  links: [link(0, 1, 2, 2)],
  returned: 1,
  entries: 1,
  more: { tied: 0, aside: 0, kin: 0 },
  walks: [],
};

const SPLIT: Step = { kind: "split", gene: "A", release: 20 };
const MERGE: Step = { kind: "merge", gene: "B", release: 20 };
const words = (press: Press | null) => (press ? ("add" in press ? `+ ${press.words}` : `- ${press.words}`) : null);
const closed = (width = 1200) => layoutLife(LIFE, { width, ...FRAME });
const said = (marks: readonly LifeMark[]) => marks.flatMap((mark) => (mark.type === "text" ? [mark.text] : []));

describe("the steps in an address", () => {
  const steps: Step[] = [SPLIT, MERGE, { kind: "name", name: "HLA*A 100%" }, { kind: "ids", gene: "A" }];

  it("reads back what it wrote, whatever a name holds", () => {
    expect(readSteps(writeSteps(steps))).toEqual(steps);
    const alone: Step[] = [
      { kind: "path", gene: "A" },
      { kind: "named", name: "split.20.A" },
    ];
    expect(readSteps(writeSteps(alone))).toEqual(alone);
    expect(writeSteps([SPLIT, MERGE])).toBe("split.20.A*merge.20.B");
  });

  it("passes over what is no step, and takes no more than a drawing holds", () => {
    expect(readSteps("nonsense*split.20.A*split.x.A*named.")).toEqual([SPLIT]);
    expect(readSteps(null)).toEqual([]);
    expect(readSteps(Array.from({ length: 60 }, (_, i) => `ids.${String(i)}`).join("*"))).toHaveLength(STEPS_MOST);
  });

  it("goes with an answer's address", () => {
    expect(withSteps("/convert?id=A", "split.20.A")).toBe("/convert?id=A&open=split.20.A");
    expect(withSteps("/names", "ids.A")).toBe("/names?open=ids.A");
    expect(withSteps("/names", null)).toBe("/names");
  });
});

describe("what a press opens", () => {
  it("asks what lies round the drawing before a mark can be pressed, and only then", () => {
    const opened = openedBy(LIFE, [], NOTHING);
    expect(opened.want).toEqual({ genes: ["A", "B"], ...NONE });
    expect(pressesOn(opened)({ node: "A", side: "split", release: 20 })).toBeNull();
    expect(openedBy(LIFE, [], ALL).want).toBeNull();
  });

  it("adds the other genes of a split, each on a line of its own, joined by the record", () => {
    const { parts } = openedBy(LIFE, [SPLIT], ALL);
    expect(parts).toHaveLength(1);
    expect(parts[0]?.lanes.map(({ gene }) => gene)).toEqual(["C", "D"]);
    expect(parts[0]?.joins).toEqual([
      { from: "A", to: "C", left: 19, entered: 20 },
      { from: "A", to: "D", left: 19, entered: 20 },
    ]);
  });

  it("asks for the genes of a step that are not known, and says what it waits for", () => {
    const { parts, want } = openedBy(LIFE, [SPLIT], knownOf(["A", "B"]));
    expect(want).toEqual({ genes: ["C", "D"], ...NONE });
    expect(parts).toMatchObject([{ words: "Split of ONE at 20", waiting: true, lanes: [] }]);
  });

  it("takes back, at the same press, what is still on its way", () => {
    // Which genes are opened is known, and none of them is drawn yet.
    const split = openedBy(LIFE, [SPLIT], knownOf(["A", "B"]));
    expect(pressesOn(split)({ node: "A", side: "split", release: 20 })).toMatchObject({ close: [SPLIT] });
    const step: Step = { kind: "name", name: "ONE" };
    const name = openedBy(LIFE, [step], knownOf(["A", "B"], NOTHING, named("ONE")));
    expect(name.parts).toMatchObject([{ waiting: true }]);
    expect(pressesOn(name)({ name: "ONE" })).toMatchObject({ close: [step] });
  });

  it("asks each gene for the identifier of the answer, by the answer's rule, and for a name pressed as a name", () => {
    const [a, b] = LIFE.lanes;
    const run = { database: null, from: 1, to: 9, named: [], asked: true, now: false, synonym: false };
    const life = {
      ...LIFE,
      identifier: "p1",
      lanes: [{ ...a, names: [{ name: "P1", ...run }, ...(a?.names ?? [])] }, b],
    } as LifeModel;
    const asked: Text = { name: "P1", identifier: "p1" };
    const every = ["A", "B", "C", "D", "E"];
    // What another drawing made known of the genes does not say where this identifier stands for them.
    expect(openedBy(life, [], knownOf(every)).want).toEqual({ genes: ["A", "B"], ...asked });
    const known = knownOf(["A", "B"], knownOf(every), asked);
    expect(openedBy(life, [SPLIT], known).want).toEqual({ genes: ["C", "D"], ...asked });
    const step: Step = { kind: "name", name: "ONE" };
    const names = { ...known, names: new Map([["ONE", NAMES[0]]]) as Known["names"] };
    expect(openedBy(life, [step], names).want).toEqual({ genes: ["C", "E", "H"], ...asked });
    const three = new Map([["ONE", { ...NAMES[0], genes: NAMES[0]?.genes.slice(0, 3) }]]) as unknown;
    const both = { ...knownOf(["C", "E"], known, asked), names: three as Known["names"] };
    expect(openedBy(life, [step], both).want).toEqual({ genes: ["C", "E"], ...named("ONE") });
  });

  it("says that a split is not joined where all its genes stand in the drawing", () => {
    const life = { ...LIFE, lanes: ["A", "B", "C", "D"].map((gene) => lane(gene)), links: [] };
    const opened = openedBy(life, [], ALL);
    expect(words(pressesOn(opened)({ node: "A", side: "split", release: 20 }))).toBe("+ join it to 3 gene IDs");
    const drawn = (live: boolean) =>
      said(marksOf(withOpened(layoutLife(life, { width: 1200, ...FRAME }), opened, { ...FRAME, live })));
    expect(drawn(true)).toContain("show this split");
    // A picture asks for no press.
    expect(drawn(false)).toContain("split into 3");
  });

  it("goes on from a gene that a press added", () => {
    const next: Step = { kind: "merge", gene: "C", release: 20 };
    const { parts } = openedBy(LIFE, [SPLIT, next], ALL);
    expect(parts[1]?.lanes.map(({ gene }) => gene)).toEqual(["E"]);
    // Without the step it stands on, it has no gene to open.
    expect(openedBy(LIFE, [next], ALL).parts).toEqual([]);
    expect(stepsWithout(openedBy(LIFE, [SPLIT, next, MERGE], ALL), [SPLIT])).toEqual([MERGE]);
  });

  it("says on every mark what a press gives, and nothing where nothing is behind it", () => {
    const press = pressesOn(openedBy(LIFE, [], ALL));
    expect(words(press({ node: "A", side: "split", release: 20 }))).toBe("+ add C and D");
    expect(words(press({ node: "B", side: "merge", release: 20 }))).toBe("+ add F and G");
    expect(words(press({ gene: "A" }))).toBe("+ see its gene IDs in other databases");
    // The one path of the drawing is all of it, and the one gene of a name has no other beside it.
    expect(press({ to: "B" })).toBeNull();
    const after = pressesOn(openedBy(LIFE, [SPLIT], ALL));
    expect(words(after({ node: "A", side: "split", release: 20 }))).toBe("- close what it opened");
    expect(after({ node: "D", side: "merge", release: 20 })).toBeNull();
    expect(words(after({ to: "C" }))).toBe("+ see this path alone");
  });

  it("calls a gene by its symbol at the release of the event, and two steps never the same", () => {
    const steps = [SPLIT, MERGE, { kind: "merge", gene: "C", release: 20 }, { kind: "split", gene: "E", release: 20 }];
    const { parts } = openedBy(LIFE, steps as Step[], ALL);
    expect(parts.map((part) => part.words)).toEqual([
      "Split of ONE at 20",
      "Merge into TWO at 20",
      "Merge into ONE at 20",
    ]);
    // A gene is asked by the name it had, whatever its symbol was then.
    const life = { ...LIFE, query: "OLD" };
    life.lanes = [
      {
        ...lane("A"),
        names: [
          { name: "OLD", database: null, from: 1, to: 19, named: [[1, 9]], asked: true, now: false, synonym: false },
        ],
      },
      lane("B"),
    ];
    const known = { ...ALL, names: new Map([["OLD", { name: "OLD", total: 1, genes: [] }]]) } as unknown as Known;
    expect(openedBy(life, [SPLIT], known).parts[0]?.words).toBe("Split of OLD at 20");
  });

  it("adds a dozen genes of a large event at a press, says how many are left, and gives the next ones", () => {
    const many = Array.from({ length: 30 }, (_, i) => `N${String(i).padStart(2, "0")}`);
    const known = withAround(
      NOTHING,
      {
        genes: [
          around("A", [1, 19], [], [[20, [], ["B", ...many]]]),
          around("B", [20, 30], [], [[20, ["A"], []]]),
          ...many.map((gene) => around(gene, [20, 30], [], [[20, ["A"], []]])),
        ],
        names: [],
      } as unknown as GenesAroundResponse,
      NONE,
    );
    const one = openedBy(LIFE, [SPLIT], known);
    expect(one.parts[0]?.lanes).toHaveLength(ADDED_MOST);
    expect(one.parts[0]?.left).toBe(30 - ADDED_MOST);
    expect(words(pressesOn(one)({ node: "A", side: "split", release: 20 }))).toBe("+ add 12 of 18 gene IDs");
    const all = openedBy(LIFE, [SPLIT, SPLIT, SPLIT], known);
    expect(all.parts.map((part) => part.lanes.length)).toEqual([12, 12, 6]);
    expect(all.parts.map((part) => part.words)).toEqual([
      "Split of ONE at 20",
      "Split of ONE at 20, more",
      "Split of ONE at 20, more",
    ]);
    // One press closes all that the split opened.
    const press = pressesOn(all)({ node: "A", side: "split", release: 20 });
    expect(press && "close" in press ? stepsWithout(all, press.close) : null).toEqual([]);
  });

  it("adds the genes of a name, and where all stand, sets them apart from the rest", () => {
    const step: Step = { kind: "name", name: "ONE" };
    const known = knownOf(["A", "B", "C", "E"], NOTHING, named("ONE"));
    const names = new Map([["ONE", { ...NAMES[0], genes: NAMES[0]?.genes.slice(0, 3) }]]) as unknown as Known["names"];
    const all = { ...known, names };
    const press = pressesOn(openedBy(LIFE, [], all));
    expect(words(press({ name: "ONE" }))).toBe("+ add C and E");
    const opened = openedBy(LIFE, [step], all);
    expect(opened.parts[0]?.lanes.map(({ gene }) => gene)).toEqual(["C", "E"]);
    expect(opened.parts[0]?.lanes.every(({ names: runs }) => runs.some((run) => run.now))).toBe(true);
    const apart = openedBy(LIFE, [step, { kind: "named", name: "ONE" }], all);
    expect([...apart.pale]).toEqual(["B"]);
  });

  it("asks who else had any name that is pressed, and says so where nobody had", () => {
    const step: Step = { kind: "name", name: "SIX" };
    const before = openedBy(LIFE, [], ALL);
    expect(words(pressesOn(before)({ name: "SIX" }))).toBe("+ see which other genes have had it");
    expect(othersOf(before, "SIX")).toBe("");
    expect(openedBy(LIFE, [step], ALL).want).toEqual({ genes: ["A"], name: "SIX", identifier: null });
    const knownAs = (total: number | null, genes: string[]) =>
      openedBy(LIFE, [step], {
        ...ALL,
        names: new Map([["SIX", { name: "SIX", total, genes: genes.map((gene) => ({ gene, symbol: null })) }]]),
      });
    const alone = knownAs(1, ["B"]);
    expect(alone.parts.map(({ words: said, lanes }) => [said, lanes.length])).toEqual([
      ["No other gene has had SIX", 0],
    ]);
    expect(openedSentences(alone)).toEqual(["No other gene has had SIX."]);
    expect(openedCaption(alone)).toBe("");
    expect(othersOf(alone, "SIX")).toBe("No other gene has had it.");
    expect(knownAs(2, ["B", "G"]).parts.map(({ words: said }) => said)).toEqual(["Genes named SIX"]);
    // A name of hundreds of genes opens none of them.
    expect(knownAs(null, []).parts).toEqual([]);
    expect(othersOf(knownAs(null, []), "SIX")).toBe("Hundreds of genes have had it.");
  });

  it("leads on where a press on one of its marks adds to it, and not where none does", () => {
    expect(leadsOn(openedBy(LIFE, [], ALL))).toBe(true);
    const bare = { ...LIFE, links: [], page: "D", lanes: [{ ...lane("D"), names: [] }] };
    // On its page the gene's IDs stand in rows, so an event is all that is left to press.
    expect(leadsOn(openedBy(bare, [], ALL))).toBe(true);
    expect(leadsOn(openedBy(bare, [], { ...ALL, genes: new Map() }))).toBe(false);
  });

  it("leaves pale what does not lie on a path set apart", () => {
    const { pale } = openedBy(LIFE, [SPLIT, { kind: "path", gene: "D" }], ALL);
    expect([...pale].sort()).toEqual(["B", "C"]);
  });

  it("says what was added in sentences and in the caption", () => {
    const opened = openedBy(LIFE, [SPLIT], ALL);
    expect(openedSentences(opened).join(" ")).toContain("Opened: Split of ONE at 20.");
    expect(openedSentences(opened).join(" ")).toContain("Ensembl’s record passes A to C between releases 19 and 20.");
    expect(openedCaption(opened)).toBe("Opened under it, in thin lines: split of ONE at 20.");
    expect(openedCaption(openedBy(LIFE, [], ALL))).toBe("");
  });
});

describe("the layout of an opened drawing", () => {
  const steps: Step[] = [SPLIT, MERGE, { kind: "merge", gene: "C", release: 20 }];
  const placeOf = (mark: LifeMark) =>
    mark.type === "text" ? [mark.x, mark.y, mark.text] : JSON.stringify({ ...mark, opacity: undefined });

  it("moves no mark of the drawing it opens, at any width", () => {
    for (const width of [1200, 700, 358]) {
      const base = closed(width);
      const node = (mark: LifeMark) => mark.of?.startsWith("node:") ?? false;
      const opened = withOpened(base, openedBy(LIFE, steps, ALL), { ...FRAME, live: true });
      const kept = new Set(opened.marks.map((mark) => JSON.stringify(placeOf(mark))));
      const moved = base.marks.filter((mark) => !node(mark) && !kept.has(JSON.stringify(placeOf(mark))));
      expect(moved, String(width)).toEqual([]);
      expect(opened.height).toBeGreaterThan(base.height);
      // Each part under the one before it, and no word on another.
      const boxes = opened.boxes.filter(({ y0 }) => y0 > base.height);
      const meeting = boxes.filter((a, i) =>
        boxes.some((b, k) => k > i && a.x0 + 3 < b.x1 - 3 && b.x0 + 3 < a.x1 - 3 && a.y0 + 2 < b.y1 && b.y0 + 2 < a.y1),
      );
      expect(meeting, String(width)).toEqual([]);
    }
  });

  it("writes at each split and merge how many more there are, and once they are drawn, what closes them", () => {
    const text = (steps: readonly Step[], live: boolean) => {
      const { marks } = withOpened(closed(), openedBy(LIFE, steps, ALL), { ...FRAME, live });
      return said(marks.filter((mark) => mark.of?.startsWith("node:")));
    };
    expect(said(closed().marks)).toEqual(expect.arrayContaining(["2 more from this split", "2 more merged here"]));
    expect(text([], true)).toEqual(["2 more from this split", "2 more merged here"]);
    expect(text([SPLIT], true)).toEqual(["close this split", "2 more merged here"]);
    // A saved picture says what is drawn, and nothing of a press.
    expect(text([SPLIT], false)).toEqual(["split into 3", "2 more merged here"]);
  });

  it("holds room for how many more there are where only the api can tell, and parts the lines that cross it", () => {
    // H goes on through its own split: the record's count may hold H itself.
    const on = around("H", [1, 30], [["ONE", 1, 30]], [[20, [], ["B", "C"]]]);
    const life = {
      ...LIFE,
      query: "H",
      lanes: [laneOf(on.life, "path", { names: namesOf(on.life, null, null) }), lane("B")],
      links: [link(0, 1, 2, 0)],
    };
    const known = { ...ALL, genes: new Map([...ALL.genes, ["H", on]]) };
    const bands = [
      { assembly: 1, name: "one", first: 1, last: 21 },
      { assembly: 2, name: "two", first: 22, last: 30 },
    ];
    const frame = { releases: RELEASES, bands };
    const base = layoutLife(life, { width: 1200, ...frame });
    expect(said(base.marks)).toContain("more from this split");
    const { marks } = withOpened(base, openedBy(life, [], known), { ...frame, live: true });
    const words = marks.find((mark) => mark.type === "text" && mark.text === "1 more from this split");
    if (words?.type !== "text") throw new Error(said(marks).join(", "));
    const crossed = marks.filter(
      (mark) =>
        mark.type === "line" &&
        mark.role === "assembly" &&
        mark.x1 > words.x &&
        mark.x1 < words.x + widthOf(words.text, words.role) &&
        mark.y1 < words.y - 4 &&
        mark.y2 > words.y - 4,
    );
    expect(crossed).toEqual([]);
  });

  it("has a cross at the words of a part, which a saved picture has not", () => {
    const opened = openedBy(LIFE, [SPLIT], ALL);
    const live = withOpened(closed(), opened, { ...FRAME, live: true });
    expect(marksOf(live).filter((mark) => mark.role === "close")).toHaveLength(2);
    const cross = live.points.find(({ note }) => note?.title === "Split of ONE at 20");
    expect(cross?.press && "close" in cross.press ? cross.press.close : null).toEqual([SPLIT]);
    expect(marksOf(withOpened(closed(), opened, FRAME)).filter((mark) => mark.role === "close")).toEqual([]);
  });

  it("marks with a plus what a press opens more of, until it is open, and never in a saved picture", () => {
    const signed = (steps: readonly Step[], live = true) => {
      const { marks } = withOpened(closed(), openedBy(LIFE, steps, ALL), { ...FRAME, live });
      return new Set(marks.flatMap((mark) => (mark.role === "more" ? [mark.of] : [])));
    };
    expect([...signed([])]).toEqual(expect.arrayContaining(["lane:0", "lane:1"]));
    const opened = signed([{ kind: "ids", gene: "A" }]);
    expect(opened.has("lane:0")).toBe(false);
    expect(opened.has("lane:1")).toBe(true);
    expect(signed([], false).size).toBe(0);
  });

  it("names whose split it is where the splits of several genes go down one line", () => {
    const three = { ...LIFE, lanes: [lane("A"), lane("E"), lane("C")], links: [link(0, 2, 2, 1), link(1, 2, 3, 1)] };
    const { marks } = layoutLife(three, { width: 1200, ...FRAME });
    expect(said(marks)).toEqual(expect.arrayContaining(["2 more from the split of A", "3 more from the split of E"]));
  });

  it("titles an opened part in the longest words that leave the cross room in the frame", () => {
    const ids = openedBy(LIFE, [{ kind: "ids", gene: "A" }], { ...ALL, ids: new Map([["A", []]]) });
    const title = (width: number) =>
      said(marksOf(withOpened(closed(width), ids, { ...FRAME, live: true }))).find((text) =>
        text.startsWith("Gene IDs of"),
      );
    expect(title(1200)).toMatch(/^Gene IDs of \w+ in other databases/);
    expect(title(230)).toMatch(/^Gene IDs of \w+(: none)?$/);
  });

  it("gives every point a key of its own, also where a step is taken twice", () => {
    const { points } = withOpened(closed(), openedBy(LIFE, steps, ALL), { ...FRAME, live: true });
    expect(new Set(points.map(({ key }) => key)).size).toBe(points.length);
  });

  it("is the drawing itself where nothing is known of it", () => {
    const base = closed();
    expect(withOpened(base, null, FRAME)).toBe(base);
    const { marks, added } = withOpened(base, openedBy(LIFE, [], NOTHING), { ...FRAME, live: true });
    expect(added).toEqual([]);
    expect(marks).toEqual(base.marks);
  });

  it("holds one step to be one, however it was written", () => {
    expect(sameStep(SPLIT, { ...SPLIT })).toBe(true);
    expect(sameStep(SPLIT, MERGE)).toBe(false);
  });
});
