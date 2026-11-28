// What this server holds, summed from its graphs as /organisms describes them: the graphs, the releases they span,
// their assemblies, and the counts of their builds (identifiers, steps of Ensembl's id history, links to other
// databases: IDTrack's nodes, history edges and cross-reference edges, each said as what IDTrack counts, its markers
// of an id's creation and retirement included), with the external databases. One line of figures over a hairline,
// each number with a few words of what it counts; the caption under it names the endpoint, and one hover card ("How
// each is summed") says what each counts in full and the field it is summed from.
import { useId } from "react";
import type { GraphDescription } from "../../api/types";
import { facts } from "../../lib/explore/facts";
import { HoverCard } from "../v2/HoverCard";

/** A field's words with its dotted names in the monospaced face. */
function Source({ text }: { text: string }) {
  return (
    <>
      {text.split(/(\b[a-z_]+(?:\.[a-z_]+)?\b(?=,))/).map((part, k) =>
        k % 2 ? (
          <span key={k} className="mono">
            {part}
          </span>
        ) : (
          part
        ),
      )}
    </>
  );
}

export function FactsStrip({ organisms }: { organisms: readonly GraphDescription[] }) {
  const id = useId();
  if (!organisms.length) return null;
  const list = facts(organisms);
  return (
    <section className="home-facts" aria-label="What this server holds">
      <dl className="facts" aria-describedby={`${id}-caption`}>
        {list.map((f) => (
          <div key={f.key} className="fact">
            <dt className="fact__label">{f.label}</dt>
            <dd className="fact__value mono">{f.value}</dd>
          </div>
        ))}
      </dl>
      <p className="fig-caption facts__caption" id={`${id}-caption`}>
        Summed from <span className="mono">GET /api/v1/organisms</span>.{" "}
        <HoverCard className="facts__how" triggerClassName="caption-more__toggle" trigger="How each is summed">
          <ul className="facts__sources">
            {list.map((f) => (
              <li key={f.key}>
                <strong>{f.label}</strong>
                {f.definition ? <span className="fact__definition"> · {f.definition}</span> : null}{" "}
                <span className="muted">
                  (<Source text={f.source} />)
                </span>
              </li>
            ))}
          </ul>
        </HoverCard>
      </p>
    </section>
  );
}
