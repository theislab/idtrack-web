// The composition of a graph: the counts of its build, as the graph file records them (`counts` of
// /organisms/{organism}), by IDTrack's names, each as a dot on a hairline track of a logarithmic axis (the counts run
// from hundreds to millions) beside its exact value, each row one line; what IDTrack says the counted things are (its
// concepts' page, or the docstring of the member of the same name of its graph or its record:
// src/generated/idtrack_docs.json) is a hover card on an (i) after the name; the counts IDTrack says nothing more of
// are named once, under the figure. The axis runs from the decade at or below the smallest count to the decade at or
// above the largest, each decade a gridline through every row and a labelled tick; a dot's place is its count's
// logarithm, and no mark has a length that would depend on where the axis begins. A count of zero has no place on a
// logarithmic axis: it is written, with no dot.
import docs from "../../generated/idtrack_docs.json";
import { groupedInteger } from "../../lib/numbers";
import { spaced } from "../../lib/vocabulary";
import { Prose } from "../ui";
import { HoverCard } from "../v2/HoverCard";

const MEANINGS = new Map(docs.counts.items.map((c) => [c.key, c.meaning]));

/** The decades a logarithmic axis spans for these counts: from the power of ten at or below the smallest positive
 *  count to the one at or above the largest (at least one decade). */
export function countDecades(values: readonly number[]): [number, number] {
  const positive = values.filter((v) => v > 0);
  if (!positive.length) return [0, 1];
  const low = Math.floor(Math.log10(Math.min(...positive)));
  const high = Math.max(low + 1, Math.ceil(Math.log10(Math.max(...positive))));
  return [low, high];
}

export function CountsFigure({ counts }: { counts: Record<string, number> }) {
  const entries = Object.entries(counts).sort(([a, x], [b, y]) => y - x || (a < b ? -1 : 1));
  const [low, high] = countDecades(entries.map(([, v]) => v));
  const decades = high - low;
  const percent = (v: number) => ((Math.log10(v) - low) / decades) * 100;
  const ticks = Array.from({ length: decades + 1 }, (_, k) => low + k);
  const unnamed = entries.map(([key]) => key).filter((key) => !MEANINGS.get(key));
  return (
    <div className="counts">
      <ul className="counts__list" aria-label="Counts of the build">
        {entries.map(([key, value]) => {
          const meaning = MEANINGS.get(key) ?? null;
          return (
            <li key={key} className="counts__row">
              <span className="counts__name">
                {spaced(key)}
                {meaning ? (
                  <HoverCard
                    className="hint counts__about"
                    triggerClassName="hint__trigger"
                    label={`What IDTrack counts as ${spaced(key)}`}
                    trigger={<span className="hint__mark" aria-hidden="true" />}
                  >
                    <p className="counts__meaning">
                      <Prose text={meaning} />
                    </p>
                  </HoverCard>
                ) : null}
              </span>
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
      {unnamed.length ? (
        <p className="counts__unnamed small">
          IDTrack names {unnamed.length === 1 ? "one count" : `${unnamed.length} counts`} of its build without saying
          more of {unnamed.length === 1 ? "it" : "them"}: {unnamed.map((k) => spaced(k)).join(", ")}.
        </p>
      ) : null}
    </div>
  );
}
