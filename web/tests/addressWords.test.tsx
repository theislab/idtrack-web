// @vitest-environment jsdom
// The words of a page's address (lib/addressWords.ts): the row of a page (lib/pages.ts, `reads`) names every word that
// the site writes into its address, so no link of its own is ever said to hold an unknown one, and a word of nobody's is
// named with those the page takes.
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { UnknownWords } from "../src/components/shell/UnknownWords";
import { unknownWords } from "../src/lib/addressWords";
import { answerHref, plainConversion } from "../src/lib/convertParameters";
import { lookUpHref } from "../src/lib/genePage";
import { withSteps } from "../src/lib/life/steps";
import { BY_ITS_DATE, formHref, listHref } from "../src/lib/list/setting";
import { pageNamed, PAGES } from "../src/lib/pages";
import { routeOf } from "../src/lib/routes";
import { description } from "./fixtures";

const human = description("homo_sapiens");
const readsOf = (page: string) => pageNamed(page)?.reads ?? [];

describe("the words a page reads", () => {
  it("are named for every page that works in an organism", () => {
    for (const { page, graph, reads } of PAGES) expect(reads !== undefined, page).toBe(graph === true);
  });

  it("hold every word the site writes into an address", () => {
    const whole = { fromRelease: 75, toRelease: 80, finalDatabase: "HGNC Symbol", fromDatabase: "RefSeq mRNA" };
    const setting = { ...BY_ITS_DATE, written: "75", to: "80", database: "a", source: "b", inference: false };
    for (const address of [
      withSteps(answerHref({ ...plainConversion("TP53"), ...whole, inference: false }, human), "named.TP53"),
      formHref("homo_sapiens", setting),
      listHref("homo_sapiens", "1"),
      lookUpHref("homo_sapiens", "TP53"),
      "/join?organism=homo_sapiens&open-NAA38=named.NAA38",
      "/organisms?organism=homo_sapiens&open-split=named.TP53",
    ]) {
      const url = new URL(address ?? "", "http://page.test");
      expect(unknownWords(url.searchParams, readsOf(routeOf(url.pathname).page)), address ?? "").toEqual([]);
    }
  });
});

describe("a word a page does not know", () => {
  const at = (search: string) => unknownWords(new URLSearchParams(search), readsOf("convert"));

  it("is found once, and one that a sender adds to any link is none", () => {
    expect(at("q=TAZ&q=YAP1&id=TP53&to_release=80")).toEqual(["q", "to_release"]);
    expect(at("id=TP53&utm_source=mail&gclid=1&fbclid=2")).toEqual([]);
  });
});

describe("the line over the page", () => {
  afterEach(cleanup);
  const line = (address: string, page: string) => {
    window.history.replaceState(null, "", address);
    render(<UnknownWords reads={readsOf(page)} />);
    return screen.queryByRole("status")?.textContent ?? null;
  };

  it("names the word and those the page takes", () => {
    expect(line("/names?q=TAZ&gene=TP53", "names")).toBe(
      "This page does not know q or gene in its address. It takes organism, name and open.",
    );
  });

  it("says so where the page takes none", () => {
    expect(line("/organisms/homo_sapiens?release=80", "organism")).toBe(
      "This page does not know release in its address. It takes none.",
    );
  });

  it("is not there where every word is known", () => {
    expect(line("/names?name=TAZ", "names")).toBeNull();
  });
});
