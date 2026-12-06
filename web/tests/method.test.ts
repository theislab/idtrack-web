// The rules of the Method page's play and figures: the answer played is chosen by one stated rule over each graph's
// showcase (the pig, mouse and rhesus macaque graphs each hold one; the human and crab-eating macaque graphs fall back to
// each act's own case); each
// act of the plate draws what the api's answer holds and nothing else; the play's whole length stays within 14 s; the
// window fitted to a path, the last steps of an answer laid out from the api's path, and IDTrack's meanings read for a
// person.
import { describe, expect, it } from "vitest";
import type { ConversionResult } from "../src/api/types";
import { holdsStage, showcaseCase, travels } from "../src/lib/method/cases";
import {
  ACT_GAP_MS,
  ACTS,
  actCautions,
  actLine,
  actsOf,
  bridgeOf,
  lacking,
  lackingLine,
  lineText,
  playOrder,
  readAtText,
} from "../src/lib/method/play";
import { firstSentence, readerText } from "../src/lib/method/readerText";
import { actPlaces } from "../src/lib/method/stageActs";
import { lineageOf } from "../src/lib/path/lineage";
import { DRAW_MAX_MS, penTiming } from "../src/lib/motion";
import { pythonFloat } from "../src/lib/numbers";
import { convolution, journeySteps } from "../src/lib/path/steps";
import { readRelease } from "../src/lib/values";
import { capitalized, readVocabulary, titleOf } from "../src/lib/vocabulary";
import { SHOWCASE_ORGANISMS, showcaseOf, vocabularyResponse } from "./fixtures";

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
    homo_sapiens: null,
    sus_scrofa: "ENSSSCG00000001264",
    mus_musculus: "ENSMUSG00000100157",
    macaca_mulatta: "ENSMMUG00000056602",
    macaca_fascicularis: null,
  };

  it("is, per graph, the most convoluted answer whose best path passes a split or merge in its walk, then takes a link through a shared identifier, among two or more candidates", () => {
    for (const organism of SHOWCASE_ORGANISMS) {
      const all = answersOf(organism);
      const fits = playable(showcaseOf(organism));
      expect(fits[0]?.result.query_id ?? null, organism).toBe(CHOSEN[organism]);
      // The three conditions, read from the answer's own fields, and nothing else decides who fits.
      for (const r of all) {
        const steps = journeySteps(r);
        // The walk: the best path's steps before its first link (`actsOf`).
        const walk = actsOf(r).walk.map((i) => r.path?.steps[i]);
        const holds =
          steps.some((s) => s.kind === "shared_identifier") &&
          walk.some((s) => s?.kind === "history" && ["split", "merge", "split_and_merge"].includes(s.reason)) &&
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

describe("the Link act's line", () => {
  const line = (organism: string, id: string) => {
    const found = playable(showcaseOf(organism)).find((p) => p.result.query_id === id);
    if (!found) throw new Error(`${organism} ${id} is not played`);
    return lineText(actLine("link", found.result, v));
  };
  it("counts only the history steps after the link's far gene, never the link's own two steps", () => {
    // Mouse and rhesus macaque: nothing of Ensembl's history follows the link, so the line ends at IDTrack's verdict,
    // by the title of the rule the shared id was allowed by.
    const rule = (code: string) => titleOf(v, "sharedIdentifierRules", code);
    expect(line("mus_musculus", "ENSMUSG00000100157")).toBe(
      `At 103→75 the walk leaves ENSMUSG00000103927.2 through Gm9932 for ENSMUSG00000054032.1: allowed, ${rule("places_overlap")}.`,
    );
    expect(line("macaca_mulatta", "ENSMMUG00000056602")).toBe(
      `At 96→81 the walk leaves ENSMMUG00000044871.1 through 715154 for ENSMMUG00000030320.1: allowed, ${rule("never_shared")}.`,
    );
    // Pig: one step of Ensembl's history (a re-mapping to itself at 106) follows the far gene.
    expect(line("sus_scrofa", "ENSSSCG00000001264")).toMatch(/; then 1 step of Ensembl's history\.$/);
  });
  it("is true of every answer a play draws: the count is the history steps after the link's far gene", () => {
    for (const organism of SHOWCASE_ORGANISMS)
      for (const { result } of playOrder(showcaseOf(organism))) {
        const acts = actsOf(result);
        const bridge = bridgeOf(result, acts);
        if (!bridge) continue;
        const steps = result.path?.steps ?? [];
        const after = acts.link
          .slice(acts.link.findIndex((i) => steps[i] === bridge.far) + 1)
          .filter((i) => ["history", "self_loop"].includes(steps[i]?.kind ?? "")).length;
        const said = /then (\d+) steps? of Ensembl's history/.exec(lineText(actLine("link", result, v)));
        expect(Number(said?.[1] ?? 0), `${organism} ${result.query_id}`).toBe(after);
      }
  });
});

describe("a play on a graph without one answer that passes every act", () => {
  for (const organism of ["homo_sapiens", "macaca_fascicularis"]) {
    it(`${organism}: every act's case is an answer of its own showcase that travels`, () => {
      const showcase = showcaseOf(organism);
      expect(playable(showcase)).toHaveLength(0);
      const ids = new Set([...showcase.cases, ...showcase.journeys].map((x) => x.result?.query_id));
      for (const act of ACTS) {
        const own = showcaseCase(act, showcase, v);
        expect(own, act).not.toBeNull();
        if (!own) continue;
        expect(ids.has(own.result.query_id), act).toBe(true);
        expect(travels(own.result), act).toBe(true);
        expect(holdsStage(act, own.result), act).toBe(own.holds);
        // An act whose case lacks it says so in its own line.
        if (act === "link" && !own.holds)
          expect(lineText(actLine("link", own.result, v))).toBe(
            "No link through a shared identifier on the best path.",
          );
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
    const order = playOrder(showcaseOf("sus_scrofa"));
    expect(order[0]?.result.query_id).toBe("ENSSSCG00000001264");
    expect(order.length).toBeGreaterThan(1);
    for (let i = 1; i < order.length; i += 1)
      expect(order[i]?.lacks.length ?? 0).toBeGreaterThanOrEqual(order[i - 1]?.lacks.length ?? 0);
    const second = order[1];
    expect(second?.lacks.length).toBeGreaterThan(0);
    expect(lackingLine(second?.lacks ?? [])).toMatch(
      /^This journey (takes no link through a shared identifier|passes no split or merge in its walk|has one candidate)/,
    );
    expect(lackingLine(["walk", "link", "decide"])).toBe(
      "This journey passes no split or merge in its walk, takes no link through a shared identifier and has one candidate.",
    );
    expect(lackingLine([])).toBeNull();
    expect(lacking(order[0]?.result ?? (null as never))).toEqual([]);
  });
});

/** Every answer the play can draw on the recorded graphs, with its graph. */
const played = SHOWCASE_ORGANISMS.flatMap((organism) =>
  playable(showcaseOf(organism)).map((p) => ({ organism, result: p.result })),
);

describe("each act's place on the drawing of the answer", () => {
  it("has answers to check in three graphs", () => {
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
        expect(read?.place.r).toBe(readRelease(result));
        expect(lineText(actLine("read", result, v))).toMatch(new RegExp(`^Read at releases? ${readAtText(result)}, `));
      });

      it("Walk: up to the first link, its step a split or merge of Ensembl's history, the scores as sent", () => {
        const bridge = lineage.knots.findIndex((k) => k.kind === "bridge");
        expect(index(places.walk.until)).toBe(bridge - 1);
        expect(["split", "merge", "split_and_merge"]).toContain(steps[places.walk.step ?? -1]?.reason);
        const walkLine = lineText(actLine("walk", result, v));
        for (const i of acts.walk.slice(0, 3)) {
          const w = steps[i]?.weight;
          if (w !== null && w !== undefined) expect(walkLine).toContain(pythonFloat(w));
        }
      });

      it("Link: its step the link's first, through the id the two genes carry, with the api's verdict", () => {
        expect(steps[places.link.step ?? -1]?.reason).toBe("shared_identifier_out");
        expect(index(places.link.until)).toBe(lineage.knots.length - 2);
        const bridge = bridgeOf(result, acts);
        if (!bridge) throw new Error("no link through a shared identifier");
        const checked = result.path?.shared_identifiers.find(
          (b) => b.source === bridge.near.source && b.target === bridge.far.target,
        );
        expect(checked).toBeDefined();
        const line = lineText(actLine("link", result, v));
        expect(line).toContain(bridge.near.target);
        expect(line).toContain(checked?.taken ? "allowed" : "refused");
      });

      it("Decide: no further step; the runner-up drawn strong, none in a tie", () => {
        expect(places.decide.until).toBe(places.link.until);
        const runnerUp = result.candidates.findIndex((c) => !c.best);
        expect(places.decide.candidate).toBe(runnerUp < 0 ? null : runnerUp);
        if (runnerUp < 0) expect(result.tie).toBe(true);
        const decided = lineText(actLine("decide", result, v));
        expect(decided).toContain(`${String(result.candidates.length)} candidates reach the target release`);
        const best = result.candidates.filter((c) => c.best).length;
        expect(decided.endsWith(best > 1 ? `; ${String(best)} are the answer: a tie.` : ".")).toBe(true);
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

describe("the act's warnings", () => {
  it("names each kind of warning of an answer once, by its title with its count, never IDTrack's sentence", () => {
    let several = 0;
    for (const organism of SHOWCASE_ORGANISMS)
      for (const result of answersOf(organism)) {
        const said = actCautions(result, v);
        const warnings = result.notes.filter((n) => n.tone === "warning");
        const codes = [...new Set(warnings.map((n) => n.code))];
        // Each kind once, in IDTrack's order, its count after its title where IDTrack writes it more than once.
        expect(said).toEqual(
          codes.map((code) => {
            const count = warnings.filter((n) => n.code === code).length;
            return `${capitalized(titleOf(v, "notes", code))}${count > 1 ? ` × ${String(count)}` : ""}`;
          }),
        );
        if (warnings.length > codes.length) several++;
      }
    // Some answers hold several warnings of one kind (a tie's note for each gene): said once, with the count.
    expect(several).toBeGreaterThan(0);
  });
});
