// The page's words for the api's codes are the api's own (`/vocabulary`): every code the recorded answers carry has its
// entry there, with its title and meaning, and the page writes none of its own.
import { describe, expect, it } from "vitest";
import { prose } from "../src/lib/prose";
import {
  capitalized,
  matchParts,
  meaningOf,
  NO_VOCABULARY,
  readVocabulary,
  spaced,
  titleOf,
} from "../src/lib/vocabulary";
import { conversions, ORGANISMS, recorded, vocabularyResponse } from "./fixtures";

const served = vocabularyResponse();
const vocabulary = readVocabulary(served);
/** What a table holds of a term. */
const read = ({ meaning, title }: { meaning: string | null; title: string }) => ({ meaning, title });

describe("the api's vocabulary", () => {
  it("names every code of the recorded answers", () => {
    for (const { result } of conversions()) {
      expect(vocabulary.statuses.has(result.status), result.status).toBe(true);
      if (result.route) expect(vocabulary.routes.has(result.route), result.route).toBe(true);
      if (result.change) expect(vocabulary.changes.has(result.change), result.change).toBe(true);
      if (result.decided_by) expect(vocabulary.decidedBy.has(result.decided_by), result.decided_by).toBe(true);
      if (result.agreement) expect(vocabulary.agreements.has(result.agreement), result.agreement).toBe(true);
      for (const origin of [...result.origins_for, ...result.origins_against])
        expect(vocabulary.origins.has(origin), origin).toBe(true);
      for (const note of result.notes) {
        expect(vocabulary.notes.has(note.code), note.code).toBe(true);
        expect(vocabulary.noteFacts.get(note.code)?.tone, note.code).toBe(note.tone);
      }
      for (const row of result.evidence) {
        expect(vocabulary.evidenceKinds.has(row.kind), row.kind).toBe(true);
        if (row.place) expect(vocabulary.placeClasses.has(row.place), row.place).toBe(true);
      }
      for (const c of result.candidates)
        for (const link of c.links) expect(vocabulary.evidenceKinds.has(link)).toBe(true);
      for (const reading of result.other_readings)
        expect(vocabulary.readingReasons.has(reading.reason), reading.reason).toBe(true);
      if (result.match)
        for (const part of matchParts(vocabulary, result.match))
          expect(vocabulary[part.role === "prefix" ? "matchPrefixes" : "matchSteps"].has(part.code), part.code).toBe(
            true,
          );
      for (const step of [...(result.path?.steps ?? []), ...(result.path?.refused ?? [])]) {
        expect(vocabulary.stepKinds.has(step.kind), step.kind).toBe(true);
        expect(vocabulary.stepReasons.get(step.reason)?.meaning, step.reason).toBeTruthy();
        if (step.places) expect(vocabulary.placeRelations.has(step.places), step.places).toBe(true);
      }
      for (const check of result.path?.shared_identifiers ?? []) {
        expect(vocabulary.placeRelations.has(check.places), check.places).toBe(true);
        for (const [, rule] of check.through) expect(vocabulary.sharedIdentifierRules.has(rule), rule).toBe(true);
      }
    }
  });

  it("names every error code the recorded answers hold", () => {
    for (const organism of ORGANISMS) {
      for (const entry of recorded(organism).filter((e) => e.status >= 400)) {
        const body = JSON.parse(entry.raw) as { error: { code: string } };
        const term = vocabulary.errors.get(body.error.code);
        expect(term, body.error.code).toBeDefined();
        expect(term?.status).toBe(entry.status);
      }
    }
  });

  it("gives the kinds of statement and of evidence in IDTrack's order", () => {
    expect([...vocabulary.statements.keys()]).toEqual(served.statements.map((t) => t.code));
    expect([...vocabulary.evidenceKinds.keys()]).toEqual(served.evidence_kinds.map((t) => t.code));
    expect([...vocabulary.placeClasses.keys()]).toEqual(served.place_classes.map((t) => t.code));
    for (const kind of served.evidence_kinds) {
      expect(vocabulary.statements.has(kind.statement), kind.statement).toBe(true);
      expect(vocabulary.origins.has(kind.origin), kind.origin).toBe(true);
      expect(vocabulary.evidenceFacts.get(kind.code)).toEqual({
        statement: kind.statement,
        origin: kind.origin,
        route: kind.route,
        step: kind.step,
      });
    }
  });

  it("is read as served", () => {
    for (const term of served.statuses) expect(vocabulary.statuses.get(term.code)).toEqual(read(term));
    for (const term of served.notes) expect(vocabulary.notes.get(term.code)).toEqual(read(term));
    for (const term of served.step_reasons) expect(vocabulary.stepReasons.get(term.code)).toEqual(read(term));
    for (const term of served.decided_by) expect(vocabulary.decidedBy.get(term.code)?.title).toBe(term.title);
    for (const term of served.errors) expect(vocabulary.errors.get(term.code)?.meaning).toBe(term.meaning);
  });

  it("is shown in the words of the site, and changed in nothing else", () => {
    expect(meaningOf(vocabulary, "statuses", "converted")).toBe(
      "One gene at the target release, and its ID in the target database.",
    );
    expect(titleOf(vocabulary, "routes", "same_id")).toBe("same ID");
    for (const [table, terms] of [
      ["statuses", served.statuses],
      ["notes", served.notes],
      ["stepReasons", served.step_reasons],
      ["decidedBy", served.decided_by],
    ] as const)
      for (const term of terms) {
        expect(titleOf(vocabulary, table, term.code)).toBe(prose(term.title));
        expect(meaningOf(vocabulary, table, term.code)).toBe(prose(term.meaning ?? ""));
      }
  });
});

describe("codes for reading", () => {
  it("are their titles, else the codes spaced, never a meaning", () => {
    expect(spaced("split_and_merge")).toBe("split and merge");
    expect(titleOf(NO_VOCABULARY, "statuses", "no_target")).toBe("no target");
    expect(meaningOf(NO_VOCABULARY, "statuses", "no_target")).toBeNull();
    expect(titleOf(vocabulary, "statuses", "no_such_status")).toBe("no such status");
    expect(capitalized(titleOf(vocabulary, "statuses", "converted"))).toBe(
      capitalized(served.statuses.find((t) => t.code === "converted")?.title ?? ""),
    );
  });

  it("read a match as its prefixes, then its step", () => {
    expect(matchParts(vocabulary, "unicode:synonym:exact").map((p) => [p.code, p.role])).toEqual([
      ["unicode", "prefix"],
      ["synonym", "prefix"],
      ["exact", "step"],
    ]);
  });
});

describe("an error code", () => {
  it("keeps its wait and how a client goes on, as the api gives them", () => {
    expect(served.errors.length).toBeGreaterThan(0);
    for (const e of served.errors) {
      const held = vocabulary.errors.get(e.code);
      expect(held?.retryAfter).toBe(e.retry_after);
      expect(held?.retry).toBe(e.retry);
      expect(held?.retry).toBeTruthy();
    }
  });
});
