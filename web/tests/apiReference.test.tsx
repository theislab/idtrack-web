// @vitest-environment jsdom
// The API page's reference, read from the OpenAPI document: an endpoint's row opens to one flat reference (its parts
// headed one under another, nothing in them folded again); a schema's description stands whole, every paragraph; the
// schemas an answer holds are links to the page's Schemas; the console never sends two parameters the document gives
// alone; an example asking another graph than the one in view says which.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { EndpointSection, SchemaAbout } from "../src/components/api/EndpointSection";
import { exampleRequest, recordedRequest } from "../src/lib/apiExamples";
import { endpoints, schemaDescription, schemasOf, type Endpoint, type OpenApiDocument } from "../src/lib/openapi";

const TEXT = readFileSync(join(import.meta.dirname, "..", "..", "api", "openapi.json"), "utf8");
const DOCUMENT = JSON.parse(TEXT) as OpenApiDocument;
const LIST = endpoints(DOCUMENT);
const HELD = ["homo_sapiens", "mus_musculus"];

function draw(endpoint: Endpoint, inView: string | null = null) {
  return render(
    <EndpointSection
      document={DOCUMENT}
      endpoint={endpoint}
      example={exampleRequest(endpoint, "homo_sapiens", null, HELD)}
      recorded={recordedRequest(endpoint)}
      origin="https://idtrack.example"
      organisms={HELD}
      open
      onToggle={() => undefined}
      raw={TEXT}
      inView={inView}
    />,
  );
}

const find = (operation: string): Endpoint => {
  const found = LIST.find((e) => e.operationId === operation);
  if (!found) throw new Error(`no endpoint ${operation}`);
  return found;
};

/** The last sentence of a text. */
function lastSentence(text: string): string {
  const sentences = text.trim().split(/(?<=\.)\s+/);
  return sentences[sentences.length - 1] ?? "";
}

/** A text as the page writes it (the code spans' backticks are the page's code, not text). */
const plain = (text: string) => text.replace(/`/g, "").replace(/\s+/g, " ");

describe("a schema's description", () => {
  const many = Object.keys(DOCUMENT.components?.schemas ?? {}).filter(
    (name) => schemaDescription(DOCUMENT, name).split("\n\n").length > 1,
  );

  it("stands whole, every paragraph, with no fold of its own, for every schema of more than one", () => {
    expect(many.length).toBeGreaterThanOrEqual(7);
    for (const name of many) {
      const whole = schemaDescription(DOCUMENT, name);
      const { container, unmount } = render(<SchemaAbout text={whole} />);
      const about = container.querySelector<HTMLElement>(".schema__about");
      expect(about?.querySelectorAll("p"), name).toHaveLength(whole.split("\n\n").length);
      expect(plain(about?.textContent ?? ""), name).toContain(plain(lastSentence(whole)));
      expect(about?.querySelector("button, details"), name).toBeNull();
      unmount();
    }
  });

  it("is written once, in the page's Schemas: an endpoint names its answer's schema and links it there", () => {
    const { container } = draw(find("list_releases"));
    const whole = schemaDescription(DOCUMENT, "ReleasesResponse");
    expect(whole.split("\n\n").length).toBeGreaterThan(1);
    expect(plain(container.textContent)).not.toContain(plain(lastSentence(whole)));
    expect(container.querySelector('a[href="#schema-ReleasesResponse"]')).not.toBeNull();
    expect(container.querySelector(".schema__fields")).toBeNull();
  });

  it("each schema an endpoint holds, at any depth, is one of the page's Schemas, once", () => {
    const names = schemasOf(DOCUMENT, LIST);
    expect(new Set(names).size).toBe(names.length);
    for (const name of [
      "ConversionResult",
      "Candidate",
      "SharedIdentifierCheck",
      "ReleaseDate",
      "ListDate",
      "SourceInference",
    ])
      expect(names).toContain(name);
  });
});

describe("an endpoint opened", () => {
  it("is one flat reference: About, Try it, Response, its recorded answer; no fold, tabs or menu inside", () => {
    for (const endpoint of LIST) {
      const { container, unmount } = draw(endpoint);
      const body = container.querySelector(".endpoint__body");
      const parts = [...(body?.querySelectorAll(".endpoint__part-title") ?? [])].map((h) => h.textContent);
      expect(parts.slice(0, 3), endpoint.key).toEqual(["About", "Try it", "Response"]);
      expect(
        body?.querySelector('details, [role="tablist"], [role="tab"], button[aria-expanded], .menu__trigger'),
      ).toBeNull();
      unmount();
    }
  });
});

describe("the console", () => {
  const lineages = find("lineages");

  it("reads the parameters the document gives alone", () => {
    const by = new Map(lineages.parameters.map((p) => [p.name, p.excludes]));
    expect(by.get("id")).toEqual(["limit"]);
    expect(by.get("limit")).toEqual(["id"]);
    expect(LIST.filter((e) => e !== lineages).every((e) => e.parameters.every((p) => !p.excludes.length))).toBe(true);
  });

  it("empties a parameter given alone as another is set, so it never sends both", () => {
    const { container } = draw(lineages);
    const field = (name: string) => screen.getByLabelText<HTMLInputElement>(new RegExp(`^${name}`));
    const curl = () => container.querySelector(".code-block__pre")?.textContent ?? "";
    fireEvent.change(field("limit"), { target: { value: "50" } });
    expect(field("id").value).toBe("");
    fireEvent.change(field("id"), { target: { value: "ENSG00000141510" } });
    expect(field("limit").value).toBe("");
    expect(curl()).toContain("lineages?id=ENSG00000141510");
    expect(curl()).not.toContain("limit=");
    fireEvent.change(field("limit"), { target: { value: "20" } });
    expect(field("id").value).toBe("");
    expect(curl()).toContain("lineages?limit=20");
  });
});

describe("an example", () => {
  const convert = find("convert");

  it("says which graph it asks where the organism in view is another", () => {
    const other = draw(convert, "mus_musculus");
    expect(other.container.querySelector(".endpoint__for")?.textContent).toBe(
      "For Homo sapiens, as the document records it.",
    );
    other.unmount();
    const same = draw(convert, "homo_sapiens");
    expect(same.container.querySelector(".endpoint__for")).toBeNull();
  });
});
