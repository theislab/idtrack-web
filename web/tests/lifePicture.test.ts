// The picture of a life that a reader takes away: a document that needs nothing of the page. Its inks are the light
// theme's tokens, its text is text, it carries its title, its words, its source and its address, and it holds every
// mark of the page's drawing.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { pictureOfLife, PICTURE_WIDTH } from "../src/components/life/pictureOfLife";
import { PNG_WIDTH } from "../src/components/life/pictureActions";
import { assemblyBands } from "../src/lib/assemblyBands";
import { INK } from "../src/lib/life/inks";
import { lifeKeyOf } from "../src/lib/life/key";
import { layoutLife } from "../src/lib/life/layout";
import { crisp, STYLE } from "../src/lib/life/marks";
import { WIDE } from "../src/lib/life/swatches";
import { widthOf } from "../src/components/figure/rule";
import { lifeOfAnswer, type LifeModel } from "../src/lib/life/model";
import { lifeSentences, lifeTitle } from "../src/lib/life/words";
import { datesOf } from "../src/lib/releaseDates";
import { description, releasesResponse } from "./fixtures";
import { answer } from "./lives";

const tokens = readFileSync(new URL("../src/styles/tokens.css", import.meta.url), "utf8");
const sheet = readFileSync(new URL("../src/styles/life.css", import.meta.url), "utf8");
const human = description("homo_sapiens");

function lifeOf(name: string): LifeModel {
  const life = lifeOfAnswer(answer(name));
  if (!life) throw new Error(`no life in ${name}`);
  return life;
}

/** A token's value in the light theme (the first the sheet gives), a token that names another followed to it. */
function token(name: string): string {
  const value = new RegExp(`${name}:\\s*([^;]+);`).exec(tokens)?.[1]?.trim() ?? "";
  const other = /^var\((--[\w-]+)\)$/.exec(value)?.[1];
  return other === undefined ? value : token(other);
}

/** The token the page paints a tone with (life.css). */
function tokenOf(tone: string): string {
  const rule = new RegExp(
    `\\.life-(?:fill|stroke)--${tone} \\{\\s*(?:fill|stroke): var\\((?:--fig-ground, var\\()?(--[\\w-]+)`,
  );
  return rule.exec(sheet)?.[1] ?? "";
}

describe("the picture of a life", () => {
  const life = lifeOf("tie_entry_genes");
  const source = pictureOfLife(life, human, {
    dates: datesOf(releasesResponse()),
    address: "https://example.org/convert?id=X&from=80",
    idtrack: () => Promise.resolve("0.2.0"),
  });

  it("is drawn in the light theme's inks, whatever the theme on screen", () => {
    for (const [tone, { color, opacity }] of Object.entries(INK)) {
      expect(color.toLowerCase(), tone).toBe(token(tokenOf(tone)).toLowerCase());
      if (opacity !== undefined) expect(sheet, tone).toContain(`fill-opacity: ${String(opacity)};`);
    }
  });

  it("has a rule of the page's for every tone a mark is filled or drawn in", () => {
    for (const [role, { fill, stroke }] of Object.entries(STYLE)) {
      if (fill) expect(sheet, role).toContain(`.life-fill--${fill} {`);
      if (stroke) expect(sheet, role).toContain(`.life-stroke--${stroke} {`);
    }
  });

  it("carries its title, its words, its source and its address, each as text", async () => {
    const { svg, width } = await source.draw("");
    const read = new Texts(svg);
    expect(read.text("title")).toBe(lifeTitle(life));
    expect(read.text("desc")).toBe(lifeSentences(life).join(" "));
    const lines = read.all("text");
    expect(lines[0]).toBe(lifeTitle(life));
    expect(lines.at(-1)).toBe("https://example.org/convert?id=X&from=80");
    expect(lines.at(-2)).toMatch(
      /^Human · Ensembl \d+ \(\d{4}\) to \d+ \(\d{4}\) · IDTrack 0\.2\.0 · graph [0-9a-f]{8}$/,
    );
    expect(PNG_WIDTH).toBe(3 * width);
  });

  it("holds every text of the drawing and needs no style sheet of the page", async () => {
    const { svg } = await source.draw("");
    const drawn = layoutLife(life, {
      width: PICTURE_WIDTH,
      releases: human.releases,
      bands: assemblyBands(human),
    }).marks.flatMap((m) => (m.type === "text" ? [m.text] : []));
    const lines = new Texts(svg).all("text");
    for (const text of drawn) expect(lines).toContain(text);
    // Its rule stands over it: the assemblies, the question's two releases, then the releases and their years.
    const at = (text: string) => lines.indexOf(text);
    const over = ["GRCh38", `read at ${life.read?.label ?? ""}`, `asked at ${String(life.asked)}`, String(life.asked)];
    for (const text of over) expect(at(text), text).toBeGreaterThan(0);
    for (const text of over) expect(at(text), text).toBeLessThan(at(life.lanes[0]?.gene ?? ""));
    expect(svg).not.toMatch(/class=|var\(--|<style/);
    expect((await source.draw("@font-face{}")).svg).toContain("<style>@font-face{}</style>");
  });

  it("says what each of its marks is, between its headline and its rule", async () => {
    const { svg, width } = await source.draw("");
    const { marks } = layoutLife(life, {
      width: PICTURE_WIDTH,
      releases: human.releases,
      bands: assemblyBands(human),
    });
    const said = lifeKeyOf(marks).map(({ text }) => text);
    expect(said.length).toBeGreaterThan(3);
    expect(new Texts(svg).all("text").slice(1, 1 + said.length)).toEqual(said);
    // Each entry within the picture's margins, and none on another.
    const key = /<g id="key"[^>]*>([^]*?)<\/g>\n<\/g>/.exec(svg)?.[1] ?? "";
    const starts = [...key.matchAll(/<g transform="translate\(([\d.]+) ([\d.]+)\)">/g)].map((m) => ({
      x: Number(m[1]),
      row: Number(m[2]),
    }));
    expect(starts).toHaveLength(said.length);
    starts.forEach(({ x, row }, i) => {
      const end = x + WIDE + 8 + widthOf(said[i] ?? "", "words");
      const next = starts[i + 1];
      expect(end, said[i]).toBeLessThanOrEqual(width - 48);
      if (next?.row === row) expect(next.x, said[i]).toBeGreaterThan(end);
    });
  });

  it("names every release drawn where nothing was read", async () => {
    const { svg } = await pictureOfLife({ ...life, read: null }, human, {
      dates: datesOf(releasesResponse()),
      address: "/names",
      idtrack: () => Promise.resolve(null),
    }).draw("");
    const [first, last] = [Math.min(...human.releases), Math.max(...human.releases)];
    expect(new Texts(svg).all("text").at(-2)).toMatch(
      new RegExp(`Ensembl ${String(first)} \\(\\d{4}\\) to ${String(last)} \\(\\d{4}\\)`),
    );
  });

  it("is saved under the name of what was asked", () => {
    expect(source.name).toBe(
      `idtrack_${life.query}_${life.read?.label ?? ""}_${String(life.asked)}`.replace(/[^\w.-]+/g, "-"),
    );
  });

  it("has a caption that names the organism, the releases and IDTrack's version", async () => {
    const caption = await source.caption();
    expect(caption).toContain(`${life.query} (human) read at Ensembl release ${life.read?.label ?? ""}`);
    expect(caption).toContain("with IDTrack 0.2.0.");
  });

  it("writes a character of XML in an identifier as text", async () => {
    const odd = { ...life, query: `a<b>&"c"` };
    const { svg } = await pictureOfLife(odd, human, {
      dates: datesOf(releasesResponse()),
      address: "/convert?a=1&b=2",
      idtrack: () => Promise.resolve(null),
    }).draw("");
    expect(new Texts(svg).text("title")).toContain(`a<b>&"c"`);
    expect(svg).toContain("/convert?a=1&amp;b=2");
  });
});

/** The texts of an SVG document by their element, their entities read. */
class Texts {
  private readonly svg: string;
  constructor(svg: string) {
    this.svg = svg;
  }
  all(tag: string): string[] {
    return [...this.svg.matchAll(new RegExp(`<${tag}\\b[^>]*>([^<]*)</${tag}>`, "g"))].map((m) =>
      (m[1] ?? "")
        .replace(/&lt;/g, "<")
        .replace(/&gt;/g, ">")
        .replace(/&quot;/g, '"')
        .replace(/&amp;/g, "&"),
    );
  }
  text(tag: string): string {
    return this.all(tag)[0] ?? "";
  }
}

describe("the marks on the screen's pixels", () => {
  const near = (v: number) => Math.abs(v - Math.round(v)) < 1e-6;

  it("puts both edges of every line, and every side of a box, on whole device pixels", () => {
    for (const dpr of [1, 2, 3]) {
      const path = crisp({ type: "line", role: "path", x1: 20.31, x2: 88.77, y1: 102, y2: 102 }, dpr);
      const post = crisp({ type: "line", role: "post", x1: 55.4, x2: 55.4, y1: 12, y2: 97.2 }, dpr);
      const band = crisp({ type: "rect", role: "name-band", x: 20.31, y: 80, width: 50.2, height: 20 }, dpr);
      if (path.type !== "line" || post.type !== "line" || band.type !== "rect") throw new Error("another mark");
      expect(near((path.y1 - 1.5) * dpr), `path at ${String(dpr)}`).toBe(true);
      expect(near((post.x1 - 0.5) * dpr), `post at ${String(dpr)}`).toBe(true);
      for (const v of [path.x1, path.x2, post.y1, band.x, band.x + band.width]) expect(near(v * dpr)).toBe(true);
    }
  });

  it("moves a link with the lines it joins, and nothing by a whole pixel", () => {
    const line = crisp({ type: "line", role: "path", x1: 10, x2: 40.4, y1: 102, y2: 102 }, 1);
    const link = crisp({ type: "path", role: "path", d: "M40.4,102Q46.2,102 46.2,108V168Q46.2,174 52,174" }, 1);
    if (line.type !== "line" || link.type !== "path") throw new Error("another mark");
    expect(link.d).toBe("M40.5,102.5Q46.5,102.5 46.5,108.5V168.5Q46.5,174.5 52.5,174.5");
    expect(line.y1).toBe(102.5);
  });
});
