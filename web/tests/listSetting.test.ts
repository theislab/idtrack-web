// @vitest-environment jsdom
// How a list is asked for (lib/list/setting.ts), in an address and of the api, and the list another page hands over
// (lib/list/source.ts).
import { describe, expect, it } from "vitest";
import type { ListDate } from "../src/lib/list/date";
import { askOf, settingOfRun } from "../src/lib/list/ask";
import { BY_ITS_DATE, formHref, listHref, settingOf } from "../src/lib/list/setting";
import { CARD_FROM, giveList, heldList, holdList, NO_LIST, takeUpSent, wasSent } from "../src/lib/list/source";

const search = (address: string) => new URL(address, "https://example.org").searchParams;

describe("the setting of a list", () => {
  it("goes into the form's address and comes back from it", () => {
    for (const setting of [
      { ...BY_ITS_DATE, to: "110" },
      { ...BY_ITS_DATE, written: "", database: "HGNC Symbol" },
      { written: "74-75", to: "", database: "UniProtKB", source: "EntrezGene", inference: false },
    ])
      expect(settingOf(search(formHref("homo_sapiens", setting)))).toEqual(setting);
    expect(formHref("homo_sapiens", BY_ITS_DATE)).toBe("/batch?organism=homo_sapiens");
    expect(settingOf(search("/batch?organism=homo_sapiens"))).toBeNull();
    expect(listHref("homo_sapiens", "k1")).toBe("/batch?organism=homo_sapiens&list=k1");
  });

  it("asks at the release the date gives, at none where there is no date, and at the release the person names", () => {
    const date = { readAt: "74-75" } as ListDate;
    expect(askOf(BY_ITS_DATE, date).from).toBe("74-75");
    expect(askOf(BY_ITS_DATE, null).from).toBeNull();
    expect(askOf({ ...BY_ITS_DATE, written: "80" }, date).from).toBe(80);
    expect(askOf({ ...BY_ITS_DATE, written: "" }, date).from).toBeNull();
  });

  it("is told again from a list converted: by its date where it was dated, else as it was asked", () => {
    const ask = askOf({ ...BY_ITS_DATE, written: "80", to: "110" }, null);
    expect(settingOfRun({ ask, date: null })).toMatchObject({ written: "80", to: "110" });
  });
});

describe("the list in hand", () => {
  it("that another page gives is sent at once, one time, however often a page is drawn before it stands", () => {
    giveList({ ...NO_LIST, text: "TP53\nRACK1" });
    expect(heldList()).toEqual({ ...NO_LIST, text: "TP53\nRACK1" });
    expect([wasSent(), wasSent()]).toEqual([true, true]);
    takeUpSent();
    expect(wasSent()).toBe(false);
  });

  it("is kept in the tab where it is short; a long one is held for the visit alone", () => {
    holdList({ ...NO_LIST, text: "TP53", name: "mine.txt" });
    expect(window.sessionStorage.getItem("idtrack:draft:list")).toContain("mine.txt");
    const long = { ...NO_LIST, text: "X".repeat(CARD_FROM + 1), card: true };
    holdList(long);
    expect(window.sessionStorage.getItem("idtrack:draft:list")).toBeNull();
    expect(heldList()).toBe(long);
  });
});
