// @vitest-environment jsdom
// The headers of the API's answers on the API page: every header the OpenAPI document declares for an answer is named
// under that answer's status in the endpoint's Response tab, with the document's description on its card, and
// Conventions lists every header the document describes once, with which answers carry it.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Answers } from "../src/components/api/EndpointSection";
import { endpoints, sharedHeaders, type OpenApiDocument } from "../src/lib/openapi";
import { HeadersOfAnswers } from "../src/pages/ApiPage";

const TEXT = readFileSync(join(import.meta.dirname, "..", "..", "api", "openapi.json"), "utf8");
const DOCUMENT = JSON.parse(TEXT) as OpenApiDocument;

interface Raw {
  paths: Record<string, Record<string, { responses: Record<string, { $ref?: string; headers?: object }> }>>;
  components: {
    responses: Record<string, { headers?: object }>;
    headers: Record<string, { description?: string }>;
  };
}
const RAW = JSON.parse(TEXT) as Raw;

/** The headers the document declares for each answer, read here on their own (a refusal written once and referred to
 *  is followed to its place). */
function declared(path: string, method: string): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const [status, given] of Object.entries(RAW.paths[path]?.[method]?.responses ?? {})) {
    const answer = given.$ref ? RAW.components.responses[given.$ref.split("/").pop() ?? ""] : given;
    out[status] = Object.keys(answer?.headers ?? {});
  }
  return out;
}

describe("the headers of the answers", () => {
  const list = endpoints(DOCUMENT);

  it("every header of every answer of the document is named in its endpoint's answers", () => {
    let seen = 0;
    for (const endpoint of list) {
      const { container, unmount } = render(<Answers endpoint={endpoint} />);
      const named = new Set(
        [...container.querySelectorAll(".api-headers__item .mono")].map((b) => `${b.textContent}: the header`),
      );
      for (const [status, headers] of Object.entries(declared(endpoint.path, endpoint.method.toLowerCase()))) {
        // Each status's row names its own headers; those every refusal carries are named once, under the list.
        const row = [...container.querySelectorAll(".answers__row")].find(
          (r) => r.querySelector("dt")?.textContent === status,
        );
        expect(row, `${endpoint.key} ${status}`).toBeTruthy();
        for (const name of headers) {
          expect(named.has(`${name}: the header`), `${endpoint.key} ${status} ${name}`).toBe(true);
          seen += 1;
        }
      }
      unmount();
    }
    expect(seen).toBeGreaterThan(100);
  });

  it("each header carries the document's description of it", () => {
    for (const endpoint of list)
      for (const answer of endpoint.answers)
        for (const header of answer.headers) {
          const shared = RAW.components.headers[header.name]?.description;
          if (shared !== undefined) expect(header.description, header.name).toBe(shared);
          expect(header.description.length, `${endpoint.key} ${answer.status} ${header.name}`).toBeGreaterThan(20);
        }
  });

  it("Conventions lists every header the document describes, with which answers carry it", () => {
    const shared = sharedHeaders(DOCUMENT);
    expect(shared.map((h) => h.name).sort()).toEqual(Object.keys(RAW.components.headers).sort());
    const { container } = render(<HeadersOfAnswers shared={shared} list={list} />);
    const rows = [...container.querySelectorAll(".api-header-list__row")];
    const names = rows.map((r) => r.querySelector("dt .mono")?.textContent);
    for (const h of shared) expect(names).toContain(h.name);
    // A header that some endpoints' answers carry alone (the files of the batch and of the join: Content-Disposition)
    // is listed too, with how many of the endpoints carry it.
    const disposition = rows.find((r) => r.querySelector("dt .mono")?.textContent === "Content-Disposition");
    const carrying = Object.values(RAW.paths).filter((methods) =>
      Object.values(methods as Record<string, { responses?: Record<string, { headers?: object }> }>).some((operation) =>
        Object.values(operation.responses ?? {}).some((r) => "Content-Disposition" in (r.headers ?? {})),
      ),
    ).length;
    expect(carrying).toBe(2);
    expect(disposition?.textContent).toContain(`the success of ${String(carrying)} of the`);
    const where = (name: string) =>
      rows.find((r) => r.querySelector("dt .mono")?.textContent === name)?.querySelector(".api-header-list__where")
        ?.textContent;
    expect(where("X-Request-ID")).toBe("every answer");
    expect(where("Retry-After")).toBe("the refusals 429 and 503");
  });
});
