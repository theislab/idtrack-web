// The rules of the Method page's play and figures: the answer played is chosen by one stated rule over each graph's
// showcase (the human, pig and mouse graphs each hold one; the two macaques fall back to each act's own case); each
// act of the plate draws what the api's answer holds and nothing else; the play's whole length stays within 14 s; the
// window fitted to a path, the last steps of an answer laid out from the api's path, and IDTrack's meanings read for a
// person.
import { describe, expect, it } from "vitest";
import type { ConversionResult } from "../src/api/types";
import { bestSteps } from "../src/lib/home/caseKinds";
import { answerLayout } from "../src/lib/method/answerLayout";
import { holdsStage } from "../src/lib/method/cases";
import { ACT_GAP_MS, ACTS, actLine, actsOf, bridgeOf, lineText, playable, playsEveryAct } from "../src/lib/method/play";
import { firstSentence, readerText } from "../src/lib/method/readerText";
import { PLATE_CANDIDATES, plateGeometry } from "../src/lib/method/stagePlate";
import { windowOf } from "../src/lib/method/stageFigure";
import { DRAW_MAX_MS, penTiming } from "../src/lib/motion";
import { pythonFloat } from "../src/lib/numbers";
import { convolution } from "../src/lib/path/steps";
import { readVocabulary } from "../src/lib/vocabulary";
import { conversions, description, SHOWCASE_ORGANISMS, showcaseOf, vocabularyResponse } from "./fixtures";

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
        const steps = bestSteps(r);
        const holds =
          steps.some((s) => s.kind === "bridge_near") &&
          steps.some((s) => s.kind === "history" && ["split", "merge", "split_and_merge"].includes(s.reason)) &&
          r.candidates.length >= 2;
        expect(playsEveryAct(r), `${organism} ${r.query_id}`).toBe(holds);
        expect(fits.some((p) => p.result.query_id === r.query_id)).toBe(holds);
      }
      // The order is the site's one measure: no answer that fits is more convoluted than the one played.
      const first = fits[0];
      if (first)
        for (const p of fits) expect(convolution(p.result).total).toBeLessThanOrEqual(convolution(first.result).total);
    }
  });
});

/** Every answer the play can draw on the recorded graphs, with its graph. */
const played = (["homo_sapiens", "sus_scrofa", "mus_musculus"] as const).flatMap((organism) =>
  playable(showcaseOf(organism)).map((p) => ({ organism, result: p.result, graph: description(organism) })),
);

describe("each act of the plate draws the api's answer", () => {
  it("has answers to check in the three graphs", () => {
    expect(played.length).toBeGreaterThanOrEqual(3);
  });

  for (const { organism, result, graph } of played) {
    describe(`${organism} ${result.query_id}`, () => {
      const g = plateGeometry(result, graph, 1232, 380);
      const steps = result.path?.steps ?? [];
      const acts = actsOf(result);
      const best = result.candidates.find((c) => c.best);
      if (!g || !best) throw new Error("no plate");

      it("Read: the string as typed, read at its release as the gene the api names", () => {
        expect(g.typed.text).toBe(result.query_id);
        const read = g.knots.find((k) => k.key === "read");
        expect(read?.x).toBeCloseTo(g.scale.x(result.from_release ?? -1), 5);
        const entry = steps[acts.read[acts.read.length - 1] ?? -1];
        // An identifier that is a gene of the graph is read as itself (no entry step).
        const gene = g.threads.find((t) => t.gene?.id === (entry?.target ?? result.graph_id));
        expect(read?.y).toBe(gene?.gene?.y);
        expect(lineText(actLine("read", result, v))).toContain(`at release ${String(result.from_release)}`);
      });

      it("Walk and Bridge: the best path's steps in the order walked, each knot its kind, the scores as sent", () => {
        // The steps drawn are the best candidate's path, in its order, and only they.
        const drawn = g.threads
          .filter((t) => t.step !== null && t.act !== "read" && t.act !== "answer")
          .map((t) => t.step);
        expect(drawn).toEqual(best.path.filter((i) => steps[i]?.kind !== "entry"));
        // The genes drawn in ink are the genes of the best path.
        const genes = new Set(
          best.path
            .flatMap((i) => [steps[i]?.source, steps[i]?.target])
            .filter((id) => id && /^ENS[A-Z]*G\d+\.\d+$/.test(id)),
        );
        expect(new Set(g.threads.filter((t) => t.gene).map((t) => t.gene?.id))).toEqual(genes);
        for (const k of g.knots.filter((x) => x.act === "walk" || x.act === "bridge")) {
          const step = k.step === null ? undefined : steps[k.step];
          if (k.glyph === "bridge") expect(step?.kind).toBe("bridge_near");
          else if (k.glyph === "event" || (k.glyph === "handoff" && k.event))
            expect(["split", "merge", "split_and_merge"]).toContain(step?.reason);
        }
        const walkLine = lineText(actLine("walk", result, v));
        for (const i of acts.walk.slice(0, 3)) {
          const w = steps[i]?.weight;
          if (w !== null && w !== undefined) expect(walkLine).toContain(pythonFloat(w));
        }
      });

      it("Bridge: through the id the two genes carry, with the rule's verdict the api gives", () => {
        const bridge = bridgeOf(result, acts);
        expect(bridge).not.toBeNull();
        if (!bridge) return;
        expect(g.knots.find((k) => k.glyph === "bridge")?.id).toBe(bridge.near.target);
        const checked = result.path?.bridges.find(
          (b) => b.source === bridge.near.source && b.target === bridge.far.target,
        );
        const line = lineText(actLine("bridge", result, v));
        expect(line).toContain(bridge.near.target);
        expect(line).toContain(checked?.taken ? "allowed" : "refused");
      });

      it("Rank: every candidate drawn by its place in the api's order, the best first", () => {
        expect(g.ranks.length).toBe(Math.min(result.candidates.length, PLATE_CANDIDATES));
        for (const r of g.ranks) {
          expect(r.rank).toBe(r.candidate + 1);
          expect(r.best).toBe(result.candidates[r.candidate]?.best);
          expect(r.target).toBe(result.candidates[r.candidate]?.target);
        }
        expect(lineText(actLine("rank", result, v))).toContain(
          `${String(result.candidates.length)} candidates reach the target release`,
        );
      });

      it("Answer: the best answer's id in the database asked", () => {
        expect(g.knots.find((k) => k.key === "answer")?.id).toBe(best.target);
        expect(lineText(actLine("answer", result, v))).toContain(best.target);
      });
    });
  }
});

describe("the play's length", () => {
  it("is at most 14 s: five draws at their longest and four pauses between them", () => {
    const longest = penTiming((DRAW_MAX_MS / 1000) * 900 * 10).end;
    expect(ACTS.length * longest + (ACTS.length - 1) * ACT_GAP_MS).toBeLessThanOrEqual(14000);
  });
});

describe("the window of a path", () => {
  const releases = Array.from({ length: 60 }, (_, i) => 56 + i);
  it("holds the path with two releases on each side, at least fourteen wide, inside the graph", () => {
    expect(windowOf([86, 97], releases)).toEqual(Array.from({ length: 16 }, (_, i) => 84 + i));
    const one = windowOf([115, 115], releases);
    expect(one.length).toBe(14);
    expect(one[one.length - 1]).toBe(115);
    expect(windowOf([56, 106], releases)[0]).toBe(56);
  });
});

describe("the last steps of an answer", () => {
  it("lay out the identifier, its gene and every best target with the forms that carry it", () => {
    for (const { result } of conversions()) {
      if (!holdsStage("answer", result)) continue;
      const layout = answerLayout(result);
      const targets = layout.placed.filter((p) => p.column === "target").map((p) => p.id);
      const best = result.candidates.filter((c) => c.best).map((c) => c.target);
      expect(new Set(targets)).toEqual(new Set(best));
      expect(layout.placed.filter((p) => p.column === "ensembl_gene").length).toBeGreaterThan(0);
    }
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
