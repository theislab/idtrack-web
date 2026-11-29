// The rules of the Method page's play and figures: the answer played is chosen by one stated rule over each graph's
// showcase (the human, pig and mouse graphs each hold one; the two macaques fall back to each act's own case); each
// act of the plate draws what the api's answer holds and nothing else; the play's whole length stays within 14 s; the
// window fitted to a path, the last steps of an answer laid out from the api's path, and IDTrack's meanings read for a
// person.
import { describe, expect, it } from "vitest";
import type { ConversionResult } from "../src/api/types";
import { holdsStage, showcaseCase } from "../src/lib/method/cases";
import {
  ACT_GAP_MS,
  ACTS,
  actLine,
  actsOf,
  bridgeOf,
  lacking,
  lackingLine,
  lineText,
  playOrder,
} from "../src/lib/method/play";
import { firstSentence, readerText } from "../src/lib/method/readerText";
import { actPlaces } from "../src/lib/method/stageActs";
import { lineageOf } from "../src/lib/path/lineage";
import { DRAW_MAX_MS, penTiming } from "../src/lib/motion";
import { pythonFloat } from "../src/lib/numbers";
import { convolution, journeySteps } from "../src/lib/path/steps";
import { readVocabulary } from "../src/lib/vocabulary";
import { description, SHOWCASE_ORGANISMS, showcaseOf, vocabularyResponse } from "./fixtures";

/** The answers of a showcase that pass every act: those a play plays first (`playOrder`). */
const playable = (showcase: Parameters<typeof playOrder>[0]) => playOrder(showcase).filter((p) => !p.lacks.length);

const v = readVocabulary(vocabularyResponse());

/** Every answer of a showcase, each identifier once (its cases, then its journeys). */
function answersOf(organism: string): ConversionResult[] {
  const s = showcaseOf(organism);
  const seen = new Set<string>();
  return [...s.cases, ...s.journeys].flatMap((item) => {
    const r = item.result;
    if (!r || seen.has(r.query_id)) return [];
    seen.add(r.query_id);
    return [r];
  });
}

describe("the answer played", () => {
  const CHOSEN: Record<string, string | null> = {
    homo_sapiens: "ENSG00000212867",
    sus_scrofa: "ENSSSCG00000053508",
    mus_musculus: "ENSMUSG00000093913",
    macaca_mulatta: null,
    macaca_fascicularis: null,
  };

  it("is, per graph, the most convoluted answer whose best path takes a bridge, passes a split or merge, among two or more candidates", () => {
    for (const organism of SHOWCASE_ORGANISMS) {
      const all = answersOf(organism);
      const fits = playable(showcaseOf(organism));
      expect(fits[0]?.result.query_id ?? null, organism).toBe(CHOSEN[organism]);
      // The three conditions, read from the answer's own fields, and nothing else decides who fits.
      for (const r of all) {
        const steps = journeySteps(r);
        const holds =
          steps.some((s) => s.kind === "bridge_near") &&
          steps.some((s) => s.kind === "history" && ["split", "merge", "split_and_merge"].includes(s.reason)) &&
          r.candidates.length >= 2;
        expect(lacking(r).length === 0, `${organism} ${r.query_id}`).toBe(holds);
        expect(fits.some((p) => p.result.query_id === r.query_id)).toBe(holds);
      }
      // The order is the site's one measure: no answer that fits is more convoluted than the one played.
      const first = fits[0];
      if (first)
        for (const p of fits) expect(convolution(p.result).total).toBeLessThanOrEqual(convolution(first.result).total);
    }
  });
});

describe("the Bridge act's line", () => {
  const line = (organism: string, id: string) => {
    const found = playable(showcaseOf(organism)).find((p) => p.result.query_id === id);
    if (!found) throw new Error(`${organism} ${id} is not played`);
    return lineText(actLine("bridge", found.result, v));
  };
  it("counts only the history steps after the far bridge, never the bridge's own two steps", () => {
    // Human and mouse: nothing of Ensembl's history follows the bridge, so the line ends at its verdict.
    expect(line("homo_sapiens", "ENSG00000212867")).toMatch(/: allowed, same place\.$/);
    expect(line("mus_musculus", "ENSMUSG00000093913")).not.toContain("Ensembl's history");
    // Pig: two history steps (89→90, 66→67) follow the far bridge.
    expect(line("sus_scrofa", "ENSSSCG00000053508")).toMatch(/; then 2 steps of Ensembl's history\.$/);
  });
  it("is true of every answer a play draws: the count is the history steps after the far bridge", () => {
    for (const organism of SHOWCASE_ORGANISMS)
      for (const { result } of playOrder(showcaseOf(organism))) {
        const acts = actsOf(result);
        const bridge = bridgeOf(result, acts);
        if (!bridge) continue;
        const steps = result.path?.steps ?? [];
        const after = acts.bridge
          .slice(acts.bridge.findIndex((i) => steps[i] === bridge.far) + 1)
          .filter((i) => ["history", "self_loop"].includes(steps[i]?.kind ?? "")).length;
        const said = /then (\d+) steps? of Ensembl's history/.exec(lineText(actLine("bridge", result, v)));
        expect(Number(said?.[1] ?? 0), `${organism} ${result.query_id}`).toBe(after);
      }
  });
});

describe("a play on a graph without one answer that passes every act", () => {
  for (const organism of ["macaca_mulatta", "macaca_fascicularis"]) {
    it(`${organism}: every act's case is an answer of its own showcase that travels`, () => {
      const showcase = showcaseOf(organism);
      expect(playable(showcase)).toHaveLength(0);
      const ids = new Set([...showcase.cases, ...showcase.journeys].map((x) => x.result?.query_id));
      for (const act of ACTS) {
        const own = showcaseCase(act, showcase, v);
        expect(own, act).not.toBeNull();
        if (!own) continue;
        expect(ids.has(own.result.query_id), act).toBe(true);
        expect(own.result.from_release, act).not.toBe(own.result.to_release);
        expect(holdsStage(act, own.result), act).toBe(own.holds);
        // An act whose case lacks it says so in its own line.
        if (act === "bridge" && !own.holds)
          expect(lineText(actLine("bridge", own.result, v))).toBe("No bridge on the best path.");
      }
    });
  }
  it("the crab-eating macaque's Read is its most convoluted answer, not a reading at one release", () => {
    const showcase = showcaseOf("macaca_fascicularis");
    const read = showcaseCase("read", showcase, v);
    expect(read?.holds).toBe(false);
    const all = playOrder(showcase).map((p) => convolution(p.result).total);
    expect(convolution(read?.result ?? null).total).toBe(Math.max(...all));
  });
});

describe("Play another journey", () => {
  it("offers, after the answers that pass every act, those that lack the fewest, each saying what it lacks", () => {
    const order = playOrder(showcaseOf("homo_sapiens"));
    expect(order[0]?.result.query_id).toBe("ENSG00000212867");
    expect(order.length).toBeGreaterThan(1);
    for (let i = 1; i < order.length; i += 1)
      expect(order[i]?.lacks.length ?? 0).toBeGreaterThanOrEqual(order[i - 1]?.lacks.length ?? 0);
    const second = order[1];
    expect(second?.lacks.length).toBeGreaterThan(0);
    expect(lackingLine(second?.lacks ?? [])).toMatch(
      /^This journey (takes no bridge|passes no split or merge|has one candidate)/,
    );
    expect(lackingLine(["walk", "bridge", "rank"])).toBe(
      "This journey passes no split or merge, takes no bridge and has one candidate.",
    );
    expect(lackingLine([])).toBeNull();
    expect(lacking(order[0]?.result ?? (null as never))).toEqual([]);
  });
});

/** Every answer the play can draw on the recorded graphs, with its graph. */
const played = (["homo_sapiens", "sus_scrofa", "mus_musculus"] as const).flatMap((organism) =>
  playable(showcaseOf(organism)).map((p) => ({ organism, result: p.result, graph: description(organism) })),
);

describe("each act's place on the drawing of the answer", () => {
  it("has answers to check in the three graphs", () => {
    expect(played.length).toBeGreaterThanOrEqual(3);
  });

  for (const { organism, result } of played) {
    describe(`${organism} ${result.query_id}`, () => {
      const places = actPlaces(result);
      const lineage = lineageOf(result);
      const steps = result.path?.steps ?? [];
      const acts = actsOf(result);
      const best = result.candidates.find((c) => c.best);
      if (!places || !lineage || !best) throw new Error("no walk");
      const index = (key: string | null) => lineage.knots.findIndex((k) => k.key === key);

      it("Read: the pen holds at the release read, at the release the api read the string at", () => {
        const read = lineage.knots[index(places.read.until)];
        expect(["read", "read-external"]).toContain(read?.kind);
        expect(read?.place.r).toBe(result.from_release);
        expect(lineText(actLine("read", result, v))).toContain(`at release ${String(result.from_release)}`);
      });

      it("Walk: up to the first bridge, its step a split or merge of Ensembl's history, the scores as sent", () => {
        const bridge = lineage.knots.findIndex((k) => k.kind === "bridge");
        expect(index(places.walk.until)).toBe(bridge - 1);
        expect(["split", "merge", "split_and_merge"]).toContain(steps[places.walk.step ?? -1]?.reason);
        const walkLine = lineText(actLine("walk", result, v));
        for (const i of acts.walk.slice(0, 3)) {
          const w = steps[i]?.weight;
          if (w !== null && w !== undefined) expect(walkLine).toContain(pythonFloat(w));
        }
      });

      it("Bridge: its step the bridge's first, through the id the two genes carry, with the api's verdict", () => {
        expect(steps[places.bridge.step ?? -1]?.kind).toBe("bridge_near");
        expect(index(places.bridge.until)).toBe(lineage.knots.length - 2);
        const bridge = bridgeOf(result, acts);
        if (!bridge) throw new Error("no bridge");
        const checked = result.path?.bridges.find(
          (b) => b.source === bridge.near.source && b.target === bridge.far.target,
        );
        const line = lineText(actLine("bridge", result, v));
        expect(line).toContain(bridge.near.target);
        expect(line).toContain(checked?.taken ? "allowed" : "refused");
      });

      it("Rank: no further step; the runner-up drawn strong", () => {
        expect(places.rank.until).toBe(places.bridge.until);
        expect(result.candidates[places.rank.candidate ?? -1]?.best).toBe(false);
        expect(lineText(actLine("rank", result, v))).toContain(
          `${String(result.candidates.length)} candidates reach the target release`,
        );
      });

      it("Answer: the walk's end, the best answer's id in the database asked", () => {
        expect(places.answer.until).toBeNull();
        expect(lineText(actLine("answer", result, v))).toContain(best.target);
      });
    });
  }
});

describe("the play's length", () => {
  it("is at most 14 s: one draw of the walk at its longest and four pauses between the acts", () => {
    const longest = penTiming((DRAW_MAX_MS / 1000) * 900 * 10).end;
    expect(longest + (ACTS.length - 1) * ACT_GAP_MS).toBeLessThanOrEqual(14000);
  });
});

describe("idtrack's meanings, read for a person", () => {
  it("keep an aside's words, drop an aside of code, and say values and sort keys in words", () => {
    expect(readerText('A name (`gene.display_xref_id`: Ensembl\'s own name) ranks first (`x.y`; `a` is `"b"`).')).toBe(
      "A name (Ensembl's own name) ranks first.",
    );
    expect(readerText("`(-external ids, -transcripts, -translations)` of the gene; `null` where not.")).toBe(
      "the numbers of external ids, transcripts and translations (the more of each, the earlier, in that order) of the gene; none where not.",
    );
    expect(readerText("listed (`known_versions`), and `entry_support` counts.")).toBe(
      "listed, and `entry_support` counts.",
    );
    // A field's name stays code as IDTrack writes it, so that it never reads as a word of the sentence.
    expect(readerText("merges several entry genes into `gene`, this and `display_rank` are the best")).toBe(
      "merges several entry genes into `gene`, this and `display_rank` are the best",
    );
  });

  it("take a first sentence for a one-line list", () => {
    expect(firstSentence("One thing. Two things.")).toBe("One thing.");
    expect(firstSentence("No end")).toBe("No end");
  });
});
