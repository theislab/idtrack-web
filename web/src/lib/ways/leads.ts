// Where the reading of a way's example leads (components/home/Years.tsx): the answer it is read from, at that release.
// The examples are of one organism (`DRAWN.organism_name`), whatever the page has in view.
import { convertHref, plainConversion } from "../convertParameters";
import { writeDraft } from "../drafts";
import { geneHref } from "../genePage";
import { heldList, holdList, NO_LIST } from "../list/source";
import { href } from "../router";
import { calledAt, DRAWN, LAST, type Way } from "./drawn";

const organism = DRAWN.organism_name;

/** The address of the list's answer: it holds the list itself, so it is written once (lib/list/share.ts). */
export async function listLead(): Promise<string> {
  const { packList } = await import("../list/share");
  const list = await packList({
    organism,
    name: null,
    identifiers: DRAWN.list.names.map(([name]) => name),
    setting: { written: DRAWN.list.written.join("-"), to: "", database: "", source: "", inference: true },
    chosen: {},
  });
  return href("/batch", { organism }) + list;
}

/** The two lists, as a release and the last one name them, laid into the fields of their page, whose address holds none.
 *  Lists of the reader's own stay. */
export function layTwo(release: number): void {
  if (heldList("join.a").text !== "" || heldList("join.b").text !== "") return;
  const named = (at: number) => DRAWN.two.genes.flatMap((gene) => calledAt(gene, at) ?? []).join("\n");
  holdList({ ...NO_LIST, text: named(release) }, "join.a");
  holdList({ ...NO_LIST, text: named(LAST) }, "join.b");
  writeDraft(`join.settings.${organism}`, {
    lists: [release, LAST].map((at) => ({ written: String(at), chosen: {} })),
    toRelease: "",
    toDatabase: "",
  });
}

/** The address of every other way's answer. */
export function leadOf(way: Way, release: number): string {
  switch (way) {
    case "one": {
      const asked = plainConversion(calledAt(DRAWN.one, release) ?? DRAWN.one.gene);
      return convertHref(organism, { ...asked, fromRelease: release });
    }
    case "list":
      return href("/batch", { organism });
    case "two":
      return href("/join", { organism });
    case "name":
      return href("/names", { organism, name: DRAWN.name.name });
    case "organism":
      return `/organisms/${organism}`;
    case "change":
      return geneHref(organism, DRAWN.change.ids[0]?.gene ?? "");
  }
}
