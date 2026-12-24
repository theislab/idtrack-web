// What a reader has in hand on the page in view: the identifier or the name it answers, or what stands typed in its field
// and was not sent. The other section's keys take it along (components/shell/Masthead.tsx): over an answer, the look at
// that name; over a name, its conversion. Read when a panel of keys opens, so that no form has to tell it.
import { convertHref, plainConversion } from "../convertParameters";
import { lookUpHref } from "../genePage";
import type { PageName, WayPage } from "../pages";
import type { Location } from "../router";
import { routeOf } from "../routes";

/** The pages that ask of one identifier or one name, and the way each of them is. */
const ASKING: Partial<Record<PageName, PageName>> = { home: "home", convert: "convert", names: "names", gene: "names" };

/** The most letters of an identifier that a key has room to say. */
const MOST = 40;

/** What the page's one question field holds: the text typed, else what the page answers. */
function textOf(location: Location): string {
  const field = document.querySelector<HTMLInputElement>("main .ask__pair input");
  if (field) return field.value;
  const route = routeOf(location.path);
  return route.page === "gene" ? route.gene : (location.search.get(route.page === "convert" ? "id" : "name") ?? "");
}

export interface InHand {
  text: string;
  /** The way it is asked in now. */
  of: PageName;
}

/** What is in hand on the page in view; null where nothing is, or what is typed is no one identifier. */
export function inHand(location: Location): InHand | null {
  const of = ASKING[routeOf(location.path).page as PageName];
  if (!of) return null;
  const text = textOf(location).trim();
  return text && text.length <= MOST && !/\s/.test(text) ? { text, of } : null;
}

/** Where a way leads with what is in hand; null for a way that takes no one identifier, and for the one it is asked in. */
export function withInHand(way: WayPage, hand: InHand | null, organism: string | null): string | null {
  if (!hand || organism === null || way.page === hand.of) return null;
  if (way.page === "convert") return convertHref(organism, plainConversion(hand.text));
  return way.page === "names" ? lookUpHref(organism, hand.text) : null;
}
