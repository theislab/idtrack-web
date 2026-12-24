// @vitest-environment jsdom
// The API's reference: every endpoint, parameter, field and error of the document on one page, each endpoint's own page
// with its form, the request a form opens with, and the search's entries that lead there.
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { referenceOf } from "../scripts/docs/reference";
import { carryBody } from "../src/lib/api/carried";
import { listCall } from "../src/lib/api/calls";
import { ChangeRequest } from "../src/components/api/ChangeRequest";
import apiJson from "../src/generated/docs/api.json";
import referenceJson from "../src/generated/docs/reference.json";
import { cutAnswer } from "../src/lib/api/cut";
import { answerTrees, type SchemaNode } from "../src/lib/api/fields";
import { openedWith, organismOf, withJsonBody } from "../src/lib/api/form";
import { referenceHref, slugOf } from "../src/lib/api/places";
import type { ReferenceEndpoint } from "../src/lib/api/reference";
import { laidOut, sentBody, urlOf, type ApiBody } from "../src/lib/api/request";
import { OrganismsProvider } from "../src/lib/organisms";
import type { DocPage } from "../src/lib/docs/types";
import { endpoints, type OpenApiDocument } from "../src/lib/openapi";
import { routeOf } from "../src/lib/routes";
import { EndpointPage, FieldsPage } from "../src/pages/ReferencePage";

const RAW = readFileSync(join(import.meta.dirname, "..", "..", "api", "openapi.json"), "utf8");
const DOCUMENT = JSON.parse(RAW) as OpenApiDocument;
const { reference, recorded, names } = referenceOf(RAW);
const api = apiJson as unknown as DocPage;
const referenceText = referenceJson as unknown as DocPage;

function endpoint(slug: string): ReferenceEndpoint {
  const found = reference.endpoints.find((e) => e.slug === slug);
  if (!found) throw new Error(slug);
  return found;
}

/** An endpoint's page at an address, without a server. */
function open(slug: string, query = "") {
  vi.stubGlobal(
    "fetch",
    vi.fn(() => new Promise(() => undefined)),
  );
  window.history.replaceState(null, "", `/docs/api/reference/${slug}${query}`);
  return render(
    <OrganismsProvider>
      <EndpointPage slug={slug} recorded={recorded[slug] ?? { answers: [] }} />
    </OrganismsProvider>,
  );
}

const field = (name: RegExp) => screen.getByLabelText<HTMLInputElement>(name);

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("the reference as data", () => {
  it("holds every endpoint of the document once, each with a page of its own", () => {
    const keys = endpoints(DOCUMENT).map((e) => e.key);
    expect(reference.endpoints.map((e) => `${e.method} ${e.path}`).sort()).toEqual([...keys].sort());
    expect(new Set(names.map((e) => e.slug)).size).toBe(names.length);
    for (const { slug } of names) {
      expect(routeOf(`/docs/api/reference/${slug}`)).toMatchObject({ page: "endpoint", slug });
      expect(recorded[slug]?.answers.length, slug).toBeGreaterThan(0);
    }
  });

  it("keeps every error of an endpoint, its own or one of all", () => {
    for (const e of endpoints(DOCUMENT)) {
      const held = endpoint((e.operationId ?? "").replaceAll("_", "-"));
      const all = [...held.errors, ...reference.common].flatMap(({ status, codes }) =>
        codes.map((c) => `${String(status)} ${c}`),
      );
      const stated = e.answers.flatMap((a) => a.codes.map((c) => `${a.status} ${c}`));
      expect(all.sort(), e.key).toEqual(stated.sort());
    }
  });

  it("writes each schema out once, and leads there from every other field that holds it", () => {
    const trees = answerTrees(reference, reference.endpoints);
    const out: string[] = [];
    const led: string[] = [];
    const walk = (node: SchemaNode | null) => {
      if (node === null) return;
      if ("at" in node) led.push(node.at.id);
      else {
        out.push(node.id);
        for (const n of node.nodes) n.held.forEach(walk);
      }
    };
    for (const list of trees.values()) list.forEach(walk);
    expect(new Set(out).size).toBe(out.length);
    expect(out).toContain("schema-Candidate");
    expect(led.length).toBeGreaterThan(0);
    for (const id of led) expect(out).toContain(id);
  });
});

describe("the page of every endpoint", () => {
  it("shows every parameter, every field and every error, with nothing folded and no place named twice", () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(() => new Promise(() => undefined)),
    );
    window.history.replaceState(null, "", "/docs/api/fields");
    const { container } = render(
      <OrganismsProvider>
        <FieldsPage />
      </OrganismsProvider>,
    );
    expect(container.querySelector(".docs-section :is(details, [hidden])")).toBeNull();
    // The texts of a field stand one under the other: each is a paragraph, never its words apart.
    expect(container.querySelector(".fields__text > :is(span, code, a)")).toBeNull();
    const ids = [...container.querySelectorAll("[id]")].map((e) => e.id);
    expect(ids.filter((id, i) => ids.indexOf(id) !== i)).toEqual([]);
    for (const e of reference.endpoints) {
      const section = container.querySelector<HTMLElement>(`section[aria-labelledby="${e.slug}"]`);
      const said = [...(section?.querySelectorAll(".fields__name .mono") ?? [])].map((n) => n.textContent);
      for (const p of e.parameters) expect(said, e.slug).toContain(p.name);
      expect(section?.textContent).toContain(`${e.method} ${e.path}`);
    }
    const places = [...container.querySelectorAll<HTMLAnchorElement>('article a[href^="#"]')];
    expect(places.length).toBeGreaterThan(50);
    for (const a of places) expect(ids).toContain(a.hash.slice(1));
    // An error leads to its row of the reference, which says what raises it.
    const errors = [...container.querySelectorAll<HTMLAnchorElement>('a[href*="#error-"]')];
    const rows = referenceText.sections.flatMap((s) =>
      s.blocks.flatMap((b) => (b.kind === "table" ? b.rows.map((r) => r.id) : [])),
    );
    expect(errors.length).toBeGreaterThan(20);
    for (const a of errors) expect(rows).toContain(a.hash.slice(1));
  }, 30_000);

  it("writes the rules of a parameter once, and leads to them from every other endpoint that takes it", () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(() => new Promise(() => undefined)),
    );
    const { container } = render(
      <OrganismsProvider>
        <FieldsPage />
      </OrganismsProvider>,
    );
    const rules = [...container.querySelectorAll(".endpoint-entry > ul.fields .described__list > li")].map(
      (li) =>
        `${li.closest(".fields > li")?.querySelector(".fields__name .mono")?.textContent ?? ""}: ${li.textContent}`,
    );
    expect(rules.length).toBeGreaterThan(20);
    expect(rules.filter((rule, i) => rules.indexOf(rule) !== i)).toEqual([]);
  }, 30_000);
});

describe("an endpoint's page", () => {
  it("has the form, the request and the answer before what it says of itself, and opens a parameter's rules in place", () => {
    const { container } = open("convert");
    const form = container.querySelector("form");
    const about = container.querySelector("#about");
    expect(form && about && form.compareDocumentPosition(about) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(form?.textContent).toContain(endpoint("convert").path);
    const rule = /read at each release of the range/;
    expect(screen.queryByText(rule)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /^The Ensembl release your identifier was written at/ }));
    expect(screen.getByText(rule)).toBeTruthy();
  });

  it("opens with the request its answer was recorded for, and rewrites the code as a field changes", () => {
    const { container } = open("convert");
    expect(field(/^identifier/).value).toBe("GNB2L1");
    const code = () => container.querySelector(".code pre")?.textContent ?? "";
    expect(code()).toContain("identifier=GNB2L1");
    fireEvent.change(field(/^identifier/), { target: { value: "SEPT2" } });
    expect(code()).toContain("identifier=SEPT2");
    expect(container.querySelector(".sample__answer")?.textContent).toContain("A recorded answer");
  });

  it("is filled in from its address, and leaves the rest out", () => {
    open("convert", "?identifier=SEPT2&from_release=93&nothing=1");
    expect(field(/^identifier/).value).toBe("SEPT2");
    expect(field(/^from_release/).value).toBe("93");
    expect(field(/^to_database/).value).toBe("");
  });

  it("empties a parameter that cannot stand beside the one given", () => {
    const pair = reference.endpoints
      .flatMap((e) => e.parameters.map((p) => ({ e, p })))
      .find((x) => x.p.excludes.length);
    if (!pair) throw new Error("no endpoint excludes a parameter");
    const [other = ""] = pair.p.excludes;
    open(pair.e.slug, `?${other}=X`);
    expect(field(new RegExp(`^${other}`)).value).toBe("X");
    fireEvent.change(field(new RegExp(`^${pair.p.name}`)), { target: { value: "Y" } });
    expect(field(new RegExp(`^${other}`)).value).toBe("");
  });

  it("sends what it shows, writes it into its address and keeps the fields", () => {
    open("convert", "?identifier=SEPT2");
    fireEvent.change(field(/^from_release/), { target: { value: "84" } });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    const asked = vi.mocked(fetch).mock.calls.map(([to]) => (typeof to === "string" ? to : ""));
    expect(asked).toContain("/api/v1/organisms/homo_sapiens/convert?identifier=SEPT2&from_release=84");
    expect(new URLSearchParams(window.location.search).get("from_release")).toBe("84");
    expect(field(/^from_release/).value).toBe("84");
  });

  it("sends a list as text or as JSON", () => {
    const { container } = open("convert-batch");
    const code = () => container.querySelector(".code pre")?.textContent ?? "";
    expect(code()).toContain("text/plain");
    fireEvent.click(within(screen.getByRole("radiogroup", { name: "How the list is sent" })).getByText("As JSON"));
    expect(code()).toContain("application/json");
    expect(code()).toContain("identifiers");
  });
});

describe("the request a form opens with", () => {
  const convert = endpoint("convert");
  const none = new URLSearchParams();

  it("is another organism's where the server or the address says so", () => {
    expect(organismOf(null, [])).toBe("homo_sapiens");
    expect(organismOf("mouse", ["homo_sapiens"])).toBe("mouse");
    expect(organismOf(null, ["sus_scrofa"])).toBe("sus_scrofa");
    const pig = openedWith(convert, "sus_scrofa", { identifier: "TP53", gene: "ENSSSCG1" }, none, null);
    expect(pig.values).toEqual({ organism: "sus_scrofa", identifier: "TP53" });
  });

  it("holds the list the reader came with", () => {
    const call = listCall("homo_sapiens", { identifiers: ["A", "B"], from_release: 84 });
    carryBody(call);
    const { container } = open("convert-batch", new URL(referenceHref(call), "http://localhost").search);
    expect(container.querySelector("textarea")?.value).toBe("A\nB");
    expect(field(/^from_release/).value).toBe("84");
  });

  it("holds the whole of a sample of the guide that is to be changed, and its own at any other address", () => {
    const samples = api.sections.flatMap((s) => s.blocks.flatMap((b) => (b.kind === "request" ? [b.request] : [])));
    const withBody = samples.filter((r) => r.body);
    expect(withBody.length).toBeGreaterThan(1);
    for (const request of withBody) {
      const slug = slugOf(request.operation);
      const { search } = new URL(referenceHref(request), "http://localhost");
      const { getByRole, unmount } = render(<ChangeRequest request={request} />);
      fireEvent.click(getByRole("link", { name: "Change this request" }));
      unmount();
      const held = (query: string) => {
        const { container, unmount: close } = open(slug, query);
        const text = container.querySelector("textarea")?.value ?? "";
        close();
        return text;
      };
      const written = (body: ApiBody | null) =>
        body?.kind === "json" ? laidOut(body.text) : (body?.names.join("\n") ?? "");
      expect(held(search)).toBe(written(request.body));
      expect(held("?organism=homo_sapiens&to_release=100")).toBe(written(endpoint(slug).request.body));
    }
  });

  it("as JSON is the same request", () => {
    const batch = endpoint("convert-batch");
    const list = listCall("homo_sapiens", { identifiers: ["A"], from_release: 84, inference: false });
    const json = withJsonBody(list, reference.schemas[batch.body?.schema ?? ""] ?? []);
    expect(JSON.parse(sentBody(json)?.text ?? "")).toEqual({ identifiers: ["A"], from_release: 84, inference: false });
    expect(urlOf("", json)).not.toContain("from_release");
  });
});

describe("a recorded answer cut to what its text speaks of", () => {
  it("keeps the values asked for and says where more stands", () => {
    const text = '{"a":1,"b":{"c":2,"d":3},"e":[{"f":2,"g":3}]}';
    const shown = cutAnswer({ type: "application/json", text }, ["b.c", "e.0.f"]);
    expect(shown.kind).toBe("json");
    const said = shown.kind === "json" ? shown.text : "";
    for (const kept of ['"c": 2', '"f": 2', "…"]) expect(said).toContain(kept);
    expect(said).not.toMatch(/"a"|"d"|"g"/);
  });

  it("breaks its lines for the room of its frame, and loses nothing by it", () => {
    const text = '{"b":{"cause":"a name of its own","d":3},"e":[{"field":"ENSG00000204628","g":3}],"i":["one","two"]}';
    const cut = (room?: number) => {
      const shown = cutAnswer({ type: "application/json", text }, ["b.cause", "e.0.field", "i"], room);
      return shown.kind === "json" ? shown.text : "";
    };
    expect(
      Math.max(
        ...cut()
          .split("\n")
          .map((line) => line.length),
      ),
    ).toBeGreaterThan(40);
    expect(
      Math.max(
        ...cut(40)
          .split("\n")
          .map((line) => line.length),
      ),
    ).toBeLessThanOrEqual(40);
    expect(cut(40).replace(/\s/g, "")).toBe(cut().replace(/\s/g, ""));
  });

  it("keeps the columns asked for of a table, its first lines aside", () => {
    const text = "# made\nquery\tstatus\ttarget\nA\tconverted\tB\n";
    expect(cutAnswer({ type: "text/tab-separated-values", text }, ["query", "target"])).toEqual({
      kind: "table",
      columns: ["query", "target"],
      rows: [["A", "B"]],
      of: 3,
    });
  });
});
