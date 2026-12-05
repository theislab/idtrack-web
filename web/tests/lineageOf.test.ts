// The family of one gene id (`GET …/lineages?id=`), as a real server answered it for the human graph: the client
// asks it under its own query and reads it as it reads the first families, and History's band lays it out alone with
// the layout of the field.
import { afterEach, describe, expect, it, vi } from "vitest";
import { api } from "../src/api/client";
import type { LineagesResponse } from "../src/api/types";
import { layoutLineages } from "../src/lib/explore/lineageLayout";
import { fixture } from "./fixtures";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("the lineage of one id", () => {
  const recorded = fixture("homo_sapiens", "lineage_of_split_id");
  const body = JSON.parse(recorded.raw) as LineagesResponse;

  it("is asked by its id alone and read as the lineages are", async () => {
    const fetch = vi.fn(() =>
      Promise.resolve(
        new Response(recorded.raw, {
          status: 200,
          headers: { "content-type": "application/json", "x-request-id": "r" },
        }),
      ),
    );
    vi.stubGlobal("fetch", fetch);
    const answer = await api.lineageOf("homo_sapiens", "ENSG00000263949");
    expect(String((fetch.mock.calls[0] as unknown[])[0])).toMatch(
      /\/api\/v1\/organisms\/homo_sapiens\/lineages\?id=ENSG00000263949$/,
    );
    expect(answer.data).toEqual(body);
  });

  it("is one whole family, its id among its ids, its edges inside it", () => {
    expect(recorded.query).toEqual({ id: "ENSG00000263949" });
    expect(body.family_starts).toEqual([0]);
    // The showcase of the graph (searched on release 116) names no gene of this family.
    expect(body.focus_families).toBe(0);
    expect(body.ids).toContain("ENSG00000263949");
    expect(body.active).toHaveLength(body.ids.length);
    expect(body.versions).toHaveLength(body.ids.length);
    for (const edge of body.edges) {
      expect(edge[0]).toBeLessThan(body.ids.length);
      expect(edge[1]).toBeLessThan(body.ids.length);
    }
  });

  it("is laid out alone as the field lays out its families, the id drawn", () => {
    const layout = layoutLineages(body);
    expect(layout.shown).toBe(body.ids.length);
    expect(layout.releases).toEqual(body.releases);
    const at = body.ids.indexOf("ENSG00000263949");
    const n = layout.releases.length;
    const drawn = Array.from({ length: n }, (_, k) => layout.y[at * n + k]).filter((y) => !Number.isNaN(y ?? NaN));
    expect(drawn.length).toBeGreaterThan(0);
  });
});
