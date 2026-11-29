// How often IDTrack is right, on the Method page. The section's lede says in one sentence, measured, how often IDTrack
// agrees with a separate reading of Ensembl's records and the authorities (its two ends, each with its family and
// organism). Then tabs: the families (one plate, Rates.tsx: each family a track on one logarithmic axis, the five
// organisms on it, the organism in view in ink, its rate and judged share in the columns; every organism's numbers one
// press away, the matrix under it), each family drawn whole (Benchmarks.tsx, AccuracyPanel) and the other tools on
// the same lines (Tools.tsx: first that it is not a ranking, then panel g, then the comparison's limits as IDTrack's
// documentation states them). Every number is the benchmarks' published results' (src/generated/benchmarks.json).
import { BENCHMARKS, historyOf, organismWord, rateRange, rateText } from "../../lib/benchmarks";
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

/** The section's one sentence: the lowest and the highest headline rate, each with its family and organism; that the
 *  reading is the benchmarks' own code one press away. */
function AccuracyLede() {
  const range = rateRange();
  if (!range) return null;
  const at = (x: NonNullable<typeof range>["low"]) =>
    `${x.family.title.split(",")[0] ?? x.family.title}, ${organismWord(x.organism)}`;
  return (
    <p className="method-section__lede">
      IDTrack agrees with{" "}
      <HoverCard
        className="accuracy__apart"
        triggerClassName="accuracy__apart-button"
        trigger={<>a separate reading</>}
      >
        <span className="accuracy__judged-card">
          The benchmarks of <a href={BENCHMARKS.repository}>idtrack-reproducibility</a> read every expected answer
          themselves, by code written apart from IDTrack&apos;s. In their words:{" "}
          <q>
            <Prose text={BENCHMARKS.truth} />
          </q>
        </span>
      </HoverCard>{" "}
      of Ensembl&apos;s records and the authorities on{" "}
      <span className="mono">{rateText(range.low.row.rate, range.low.row).text}</span> ({at(range.low)}) to{" "}
      <span className="mono">{rateText(range.high.row.rate, range.high.row).text}</span> ({at(range.high)}) of the lines
      judged.
    </p>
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
      {/* The key of the mark of a truth read from Ensembl's history, once, on the surface, over every view of the
          families that carry it, in the benchmarks' own sentence. */}
      <p className="rates__history">
        <HistoryKey some={BENCHMARKS.families.some((f) => historyOf(f).reads === "some")} />.{" "}
        <Prose text={BENCHMARKS.historyCaveat} />
      </p>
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
