// The values of an answer are shown by type: yes or no, a dash for an absent value (its meaning on focus), numbers as
// the api wrote them, a candidate's share of the transcripts as IDTrack's two counts, and a range of releases as its
// two ends.
import { describe, expect, it } from "vitest";
import type { Candidate } from "../src/api/types";
import { ABSENT, candidateValue, contentText, prose, rangeText, readRelease, yesNo } from "../src/lib/values";
import { conversions } from "./fixtures";

const SPELLINGS = /\b(None|True|False|null|true|false|undefined|NaN)\b/;

describe("candidateValue", () => {
  const candidates: Candidate[] = conversions().flatMap(({ result }) => result.candidates);
  const fields = [
    "authority",
    "display_name",
    "display_rank",
    "final_confidence",
    "entry_databases",
    "route",
    "links",
    "content",
  ];

  it("never writes a language's spelling of a value", () => {
    for (const candidate of candidates) {
      for (const field of fields) expect(candidateValue(field, candidate, "x").text).not.toMatch(SPELLINGS);
    }
  });

  it("writes truth values as yes and no, absent values as a dash with the field's meaning", () => {
    const candidate = candidates.find((c) => c.content === null);
    expect(candidate).toBeDefined();
    if (!candidate) return;
    expect(candidateValue("authority", candidate).text).toBe(yesNo(candidate.authority));
    expect(candidateValue("display_name", candidate).text).toBe(yesNo(candidate.display_name));
    const absent = candidateValue("content", candidate, "`None` where it did not.");
    expect(absent.text).toBe(ABSENT);
    expect(absent.title).toContain("none where it did not");
  });

  it("writes the share of the transcripts as IDTrack's two counts", () => {
    const candidate = candidates.find((c) => c.content !== null);
    expect(candidate).toBeDefined();
    if (!candidate?.content) return;
    const [held, had] = candidate.content;
    expect(candidateValue("content", candidate).text).toBe(`${String(held)} of ${String(had)}`);
    expect(contentText(candidate.content)).toBe(`${String(held)} of ${String(had)}`);
    expect(contentText(null)).toBe(ABSENT);
  });

  it("writes a list of codes as they are, comma-separated", () => {
    const candidate = candidates.find((c) => c.links.length > 1);
    expect(candidate).toBeDefined();
    if (!candidate) return;
    expect(candidateValue("links", candidate).text).toBe(candidate.links.join(", "));
  });
});

describe("releases", () => {
  it("write a range of one release as the release, a longer one as its two ends", () => {
    expect(rangeText({ first: 60, last: 60 })).toBe("60");
    expect(rangeText({ first: 74, last: 75 })).toBe("74–75");
  });

  it("start a walk without a path at the release read nearest the target", () => {
    const at = (read_at: { first: number; last: number } | null, to_release: number) =>
      readRelease({ read_at, to_release, candidates: [], path: null });
    expect(at(null, 116)).toBeNull();
    expect(at({ first: 66, last: 66 }, 116)).toBe(66);
    expect(at({ first: 56, last: 66 }, 116)).toBe(66);
    expect(at({ first: 56, last: 66 }, 50)).toBe(56);
    expect(at({ first: 56, last: 66 }, 60)).toBe(60);
  });

  it("start every recorded walk at a release the identifier was read at, where its best path enters", () => {
    let ranges = 0;
    for (const { entry, result } of conversions()) {
      const read = readRelease(result);
      if (result.read_at === null) expect(read).toBeNull();
      else {
        expect(read).toBeGreaterThanOrEqual(result.read_at.first);
        expect(read).toBeLessThanOrEqual(result.read_at.last);
      }
      const best = result.candidates.find((c) => c.best);
      const first = best?.path[0] === undefined ? undefined : result.path?.steps[best.path[0]];
      if (first?.kind !== "entry" || first.release === null || result.read_at === null) continue;
      expect(read, `${entry.organism}/${entry.name}`).toBe(first.release);
      if (result.read_at.first !== result.read_at.last) ranges += 1;
    }
    // A range is read at every release of it that holds the identifier: its best path enters at one of them.
    expect(ranges).toBeGreaterThan(0);
  });
});

describe("prose", () => {
  it("writes idtrack's absent value as none and keeps every other code span", () => {
    expect(prose("`None`: no gene; `ensembl_gene` otherwise")).toBe("none: no gene; `ensembl_gene` otherwise");
  });
});
