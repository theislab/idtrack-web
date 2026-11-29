// The site's own pages and the files beside them: every key the code keeps in the browser is on the privacy page,
// every source of IDTrack's data has its terms on the licences page, every page has its description and link cards,
// and the generators (licences, icons, security.txt) do what they say.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { cardSvg, faviconSvg, iconSvg, icoFile, readLogo } from "../scripts/icons.ts";
import { copyrightOf, fontCopyright, fontText, packageOf, textFile } from "../scripts/licences.ts";
import { expiresOf, securityTxt, SECURITY_CONTACT } from "../scripts/site-files.ts";
import docs from "../src/generated/idtrack_docs.json" with { type: "json" };
import licences from "../src/generated/licences.json" with { type: "json" };
import { writtenDate } from "../src/lib/site/dates";
import { metaHead, PAGE_META } from "../src/lib/pageMeta";
import { PAGE_PATHS, routeOf } from "../src/lib/routes";
import pagePaths from "./fixtures/page_paths.json";
import { standing } from "../src/lib/site/accessibility";
import { DATA_TERMS } from "../src/lib/site/dataTerms";
import { endedThread, roundThread } from "../src/lib/site/endedThread";
import { STORED } from "../src/lib/site/storage";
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
});

describe("the thread that ends on the page of an address that leads nowhere", () => {
  // A graph of releases 10 to 15: the first id lives to the last release, the second (of the first family) ends at 12,
  // the third comes back after a gap and lives to the last, the fourth ends at 14.
  const body = {
    organism: "x",
    content_digest: "d",
    releases: [10, 11, 12, 13, 14, 15],
    genes: 4,
    families: 3,
    focus_families: 1,
    ids: ["A", "B", "C", "D"],
    family_starts: [0, 2, 3],
    active: [
      [[10, 15]],
      [[10, 12]],
      [
        [10, 11],
        [13, 15],
      ],
      [[11, 14]],
    ],
    versions: [[12], [], [13], [11]],
    edges: [
      [0, 1, 12, 13],
      [2, 3, 11, 12],
    ],
  };

  it("is the first id of the answer, in its order, whose last active release is before the graph's last", () => {
    expect(endedThread(body)).toEqual({ index: 1, id: "B", first: 10, last: 12 });
    // An id that comes back after a gap and lives to the last release has not ended.
    expect(
      endedThread({
        ...body,
        active: [
          [[10, 15]],
          [[10, 15]],
          [
            [10, 11],
            [13, 15],
          ],
          [[11, 14]],
        ],
      })?.id,
    ).toBe("D");
    expect(endedThread({ ...body, active: body.active.map(() => [[10, 15]]) })).toBeNull();
    expect(endedThread({ ...body, ids: [], active: [] })).toBeNull();
  });

  it("is drawn with the ids round it in the answer's order, their families and edges kept", () => {
    const thread = endedThread(body);
    if (!thread) throw new Error("no thread");
    const all = roundThread(body, thread, 40);
    expect(all.body.ids).toEqual(["A", "B", "C", "D"]);
    expect(all.index).toBe(1);
    expect(all.body.family_starts).toEqual([0, 2, 3]);
    expect(all.body.edges).toEqual(body.edges);
    const two = roundThread(body, thread, 2);
    expect(two.body.ids).toEqual(["A", "B", "C"]);
    expect(two.body.active).toEqual([body.active[0], body.active[1], body.active[2]]);
    expect(two.body.versions).toEqual([[12], [], [13]]);
    // Only the edges between ids kept.
    expect(two.body.edges).toEqual([[0, 1, 12, 13]]);
    expect(two.body.family_starts).toEqual([0, 2]);
  });
});

describe("the accessibility statement's standing", () => {
  const one = [{ criterion: "1.4.11 Non-text Contrast", en: "A mark.", de: "Eine Marke." }];

  it("says the site meets the standard in part only while it lists what falls short", () => {
    for (const lang of ["en", "de"] as const) {
      const none = standing([], lang);
      expect(`${none.summary} ${none.status}`).not.toMatch(/in part|teilweise|listed below|steht unten/);
      expect(none.status).toMatch(lang === "en" ? /know of no criterion it fails/ : /kennen kein Kriterium/);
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
    // A font's notice is the one its own file states, before the licence's own first sentence.
    const serif = readFileSync(
      join(web, "node_modules/@fontsource-variable/source-serif-4/files/source-serif-4-latin-wght-normal.woff2"),
    );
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
    for (const path of PAGE_PATHS) expect(PAGE_META[path]?.description.length ?? 0, path).toBeGreaterThan(40);
    for (const frame of ["organism", "answer", "none"]) expect(PAGE_META[frame]).toBeDefined();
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
  });

  it("carry the title, the description, the canonical address, the other language and the cards", () => {
    const head = metaHead("Impressum", { description: 'Das "Impressum" & mehr', lang: "de", alternate: "/legal" });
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
    expect(cardSvg(logo)).toContain('width="1200" height="630"');
    expect(cardSvg(logo)).toContain(">IDTrack</text>");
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

  it("is the mark at its optical size: cropped to its ink, its edges and smallest nodes legible at 16 px", () => {
    const svg = faviconSvg(logo, "currentColor");
    const side = Number(/viewBox="[-\d.]+ [-\d.]+ ([\d.]+) /.exec(svg)?.[1]);
    const stroke = Number(/stroke-width="([\d.]+)"/.exec(svg)?.[1]);
    const radii = [...svg.matchAll(/ r="([\d.]+)"/g)].map((m) => Number(m[1]));
    const px = 16 / side;
    // The ink fills the square but for a margin of a few per cent.
    expect(side).toBeLessThan((logo.markWidth + 2 * Math.max(...radii)) * 1.05);
    expect(stroke * px).toBeGreaterThanOrEqual(1.15);
    expect(Math.min(...radii) * 2 * px).toBeGreaterThanOrEqual(2.9);
    expect(radii).toHaveLength(logo.nodes.length);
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
