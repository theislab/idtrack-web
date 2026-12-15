// @vitest-environment jsdom
// The evidence marks of an answer, checked on every recorded real answer: each mark is one code of IDTrack's notes, in
// IDTrack's order, with its title, tone and meaning from the vocabulary and IDTrack's sentence of each of its notes;
// every limitation it names is a section of IDTrack's documentation; no mark is written in a programming language's
// spelling. A mark's card says each fact once.
import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import type { ConversionResult } from "../src/api/types";
import { EvidenceCard } from "../src/components/Evidence";
import docs from "../src/generated/idtrack_docs.json";
import limitations from "../src/generated/limitations.json";
import { evidenceOf, LIMITATION_OF, limitationAt, readAtHrefOf, warningCount } from "../src/lib/evidence";
import { evidenceCount, verdictOrder } from "../src/lib/evidenceWords";
import { groupedInteger } from "../src/lib/numbers";
import { readRelease } from "../src/lib/values";
import { readVocabulary, spaced, titleOf } from "../src/lib/vocabulary";
import { LimitsContext, VocabularyContext } from "../src/lib/vocabularyContext";
import type { LimitsResponse } from "../src/api/types";
import { conversions, fixture, vocabularyResponse } from "./fixtures";

const vocabulary = readVocabulary(vocabularyResponse());
const all = conversions();
afterEach(cleanup);

describe("evidenceOf", () => {
  it("names only limitations that are sections of IDTrack's documentation", () => {
    const anchors = new Set(limitations.sections.map((s) => s.anchor));
    for (const list of Object.values(LIMITATION_OF)) expect(list.some((anchor) => anchors.has(anchor))).toBe(true);
    expect(limitations.sections.map((s) => s.lead)).toEqual(limitations.items);
    // Every address the vocabulary gives a note code is a section the page holds (its title and lead are shown).
    for (const [code, facts] of vocabulary.noteFacts)
      for (const address of facts.limitations) expect(limitationAt(address), `${code}: ${address}`).not.toBeNull();
  });

  it("covers both tones and a code of several notes", () => {
    const marks = all.flatMap(({ result }) => evidenceOf(result, vocabulary));
    expect(new Set(marks.map((m) => m.tone))).toEqual(new Set(["warning", "fact"]));
    expect(marks.some((m) => m.texts.length > 1)).toBe(true);
  });

  it.each(all.map((c) => [`${c.entry.organism}/${c.entry.name}`, c.result] as const))(
    "%s: every mark is a code of IDTrack's notes, in its order, with its words and its limitation",
    (_, result: ConversionResult) => {
      const marks = evidenceOf(result, vocabulary);
      expect(marks.map((m) => m.kind)).toEqual([...new Set(result.notes.map((n) => n.code))]);
      for (const mark of marks) {
        const notes = result.notes.filter((n) => n.code === mark.kind);
        // Every code is in the vocabulary, which gives its title, meaning and tone.
        expect(vocabulary.notes.has(mark.kind), mark.kind).toBe(true);
        expect(mark.label).toBe(titleOf(vocabulary, "notes", mark.kind));
        expect(mark.meaning).toBe(vocabulary.notes.get(mark.kind)?.meaning ?? null);
        expect(mark.tone).toBe(notes.some((n) => n.tone === "warning") ? "warning" : "fact");
        expect(mark.tone).toBe(vocabulary.noteFacts.get(mark.kind)?.tone);
        expect(mark.texts).toEqual(notes.map((n) => n.text));
        expect(mark.genes).toEqual([...new Set(notes.flatMap((n) => n.genes))].sort());
        expect(mark.code).toBe(`notes[].code = ${mark.kind}`);
        if (vocabulary.noteFacts.get(mark.kind)?.limitations.length) expect(mark.limitation).not.toBeNull();
        for (const text of mark.texts) expect(text).not.toMatch(/\bNone\b|\bTrue\b|\bFalse\b|\bundefined\b|\bNaN\b/);
        // A way on reads the identifier at a release at which it reads otherwise, never at the one it was read at.
        if (mark.readAt !== undefined) {
          expect(result.other_readings.flatMap((r) => r.releases)).toContain(mark.readAt);
          expect(mark.readAt).not.toBe(readRelease(result));
        }
      }
      // The verdict's order: the warnings, then the facts, each in IDTrack's order.
      const ordered = verdictOrder(marks);
      expect(ordered.map((m) => m.tone)).toEqual([...ordered.map((m) => m.tone)].sort((a, b) => (a < b ? 1 : -1)));
      expect(warningCount(marks)).toBe(
        new Set(result.notes.filter((n) => n.tone === "warning").map((n) => n.code)).size,
      );
    },
  );

  it("works without the vocabulary (a code reads as itself, spaced)", () => {
    const withNotes = all.find(({ result }) => result.notes.length)?.result;
    expect(withNotes).toBeDefined();
    if (!withNotes) return;
    const marks = evidenceOf(withNotes);
    expect(marks.map((m) => m.label)).toEqual([...new Set(withNotes.notes.map((n) => spaced(n.code)))]);
    expect(marks.every((m) => m.meaning === null && m.limitation === null)).toBe(true);
  });

  it("reads the identifier again at another release in the page's address, the database asked kept", () => {
    const result = all[0]?.result;
    expect(result).toBeDefined();
    if (!result) return;
    const href = readAtHrefOf("sus_scrofa", result, "HGNC Symbol")(74);
    const search = new URL(href, "http://page.invalid").searchParams;
    expect(search.get("id")).toBe(result.query_id);
    expect(search.get("from")).toBe("74");
    expect(search.get("to")).toBe(String(result.to_release));
    expect(search.get("db")).toBe("HGNC Symbol");
  });

  it("counts the warnings first, by their tones' titles (the first number is the tab's own)", () => {
    const marks = all.flatMap(({ result }) => evidenceOf(result, vocabulary));
    const warnings = marks.filter((m) => m.tone === "warning");
    const facts = marks.filter((m) => m.tone === "fact");
    expect(evidenceCount([...warnings.slice(0, 1), ...facts.slice(0, 2)], vocabulary)).toEqual({
      n: 1,
      words: "warning · 2 facts",
    });
    expect(evidenceCount(facts.slice(0, 1), vocabulary)).toEqual({ n: 1, words: "fact" });
    expect(evidenceCount(warnings.slice(0, 2), vocabulary)).toEqual({ n: 2, words: "warnings" });
  });
});

describe("an evidence card", () => {
  it("says each mark's facts once: IDTrack's sentences, one limitation, the field for programs, nothing folded", () => {
    const marks = all.flatMap((c) => evidenceOf(c.result, vocabulary));
    const mark = marks.find((m) => m.limitation !== null && m.texts.length > 0);
    expect(mark).toBeTruthy();
    if (!mark) return;
    render(
      <VocabularyContext.Provider value={vocabulary}>
        <EvidenceCard mark={mark} />
      </VocabularyContext.Provider>,
    );
    const card = document.querySelector(".evidence__card");
    const shown = card?.textContent ?? "";
    const plain = (text: string) => text.replace(/`/g, "");
    for (const text of mark.texts) expect(shown).toContain(plain(text).slice(0, 40));
    expect(shown.match(/Known limitation/g)).toHaveLength(1);
    expect(card?.querySelector("details, .expandable, [aria-expanded]")).toBeNull();
    expect(card?.querySelector(".evidence__card-code")?.textContent).toContain(mark.code);
  });

  it("says, for a reading not followed for its budget, the server's bound that no request raises and IDTrack's own", () => {
    const limits = JSON.parse(fixture("sus_scrofa", "limits").raw) as LimitsResponse;
    const [base] = all.flatMap((c) => evidenceOf(c.result, vocabulary));
    if (!base) throw new Error("no mark");
    const text =
      "following it to release 60 needs more than the search's budget: give from_release and a larger budget_states";
    const mark = { ...base, kind: "other_reading_not_followed", texts: [text], limitation: null };
    render(
      <VocabularyContext.Provider value={vocabulary}>
        <LimitsContext value={limits}>
          <EvidenceCard mark={mark} />
          <EvidenceCard mark={{ ...mark, kind: "tie" }} />
        </LimitsContext>
      </VocabularyContext.Provider>,
    );
    const [bound, other] = [...document.querySelectorAll(".evidence__card")].map((c) => c.textContent ?? "");
    expect(bound).toContain(`This server stops every search at ${groupedInteger(limits.search_states)} states`);
    expect(bound).toContain(
      `IDTrack itself, at its default of ${groupedInteger(docs.searchBudget.budget)}, follows the reading`,
    );
    expect(other).not.toContain("This server stops every search");
  });
});
