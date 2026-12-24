// No link of the site leads nowhere: every address written in a page, a component or a text of the documentation is a
// page of the site, and a place it names (its fragment) stands on that page. Read from the source, where a link is
// written; an address put together from data (`${...}`) is held to its page and, where it names no place of its own
// making, to its place.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { buildDocs, linksOf, placesOf } from "../scripts/docs/build";
import { sourcesOfRepository } from "../scripts/docs";
import reference from "../src/generated/reference.json";
import { codeHref, familiesIn } from "../src/lib/docs/codes";
import { routeOf } from "../src/lib/routes";

const SRC = join(import.meta.dirname, "..", "src");
const files = readdirSync(SRC, { recursive: true, encoding: "utf8" })
  .filter((name) => /\.tsx?$/.test(name) && !name.startsWith("generated") && !name.startsWith(join("api", "")))
  .map((name) => ({ name, text: readFileSync(join(SRC, name), "utf8") }));

/** Where a link is written: a `to` or an `href`, or what goes to an address (`go`, `follow`, `navigate`, `href`). */
const LINK = /\b(?:(?:to|href)=\{?|(?:go|follow|navigate|href|withOrganism)\()\s*(["'`])(\/(?!\/)[^"'`]*)\1/g;
const links = files.flatMap(({ name, text }) =>
  [...text.matchAll(LINK)].map((m) => ({ from: name, to: (m[2] ?? "").replaceAll(/\$\{[^}]*\}/g, "x") })),
);

/** Every place a page's source gives an id to, in any component. */
const written = new Set(
  files.flatMap(({ text }) => [...text.matchAll(/\bid(?:=\{?|: )["'`]([A-Za-z][\w-]*)["'`]/g)].map((m) => m[1] ?? "")),
);

const documentation = buildDocs(await sourcesOfRepository());
const places = new Map(documentation.pages.map((page) => [page.path, new Set(placesOf(page))]));

/** What is wrong with an address, or null. */
function fault(to: string): string | null {
  const { pathname, hash } = new URL(to, "http://local");
  // The api's own addresses and the files the server sends beside the pages.
  if (/^\/(?:api\/|clients\/|llms|licences\/|sitemap|fonts\/)/.test(pathname)) return null;
  const { page } = routeOf(pathname);
  if (page === "none" || page === "redirect") return `${to} is no page`;
  const place = decodeURIComponent(hash.slice(1)).split("/")[0] ?? "";
  if (!place || place === "x") return null;
  return (places.get(pathname) ?? written).has(place) ? null : `${to} names no place of its page`;
}

describe("the site's links", () => {
  it("are read from the source", () => {
    expect(links.length).toBeGreaterThan(40);
    expect(links.map((l) => l.to)).toContain("/about#cite");
    expect(fault("/nowhere")).not.toBeNull();
    expect(fault("/docs/codes#nowhere")).not.toBeNull();
    expect(fault("/docs/codes#note-contested")).toBeNull();
  });

  it("lead to a page and to a place on it, in every page and component", () => {
    expect(links.flatMap((l) => (fault(l.to) === null ? [] : [`${l.from}: ${String(fault(l.to))}`]))).toEqual([]);
  });

  it("lead from every field of the API's reference that names a family of codes to its table, with a row for each value", () => {
    const fields = Object.values(reference.schemas).flat();
    const led = fields.flatMap((field) => {
      const named = familiesIn(field.description).flatMap((part) => (typeof part === "string" ? [] : [part]));
      const [first] = named;
      const values = first ? [...field.type.matchAll(/"([^"]*)"/g)].map((m) => codeHref(first.family, m[1] ?? "")) : [];
      return [...named.map((part) => part.to), ...values];
    });
    expect(led.length).toBeGreaterThan(150);
    expect(led.flatMap((to) => fault(to) ?? [])).toEqual([]);
  });

  it("lead to a page and to a place on it, in every text of the documentation", () => {
    const own = linksOf(documentation).filter((l) => l.to.startsWith("/"));
    expect(own.length).toBeGreaterThan(100);
    expect(own.flatMap((l) => (fault(l.to) === null ? [] : [`${l.from}: ${String(fault(l.to))}`]))).toEqual([]);
  });
});
