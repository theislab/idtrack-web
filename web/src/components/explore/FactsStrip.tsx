// What this server holds, in one sentence summed from its graphs as /organisms describes them: how many graphs, over
// which Ensembl releases, how many identifiers and history edges (IDTrack's nodes and history edges, the history's
// markers of an id's creation and retirement among them). "All counts" is one hover card with every sum (the graphs,
// the releases, the assemblies, the identifiers, the history edges, the links to other databases, the external
// databases), each with what it counts in full and the field it is summed from.
import type { GraphDescription } from "../../api/types";
import { facts } from "../../lib/explore/facts";
import { releasesOf } from "../../lib/home/links";
import { groupedInteger, releaseRanges } from "../../lib/numbers";
import { HoverCard } from "../v2/HoverCard";

const WORDS = ["No", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten"];

/** A count of graphs at the head of a sentence: a word up to ten, else its digits. */
function countWord(n: number): string {
  return WORDS[n] ?? groupedInteger(n);
}

/** The releases the graphs hold, joined, as a sentence says them: "Ensembl 48 to 115", or its runs where it has gaps. */
function releasesWords(graphs: readonly GraphDescription[]): string {
  const releases = releasesOf(graphs);
  const first = releases[0];
  const last = releases[releases.length - 1];
  if (first === undefined || last === undefined) return "no Ensembl release";
  if (first === last) return `Ensembl ${String(first)}`;
  const whole = releases.length === last - first + 1;
  return whole ? `Ensembl ${String(first)} to ${String(last)}` : `Ensembl ${releaseRanges(releases)}`;
}

/** The sentence's parts, each from the api's answer: the graphs, their releases, and the identifiers and history
 *  edges summed where every graph records them. */
export function graphsSentence(graphs: readonly GraphDescription[]): string {
  const n = graphs.length;
  const list = facts(graphs);
  const nodes = list.find((f) => f.key === "nodes");
  const edges = list.find((f) => f.key === "history_edges");
  const counts = [nodes ? `${nodes.value} identifiers` : null, edges ? `${edges.value} history edges` : null].filter(
    (c): c is string => c !== null,
  );
  const head = `${countWord(n)} graph${n === 1 ? "" : "s"} over ${releasesWords(graphs)}`;
  return counts.length ? `${head}: ${counts.join(" and ")}.` : `${head}.`;
}

export function FactsStrip({ organisms }: { organisms: readonly GraphDescription[] }) {
  if (!organisms.length) return null;
  const list = facts(organisms);
  return (
    <p className="graphs-sum">
      <span className="graphs-sum__line">{graphsSentence(organisms)}</span>{" "}
      <HoverCard className="graphs-sum__all" triggerClassName="caption-more__toggle" trigger="All counts">
        <dl className="graphs-sum__list">
          {list.map((f) => (
            <div key={f.key} className="graphs-sum__fact">
              <dt>
                <span className="mono">{f.value}</span> {f.label}
              </dt>
              <dd>
                {f.definition ? <span>{f.definition} </span> : null}
                <span className="muted">
                  (<span className="mono">{f.source.split(",")[0]}</span>
                  {f.source.includes(",") ? `,${f.source.split(",").slice(1).join(",")}` : ""})
                </span>
              </dd>
            </div>
          ))}
        </dl>
        <p className="small muted">
          Summed from <span className="mono">GET /api/v1/organisms</span>.
        </p>
      </HoverCard>
    </p>
  );
}
