// @vitest-environment jsdom
// The API page's reference, read from the OpenAPI document: a schema's description stands whole where its part is
// opened, every paragraph and no fold of its own; a phone opens an endpoint's Response with the fields folded; the
// console never sends two parameters the document gives alone; an example asking another graph than the one in view
// says which.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { EndpointSection, SchemaAbout } from "../src/components/api/EndpointSection";
import { exampleRequest, recordedRequest } from "../src/lib/apiExamples";
import {
  endpoints,
  schemaDescription,
  type Endpoint,
  type EndpointTab,
  type OpenApiDocument,
} from "../src/lib/openapi";

const TEXT = readFileSync(join(import.meta.dirname, "..", "..", "api", "openapi.json"), "utf8");
const DOCUMENT = JSON.parse(TEXT) as OpenApiDocument;
const LIST = endpoints(DOCUMENT);
const HELD = ["homo_sapiens", "mus_musculus"];

function draw(endpoint: Endpoint, tab: EndpointTab, inView: string | null = null) {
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
      tab={tab}
      onTab={() => undefined}
      raw={TEXT}
      inView={inView}
    />,
  );
}

/** Open every folded schema of the tab (each is made on its first opening), to the depth drawn. */
function openAll(root: HTMLElement) {
  for (let round = 0; round < 8; round++) {
    const closed = [...root.querySelectorAll<HTMLDetailsElement>("details.schema__nested:not([open])")];
    if (!closed.length) return;
    for (const details of closed)
      act(() => {
        details.open = true;
        details.dispatchEvent(new Event("toggle"));
      });
  }
}

/** The last sentence of a text. */
function lastSentence(text: string): string {
  const sentences = text.trim().split(/(?<=\.)\s+/);
  return sentences[sentences.length - 1] ?? "";
}

/** A text as the page writes it (the code spans' backticks are the page's code, not text). */
const plain = (text: string) => text.replace(/`/g, "").replace(/\s+/g, " ");

afterEach(() => {
  vi.unstubAllGlobals();
});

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

  it("is the one an answer's fields show: the releases' Response holds its schema's whole description", () => {
    const releases = LIST.find((e) => e.operationId === "list_releases");
    if (!releases) throw new Error("no releases endpoint");
    const { container } = draw(releases, "response");
    openAll(container);
    const whole = schemaDescription(DOCUMENT, "ReleasesResponse");
    expect(whole.split("\n\n").length).toBeGreaterThan(1);
    expect(plain(container.textContent)).toContain(plain(lastSentence(whole)));
    // The schema it holds (ReleaseDate), opened, is whole too.
    expect(plain(container.textContent)).toContain(plain(lastSentence(schemaDescription(DOCUMENT, "ReleaseDate"))));
  });
});

describe("an endpoint on a phone", () => {
  const convert = LIST.find((e) => e.operationId === "convert");
  if (!convert) throw new Error("no convert endpoint");
  const phone = (matches: boolean) => {
    vi.stubGlobal(
      "matchMedia",
      (query: string) =>
        ({
          matches: matches && query === "(max-width: 640px)",
          media: query,
          addEventListener: () => undefined,
          removeEventListener: () => undefined,
        }) as unknown as MediaQueryList,
    );
  };

  it("opens Response with the fields of its answer folded; a wide screen opens them", () => {
    phone(true);
    const narrow = draw(convert, "response");
    const fields = (root: HTMLElement) =>
      [...root.querySelectorAll<HTMLDetailsElement>("details.schema__nested--top")].find((d) =>
        d.querySelector("summary")?.textContent.startsWith("Fields of the answer"),
      );
    expect(fields(narrow.container)?.open).toBe(false);
    narrow.unmount();
    phone(false);
    const wide = draw(convert, "response");
    expect(fields(wide.container)?.open).toBe(true);
  });
});

describe("the console", () => {
  const lineages = LIST.find((e) => e.operationId === "lineages");
  if (!lineages) throw new Error("no lineages endpoint");

  it("reads the parameters the document gives alone", () => {
    const by = new Map(lineages.parameters.map((p) => [p.name, p.excludes]));
    expect(by.get("id")).toEqual(["limit"]);
    expect(by.get("limit")).toEqual(["id"]);
    expect(LIST.filter((e) => e !== lineages).every((e) => e.parameters.every((p) => !p.excludes.length))).toBe(true);
  });

  it("empties a parameter given alone as another is set, so it never sends both", () => {
    const { container } = draw(lineages, "try");
    const field = (name: string) => screen.getByLabelText<HTMLInputElement>(new RegExp(`^${name}`));
    const curl = () => container.querySelector(".endpoint__run")?.textContent ?? "";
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
  const convert = LIST.find((e) => e.operationId === "convert");
  if (!convert) throw new Error("no convert endpoint");

  it("says which graph it asks where the organism in view is another", () => {
    const other = draw(convert, "examples", "mus_musculus");
    expect(other.container.querySelector(".endpoint__for")?.textContent).toBe(
      "For Homo sapiens, as the document records it.",
    );
    other.unmount();
    const same = draw(convert, "examples", "homo_sapiens");
    expect(same.container.querySelector(".endpoint__for")).toBeNull();
  });
});
