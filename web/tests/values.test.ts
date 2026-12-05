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

  it("start a walk at the release read nearest the target", () => {
    expect(readRelease({ read_at: null, to_release: 116 })).toBeNull();
    expect(readRelease({ read_at: { first: 66, last: 66 }, to_release: 116 })).toBe(66);
    expect(readRelease({ read_at: { first: 56, last: 66 }, to_release: 116 })).toBe(66);
    expect(readRelease({ read_at: { first: 56, last: 66 }, to_release: 50 })).toBe(56);
    expect(readRelease({ read_at: { first: 56, last: 66 }, to_release: 60 })).toBe(60);
  });

  it("start every recorded walk at a release the identifier was read at", () => {
    for (const { result } of conversions()) {
      const read = readRelease(result);
      if (result.read_at === null) expect(read).toBeNull();
      else {
        expect(read).toBeGreaterThanOrEqual(result.read_at.first);
        expect(read).toBeLessThanOrEqual(result.read_at.last);
      }
    }
  });
});

describe("prose", () => {
  it("writes idtrack's absent value as none and keeps every other code span", () => {
    expect(prose("`None`: no gene; `ensembl_gene` otherwise")).toBe("none: no gene; `ensembl_gene` otherwise");
  });
});
