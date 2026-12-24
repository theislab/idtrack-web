import { describe, expect, it } from "vitest";
import { assemblyBands } from "../src/lib/assemblyBands";
import { stableId } from "../src/lib/path/steps";
import { joinedRuns, lifeOfAnswer, lifeOfGene, TIED_MOST, type LifeModel, type Run } from "../src/lib/life/model";
import { lifeSentences, lifeTitle, lifeCaption, endName } from "../src/lib/life/words";
import { captionOf, lifeKeyOf } from "../src/lib/life/key";
import { layoutLife } from "../src/lib/life/layout";
import { description } from "./fixtures";
import { answer, answers, genePage } from "./lives";

const lives = answers.flatMap(([name, result]) => {
  const life = lifeOfAnswer(result);
  return life ? [{ name, result, life }] : [];
});

const life = (name: string): LifeModel => {
  const made = lifeOfAnswer(answer(name));
  if (!made) throw new Error(`no life of ${name}`);
  return made;
};

const listed = (life: LifeModel, lane: number, release: number) =>
  life.lanes[lane]?.active.some(([a, b]) => a <= release && release <= b) ?? false;

describe("the life of an answer", () => {
  it("is drawn for every answer that stands for a gene, and for no other", () => {
    for (const [name, result] of answers) {
      const drawn = lifeOfAnswer(result) !== null;
      // A string that is recorded without a gene (`change` null) has no life to draw either.
      const geneless = result.status === "unresolved" && result.change === null;
      expect(drawn, name).toBe(!geneless && !["not_found", "unknown_version", "error"].includes(result.status));
    }
  });

  it("ends in the genes the answer returns, each by the name the answer gives it", () => {
    for (const { name, result, life } of lives) {
      const best = result.candidates.filter((c) => c.best);
      expect(life.returned, name).toBe(new Set(best.map((c) => c.gene)).size);
      const ends = life.lanes.flatMap((lane) => lane.ends.map((end) => ({ lane, end })));
      for (const { lane, end } of ends) {
        const candidate = result.candidates[end.candidate];
        expect(candidate?.best, name).toBe(true);
        expect(end.target, name).toBe(candidate?.target);
        expect(lane.gene, name).toBe(stableId(candidate?.gene ?? ""));
      }
      const genes = new Set(ends.map(({ lane }) => lane.gene));
      expect(genes.size + (best.length ? life.more.tied : 0), name).toBe(life.returned);
    }
  });

  it("names the mark of a single answer as its headline does", () => {
    for (const { name, result, life } of lives) {
      const best = result.candidates.filter((c) => c.best);
      const lane = life.lanes.find((l) => l.ends.length);
      if (best.length === 1 && lane) expect(endName(lane), name).toBe(best[0]?.target);
    }
  });

  it("follows a gene only where Ensembl lists it, along its own history", () => {
    for (const { name, life } of lives)
      life.lanes.forEach((lane, i) => {
        for (const stretch of lane.followed)
          if (stretch.by === "recorded")
            for (const release of [stretch.from, stretch.to])
              expect(listed(life, i, release), `${name} ${lane.gene} at ${String(release)}`).toBe(true);
      });
  });

  it("reads the identifier on a gene at a release that lists it", () => {
    for (const { name, life } of lives)
      life.lanes.forEach((lane, i) => {
        if (lane.read !== null) expect(listed(life, i, lane.read), `${name} ${lane.gene}`).toBe(true);
      });
  });

  it("joins two genes only where each is listed at its end of a recorded or an inferred link", () => {
    for (const { name, life } of lives)
      for (const link of life.links) {
        expect(link.from, name).not.toBe(link.to);
        if (link.kind !== "recorded" && link.kind !== "shared") continue;
        expect(listed(life, link.from, link.left), `${name} left ${String(link.left)}`).toBe(true);
        expect(listed(life, link.to, link.entered), `${name} entered ${String(link.entered)}`).toBe(true);
      }
  });

  it("says a shared identifier that is a number with the database it is an ID in", () => {
    const through = new Set(lives.flatMap(({ life }) => life.links.flatMap((l) => (l.through ? [l.through] : []))));
    expect([...through].filter((said) => /^[\d.:]+$/.test(said))).toEqual([]);
    expect([...through].some((said) => /^[A-Z]\w+ \d+$/i.test(said))).toBe(true);
  });

  it("holds every lane once and draws no more than its bounds", () => {
    for (const { name, life } of lives) {
      const genes = life.lanes.map((l) => l.gene);
      expect(new Set(genes).size, name).toBe(genes.length);
      expect(life.lanes.filter((l) => l.ends.length).length, name).toBeLessThanOrEqual(TIED_MOST);
    }
  });

  it("goes back in time where the release asked is the earlier", () => {
    const back = life("merged_back_shared_identifier");
    expect(back.asked).toBeLessThan(back.read?.release ?? 0);
    for (const link of back.links) expect(link.entered).toBeLessThanOrEqual(link.left);
  });

  it("marks what is asked on every gene that carried it, and calls it a name only where it was one", () => {
    const tie = life("tie_entry_genes");
    expect(tie.lanes.length).toBeGreaterThan(1);
    for (const lane of tie.lanes) expect(lane.names.some((n) => n.asked)).toBe(true);
    for (const { name, life } of lives)
      for (const run of life.lanes.flatMap((l) => l.names)) {
        for (const [a, b] of run.named) {
          expect(a, name).toBeGreaterThanOrEqual(run.from);
          expect(b, name).toBeLessThanOrEqual(run.to);
        }
        if (!run.asked) expect(run.named, name).toEqual([[run.from, run.to]]);
        if (run.now) expect(run.named.length, name).toBeGreaterThan(0);
      }
  });

  it("draws what is asked wherever it stands for a gene, and apart where it is only a synonym", () => {
    const at = (runs: readonly Run[]) => runs.flatMap(([a, b]) => Array.from({ length: b - a + 1 }, (_, i) => a + i));
    const spans = (runs: readonly { from: number; to: number }[]) => at(runs.map((r): Run => [r.from, r.to]));
    let thin = 0;
    for (const { name, result, life } of lives)
      for (const lane of life.lanes) {
        const runs = result.path?.lives.find((l) => l.gene === lane.gene);
        const asked = lane.names.filter((n) => n.asked);
        if (!runs || !asked.length) continue;
        const symbol = at(asked.flatMap((n) => n.named));
        const beside = at(runs.synonym).filter((r) => !symbol.includes(r));
        expect(spans(asked.filter((n) => n.synonym)).sort(), name).toEqual(beside.sort());
        expect(new Set(spans(asked)), name).toEqual(new Set([...at(runs.asked), ...symbol]));
        thin += beside.length;
      }
    expect(thin).toBeGreaterThan(0);
  });

  it("gives a name the same extent at whatever release it was read", () => {
    const names = (of: string) =>
      life(of).lanes.map((l) => [l.gene, l.names.map((n) => [n.name, n.from, n.to, n.synonym])]);
    expect(answer("became_former_symbol").read_at).not.toEqual(answer("became_renamed").read_at);
    expect(names("became_former_symbol")).toEqual(names("became_renamed"));
    const [lane] = life("became_renamed").lanes;
    const asked = lane?.names.filter((n) => n.asked) ?? [];
    expect(asked.map((n) => n.synonym)).toEqual([false, true]);
    expect(asked[1]?.from).toBe((asked[0]?.to ?? 0) + 1);
    expect(joinedRuns(asked.map((n): Run => [n.from, n.to]))).toHaveLength(1);
  });

  it("calls a lane by the gene ID asked, without a name for it", () => {
    const own = life("replaced_back");
    expect(own.lanes.filter((l) => l.asked).map((l) => l.gene)).toEqual([own.query]);
    for (const lane of own.lanes) expect(lane.names.some((n) => n.asked)).toBe(false);
  });

  it("draws the gene to its own end where nothing is returned", () => {
    const none = life("backward_unresolved");
    expect(none.returned).toBe(0);
    expect(none.links).toEqual([]);
    expect(none.lanes.some((l) => l.read !== null)).toBe(true);
    expect(lifeTitle(none)).toContain("has no gene at");
  });

  it("draws the candidate a reader chose, whatever its place in the list", () => {
    const result = answer("split_back");
    const last = result.candidates.length - 1;
    const gene = stableId(result.candidates[last]?.gene ?? "");
    expect(lifeOfAnswer(result)?.lanes.some((l) => l.gene === gene)).toBe(false);
    expect(lifeOfAnswer(result, last)?.lanes.some((l) => l.gene === gene)).toBe(true);
  });
});

describe("the words of a life", () => {
  it("say in a headline of one sentence what became of the identifier", () => {
    expect(lifeTitle(life("became_same_before_today"))).toMatch(/^GNB2L1, read at release \d+, is still GNB2L1 at 70$/);
    expect(lifeTitle(life("tie_entry_genes"))).toMatch(/^MAT1, read at release .+, is two genes at 116$/);
    // Read at the release asked, the release is said once.
    expect(lifeTitle(life("tp53"))).toBe("TP53 at release 116");
    expect(lifeTitle(life("became_former_symbol"))).toBe("GNB2L1 is RACK1 at release 116");
    expect(lifeTitle(life("became_gene_id"))).toBe("ENSG00000141510 is TP53 at release 116");
    expect(lifeTitle(life("symbol_ins_to_hgnc"))).toBe("INS in HGNC Symbol at release 116");
    expect(lifeTitle(life("no_target_split_other_genes"))).toMatch(/ has no entry in the database asked at 116$/);
    for (const { name, life } of lives) expect(lifeTitle(life).split(" ").length, name).toBeLessThanOrEqual(18);
  });

  it("name every gene drawn and every link, and no gene that is not drawn", () => {
    for (const { name, life } of lives) {
      const text = lifeSentences(life).join(" ");
      for (const lane of life.lanes) expect(text, `${name} ${lane.gene}`).toContain(lane.gene);
      for (const link of life.links) if (link.through) expect(text, name).toContain(link.through);
      const said = text.match(/ENS[A-Z]*G\d{11}/g) ?? [];
      const drawn = new Set([...life.lanes.map((l) => l.gene), life.query.replace(/\..*/, "")]);
      for (const gene of said) expect(drawn.has(gene), `${name} says ${gene}`).toBe(true);
    }
  });

  it("tell the path to several entries of one gene once", () => {
    const several = lives.filter(({ life }) => life.returned === 1 && life.entries > 1);
    expect(several.length).toBeGreaterThan(0);
    for (const { name, life } of several) {
      const said = lifeSentences(life);
      expect(said[0], name).toMatch(/^IDTrack returns .+ entries of one gene\.$/);
      expect(said.filter((sentence) => sentence.startsWith(`At release ${String(life.asked)}`)).length, name).toBe(1);
    }
  });

  it("give a caption that names each stroke the picture holds", () => {
    const drawn = life("kind_shared_identifier_long");
    const graph = description("homo_sapiens");
    const key = lifeKeyOf(
      layoutLife(drawn, { width: 1232, releases: graph.releases, bands: assemblyBands(graph) }).marks,
    );
    const caption = lifeCaption(drawn, { organism: "human", idtrack: "0.2.0", marks: captionOf(key) });
    expect(caption).toContain("CCDS4633.1 (human) read at Ensembl release");
    expect(caption).toContain("otted blue line, inferred link");
    expect(caption).not.toContain("dashed");
    // Each stroke in the words its Key has for it.
    for (const { called, text } of key) if (called !== undefined) expect(caption).toContain(text);
  });
});

describe("the life of a gene's page", () => {
  const own = lifeOfGene(genePage);

  it("stands between the genes it comes from and those it passes to", () => {
    expect(own?.lanes.find((l) => l.role === "path")?.gene).toBe(genePage.gene);
    expect(own?.read).toBeNull();
    for (const link of own?.links ?? []) {
      expect(link.followed).toBe(false);
      expect(link.from).toBeLessThan(link.to);
    }
  });

  it("says its releases in its headline", () => {
    expect(own ? lifeTitle(own) : "").toContain(genePage.gene);
  });
});
