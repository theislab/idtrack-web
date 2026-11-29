// The composition of a graph: the counts of its build, as the graph file records them (`counts` of
// /organisms/{organism}), by IDTrack's names, each as a dot on a hairline track of a logarithmic axis (the counts run
// from hundreds to millions) beside its exact value, each row one line; what IDTrack says the counted things are (its
// concepts' page, or the docstring of the member of the same name of its graph or its record:
// src/generated/idtrack_docs.json) is one row under the figure that a press opens ("What each count is"), with the
// counts IDTrack says nothing more of named once. The axis runs from the decade at or below the smallest count to the decade at or
// above the largest, each decade a gridline through every row and a labelled tick; a dot's place is its count's
// logarithm, and no mark has a length that would depend on where the axis begins. A count of zero has no place on a
// logarithmic axis: it is written, with no dot.
import docs from "../../generated/idtrack_docs.json";
import { countDecades, countName } from "../../lib/explore/countAxis";
import { groupedInteger } from "../../lib/numbers";
import { Prose } from "../ui";
import { Expandable } from "../v2/Expandable";

const MEANINGS = new Map(docs.counts.items.map((c) => [c.key, c.meaning]));

export function CountsFigure({ counts }: { counts: Record<string, number> }) {
  const entries = Object.entries(counts).sort(([a, x], [b, y]) => y - x || (a < b ? -1 : 1));
  const [low, high] = countDecades(entries.map(([, v]) => v));
  const decades = high - low;
  const percent = (v: number) => ((Math.log10(v) - low) / decades) * 100;
  const ticks = Array.from({ length: decades + 1 }, (_, k) => low + k);
  const unnamed = entries.map(([key]) => key).filter((key) => !MEANINGS.get(key));
  const named = entries.flatMap(([key]) => {
    const meaning = MEANINGS.get(key);
    return meaning ? [[key, meaning] as const] : [];
  });
  return (
    <div className="counts">
      <ul className="counts__list" aria-label="Counts of the build">
        {entries.map(([key, value]) => {
          return (
            <li key={key} className="counts__row">
              <span className="counts__name">{countName(key)}</span>
              <span className="counts__track" aria-hidden="true">
                {ticks.map((k) => (
                  <span key={k} className="counts__grid" style={{ left: `${((k - low) / decades) * 100}%` }} />
                ))}
                <span className="counts__line" />
                {value > 0 ? <span className="counts__dot" style={{ left: `${percent(value)}%` }} /> : null}
              </span>
              <span className="counts__value mono">
                {groupedInteger(value)}
                {value === 0 ? <span className="visually-hidden"> (no dot: zero has no place on the axis)</span> : null}
              </span>
            </li>
          );
        })}
      </ul>
      <div className="counts__axis" aria-hidden="true">
        <span />
        <span className="counts__ticks">
          {ticks.map((k) => (
            <span key={k} className="counts__tick" style={{ left: `${((k - low) / decades) * 100}%` }}>
              10<sup>{k}</sup>
            </span>
          ))}
        </span>
        <span />
      </div>
      <Expandable
        className="counts__about"
        summary="What each count is"
        meta={`${String(named.length)} in IDTrack's words`}
      >
        <dl className="counts__meanings">
          {named.map(([key, meaning]) => (
            <div key={key}>
              <dt>
                {countName(key)} <span className="mono muted">{key}</span>
              </dt>
              <dd>
                <Prose text={meaning} />
              </dd>
            </div>
          ))}
        </dl>
        {unnamed.length ? (
          <p className="counts__unnamed small">
            IDTrack names {unnamed.length === 1 ? "one count" : `${String(unnamed.length)} counts`} of its build without
            saying more of {unnamed.length === 1 ? "it" : "them"}: {unnamed.map(countName).join(", ")}.
          </p>
        ) : null}
      </Expandable>
    </div>
  );
}
