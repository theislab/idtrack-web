// @vitest-environment jsdom
// The life line on the page: the mark at an answer's end is called by the answer's ID, as the headline writes it; every
// mark is reached with the arrow keys in one tab stop and says its exact values in a note, which a finger's tap holds
// until the next; nothing in it leaves the page but the gene IDs, each to its gene's page; its Key names what it draws,
// in one order, in eight lines at most; it is drawn along time once and a press or a key ends that; on paper it is laid
// out again for the page.
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LifeDrawing } from "../src/components/life/LifeDrawing";
import { LifeFigure } from "../src/components/life/LifeFigure";
import { LifeRows } from "../src/components/life/LifeRows";
import { geneHref } from "../src/lib/genePage";
import { KEY_ORDER } from "../src/lib/life/marks";
import { lifeOfAnswer, type LifeModel } from "../src/lib/life/model";
import { lifeSentences, lifeTitle } from "../src/lib/life/words";
import { SHEET } from "../src/lib/printing";
import { description } from "./fixtures";
import { answer, answers } from "./lives";

afterEach(cleanup);

const human = description("homo_sapiens");
const lives = answers
  .filter(([name]) => name.startsWith("homo_sapiens/"))
  .flatMap(([name, result]) => {
    const life = lifeOfAnswer(result);
    return life ? [{ name, result, life }] : [];
  });

function lifeOf(name: string): LifeModel {
  const life = lifeOfAnswer(answer(name));
  if (!life) throw new Error(`no life in ${name}`);
  return life;
}

const hits = (container: HTMLElement) => [...container.querySelectorAll<SVGGElement>(".life__hit")];

function drawn(life: LifeModel, props: Partial<Parameters<typeof LifeDrawing>[0]> = {}) {
  return render(<LifeDrawing life={life} description={human} width={1200} {...props} />);
}

describe("the drawing of a life", () => {
  it("calls the mark at each answer's end by the ID the headline writes, for every answer", () => {
    let seen = 0;
    for (const { name, result, life } of lives) {
      const { container, unmount } = drawn(life);
      const names = hits(container).map((h) => h.getAttribute("aria-label")?.split(": ")[0]);
      for (const lane of life.lanes)
        if (lane.ends.length) {
          expect(names, name).toContain(lane.ends.map((e) => e.target).join(", "));
          seen += 1;
        }
      const best = result.candidates.filter((c) => c.best);
      if (best.length === 1 && best[0] && !result.no_target) expect(names, name).toContain(best[0].target);
      unmount();
    }
    expect(seen).toBeGreaterThan(80);
  });

  it("is one tab stop whose arrow keys go along every mark, each with its note, Escape hiding it", () => {
    const { container } = drawn(lifeOf("tie_entry_genes"));
    const all = hits(container);
    expect(all.length).toBeGreaterThan(4);
    expect(all.filter((h) => h.getAttribute("tabindex") === "0")).toHaveLength(1);
    act(() => {
      all[0]?.focus();
    });
    for (const [i, hit] of all.entries()) {
      expect(document.activeElement).toBe(hit);
      const note = [...container.querySelectorAll(".fig-note > span")].map((line) => line.textContent);
      expect(note.length).toBeGreaterThan(1);
      // The ear is told what the eye is: the mark's name is its note.
      for (const line of note) expect(hit.getAttribute("aria-label")).toContain(line);
      expect(container.querySelectorAll(".fig-focus")).toHaveLength(1);
      if (i < all.length - 1) fireEvent.keyDown(hit, { key: "ArrowRight" });
    }
    const last = all.at(-1);
    if (last) fireEvent.keyDown(last, { key: "Escape" });
    expect(container.querySelector(".fig-note")).toBeNull();
    expect(document.activeElement).toBe(last);
  });

  it("keeps a tapped mark's note when the finger lifts, and lets it go on a tap beside every mark", () => {
    const { container } = drawn(lifeOf("tie_entry_genes"));
    const hit = hits(container)[1];
    if (!hit) throw new Error("no second mark");
    fireEvent.pointerEnter(hit, { pointerType: "touch" });
    fireEvent.pointerLeave(hit, { pointerType: "touch" });
    expect(container.querySelector(".fig-note")).not.toBeNull();
    fireEvent.pointerDown(document.body);
    expect(container.querySelector(".fig-note")).toBeNull();
  });

  it("leaves the page only by a gene ID, to that gene's page", () => {
    for (const { name, life } of lives.slice(0, 40)) {
      const { container, unmount } = drawn(life);
      const links = [...container.querySelectorAll("a")];
      expect(
        links.map((a) => a.textContent),
        name,
      ).toEqual(life.lanes.map((l) => l.gene));
      expect(links.map((a) => a.getAttribute("href"))).toEqual(life.lanes.map((l) => geneHref(human.organism, l.gene)));
      expect(container.querySelectorAll("svg a, button")).toHaveLength(0);
      unmount();
    }
  });

  it("says itself in words to a reader who cannot see it", () => {
    const life = lifeOf("tie_entry_genes");
    const { container } = drawn(life);
    const svg = container.querySelector("svg.life__svg");
    expect(svg?.getAttribute("aria-label")).toContain(lifeTitle(life));
    // Its drawn words are for the eye: each is said by a mark or a sentence, and none stands loose before them.
    expect(svg?.querySelectorAll("text").length).toBeGreaterThan(3);
    expect(svg?.querySelectorAll("text:not([aria-hidden])")).toHaveLength(0);
    const words = document.getElementById(svg?.getAttribute("aria-describedby") ?? "");
    expect(words?.textContent).toBe(lifeSentences(life).join(" "));
    cleanup();
    const still = drawn(life, { interactive: false }).container;
    expect(still.querySelector("svg")?.getAttribute("aria-label")).toContain(lifeSentences(life)[0]);
    expect(still.querySelectorAll("[tabindex], a")).toHaveLength(0);
  });

  it("is drawn along time once in a visit, and any press or key ends it", () => {
    const life = lifeOf("tie_entry_genes");
    const first = drawn(life, { drawAlong: "a life" });
    expect(first.container.querySelector(".life__time")).not.toBeNull();
    fireEvent.keyDown(window, { key: "a" });
    expect(first.container.querySelector(".life__time")).toBeNull();
    cleanup();
    expect(drawn(life, { drawAlong: "a life" }).container.querySelector(".life__time")).toBeNull();
    cleanup();
    const other = drawn(life, { drawAlong: "another" }).container;
    expect(other.querySelector(".life__time")).not.toBeNull();
    fireEvent.pointerDown(window);
    expect(other.querySelector(".life__time")).toBeNull();
  });
});

describe("the figure of a life", () => {
  const figure = (life: LifeModel, request?: string) =>
    render(<LifeFigure life={life} description={human} request={request} address="/convert?id=X" />);

  it("has a Key of what it draws, in the one order, in four rows of three at most", () => {
    for (const { name, life } of lives.slice(0, 60)) {
      const { container, unmount } = figure(life);
      const key = container.querySelector<HTMLButtonElement>(".plate__key");
      if (!key) throw new Error(`${name} has no Key`);
      if (key.getAttribute("aria-expanded") !== "true") fireEvent.click(key);
      const lights = [...container.querySelectorAll(".plate__legend [data-glyph]")].map(
        (e) => e.getAttribute("data-glyph") ?? "",
      );
      const order = lights.map((l) => (KEY_ORDER as readonly string[]).indexOf(l));
      expect(lights.length, name).toBeGreaterThan(1);
      expect(lights.length, name).toBeLessThanOrEqual(12);
      expect(order, name).toEqual([...order].sort((a, b) => a - b));
      expect(order, name).not.toContain(-1);
      unmount();
    }
  });

  it("is laid out again for the paper while the page is printed, held upright and across", () => {
    const { container } = figure(lifeOf("tie_entry_genes"));
    const widths = () =>
      ["svg.rule__svg", "svg.life__svg"].map((svg) =>
        [...container.querySelectorAll(svg)].map((e) => Number(e.getAttribute("width"))),
      );
    expect(widths()).toEqual([[1200], [1200]]);
    fireEvent(window, new Event("beforeprint"));
    const both = [SHEET.upright, SHEET.across];
    expect(widths()).toEqual([both, both]);
    fireEvent(window, new Event("afterprint"));
    expect(widths()).toEqual([[1200], [1200]]);
  });

  it("says its question over the rule, and not again in the drawing", () => {
    const life = lifeOf("tie_entry_genes");
    const { container } = figure(life);
    const words = [`read at ${life.read?.label ?? ""}`, `asked at ${String(life.asked)}`];
    for (const said of words) {
      expect(container.querySelector(".rule__head")?.textContent).toContain(said);
      expect(container.querySelector("svg.life__svg")?.textContent).not.toContain(said);
    }
  });

  const PICTURE = ["Copy the picture", "Save as SVG", "Save as PNG", "Copy the caption"];
  const offered = (container: HTMLElement) => {
    fireEvent.click(within(container).getByRole("button", { name: /Picture/ }));
    return [...document.querySelectorAll(".actions__one")].map((b) => b.firstElementChild?.textContent);
  };

  it("offers the picture as PNG and SVG, the one for editing, and its caption", () => {
    const life = lifeOf("tie_entry_genes");
    const { container } = figure(life);
    expect(container.querySelector("figcaption")?.textContent).toContain(lifeTitle(life));
    expect(offered(container)).toEqual(PICTURE);
    const svg = [...document.querySelectorAll(".actions__one")].find((b) => b.textContent.startsWith("Save as SVG"));
    expect(svg?.textContent).toContain("for editing");
  });

  it("offers the address of its request where its page says it nowhere else, and writes it nowhere", async () => {
    const written: string[] = [];
    vi.stubGlobal("navigator", {
      clipboard: {
        writeText: (text: string) => {
          written.push(text);
          return Promise.resolve();
        },
      },
    });
    const { container } = figure(lifeOf("tie_entry_genes"), "/api/v1/organisms/homo_sapiens/genes/ENSG00000204628");
    expect(container.textContent).not.toContain("/api/v1");
    expect(offered(container)).toEqual([...PICTURE, "Copy the API request"]);
    fireEvent.click(screen.getByRole("button", { name: /Copy the API request/ }));
    await screen.findByText("Copied");
    expect(written).toEqual([new URL("/api/v1/organisms/homo_sapiens/genes/ENSG00000204628", location.href).href]);
    vi.unstubAllGlobals();
  });

  it("closes a moment after the last press, and not under it for one made before", async () => {
    vi.useFakeTimers();
    vi.stubGlobal("navigator", { clipboard: { writeText: () => Promise.resolve() } });
    const after = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
    const { container } = figure(lifeOf("tie_entry_genes"), "/api/v1/organisms/homo_sapiens");
    offered(container);
    const said = () => document.querySelectorAll(".actions__state")[4]?.textContent;
    const press = () => fireEvent.click(screen.getByRole("button", { name: /Copy the API request/ }));
    press();
    await after(700);
    expect(said()).toBe("Copied");
    press();
    await after(700);
    expect(said()).toBe("Copied");
    await after(1500);
    expect(said()).toBeUndefined();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });
});

describe("a list of lives", () => {
  it("stands under one rule, and each row's words are its link, and its drawing opens and says its own question", () => {
    const rows = lives.slice(0, 3).map(({ name, life }, i) => ({
      key: name,
      life,
      href: `/convert?id=${String(i)}`,
      name: `Row ${String(i)}`,
      text: lifeTitle(life),
    }));
    const { container } = render(<LifeRows rows={rows} description={human} claim="Three" drawAlong="three" />);
    const items = [...container.querySelectorAll("li.life-row")];
    expect(items).toHaveLength(3);
    for (const [i, item] of items.entries()) {
      const [words, ...others] = item.querySelectorAll("a");
      expect(words?.getAttribute("href")).toBe(`/convert?id=${String(i)}`);
      expect(words?.textContent).toBe(`Row ${String(i)} ${rows[i]?.text ?? ""}`);
      // The other links are the gene IDs of its lanes, each to its gene.
      for (const link of others) expect(link.getAttribute("href")).toMatch(/\/genes\//);
      expect(item.querySelectorAll('svg.life__svg [tabindex="0"]')).toHaveLength(1);
      const drawing = item.querySelector("svg.life__svg")?.textContent;
      expect(drawing).not.toContain("GRCh38");
      expect(drawing).toContain(`asked at ${String(rows[i]?.life.asked)}`);
    }
    const rules = container.querySelectorAll(".rule__head");
    expect(rules).toHaveLength(1);
    expect(rules[0]?.textContent).toContain("GRCh38");
    expect(rules[0]?.textContent).not.toContain("asked at");
  });
});
