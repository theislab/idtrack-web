// @vitest-environment jsdom
// The words of the home's picture (lib/hero/words.ts): what a ring says when it is in hand, the picture in sentences for
// a reader who does not see it, and what its caption says when it cannot be drawn, with the one more ask of the home.
import { describe, expect, it } from "vitest";
import { ApiError, UnexpectedAnswerError, UnreachableError, type AnyRequestError } from "../src/api/client";
import type { GeneLife, HistoryResponse, ReleasesResponse } from "../src/api/types";
import { failureSentence } from "../src/lib/hero/failure";
import { historyOfGene, type History } from "../src/lib/hero/histories";
import { ringsOf } from "../src/lib/hero/rings";
import { genesLine, pictureSentences, readingOf, readingSentence } from "../src/lib/hero/words";
import { groupedInteger } from "../src/lib/numbers";
import type { ReleaseDates } from "../src/lib/releaseDates";
import { askUntilAnswered } from "../src/lib/recovery";
import { nextVisit, visitIndex } from "../src/lib/site/visit";
import { description, fixture } from "./fixtures";

const read = (name: string): unknown => JSON.parse(fixture("homo_sapiens", name).raw);
const history = read("history") as HistoryResponse;
const model = ringsOf(history, description("homo_sapiens"));
const releases = model.rings.map((r) => r.release);
const followed = historyOfGene(read("gene_renamed") as GeneLife, ["HGNC Symbol"], releases);
const dates: ReleaseDates = new Map((read("releases") as ReleasesResponse).releases.map((r) => [r.release, r]));
const ringOf = (release: number) => model.rings.findIndex((r) => r.release === release);

describe("a ring in hand", () => {
  it("says its release, its date, its own counts and the followed gene there, every number whole", () => {
    const reading = readingOf(model, ringOf(76), dates, followed);
    const row = history.releases.find((r) => r.release === 76);
    const into = history.transitions.find((t) => t.to_release === 76);
    expect(reading).toMatchObject({
      release: 76,
      assembly: "GRCh38",
      counts: {
        created: groupedInteger(row?.created ?? -1),
        retired: groupedInteger(into?.retired ?? -1),
        fans: `${groupedInteger((into?.one_to_many ?? 0) + (into?.many_to_one ?? 0))} splits and merges`,
      },
      genes: [{ name: "GNB2L1", id: expect.stringMatching(/^ENSG00000204628\.\d+$/) as string }],
    });
    expect(reading && readingSentence(reading)).toMatch(
      /^Ensembl 76 \(Aug 2014, GRCh38\): [\d\s]+ gene IDs new, [\d\s]+ retired, [\d\s]+ splits and merges; GNB2L1 is ENSG00000204628\.\d+$/,
    );
  });

  it("says at the first release what it lists, for its IDs are not new, and nothing it does not know", () => {
    const first = readingOf(model, 0, new Map(), null);
    expect(first).toMatchObject({ counts: null, date: null, genes: [] });
    expect(first && readingSentence(first)).toBe(
      `Ensembl 48 (${model.rings[0]?.assembly ?? ""}): ${first?.active ?? ""} gene IDs, where the data begin`,
    );
    expect(readingOf(model, model.rings.length, dates, followed)).toBeNull();
  });

  it("says each gene the path has parted into, by its name or its ID", () => {
    const lane = (gene: string, names: [number, string][]): History["lanes"][number] => ({
      gene,
      from: 48,
      to: 116,
      by: "recorded",
      answer: true,
      versions: [[48, 3]],
      names,
    });
    const parted: History = {
      identifier: "X",
      form: "symbol",
      release: 48,
      lanes: [lane("G1", [[48, "ONE"]]), lane("G2", [])],
      turns: [],
    };
    const reading = readingOf(model, ringOf(60), dates, parted);
    expect(reading && genesLine(reading.genes)).toBe("2 genes: ONE, G2.3");
    expect(reading && readingSentence(reading)).toMatch(/splits and merges; 2 genes: ONE, G2\.3$/);
  });
});

describe("the picture in sentences", () => {
  it("say what a ring is, what each mark counts, the busiest release, the assemblies and the gene followed", () => {
    const said = pictureSentences(model, dates, followed, false);
    const most = model.rings.reduce((a, b) => ((b.created ?? 0) > (a.created ?? 0) ? b : a));
    expect(said).toContain("Each Ensembl release from 48 (Dec 2007) to 116 (");
    expect(said).toContain(`one mark for ${groupedInteger(model.unit)}`);
    expect(said).toContain(`one mark for ${groupedInteger(model.fanUnit)}`);
    expect(said).toContain(groupedInteger(most.created ?? 0));
    expect(said).toContain("GRCh37 at 55 and to GRCh38 at 76");
    expect(said).toMatch(
      /ENSG00000204628, in \d+ versions: Ensembl calls it GNB2L1 from release 48 .*, then RACK1 from/,
    );
    expect(said).not.toContain("one at a time");
    expect(pictureSentences(model, dates, null, false)).not.toContain("ENSG");
    // The others that come are said once, in a sentence that stays the same whichever stands.
    expect(pictureSentences(model, dates, followed, true)).toContain("one at a time");
  });
});

describe("a picture that is not drawn", () => {
  const body = {
    code: "server_busy" as const,
    message: "Busy.",
    argument: null,
    allowed: null,
    details: null,
    request_id: "x",
  };

  /** What the caption says while the failure is waited out as it was planned. */
  const said = async (error: AnyRequestError): Promise<string> => {
    const leave = new AbortController();
    let sentence = "";
    await askUntilAnswered(
      () => Promise.reject(error),
      leave.signal,
      (waits) => {
        if (waits) sentence = failureSentence(waits.error);
        leave.abort();
      },
      1,
    ).catch(() => {
      sentence ||= failureSentence(error);
    });
    return sentence;
  };

  it("says what answered and what happens next, as it is planned", async () => {
    const drawn = "The picture is not drawn: ";
    expect(await said(new ApiError(503, body, 3))).toBe(
      `${drawn}the server answered 503 (server_busy). It is asked again in 3 s.`,
    );
    expect(await said(new UnreachableError("down"))).toBe(
      `${drawn}no server answered. It is asked again in 5 s, or as soon as the server answers.`,
    );
    expect(await said(new UnreachableError("offline", null, true))).toBe(
      `${drawn}the browser is offline. It is asked again when the connection returns.`,
    );
    expect(await said(new UnexpectedAnswerError("x", 200))).toBe(
      `${drawn}the server’s answer could not be read. It is asked again in 10 s.`,
    );
    expect(await said(new ApiError(400, { ...body, code: "unknown_identifier" }, null))).toBe(
      `${drawn}the server answered 400 (unknown_identifier). Reload the page to ask again.`,
    );
  });
});

describe("a drawing chosen among several (the unknown address, an empty thread)", () => {
  it("is the next one each time the page is drawn again, and nothing is kept in the browser", () => {
    const first = nextVisit();
    expect(nextVisit()).toBe(first + 1);
    expect(visitIndex(first + 1, 18)).toBe((visitIndex(first, 18) + 1) % 18);
    expect(visitIndex(first, 0)).toBe(0);
    expect(window.localStorage).toHaveLength(0);
    expect(window.sessionStorage).toHaveLength(0);
  });
});
