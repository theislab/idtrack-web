// What this server holds, in one sentence summed from its graphs as /organisms describes them: how many graphs, over
// which Ensembl releases, how many identifiers and history edges (IDTrack's nodes and history edges, the history's
// markers of an id's creation and retirement among them). "All counts" is one hover card with every sum (the graphs,
// the releases, the assemblies, the identifiers, the history edges, the links to other databases, the external
// databases), each with what it counts in full and the field it is summed from.
import type { GraphDescription } from "../../api/types";
import { facts, graphsSentence } from "../../lib/explore/facts";
import { HoverCard } from "../v2/HoverCard";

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
