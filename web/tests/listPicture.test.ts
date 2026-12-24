// The signature of a list's plate: its Key names the marks it holds and no other, its claim is one line, and its picture
// holds every name with its gene of today, or, of a long list, its outline.
import { describe, expect, it } from "vitest";
import type { ConversionResult } from "../src/api/types";
import { headMarks } from "../src/components/batch/headMarks";
import { listKeyOf } from "../src/components/batch/listKey";
import { pictureOfList } from "../src/components/batch/pictureOfList";
import { releaseScale } from "../src/components/figure/releases";
import recorded from "../src/generated/example_answers/homo_sapiens.list.json" with { type: "json" };
import { answeredOf } from "../src/lib/list/outcome";
import { foundOf } from "../src/lib/list/date";
import { namesOf, plateClaim } from "../src/lib/list/plate";
import type { ListRun } from "../src/lib/list/run";
import { datesOf } from "../src/lib/releaseDates";
import { description, releasesResponse } from "./fixtures";

const human = description("homo_sapiens");
const results = recorded.results as unknown as ConversionResult[];
const answers = new Map(results.map((r) => [r.query_id, answeredOf(r)]));
const noun = { one: "name", many: "names" };

function pictureFor(more: readonly string[] = [], of: readonly string[] = [...answers.keys()]) {
  const identifiers = [...of, ...more];
  const run: ListRun = {
    id: "x",
    organism: "homo_sapiens",
    list: { name: "table 2.csv", identifiers, table: null, lines: null },
    ask: { from: "76-90", to: null, database: null, source: null, inference: true },
    date: null,
    state: "done",
    answers,
    answered: answers.size,
    different: identifiers.length,
    waiting: null,
    asked: null,
    searched: 0,
    full: null,
    error: null,
    requests: [],
    digest: null,
    to: 116,
    at: "2026-12-23T08:00:00Z",
    chosen: {},
    more: [],
    shown: null,
    adding: null,
    again: null,
    renewed: false,
  };
  const found = new Map([...foundOf(recorded.dating), ...more.map((id) => [id, [[60, 116]] as const] as const)]);
  return pictureOfList(
    {
      run,
      rows: namesOf(identifiers, found).map((name) => ({ name, row: answers.get(name.id) ?? null })),
      noun,
      band: { first: 76, last: 90, words: "August 2014 to August 2017" },
      fits: null,
      heads: { given: "In your list", name: "Name now", id: "Gene ID" },
      to: 116,
      long: more.length > 0,
      ways: "today",
      others: false,
    },
    {
      description: human,
      dates: datesOf(releasesResponse()),
      title: "A list from 2014 to 2017. Today 30 of 30 names lead to one gene each.",
      version: null,
      site: "https://example.org",
    },
  );
}

const texts = (svg: string) => [...svg.matchAll(/<text\b[^>]*>([^<]*)<\/text>/g)].map((m) => m[1] ?? "");

describe("the picture of a list", () => {
  it("has a row for each name, with its gene's name and ID, under the rule and its date", async () => {
    const said = texts((await pictureFor().draw("")).svg);
    for (const [id, { best }] of answers) {
      expect(said).toContain(id);
      for (const { gene, name } of best.length === 1 ? best : []) {
        expect(said).toContain(gene);
        if (name) expect(said).toContain(name);
      }
    }
    for (const words of ["August 2014 to August 2017", "In your list", "Name now", "GRCh38", "all 30"])
      expect(said).toContain(words);
    expect(said.at(-2)).toMatch(
      /^Human · read at releases 76 to 90 · converted to release 116 · IDTrack · graph \w{8}$/,
    );
  });

  it("is lower for a long list than its rows would be, and says how many names its outline has", async () => {
    const more = Array.from({ length: 900 }, (_, i) => `NAME${String(i)}`);
    const { svg, height } = await pictureFor(more).draw("");
    expect(height).toBeLessThan(700);
    expect(texts(svg).join(" ")).toMatch(/9\d\d names appeared or ended/);
    expect(texts(svg)).not.toContain("NAME1");
    expect(svg).toContain('opacity="0.45"');
  });

  it("is saved under the list's name, and its caption is the page's title, the claim and the Methods sentence", async () => {
    const picture = pictureFor();
    expect(picture.name).toBe("idtrack_table_2_ensembl116");
    expect(await picture.caption()).toMatch(
      /^A list from 2014 to 2017\. .+ Green while a release has the name, blue .+ today\. With IDTrack \[ref\], we converted 30 gene names of Homo sapiens, read/,
    );
  });
});

describe("the Key of a list", () => {
  const keyOf = (over: Partial<Parameters<typeof listKeyOf>[0]>) =>
    listKeyOf(
      { noun, lanes: true, others: false, ways: null, band: false, fits: false, outline: false, sum: false, ...over },
      human,
    );

  it("names what the plate holds, in one order, and nothing else", () => {
    expect(keyOf({}).map(({ key }) => key)).toEqual(["found", "assembly"]);
    expect(keyOf({ lanes: false, outline: true, band: true }).map(({ key }) => key)).toEqual([
      "outline",
      "read",
      "assembly",
    ]);
    const all = keyOf({ others: true, ways: "at 100", fits: true, sum: true });
    expect(all.map(({ text }) => text)).toEqual([
      "the releases at which its gene has the name, in any database",
      "the releases at which the name is another gene’s",
      "on to its gene at 100",
      "how many of the names each release has",
      "the releases the names fit",
      "another assembly",
    ]);
    // Each has the drawing's own mark beside it.
    for (const { marks } of all) expect(marks.length).toBeGreaterThan(0);
  });

  it("names the line of the sum where a plate draws it: over two names or more that are dated", async () => {
    const sum = "how many of the names each release has";
    const [one = "", two = ""] = answers.keys();
    expect(texts((await pictureFor([], [one, two]).draw("")).svg)).toContain(sum);
    expect(texts((await pictureFor([], [one]).draw("")).svg)).not.toContain(sum);
  });

  it("names no mark that the head of a plate does not hold, and every one that it does", () => {
    const releases = human.releases;
    const scale = releaseScale(releases, 200, 900);
    const plain = { height: 60, fits: null, curve: null, heights: [], heads: null, releases };
    const entries = (over: object) => [
      ...new Set(headMarks({ width: 1232, gutter: 200, scale }, { ...plain, ...over }).flatMap((m) => m.entry ?? [])),
    ];
    expect(entries({})).toEqual([]);
    expect(entries({ curve: { sum: releases.map(() => 1), of: 2 } })).toEqual(["sum"]);
    expect(entries({ fits: { first: 76, last: 90, words: "These names fit 2014 to 2017" } })).toEqual(["bracket"]);
  });

  it("goes with a claim of at most fourteen words", () => {
    for (const there of [null, "today", "at 100"])
      for (const others of [false, true])
        expect(plateClaim(noun, there, others).split(" ").length).toBeLessThanOrEqual(14);
  });
});
