// The site's own pages and the files beside them: every key the code keeps in the browser is on the privacy page,
// every source of IDTrack's data has its terms on the licences page, every page has its description and link cards,
// and the generators (licences, icons, security.txt) do what they say.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { cardSvg, faviconSvg, iconSvg, icoFile, readLogo } from "../scripts/icons.ts";
import { copyrightOf, fontCopyright, fontText, packageOf, textFile } from "../scripts/licences.ts";
import { expiresOf, securityTxt, SECURITY_CONTACT } from "../scripts/site-files.ts";
import ENDPOINTS from "../src/generated/endpoints.json" with { type: "json" };
import docs from "../src/generated/idtrack_docs.json" with { type: "json" };
import licences from "../src/generated/licences.json" with { type: "json" };
import { writtenDate } from "../src/lib/site/dates";
import { metaHead, metaOf } from "../src/lib/pageMeta";
import { pageAt, PAGES } from "../src/lib/pages";
import { routeOf } from "../src/lib/routes";
import pagePaths from "./fixtures/page_paths.json";
import { standing } from "../src/lib/site/accessibility";
import { DATA_TERMS } from "../src/lib/site/dataTerms";
import { drawOrder, endedThreads, roundThread } from "../src/lib/site/endedThread";
import { STORED, storedHere } from "../src/lib/site/storage";
import { documentTitle } from "../src/lib/title";

const web = join(import.meta.dirname, "..");

function sources(folder: string): string[] {
  return readdirSync(folder).flatMap((name) => {
    const path = join(folder, name);
    return statSync(path).isDirectory() ? sources(path) : /\.(ts|tsx)$/.test(name) ? [path] : [];
  });
}

describe("the privacy page's list of what the browser keeps", () => {
  it("names every key the code stores under, in the page and in index.html", () => {
    const keys = new Set<string>();
    for (const file of sources(join(web, "src"))) {
      const text = readFileSync(file, "utf8");
      for (const m of text.matchAll(/const DATABASE = "([^"]+)"/g)) keys.add(m[1] ?? "");
      if (!/(local|session)Storage\.setItem/.test(text)) continue;
      for (const m of text.matchAll(/const\s+\w*(?:KEY|PREFIX)\s*=\s*"([^"]+)"/g)) keys.add(m[1] ?? "");
    }
    for (const m of readFileSync(join(web, "index.html"), "utf8").matchAll(/Storage\.getItem\("([^"]+)"\)/g))
      keys.add(m[1] ?? "");
    expect(keys.size).toBeGreaterThanOrEqual(4);
    const listed = STORED.map((s) => s.key.replace(/…$/, ""));
    for (const key of keys) expect(listed, key).toContain(key);
  });

  it("lists each key once", () => {
    const keys = STORED.map((s) => s.key);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it("says in both languages what each key holds and for how long", () => {
    for (const s of STORED)
      for (const lang of ["en", "de"] as const) expect(s[lang].holds && s[lang].when).toBeTruthy();
  });

  it("holds the keys of counting only on a server that counts", () => {
    expect(storedHere(null)).toEqual(STORED.filter((s) => !s.counting));
    expect(storedHere("G-TEST1234")).toEqual(STORED);
  });
});

describe("the thread that ends on the page of an address that leads nowhere", () => {
  // A graph of releases 10 to 15: A lives to the last release; B (of the first family) ends at 12 with a history edge
  // to A at 12, so A continues it; C comes back after a gap and lives to the last; D ends at 14 with no edge out; E
  // ends at 13, its only edge out (to C) at 11, before its end; F ends at 12 and lives on in nobody.
  const body = {
    organism: "x",
    content_digest: "d",
    releases: [10, 11, 12, 13, 14, 15],
    genes: 6,
    families: 3,
    ids: ["A", "B", "C", "D", "E", "F"],
    family_starts: [0, 2, 5],
    active: [
      [[10, 15]],
      [[10, 12]],
      [
        [10, 11],
        [13, 15],
      ],
      [[11, 14]],
      [[10, 13]],
      [[10, 12]],
    ],
    versions: [[12], [], [13], [11], [], []],
    edges: [
      [1, 0, 12, 13],
      [2, 3, 11, 12],
      [4, 2, 11, 12],
    ],
  };

  it("is every id whose last active release is before the graph's last and that no history edge leaves at or after it", () => {
    // B ends at 12, but its edge to A at 12 continues it: it is not an end. D, E and F end.
    expect(endedThreads(body)).toEqual([
      { index: 3, id: "D", first: 11, last: 14 },
      { index: 4, id: "E", first: 10, last: 13 },
      { index: 5, id: "F", first: 10, last: 12 },
    ]);
    // An edge that leaves at its last release continues an id too (D, here).
    expect(endedThreads({ ...body, edges: [[3, 0, 14, 15]] }).map((t) => t.id)).toEqual(["B", "E", "F"]);
    // A thread too short to be seen to run is not drawn: F runs through 3 of 6 releases, D and E through 4.
    expect(endedThreads(body, 3.5 / 6).map((t) => t.id)).toEqual(["D", "E"]);
    // An id that comes back after a gap and lives to the last release has not ended.
    expect(endedThreads({ ...body, active: body.active.map(() => [[10, 15]]) })).toEqual([]);
    expect(endedThreads({ ...body, ids: [], active: [] })).toEqual([]);
  });

  it("is asked about in the visit's draw's order: from the draw's place onwards, round to the start", () => {
    const ended = ["a", "b", "c", "d", "e"];
    expect(drawOrder(ended, 0, 3)).toEqual(["a", "b", "c"]);
    expect(drawOrder(ended, 3, 3)).toEqual(["d", "e", "a"]);
    // Each draw starts at another id: two loads with different draws name different ids.
    expect(drawOrder(ended, 7, 1)).toEqual(["c"]);
    expect(drawOrder(ended, 8, 1)).toEqual(["d"]);
    expect(drawOrder(ended, 2, 9)).toEqual(["c", "d", "e", "a", "b"]);
    expect(drawOrder([], 4)).toEqual([]);
  });

  it("is drawn among the nearest ids that are active at its last release and run on to the graph's last", () => {
    const thread = endedThreads(body)[0];
    if (!thread) throw new Error("no thread");
    expect(thread.id).toBe("D");
    // D ends at 14: A and C are active then and run on to 15; B, E and F end before, with it or are not active at 14.
    const all = roundThread(body, thread, 40);
    expect(all.body.ids).toEqual(["A", "C", "D"]);
    expect(all.index).toBe(2);
    expect(all.body.active).toEqual([body.active[0], body.active[2], body.active[3]]);
    expect(all.body.versions).toEqual([[12], [13], [11]]);
    expect(all.body.family_starts).toEqual([0, 1]);
    // Only the edges between ids kept, renumbered.
    expect(all.body.edges).toEqual([[1, 2, 11, 12]]);
    // The nearest first where there is room for fewer: C (one place away) before A (three).
    expect(roundThread(body, thread, 1).body.ids).toEqual(["C", "D"]);
    // An id that runs through fewer than three releases is a dash, not a thread: G (14 to 15) is left out.
    const withG = {
      ...body,
      ids: [...body.ids, "G"],
      active: [...body.active, [[14, 15]]],
      versions: [...body.versions, []],
    };
    expect(roundThread(withG, thread, 40).body.ids).toEqual(["A", "C", "D"]);
  });
});

describe("the accessibility statement's standing", () => {
  const one = [{ criterion: "1.4.11 Non-text Contrast", en: "A mark.", de: "Eine Marke." }];

  it("says the site meets the standard in part only while it lists what falls short", () => {
    for (const lang of ["en", "de"] as const) {
      const none = standing([], lang);
      expect(`${none.summary} ${none.status}`).not.toMatch(/in part|teilweise|listed below|steht unten/);
      expect(none.summary).toMatch(
        lang === "en" ? /no criterion is known to fail at the date/ : /ist kein Kriterium bekannt, das sie verfehlt/,
      );
      expect(none.status).toMatch(lang === "en" ? /no criterion is known to fail/ : /kein Kriterium bekannt/);
      const some = standing(one, lang);
      expect(some.summary).toMatch(lang === "en" ? /meets it in part/ : /teilweise vereinbar/);
      expect(some.status).toMatch(lang === "en" ? /each with its criterion/ : /jeweils mit seinem Kriterium/);
    }
  });
});

describe("the licences page", () => {
  it("gives every source of IDTrack's data its terms, from the source's own page", () => {
    const names = docs.sources.items.flatMap((i) => i.resources.map((r) => r.name));
    expect(names.length).toBeGreaterThan(5);
    for (const name of names) {
      const terms = DATA_TERMS[name];
      expect(terms, name).toBeDefined();
      expect(terms?.url, name).toMatch(/^https:\/\//);
    }
    expect(Object.keys(DATA_TERMS).sort()).toEqual([...names].sort());
  });

  it("lists the bundle's packages, each with its licence and its text", () => {
    expect(licences.packages.filter((p) => p.font).map((p) => p.family)).toEqual([
      "Inter",
      "JetBrains Mono",
      "Source Serif 4",
    ]);
    // The serif is the site's own cut of its package's face, under a name that does not claim to be the original.
    expect(licences.packages.filter((p) => p.servedAs).map((p) => [p.family, p.servedAs])).toEqual([
      ["Source Serif 4", "IDTrack Serif"],
    ]);
    for (const p of licences.packages) {
      expect(p.license, p.name).toMatch(/\S/);
      expect(readFileSync(join(web, "public", p.text), "utf8").length, p.name).toBeGreaterThan(100);
    }
  });

  it("reads a package from a module's path, names its text, finds its copyright line", () => {
    expect(packageOf("/x/node_modules/react-dom/cjs/react-dom.js")).toBe("react-dom");
    expect(packageOf("node_modules/@fontsource-variable/inter/files/a.woff2")).toBe("@fontsource-variable/inter");
    expect(packageOf("/x/node_modules/a/node_modules/@s/b/index.js")).toBe("@s/b");
    expect(packageOf("/x/src/App.tsx")).toBeNull();
    expect(textFile("@fontsource-variable/inter")).toBe("fontsource-variable-inter.txt");
    expect(copyrightOf("MIT License\n\nCopyright (c) Meta Platforms, Inc. and affiliates.\n")).toBe(
      "Copyright (c) Meta Platforms, Inc. and affiliates.",
    );
    // Every copyright line of a text, each once (a licence may name more than one holder).
    expect(copyrightOf("Copyright 2010 A\n\nterms\nCopyright 2001 B\nCopyright 2010 A\n")).toBe(
      "Copyright 2010 A\nCopyright 2001 B",
    );
    // A font's notice is the one its own file states, before the licence's own first sentence.
    const serif = readFileSync(join(web, "src/fonts/idtrack-serif.woff2"));
    expect(fontCopyright(serif)).toMatch(/^© 2014 - \d{4} Adobe .*Reserved Font Name ‘Source’\.$/);
    expect(fontText("© Them", "a.woff2", "Google Inc.\n\nThis Font Software is licensed under the SIL")).toBe(
      "© Them\n(the copyright notice as the font file a.woff2 states it)\n\nThis Font Software is licensed under the SIL",
    );
    expect(licences.packages.find((p) => p.family === "Source Serif 4")?.copyright).toMatch(/Adobe/);
    // The licence's own words about copyright notices are no copyright line.
    expect(copyrightOf("Google Inc.\n\nThis license is copied below\ncopyright statement(s).\n")).toBe("");
  });
});

describe("the pages' heads", () => {
  it("describe every page", () => {
    for (const { path, description } of PAGES) expect(description.length, path).toBeGreaterThan(40);
    for (const state of ["answer", "none"]) expect(metaOf(state)?.noindex, state).toBe(true);
    // Each address once, each route once but the endpoints', and a page's other language leads back to it.
    expect(new Set(PAGES.map(({ path }) => path)).size).toBe(PAGES.length);
    const names = PAGES.map(({ page }) => page).filter((page) => page !== "endpoint");
    expect(new Set(names).size).toBe(names.length);
    for (const { path, other } of PAGES) if (other) expect(pageAt(other)?.other, path).toBe(path);
  });

  it("route the site's pages, in both languages, and give each its title", () => {
    expect(routeOf("/legal")).toMatchObject({ page: "legal", title: "Legal notice" });
    expect(routeOf("/legal/de")).toMatchObject({ page: "legal-de", title: "Impressum" });
    expect(routeOf("/privacy/de/")).toMatchObject({ page: "redirect", to: "/privacy/de" });
    expect(routeOf("/licences").page).toBe("licences");
    expect(routeOf("/accessibility").page).toBe("accessibility");
    expect(routeOf("/legal/fr").page).toBe("none");
    // An address of an odd form is a page exactly where the server answers it as one (the list both read).
    for (const { path, page } of pagePaths.paths) expect(routeOf(path).page !== "none", path).toBe(page);
    expect(routeOf("/%63onvert")).toMatchObject({ page: "redirect", to: "/convert" });
    expect(documentTitle("Legal notice")).toBe("Legal notice · IDTrack");
    expect(documentTitle("Convert", "TP53")).toBe("TP53 · Convert · IDTrack");
    // A gene without a symbol is shown by the ID that names its page.
    expect(documentTitle("ENSG00000161570", "ENSG00000161570")).toBe("ENSG00000161570 · IDTrack");
  });

  it("describe an endpoint in the first sentence of its own document", () => {
    const said = ENDPOINTS.map(({ slug }) => metaOf(`/docs/api/reference/${slug}`)?.description ?? "");
    expect(new Set(said).size).toBe(ENDPOINTS.length);
    for (const sentence of said) expect(sentence).toMatch(/^[A-Z][^`]{30,}\.$/);
    expect(metaOf("/docs/api/reference/convert")?.description).toBe(
      "The gene an identifier is at the release you name, with the evidence for it.",
    );
  });

  it("carry the title, the description, the canonical address, the other language and the cards", () => {
    const head = metaHead("Impressum", { description: 'Das "Impressum" & mehr', lang: "de", other: "/legal" });
    expect(head).toContain("<title>Impressum · IDTrack</title>");
    expect(head).toContain('<meta name="description" content="Das &quot;Impressum&quot; &amp; mehr">');
    expect(head).toContain('<link rel="canonical" href="%ORIGIN%%PATH%">');
    expect(head).toContain('<link rel="alternate" hreflang="en" href="%ORIGIN%/legal">');
    expect(head).toContain('<link rel="alternate" hreflang="de" href="%ORIGIN%%PATH%">');
    expect(head).toContain('<link rel="alternate" hreflang="x-default" href="%ORIGIN%/legal">');
    expect(head).toContain('<meta property="og:image" content="%ORIGIN%/social-card.png">');
    expect(head).toContain('<meta name="twitter:card" content="summary_large_image">');
    const missing = metaHead("Not found", { description: "No page.", noindex: true }, false);
    expect(missing).toContain('<meta name="robots" content="noindex">');
    expect(missing).not.toContain("canonical");
    expect(missing).not.toContain("og:url");
  });
});

describe("security.txt", () => {
  it("names the contact and expires less than a year after the build", () => {
    const now = new Date("2026-11-28T13:45:00Z");
    expect(expiresOf(now).toISOString()).toBe("2027-11-27T00:00:00.000Z");
    const text = securityTxt(now);
    expect(text).toContain(`Contact: ${SECURITY_CONTACT}\n`);
    expect(text).toContain("Expires: 2027-11-27T00:00:00Z\n");
    expect(text.endsWith("\n")).toBe(true);
    // Every line is a comment or a field of RFC 9116.
    for (const line of text.trim().split("\n"))
      expect(line).toMatch(/^(#.*|(Contact|Expires|Preferred-Languages): \S.*)$/);
  });
});

describe("the icons and the card", () => {
  const logo = readLogo(readFileSync(join(web, "src", "components", "logoPaths.ts"), "utf8"));

  it("read the mark from the module the site draws it from", () => {
    expect(logo.nodes).toHaveLength(9);
    expect(logo.edges).toMatch(/^M\d/);
    expect(logo.markWidth).toBeGreaterThan(0);
  });

  it("draw the mark on paper, inside the safe zone of a maskable icon", () => {
    const svg = iconSvg(logo, 512);
    expect(svg).toContain('width="512" height="512"');
    const [, x, y, scale] = /translate\(([\d.]+) ([\d.]+)\) scale\(([\d.]+)\)/.exec(svg)?.map(Number) ?? [];
    expect(Math.min(x ?? 0, y ?? 0)).toBeGreaterThanOrEqual(512 * 0.1);
    expect((scale ?? 0) * logo.markWidth).toBeLessThanOrEqual(512 * 0.8);
  });

  it("draw the card as the home's sheet: its title, the whole disc of the recorded releases, the name", () => {
    const card = cardSvg(logo);
    expect(card).toContain('width="1200" height="630"');
    for (const words of ["Every gene ID", "has a history.", "IDTrack", "GNB2L1", "RACK1"])
      expect(card).toContain(`>${words}</text>`);
    const { releases } = JSON.parse(
      readFileSync(join(web, "tests", "fixtures", "homo_sapiens", "history.json"), "utf8"),
    ) as { releases: unknown[] };
    expect(card.match(/<circle r="[\d.]+" fill="none"/g)).toHaveLength(releases.length);
    // The disc, its last ring's ticks and its gene's name stand inside the card.
    const [, x, y] = /translate\((\d+) (\d+)\)" font-family="JetBrains Mono"/.exec(card)?.map(Number) ?? [];
    const outer = Math.max(...[...card.matchAll(/<circle r="([\d.]+)" fill="none"/g)].map((m) => Number(m[1])));
    expect((x ?? 0) + outer).toBeLessThanOrEqual(1200 - 40);
    expect((y ?? 0) + outer).toBeLessThanOrEqual(630 - 40);
    expect((y ?? 0) - outer).toBeGreaterThanOrEqual(40);
    expect((x ?? 0) - outer).toBeGreaterThanOrEqual(600);
  });

  it("are the files the script made from the current logo (scripts/icons.lock.json)", () => {
    const lock = JSON.parse(readFileSync(join(web, "scripts", "icons.lock.json"), "utf8")) as { files: object };
    expect(Object.keys(lock.files).sort()).toEqual([
      "apple-touch-icon.png",
      "favicon.ico",
      "favicon.svg",
      "icon-192.png",
      "icon-512.png",
      "social-card.png",
    ]);
  });
});

describe("the favicon", () => {
  const logo = readLogo(readFileSync(join(web, "src", "components", "logoPaths.ts"), "utf8"));

  it("is the mark itself: its own nodes at their own sizes, cropped to its ink, its edges heavier as 16 px needs", () => {
    const svg = faviconSvg(logo, "currentColor");
    const side = Number(/viewBox="[-\d.]+ [-\d.]+ ([\d.]+) /.exec(svg)?.[1]);
    const stroke = Number(/stroke-width="([\d.]+)"/.exec(svg)?.[1]);
    const radii = [...svg.matchAll(/ r="([\d.]+)"/g)].map((m) => Number(m[1]));
    const px = 16 / side;
    // The ink fills the square but for a margin of a few per cent.
    expect(side).toBeLessThan((logo.markWidth + 2 * Math.max(...radii)) * 1.05);
    // An edge is about one pixel of a 16 px tab; only the edges are heavier than the mark's.
    expect(stroke * px).toBeGreaterThanOrEqual(0.85);
    expect(stroke).toBeLessThanOrEqual(logo.stroke * 3);
    // Every node at the mark's own radius: the five sizes of node stay apart (no node is lifted to another's size).
    expect(radii).toEqual(logo.nodes.map(([, , r]) => r));
    expect(new Set(radii).size).toBe(5);
  });

  it("is served as /favicon.ico in 16, 32 and 48 px, each a PNG", () => {
    const ico = readFileSync(join(web, "public", "favicon.ico"));
    expect(ico.readUInt16LE(2)).toBe(1);
    const count = ico.readUInt16LE(4);
    const sizes = Array.from({ length: count }, (_, i) => ico.readUInt8(6 + 16 * i));
    expect(sizes).toEqual([16, 32, 48]);
    const first = ico.readUInt32LE(6 + 12);
    expect(ico.subarray(first, first + 4).toString("latin1")).toBe("\x89PNG");
    const one = icoFile([{ size: 16, png: Buffer.from("\x89PNG", "latin1") }]);
    expect(one.length).toBe(6 + 16 + 4);
  });
});

describe("the legal pages' dates", () => {
  it("are written in each language's form", () => {
    expect(writtenDate("2026-11-28", "en")).toBe("28 November 2026");
    expect(writtenDate("2026-03-01", "de")).toBe("1. März 2026");
  });
});
