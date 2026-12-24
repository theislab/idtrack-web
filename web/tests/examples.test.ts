// The site's examples (lib/examples.ts): the generated copy is the api's files; a graph other than the one they were
// checked on gets none; each recorded answer is the answer its example says.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { generated } from "../scripts/examples";
import type { ConversionResult, GeneLife } from "../src/api/types";
import { exampleOrganism, examplesOf, followedIn, parametersOf, plainOf, type Example } from "../src/lib/examples";
import { recordedAnswers } from "../src/lib/recordedAnswers";
import { ensemblSpecies, speciesOf } from "../src/lib/otherOrganism";
import stated from "../src/generated/docs/facts.json";
import file from "../src/generated/examples.json";
import { description, fixture } from "./fixtures";

const GRAPHS = Object.entries(file.organisms).map(([organism, data]) => ({
  organism,
  content_digest: data.checked_on,
}));

/** What the api's data say of the answer of an organism's example: the pages hold it of those they draw alone. */
function answerOf(organism: string, key: string): { status: string; targets: string[] } {
  const own = new URL(`../../api/idtrack_web_api/example_data/${organism}.json`, import.meta.url);
  const { conversions } = JSON.parse(readFileSync(own, "utf8")) as {
    conversions: Record<string, { answer: { status: string; targets: string[] } }>;
  };
  const answer = conversions[key]?.answer;
  if (!answer) throw new Error(`no example ${key} of ${organism}`);
  return answer;
}

/** The conversions a graph's pages may show before they ask. */
function shownFirst(graph: (typeof GRAPHS)[number]): Example[] {
  const examples = examplesOf(graph);
  return [
    ...(examples.convert ? [examples.convert.example] : []),
    ...examples.explore,
    ...(examples.apiFirst ? [examples.apiFirst.first, ...examples.apiFirst.releaseChanges.map((c) => c.then)] : []),
  ];
}

const bestTargets = (result: ConversionResult): string[] =>
  result.candidates.filter((c) => c.best).map((c) => c.target);

describe("the examples' file", () => {
  it("is the api's files, made by its script", async () => {
    const target = new URL("../src/generated/examples.json", import.meta.url);
    expect(readFileSync(target, "utf8")).toBe(await generated());
  });

  it("holds the five organisms, each with one for every way of working, a first request and placeholders", () => {
    expect(GRAPHS).toHaveLength(5);
    for (const graph of GRAPHS) {
      const examples = examplesOf(graph);
      expect(examples.convert?.toTry, graph.organism).toHaveLength(5);
      expect(examples.convert?.beside.length, graph.organism).toBeGreaterThanOrEqual(4);
      expect(examples.explore.length, graph.organism).toBeGreaterThanOrEqual(3);
      expect(examples.apiFirst, graph.organism).not.toBeNull();
      expect(examples.names.length, graph.organism).toBeGreaterThan(0);
      for (const shown of Object.values(examples.placeholders).flat()) expect(shown).not.toBe("");
    }
  });

  it("gives every organism the home's three questions, each read at a release", () => {
    for (const graph of GRAPHS) {
      const { home } = examplesOf(graph);
      expect(home, graph.organism).toHaveLength(3);
      for (const { shows, ...question } of home) {
        expect(question.from_release, `${graph.organism} ${question.key}`).not.toBeNull();
        expect(shows).toMatch(/^\S.*[^.]$/);
      }
    }
  });

  it("names the gene the home's picture follows, the recorded one for human", () => {
    for (const { organism } of GRAPHS) expect(followedIn(organism)?.databases.length, organism).toBeGreaterThan(0);
    const recorded = JSON.parse(fixture("homo_sapiens", "gene_renamed").raw) as GeneLife;
    expect(recorded.gene.replace(/\.\d+$/, "")).toBe(followedIn("homo_sapiens")?.gene);
    expect(followedIn("danio_rerio")).toBeNull();
  });

  it("gives human the lists, the two lists with both releases, and the identifiers whose answer a release changes", () => {
    const human = examplesOf(description("homo_sapiens"));
    expect(human.explore).toHaveLength(6);
    expect(human.lists).toHaveLength(3);
    for (const list of human.lists) expect(list.identifiers.length).toBeGreaterThan(20);
    expect(human.pair?.a).toHaveLength(human.pair?.b.length ?? 0);
    expect(human.pair?.from_release_a).toBeLessThan(human.pair?.from_release_b ?? 0);
    expect(human.apiFirst?.releaseChanges.length).toBeGreaterThan(0);
    for (const { then, now } of human.apiFirst?.releaseChanges ?? []) {
      // One identifier, asked with the release of its data and without it: the answers differ.
      expect(now.identifier).toBe(then.identifier);
      expect(then.from_release).not.toBeNull();
      expect(now.from_release).toBeNull();
      expect(answerOf("homo_sapiens", now.key).targets).not.toEqual(answerOf("homo_sapiens", then.key).targets);
    }
  });
});

describe("a graph's examples", () => {
  it("are none for a graph of other content, whose fields show the organism's plain name", () => {
    const other = examplesOf({ organism: "homo_sapiens", content_digest: "0".repeat(64) });
    expect({ ...other, placeholders: null }).toEqual({
      convert: null,
      explore: [],
      apiFirst: null,
      home: [],
      lists: [],
      pair: null,
      names: [],
      placeholders: null,
    });
    const plain = plainOf("homo_sapiens");
    expect(other.placeholders.identifier).toBe(plain?.identifier);
    expect(other.placeholders.list).toEqual([plain?.identifier, plain?.gene]);
    // A graph without a digest is of unknown content; an organism without a file has nothing to show; no graph neither.
    expect(examplesOf({ organism: "homo_sapiens", content_digest: null }).explore).toEqual([]);
    for (const graph of [null, { organism: "danio_rerio", content_digest: null }])
      expect(examplesOf(graph).placeholders).toEqual({ identifier: "", list: [], name: "", gene: "" });
  });

  it("stand on one page each: no identifier of *Convert*, *A gene or name* or *How IDs change* on two of them", () => {
    for (const graph of GRAPHS) {
      const { convert, explore, names } = examplesOf(graph);
      const shown = [
        ...(convert ? [convert.example, ...convert.toTry] : []).map(({ identifier }) => identifier),
        ...explore.map(({ identifier }) => identifier),
        ...names.map(({ name }) => name),
      ];
      expect(new Set(shown).size, graph.organism).toBe(shown.length);
      // Nor two of one kind of change.
      expect(new Set(explore.map(({ label }) => label)).size, graph.organism).toBe(explore.length);
    }
  });

  it("are asked by their own request, everything else at its default", () => {
    const [first] = examplesOf(description("homo_sapiens")).explore;
    if (!first) throw new Error("no example");
    expect(parametersOf(first)).toMatchObject({
      identifier: first.identifier,
      fromRelease: first.from_release,
      toRelease: first.to_release,
      finalDatabase: first.to_database,
    });
  });

  it("have a recorded answer each, which is the answer the example says", async () => {
    for (const graph of GRAPHS) {
      const recorded = await recordedAnswers(graph);
      const answers = recorded?.answers;
      expect(recorded?.name.arguments.name).toBe(examplesOf(graph).names[0]?.name);
      expect(recorded?.name.matches.length).toBeGreaterThan(0);
      const shown = shownFirst(graph);
      expect(new Set(Object.keys(answers ?? {})), graph.organism).toEqual(new Set(shown.map((e) => e.key)));
      for (const example of shown) {
        const result = answers?.[example.key];
        if (!result) throw new Error(`no answer of ${graph.organism} ${example.key}`);
        expect(result.query_id).toBe(example.identifier);
        const said = answerOf(graph.organism, example.key);
        expect(result.status, example.key).toBe(said.status);
        expect(bestTargets(result).sort(), example.key).toEqual([...said.targets].sort());
        // The path is drawn from it.
        if (result.candidates.length) expect(result.path, example.key).not.toBeNull();
      }
    }
  });

  it("have no recorded answer on another graph", async () => {
    expect(await recordedAnswers({ organism: "homo_sapiens", content_digest: "0".repeat(64) })).toBeNull();
    expect(await recordedAnswers({ organism: "danio_rerio", content_digest: "0".repeat(64) })).toBeNull();
  });
});

describe("an organism named by what is held or typed", () => {
  it("is the first of the files' order that the server holds, else the first it holds", () => {
    expect(exampleOrganism(["sus_scrofa", "homo_sapiens"])).toBe("homo_sapiens");
    expect(exampleOrganism(["danio_rerio"])).toBe("danio_rerio");
    expect(plainOf("danio_rerio")).toBeNull();
  });

  it("is read from the species part of an Ensembl ID", () => {
    const species = speciesOf(GRAPHS.map((g) => g.organism));
    expect(species.size).toBe(GRAPHS.length);
    for (const graph of GRAPHS)
      expect(species.get(ensemblSpecies(plainOf(graph.organism)?.gene ?? "") ?? "")).toBe(graph.organism);
    expect(speciesOf(["danio_rerio"]).size).toBe(0);
  });
});

describe("an identifier the documentation converts too", () => {
  it("is read there at a release its examples read it at, with the same status", () => {
    interface Stated {
      request?: { organism: string; identifier: string; from_release?: string; to_release?: string };
      status?: string;
    }
    const conversions = file.organisms.homo_sapiens.conversions as unknown as Record<string, Omit<Example, "key">>;
    const offered = Object.entries(conversions).map(([key, one]) => ({ key, ...one }));
    const both = (stated.facts as Stated[]).flatMap(({ request, status }) => {
      if (!request || request.to_release !== undefined) return [];
      const same = offered.filter((e) => e.identifier === request.identifier && e.to_release === null);
      return same.length ? [{ request, status, same }] : [];
    });
    expect(both.length).toBeGreaterThan(4);
    for (const { request, status, same } of both) {
      const from = request.from_release === undefined ? null : Number(request.from_release);
      const example = same.find((e) => e.from_release === from);
      // Without a release each text may say more than an example does.
      if (from === null && !example) continue;
      const said = example && answerOf(request.organism, example.key).status;
      expect({ ...request, status: said }).toEqual({ ...request, status });
    }
  });
});
