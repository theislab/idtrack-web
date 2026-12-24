// What is true at a release of the example each way of working is drawn with (./drawn.ts), in words: a claim, and what
// stands behind it in one quiet line. Every number and every year is counted from the record the drawings are made of.
// Pure; the home's rows say it beside the drawings (components/home/Years.tsx).
import { groupedInteger, inWords } from "../numbers";
import { becomeAt, calledAt, countAt, DRAWN, LAST, namedAt, type Way } from "./drawn";

export interface Reading {
  claim: string;
  more: string;
}

const [FIRST = 0] = DRAWN.releases;
const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
const yearOf = (release: number): string => String(countAt(DRAWN.dates, release)?.[0] ?? "");
/** The year the names or the IDs of a run from `release` came in. */
const sinceOf = (runs: readonly { from: number }[]): number => Math.min(...runs.map(({ from }) => from));

function one(release: number): Reading {
  const [then, now] = [calledAt(DRAWN.one, release), calledAt(DRAWN.one, LAST)];
  const last = DRAWN.one.names.at(-1);
  const before = DRAWN.one.names.at(-2);
  const changed = yearOf(last?.[1] ?? LAST);
  return then === now
    ? { claim: `${now ?? ""}, as today`, more: `the same gene was ${before?.[0] ?? ""} until ${changed}` }
    : { claim: `${then ?? ""} is ${now ?? ""} today`, more: `one gene, renamed in ${changed}` };
}

function list(release: number): Reading {
  const { inUse, names, written, years } = DRAWN.list;
  const [used, all] = [countAt(inUse, release) ?? 0, names.length];
  const claim = used === all ? `All ${String(all)} names in use` : `${String(used)} of ${String(all)} names in use`;
  if (release < written[0]) return { claim, more: "too few: it was written later" };
  if (release > written[1]) return { claim, more: "too few: it was written earlier" };
  const when = `written ${String(years[0])} to ${String(years[1])}`;
  return { claim, more: used === all ? `so it was ${when}` : `nearly all: it was ${when}` };
}

function two(release: number): Reading {
  const [named = 0, byName = 0, wrong = 0, byGene = 0] = countAt(DRAWN.two.joined, release) ?? [];
  const of = (n: number) => (n === named ? `all ${String(n)}` : String(n));
  if (byName === named && !wrong)
    return { claim: `All ${String(named)} pair by name`, more: "with a list of today: no name has changed since" };
  const but = wrong ? `, ${inWords(wrong)} wrongly` : "";
  return {
    claim: `${String(byName)} of ${String(named)} pair by name`,
    more: `with a list of today${but}; by gene, ${of(byGene)}`,
  };
}

function name(release: number): Reading {
  const { name: asked, genes } = DRAWN.name;
  const had = namedAt(release);
  const lost = genes.filter(({ now }) => now !== asked);
  const today = lost[0]?.now ?? "";
  if (had.length > 1)
    return { claim: `${asked} names ${inWords(had.length)} genes`, more: `one of them is ${today} today` };
  return had[0]?.now === asked
    ? { claim: `${asked} names another gene`, more: `the one before it is ${today} today` }
    : { claim: `${asked} names one gene`, more: `that gene is ${today} today` };
}

function organism(release: number): Reading {
  const [listed = 0, gone = 0] = [countAt(DRAWN.organism.listed, release), countAt(DRAWN.organism.gone, release)];
  return {
    claim: `${groupedInteger(listed)} human gene IDs`,
    more: gone ? `${groupedInteger(gone)} retired by then` : "none retired yet",
  };
}

function change(release: number): Reading {
  const { ids } = DRAWN.change;
  const held = becomeAt(release).length;
  return {
    claim: `${capital(inWords(held))} gene ${held === 1 ? "ID" : "IDs"}`,
    more: held === 1 ? `it splits in ${yearOf(sinceOf(ids.slice(1)))}` : `split from the one of ${yearOf(FIRST)}`,
  };
}

const READINGS: Record<Way, (release: number) => Reading> = { one, list, two, name, organism, change };

/** What a way's example says at a release. */
export const readingAt = (way: Way, release: number): Reading => READINGS[way](release);
