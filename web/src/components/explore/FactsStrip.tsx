// What this server holds, in one sentence summed from its graphs as /organisms describes them: how many graphs, over
// which Ensembl releases, how many identifiers and history edges (IDTrack's nodes and history edges, the history's
// markers of an id's creation and retirement among them). "All counts" is one fold under it with every sum (the
// graphs, the releases, the assemblies, the identifiers, the history edges, the links to other databases, the
// external databases), each with one line of what it counts, and, flat under them, the field each is summed from.
import type { GraphDescription } from "../../api/types";
import { facts, graphsSentence } from "../../lib/explore/facts";
import { Expandable } from "../v2/Expandable";

export function FactsStrip({ organisms }: { organisms: readonly GraphDescription[] }) {
  if (!organisms.length) return null;
  const list = facts(organisms);
  return (
    <div className="graphs-sum">
      <p className="graphs-sum__line">{graphsSentence(organisms)}</p>
      <Expandable className="graphs-sum__all" summary="All counts">
        <dl className="graphs-sum__list">
          {list.map((f) => (
            <div key={f.key} className="graphs-sum__fact">
              <dt>
                <span className="mono">{f.value}</span> {f.label}
              </dt>
              {f.definition ? <dd>{f.definition}</dd> : null}
            </div>
          ))}
        </dl>
        <p className="graphs-sum__programs">For programs, each from GET /api/v1/organisms:</p>
        <ul className="graphs-sum__fields">
          {list.map((f) => (
            <li key={f.key}>
              <span className="mono">{f.source.split(",")[0]}</span>
              {f.source.includes(",") ? `,${f.source.split(",").slice(1).join(",")}` : ""}
            </li>
          ))}
        </ul>
      </Expandable>
    </div>
  );
}
