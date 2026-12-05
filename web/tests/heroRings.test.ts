// @vitest-environment jsdom
// The home's one picture, the rings: the case words of the visit's journey are the case titles of every page (one
// table), a path whose splits and merges are all Ensembl's split_and_merge says so; the pointer's card names the orange
// mark as the documentation does ("splits or merges"); the fans are counted in a unit of their own; the sentence for
// screen readers states the first ring's exception, both units, every count's extreme, the years and the journey's
// thread; the journey is one thread whose every mark is a step of its path at its release, a lane one stable id; the
// disc is the largest whole disc clear of every block of the words, against the picture's right end, and moves little
// under a resize of a pixel; the years stand at the first release of each, one step from the centre to the rim; the
// light theme turns at half the dark's pace; a release kept in the browser counts only if it is one of the graph's; the
// hero asks a server's fault once more after 10 s, and says so.
import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError, UnexpectedAnswerError } from "../src/api/client";
import type { ConversionResult, HistoryResponse, PathStep, ShowcaseResponse } from "../src/api/types";
import {
  LANE,
  MARK,
  paceShare,
  radiusOf,
  ringsOf,
  ringsPlace,
  threadOf,
  threadSaid,
  threadSpan,
  yearLabels,
} from "../src/components/hero/rings";
import { failureWords } from "../src/lib/hero/failure";
import { convolutedAnswers } from "../src/lib/hero/journey";
import { journeySteps, stableId } from "../src/lib/path/steps";
import { readRelease } from "../src/lib/values";
import { HERO_RETRY_SECONDS, heroRetries } from "../src/lib/hero/retry";
import { caseWords, journeyKind, ringLifted, ringsSentence } from "../src/lib/hero/words";
import { KIND_TEXT } from "../src/lib/home/cases";
import { CASE_KINDS } from "../src/lib/home/caseKinds";
import { conversions, fixture } from "./fixtures";

afterEach(() => {
  vi.restoreAllMocks();
  window.localStorage.clear();
});

/** A copy of an answer whose best path's splits and merges all carry `reason`. */
function withFanReason(result: ConversionResult, reason: PathStep["reason"]): ConversionResult {
  const copy = structuredClone(result);
  for (const s of copy.path?.steps ?? []) if (s.splits > 0 || s.merges > 0) s.reason = reason;
  return copy;
}

describe("the journey's words", () => {
  const all = conversions().map((c) => c.result);
  const split = all.find((r) => journeyKind(r) === "a split");

  it("name a kind of case as every page titles it: one table, lowercased", () => {
    for (const kind of CASE_KINDS) expect(caseWords(kind)).toBe(KIND_TEXT[kind].title.toLowerCase());
    if (!split) throw new Error("no split");
    expect(journeyKind(split, "final")).toBe("an answer in another database");
    expect(journeyKind(split, "retired")).toBe("a retired gene");
    expect(journeyKind(split, "other_release")).toBe("a name with another meaning");
    // A string that is no kind of case is read from the answer.
    expect(journeyKind(split, "no such kind")).toBe("a split");
  });

  it("say 'a split and merge' where every split or merge of the path is Ensembl's split_and_merge", () => {
    if (!split) throw new Error("no split");
    expect(journeyKind(withFanReason(split, "split_and_merge"))).toBe("a split and merge");
    expect(journeyKind(split)).toBe("a split");
  });
});

/** A small graph's history: four releases, the second the busiest of new ids, the third of retirements. */
const history = {
  organism: "sus_scrofa",
  releases: [
    { release: 10, genes_active: 100, versions_active: 100, created: 100 },
    { release: 11, genes_active: 150, versions_active: 150, created: 450 },
    { release: 12, genes_active: 160, versions_active: 160, created: 20 },
    { release: 13, genes_active: 170, versions_active: 170, created: 10 },
  ],
  transitions: [
    { from_release: 10, to_release: 11, retired: 5, version_changes: 3, id_changes: 1, one_to_many: 2, many_to_one: 1 },
    {
      from_release: 11,
      to_release: 12,
      retired: 30,
      version_changes: 2,
      id_changes: 0,
      one_to_many: 0,
      many_to_one: 0,
    },
    { from_release: 12, to_release: 13, retired: 2, version_changes: 1, id_changes: 0, one_to_many: 1, many_to_one: 0 },
  ],
} as unknown as HistoryResponse;
const model = ringsOf(history, [
  { name: "A", first: 10, last: 11 },
  { name: "B", first: 12, last: 13 },
]);

describe("the rings' words", () => {
  it("name the orange mark as the documentation does, on the pointer's card", () => {
    expect(ringLifted(model, 1, { x: 0, y: 0 }).line).toMatch(/· 3 splits or merges$/);
    expect(ringLifted(model, 3, { x: 0, y: 0 }).line).toMatch(/· 1 split or merge$/);
  });

  it("say to a screen reader the first ring's exception, every count's extreme, the arcs and the request", () => {
    const said = ringsSentence(model, {
      moving: true,
      journey: " The journey this visit follows is the answer to X, Y, a split, 2 steps",
      thread: { from: 10, to: 13, lanes: 1, fan: true, handoff: false, external: true },
      years: { first: 2008, last: 2010 },
      request: "GET /api/v1/organisms/sus_scrofa/history",
    });
    expect(said).toContain("the first ring, 10, where the graph begins, has none");
    expect(said).toContain(
      "The most new gene ids: 450 at 11; the most retired: 30 at 12; the most splits or merges: 3 at 11.",
    );
    expect(said).toContain("The rings turn slowly, each at the pace of its changes.");
    expect(said).toContain("a blue line from the ring of release 10, where it is read, to the ring of release 13");
    expect(said).toContain("orange where Ensembl's mapping splits or merges there");
    expect(said).toContain("and a circle where it steps through another database");
    expect(said).toContain("moves one lane aside (once here). A light travels it every 20 seconds.");
    expect(said).toContain("an orange spoke for every gene version that splits or merges");
    expect(said).toContain("a scale of years stands on the ray straight down");
    expect(said).toContain("The first ring of each later assembly is in its own colour: B at 12.");
    expect(said).toMatch(/From GET \/api\/v1\/organisms\/sus_scrofa\/history\.$/);
    // Every tick's count, without the garbled clauses.
    expect(said).not.toMatch(/the other way round|as long as the rest/);
    const still = ringsSentence(model, { moving: false, journey: "", thread: null, years: null, request: "R" });
    expect(still).not.toMatch(/turn slowly|blue line|light travels|years/);
  });
});

describe("the rings' calm and their edge", () => {
  it("turn in the light theme at half the dark's pace", () => {
    expect(paceShare({ dark: true })).toBe(1);
    expect(paceShare({ dark: false })).toBe(0.5);
  });

  it("end at the picture's one right edge where the disc is narrower than its room", () => {
    // A wide, low window: the disc is as tall as the room and narrower than it.
    const room = {
      width: 2560,
      height: 760,
      words: { left: 640, top: 120, right: 1100, bottom: 500 },
      captionTop: 720,
      left: 640,
      right: 1920,
      reach: 2512,
    };
    const place = ringsPlace(room, 68);
    if (!place) throw new Error("no place");
    const reach = 1.75 * Math.max(3.5, Math.min(9, (1.45 * (place.outer - place.inner)) / 67));
    expect(place.cx + place.outer + reach).toBeCloseTo(2512, 0);
    // Not centred in its room: against the picture's right end.
    expect(place.cx).toBeGreaterThan((1100 + 56 + 2512) / 2 + 100);
  });
});

describe("the hero's one more ask", () => {
  it("is given a server's fault and an answer of another form, nothing the read asks again by itself", () => {
    const body = {
      code: "internal_error" as const,
      message: "x",
      argument: null,
      allowed: null,
      details: null,
      request_id: "r",
    };
    expect(heroRetries(new ApiError(500, body, null))).toBe(true);
    expect(heroRetries(new UnexpectedAnswerError("not of its form", 200))).toBe(true);
    expect(heroRetries(new ApiError(400, { ...body, code: "unknown_identifier" as const }, null))).toBe(false);
    expect(HERO_RETRY_SECONDS).toBe(10);
    const endpoint = "GET /api/v1/organisms/sus_scrofa/history";
    expect(failureWords(endpoint, new UnexpectedAnswerError("x", 200), { by: "wait", seconds: 10 })).toMatch(
      /it is asked again in 10 s\.$/,
    );
    expect(failureWords(endpoint, new UnexpectedAnswerError("x", 200), null)).toMatch(
      /reload the page to ask again\.$/,
    );
  });
});

describe("a release kept in the browser", () => {
  it("counts only where it is one of the graph's releases: anything else is no release seen", async () => {
    for (const kept of [0, -5, 9, 12.5, 200]) {
      vi.resetModules();
      const seen = await import("../src/lib/hero/seen");
      window.localStorage.setItem("idtrack-seen", JSON.stringify({ sus_scrofa: kept }));
      const before = seen.seenBefore("sus_scrofa", [10, 11, 12]);
      expect(before, String(kept)).toBeNull();
      expect(seen.grownSince(before, [10, 11, 12])).toEqual([]);
    }
  });
});

describe("the disc in the room the words leave", () => {
  it("is the largest whole disc clear of every block of the words, and moves little under a resize of a pixel", () => {
    // The words of a hero at 1440 by 836: the title's two lines, the sentence's two, the two actions (16 px about them).
    const blocks = [
      { left: 104, top: 80, right: 543, bottom: 150 },
      { left: 104, top: 150, right: 531, bottom: 220 },
      { left: 104, top: 245, right: 670, bottom: 297 },
      { left: 88, top: 316, right: 287, bottom: 388 },
      { left: 279, top: 316, right: 498, bottom: 388 },
    ];
    const at = (width: number) => ({
      width,
      height: 836,
      words: { left: 88, top: 80, right: 670, bottom: 388 },
      captionTop: 800,
      left: 104,
      right: width - 104,
      reach: width - 48,
      blocks,
    });
    const place = ringsPlace(at(1440), 68);
    if (!place) throw new Error("no place");
    const ticks = 1.75 * Math.max(3.5, Math.min(9, (1.45 * (place.outer - place.inner)) / 67));
    for (const b of blocks) {
      const dx = Math.max(b.left - place.cx, 0, place.cx - b.right);
      const dy = Math.max(b.top - place.cy, 0, place.cy - b.bottom);
      expect(Math.hypot(dx, dy)).toBeGreaterThanOrEqual(place.outer + ticks + 40 - 1);
    }
    expect(place.cx + place.outer + ticks).toBeLessThanOrEqual(1392 + 1e-6);
    expect(place.cy + place.outer + ticks).toBeLessThanOrEqual(800 - 22 + 1e-6);
    // At least as large as a disc kept clear of the words' whole box.
    const boxed = ringsPlace({ ...at(1440), blocks: [] }, 68);
    expect(place.outer).toBeGreaterThanOrEqual(boxed?.outer ?? 0);
    const moved = ringsPlace(at(1441), 68);
    if (!moved) throw new Error("no place");
    expect(Math.hypot(moved.cx - place.cx, moved.cy - place.cy)).toBeLessThanOrEqual(6);
    expect(Math.abs(moved.outer - place.outer)).toBeLessThanOrEqual(2);
  });
});

/** The human showcase's answers with a path, and the human graph's releases (48 to 116). */
const showcase = JSON.parse(fixture("homo_sapiens", "showcase").raw) as ShowcaseResponse;
const answers = convolutedAnswers(showcase, 1000);
const human = { releases: Array.from({ length: 69 }, (_, i) => 48 + i) };
const isHistory = (s: PathStep) => s.kind === "history" || s.kind === "self_loop";
const changed = (s: PathStep) => s.source !== null && stableId(s.source) !== stableId(s.target);
const ringOf = (release: number | null) => (release === null ? -1 : human.releases.indexOf(release));

describe("the visit's journey as one thread", () => {
  it("runs from the release read at to the release answered at, a grain or circle only where a step is taken", () => {
    let seen = 0;
    for (const r of answers) {
      const thread = threadOf(r, human);
      if (!thread) continue;
      seen++;
      const read = readRelease(r);
      if (read !== null) expect(thread.walk[0], r.query_id).toBe(ringOf(read));
      expect(thread.walk.at(-1), r.query_id).toBe(ringOf(r.to_release));
      // Consecutive rings of the walk are neighbours: the thread never jumps.
      for (let i = 1; i < thread.walk.length; i++)
        expect(Math.abs((thread.walk[i] ?? 0) - (thread.walk[i - 1] ?? 0)), r.query_id).toBe(1);
      // Every mark is a step of the journey at its ring: a history step at its new release, another at its own.
      const steps = journeySteps(r);
      thread.mark.forEach((m, ring) => {
        if (!m) return;
        const release = human.releases[ring];
        const here = steps.filter((s) =>
          isHistory(s) ? s.new_release === release : (s.release ?? s.new_release ?? s.old_release) === release,
        );
        expect(here.length, `${r.query_id} at ${String(release)}`).toBeGreaterThan(0);
        if (m === MARK.external) expect(here.some((s) => !isHistory(s) && changed(s))).toBe(true);
        if (m === MARK.fan) expect(here.some((s) => s.splits > 0 || s.merges > 0)).toBe(true);
      });
      // A lane is one stable id: the thread moves aside once for each history step between two stable ids, and only
      // between that step's two rings (an arc in that gap).
      const changes = steps.filter((s) => isHistory(s) && changed(s));
      expect(Math.max(0, ...thread.lane), r.query_id).toBe(changes.length);
      expect(thread.gap.filter((g) => g === 2).length, r.query_id).toBe(changes.length);
      // Along the walk: from 0 to 1, never back.
      const along = thread.walk.map((ring) => thread.along[ring] ?? 0);
      for (let i = 1; i < along.length; i++) expect(along[i]).toBeGreaterThanOrEqual(along[i - 1] ?? 0);
      expect(along.at(-1)).toBeCloseTo(1);
    }
    expect(seen).toBeGreaterThan(30);
  });

  it("keeps the rarer mark where two steps share a ring, and says what it shows", () => {
    const all = answers.flatMap((r) => {
      const thread = threadOf(r, human);
      return thread ? [{ r, thread }] : [];
    });
    // A split or merge wins over every other step at its ring.
    for (const { r, thread } of all)
      thread.mark.forEach((m, ring) => {
        const release = human.releases[ring];
        const fans = journeySteps(r).some(
          (s) => isHistory(s) && s.new_release === release && (s.splits > 0 || s.merges > 0),
        );
        if (fans) expect(m, `${r.query_id} at ${String(release)}`).toBe(MARK.fan);
      });
    const staircase = all.find(({ thread }) => Math.max(...thread.lane) >= 3);
    expect(staircase).toBeDefined();
    if (!staircase) return;
    const said = threadSaid(staircase.thread, human);
    expect(said.lanes).toBe(Math.max(...staircase.thread.lane));
    expect(said.from).toBe(human.releases[staircase.thread.walk[0] ?? 0]);
    expect(LANE).toBeCloseTo((7 * Math.PI) / 180);
  });

  it("walks back in time as it walks forward, from the release read at inward", () => {
    const backward = answers.filter((r) => r.to_release < (readRelease(r) ?? 0));
    expect(backward.length).toBeGreaterThan(0);
    for (const r of backward) {
      const thread = threadOf(r, human);
      if (!thread) continue;
      expect(thread.walk[0]).toBe(ringOf(readRelease(r)));
      expect(thread.walk.at(-1)).toBe(ringOf(r.to_release));
      expect(thread.walk.at(-1) ?? 0).toBeLessThan(thread.walk[0] ?? 0);
    }
  });

  it("crosses at least a third of the rings for most of the showcase's journeys, the ones a visit follows", () => {
    const spans = answers.map((r) => threadSpan(r, human));
    expect(spans.filter((s) => s >= 1 / 3).length).toBeGreaterThan(answers.length / 2);
    for (const s of spans) {
      expect(s).toBeGreaterThanOrEqual(0);
      expect(s).toBeLessThanOrEqual(1);
    }
    // A journey that passes fewer than two rings has no thread.
    const one = answers.find((r) => threadOf(r, { releases: [r.to_release] }) === null);
    expect(one).toBeDefined();
  });
});

describe("the fans' unit and the years", () => {
  it("count fans at 10 a spoke where ids are 100 a tick and the busiest run makes 169 ticks", () => {
    const releases = Array.from({ length: 68 }, (_, i) => 48 + i);
    const history = {
      organism: "homo_sapiens",
      releases: releases.map((release) => ({
        release,
        genes_active: 60_000,
        versions_active: 60_000,
        created: release === 113 ? 16_878 : release === 48 ? 30_000 : 500,
      })),
      transitions: releases.slice(1).map((release) => ({
        from_release: release - 1,
        to_release: release,
        retired: 300,
        version_changes: 1000,
        id_changes: 10,
        one_to_many: release === 55 ? 1_000 : 20,
        many_to_one: release === 55 ? 169 : 5,
      })),
    } as unknown as HistoryResponse;
    const model = ringsOf(history, [{ name: "GRCh38", first: 48, last: 115 }]);
    expect(model.unit).toBe(100);
    expect(model.turn).toBe(169);
    expect(model.fanUnit).toBe(10);
    for (const f of model.fans) expect(Math.ceil(f / model.fanUnit - 1e-4)).toBeLessThanOrEqual(model.turn);
  });

  it("stand at the first release of each year on the ray straight down, one step from the centre to the rim", () => {
    const releases = Array.from({ length: 68 }, (_, i) => 48 + i);
    // Releases of 2008 to 2024, four a year.
    const years = releases.flatMap((release, i) => (i % 4 === 0 ? [{ release, year: 2008 + i / 4 }] : []));
    const place = { cx: 1000, cy: 420, inner: 47, outer: 340 };
    const labels = yearLabels({ releases }, place, years, 1000);
    expect(labels.length).toBeGreaterThan(2);
    const step = Number(labels[1]?.name ?? 0) - Number(labels[0]?.name ?? 0);
    labels.forEach((l, i) => {
      expect(l.x).toBe(place.cx);
      expect(l.y).toBeCloseTo(place.cy + radiusOf(place, l.k, 68));
      expect(Number(l.name) % step).toBe(0);
      if (i > 0) expect(Number(l.name) - Number(labels[i - 1]?.name ?? 0)).toBe(step);
      expect(releases[l.k]).toBe(years.find((y) => String(y.year) === l.name)?.release);
    });
    expect(yearLabels({ releases }, place, [], 1000)).toEqual([]);
    // A graph of few releases far apart: every year.
    const few = [10, 11, 12, 13];
    const all = yearLabels(
      { releases: few },
      place,
      few.map((release, i) => ({ release, year: 2000 + i })),
      1000,
    );
    expect(all.map((l) => l.name)).toEqual(["2000", "2001", "2002", "2003"]);
  });
});
