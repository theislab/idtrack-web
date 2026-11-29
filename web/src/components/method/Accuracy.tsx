// How often IDTrack is right, on the Method page. The section's lede says in one sentence, measured, how often IDTrack
// agrees with an independent reading of Ensembl's records (its two ends; their families and organisms in the plate's
// Key). Under it one line: the key of the mark of a truth read from Ensembl's history, and what such a truth tests, in
// the benchmarks' words, with the families whose truth is the tables IDTrack itself reads (C's cross-references) and
// the limitation that sizes where those differ from the databases' own files. Then tabs: the families (one plate,
// Rates.tsx: each family a track on one logarithmic axis, the five organisms on it, the organism in view in ink, its
// rate and judged share in the columns; every organism's numbers one press away, the matrix under it), each family
// drawn whole (Benchmarks.tsx, AccuracyPanel) and the other tools on the same lines (Tools.tsx: first that it is not a
// ranking, then panel g, then the comparison's limits as IDTrack's documentation states them). Every number is the
// benchmarks' published results' (src/generated/benchmarks.json).
import {
  BENCHMARKS,
  besideItems,
  historyOf,
  rateRange,
  rateText,
  readsIdtrackTables,
  type Family,
} from "../../lib/benchmarks";
import { limitationsNaming } from "../../lib/method/limitations";
import { HistoryKey } from "./HistoryMark";
import { Prose } from "../ui";
import { HoverCard } from "../v2/HoverCard";
import { Tabs } from "../v2/Tabs";
import { AccuracyPanel } from "./Benchmarks";
import { Rates } from "./Rates";
import { ComparisonLimits, NotRanking, ToolsPanel } from "./Tools";

/** The other tools on the same lines: first that it is not a ranking, then panel g, then the comparison's limits. */
function OtherTools() {
  return (
    <>
      <NotRanking />
      <ToolsPanel />
      <ComparisonLimits />
    </>
  );
}

/** The section's one sentence: the lowest and the highest headline rate (their families and organisms are in the
 *  plate's Key); the reading is the benchmarks' own code, one press away. */
function AccuracyLede() {
  const range = rateRange();
  if (!range) return null;
  return (
    <p className="method-section__lede">
      IDTrack agrees with{" "}
      <HoverCard className="accuracy__apart" triggerClassName="card-term" trigger={<>an independent reading</>}>
        <span className="accuracy__judged-card">
          Every expected answer is read by the benchmarks&apos; own code, written apart from IDTrack&apos;s. In their
          words:{" "}
          <q>
            <Prose text={BENCHMARKS.truth} />
          </q>
        </span>
      </HoverCard>{" "}
      of Ensembl&apos;s records on <span className="mono">{rateText(range.low.row.rate, range.low.row).text}</span> to{" "}
      <span className="mono">{rateText(range.high.row.rate, range.high.row).text}</span> of the lines judged.
    </p>
  );
}

const capitalised = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** The line under the lede: the key of the mark of a truth read from Ensembl's history, then what such a truth tests
 *  (the clause the benchmarks' sentence ends on; the whole sentence on "the history"), then each family whose truth is
 *  the tables IDTrack reads, with the limitation of IDTrack's documentation that sizes where they differ from the
 *  databases' own files. Every caution of the comparison's evidence stays on the surface. */
function TruthLine() {
  const caveat = BENCHMARKS.historyCaveat;
  const tests = caveat.slice(caveat.lastIndexOf(": ") + 2).replace(/\.$/, "");
  const at = tests.indexOf("the history");
  const own = BENCHMARKS.families.flatMap((f) => readsIdtrackTables(f).map((i) => ({ family: f, ...i })));
  const card = (trigger: string) => (
    <HoverCard className="accuracy__apart" triggerClassName="card-term" trigger={<>{trigger}</>}>
      <span className="accuracy__judged-card">
        In the benchmarks&apos; words:{" "}
        <q>
          <Prose text={caveat} />
        </q>
      </span>
    </HoverCard>
  );
  return (
    <p className="rates__history">
      <HistoryKey some={BENCHMARKS.families.some((f) => historyOf(f).reads === "some")} />.{" "}
      {at < 0 ? (
        card(capitalised(tests))
      ) : (
        <>
          {capitalised(tests.slice(0, at))}
          {card("the history")}
          {tests.slice(at + "the history".length)}
        </>
      )}
      .
      {own.map((o) => (
        <span key={`${o.family.key}-${o.lead}`}>
          {" "}
          {o.family.title.split(",")[0]}&apos;s truth is <Prose text={o.lead} />, {o.qualifier}
          <Sized family={o.family} lead={o.lead} />.
        </span>
      ))}
    </p>
  );
}

/** The limitations that size where a truth read from IDTrack's own tables differs from what its family keeps beside
 *  it: those whose lead names both (the table, before its "of"; the file kept beside, without its article). */
function Sized({ family, lead }: { family: Family; lead: string }) {
  const table = lead.split(" of ")[0] ?? lead;
  const sized = besideItems(family).flatMap((b) => limitationsNaming(table, b.lead.replace(/^(each|the) /i, "")));
  if (!sized.length) return null;
  return (
    <>
      {" "}
      (
      {sized.map((l, i) => (
        <span key={l.anchor}>
          {i ? ", " : ""}
          <a href={l.href}>limitation {l.n}</a>
        </span>
      ))}
      )
    </>
  );
}

/** The section "How often it is right": its lede, then the tabs. `?accuracy=` keeps the tab in the address. */
export function Accuracy() {
  return (
    <section className="accuracy" id="accuracy" aria-labelledby="accuracy-title">
      <div className="method-section__head">
        <h2 id="accuracy-title">How often it is right</h2>
        <AccuracyLede />
      </div>
      <TruthLine />
      <Tabs
        label="How often it is right"
        param="accuracy"
        className="accuracy__tabs"
        items={[
          { id: "families", label: "The families", panel: () => <Rates /> },
          { id: "family", label: "Each family whole", panel: () => <AccuracyPanel /> },
          { id: "tools", label: "Other tools", panel: () => <OtherTools /> },
        ]}
      />
    </section>
  );
}
