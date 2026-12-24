// @vitest-environment jsdom
// What a reader has in hand (lib/ways/inHand.ts): the identifier or name a page answers, or what stands typed in its one
// field; and the ways that take it along.
import { afterEach, describe, expect, it } from "vitest";
import { SECTIONS, waysOf } from "../src/lib/pages";
import { inHand, withInHand } from "../src/lib/ways/inHand";

const at = (address: string) => {
  const url = new URL(address, "http://localhost");
  return { path: url.pathname, search: url.searchParams };
};
const typed = (text: string) => {
  document.body.innerHTML = '<main><div class="ask__pair"><input /></div></main>';
  const field = document.querySelector("input");
  if (field) field.value = text;
};
const ways = SECTIONS.flatMap(waysOf);
/** The ways that take it, and where they lead. */
const taken = (address: string) =>
  Object.fromEntries(
    ways.flatMap((way) => {
      const to = withInHand(way, inHand(at(address)), "homo_sapiens");
      return to === null ? [] : [[way.name, to]];
    }),
  );

afterEach(() => {
  document.body.innerHTML = "";
});

describe("what is in hand", () => {
  it("is what the page answers", () => {
    expect(inHand(at("/convert?organism=homo_sapiens&id=GNB2L1&from=84"))).toEqual({ text: "GNB2L1", of: "convert" });
    expect(inHand(at("/names?name=TAF9"))).toEqual({ text: "TAF9", of: "names" });
    expect(inHand(at("/organisms/homo_sapiens/genes/ENSG00000085231"))).toEqual({
      text: "ENSG00000085231",
      of: "names",
    });
  });

  it("is what stands typed and was not sent, before what the address says", () => {
    typed("  LSMD1 ");
    expect(inHand(at("/convert?id=GNB2L1"))?.text).toBe("LSMD1");
    typed("");
    expect(inHand(at("/names"))).toBeNull();
  });

  it("is nothing on a page that asks of no one identifier, and no text of several words", () => {
    expect(inHand(at("/batch?name=TAF9"))).toBeNull();
    expect(inHand(at("/organisms"))).toBeNull();
    typed("TP53 BRCA1");
    expect(inHand(at("/convert"))).toBeNull();
    typed("A".repeat(41));
    expect(inHand(at("/convert"))).toBeNull();
  });

  it("goes along to the way that asks of the same thing otherwise, and to no other", () => {
    expect(taken("/convert?id=GNB2L1")).toEqual({
      "A gene or name": expect.stringMatching(/^\/names\?.*name=GNB2L1/) as string,
    });
    expect(taken("/names?name=TAF9")).toEqual({
      "One identifier": expect.stringMatching(/^\/convert\?.*id=TAF9/) as string,
    });
    expect(taken("/batch")).toEqual({});
  });
});
