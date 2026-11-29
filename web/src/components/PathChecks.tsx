// What the search weighed beside the path drawn: every bridge it considered, allowed or refused, with the rule of each
// id the two genes shared and where the genes lie relative to each other, and the history steps it did not follow,
// each with its rule. The values are the api's (`path.bridges`, `path.refused`); the meanings are idtrack's texts.
import type { ExplainedPath } from "../api/types";
import { buildModel, type PathModel } from "../lib/pathModel";
import { naturalCompare, stepSentence, type AssemblyNames } from "../lib/pathReading";
import { groupedInteger } from "../lib/numbers";
import { prose, yesNo } from "../lib/values";
import { spaced } from "../lib/vocabulary";
import { useVocabulary } from "../lib/vocabularyContext";
import { Mono, TableFrame } from "./ui";
import { Term } from "./ResultParts";

function nodeLabel(model: PathModel, id: string): string {
  return model.nodeById.get(id)?.label ?? id;
}

type Bridge = ExplainedPath["bridges"][number];

function ThroughList({ bridge, model }: { bridge: Bridge; model: PathModel }) {
  const vocabulary = useVocabulary();
  return (
    <ul className="plain-list bridge-through">
      {bridge.through.map(([node, rule]) => (
        <li key={`${node}|${rule}`}>
          <Mono>{nodeLabel(model, node)}</Mono>:{" "}
          <Term code={rule} meaning={vocabulary.bridgeRules.get(rule)?.meaning ?? null} />
        </li>
      ))}
    </ul>
  );
}

function BridgeTable({
  bridges,
  model,
  label,
  onPath,
}: {
  bridges: Bridge[];
  model: PathModel;
  label: string;
  onPath: (b: Bridge) => boolean;
}) {
  const vocabulary = useVocabulary();
  return (
    <TableFrame label={label} className="table-frame--cards">
      <table className="table table--bridges table--cards">
        <caption className="visually-hidden">
          {label}: the gene it would leave, the gene it would enter, where the two lie, whether its rules allowed it,
          and each id the two genes shared with its rule.
        </caption>
        <thead>
          <tr>
            <th scope="col">Leaves</th>
            <th scope="col">Enters</th>
            <th scope="col">Places</th>
            <th scope="col">Allowed</th>
            <th scope="col">Through (id: rule)</th>
          </tr>
        </thead>
        <tbody>
          {bridges.map((bridge) => {
            const places = vocabulary.placeRelations.get(bridge.places);
            const chosen = onPath(bridge);
            return (
              <tr
                key={`${bridge.source}|${bridge.target}`}
                className={`${bridge.taken ? "is-taken" : "is-refused"} ${chosen ? "is-chosen" : ""}`}
              >
                <td data-label="Leaves">
                  <Mono>{nodeLabel(model, bridge.source)}</Mono>
                </td>
                <td data-label="Enters">
                  <Mono>{nodeLabel(model, bridge.target)}</Mono>
                  {chosen ? <span className="tag tag--best bridge-chosen">on the chosen path</span> : null}
                </td>
                <td data-label="Places">
                  <Term code={bridge.places} meaning={places ?? null} />
                </td>
                <td data-label="Allowed">
                  <span className={`bridge-verdict bridge-verdict--${bridge.taken ? "taken" : "refused"}`}>
                    {yesNo(bridge.taken)}
                  </span>
                </td>
                <td data-label="Through (id: rule)">
                  <ThroughList bridge={bridge} model={model} />
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </TableFrame>
  );
}

/** The bridges the search considered, of one verdict: those it allowed (the chosen path's first), or those its rules
 *  refused (by where their genes lie): every one, each with every id the two genes shared and its rule. */
export function BridgesConsidered({
  path,
  model,
  id,
  verdict,
}: {
  path: ExplainedPath;
  model: PathModel;
  id: string;
  verdict: "allowed" | "refused";
}) {
  // The bridges of the chosen path: both genes on the path of a best answer.
  const chosenNodes = new Set(
    model.candidates
      .filter((c) => c.best)
      .flatMap((c) => c.steps.flatMap((i) => [model.steps[i]?.api.source, model.steps[i]?.api.target])),
  );
  const onPath = (b: Bridge) => b.taken && chosenNodes.has(b.source) && chosenNodes.has(b.target);
  const order = (a: Bridge, b: Bridge) =>
    Number(onPath(b)) - Number(onPath(a)) ||
    naturalCompare(nodeLabel(model, a.source), nodeLabel(model, b.source)) ||
    naturalCompare(nodeLabel(model, a.target), nodeLabel(model, b.target));
  const bridges = path.bridges.filter((b) => b.taken === (verdict === "allowed")).sort(order);
  if (!bridges.length) return null;
  // The refused by where the two genes lie, the reason a refusal most often has.
  const byPlace = new Map<string, number>();
  for (const b of bridges) byPlace.set(b.places, (byPlace.get(b.places) ?? 0) + 1);
  return (
    <section className="result__bridges reading-part" aria-labelledby={`${id}-bridges-${verdict}`}>
      <h3 className="visually-hidden" id={`${id}-bridges-${verdict}`}>
        Bridges {verdict}
      </h3>
      {verdict === "allowed" ? (
        <p className="reading-part__lede">
          Where Ensembl&apos;s history leads to no gene at the target release, the search may leave a gene through an id
          it carries for another gene that carries it. Each pair of genes it allowed, with every id they shared and the
          rule that allowed it: the bridges of the chosen path first, the versions of an id in their order.
        </p>
      ) : (
        <p className="reading-part__lede">
          Each pair of genes its rules refused, by where the two lie:{" "}
          {[...byPlace].map(([places, n]) => `${groupedInteger(n)} ${spaced(places)}`).join(", ")}.
        </p>
      )}
      <BridgeTable
        bridges={bridges}
        model={model}
        label={`Bridges ${verdict}, one row per pair of genes`}
        onPath={verdict === "allowed" ? onPath : () => false}
      />
    </section>
  );
}

export function RefusedSteps({
  path,
  model,
  names,
  id,
}: {
  path: ExplainedPath;
  model: PathModel;
  names: AssemblyNames;
  id: string;
}) {
  const vocabulary = useVocabulary();
  if (!path.refused.length) return null;
  // The refused steps are steps like the path's: read them with the same words, as a path of their own.
  const refused = buildModel({ ...model.result, candidates: [], path: { ...path, steps: path.refused } });
  return (
    <section className="result__refused reading-part" aria-labelledby={`${id}-refused`}>
      <h3 className="figure-panel__subtitle" id={`${id}-refused`}>
        History steps not followed <span className="muted">{path.refused.length}</span>
      </h3>
      <ul className="plain-list refused-list">
        {refused.steps.map((step) => {
          const meaning = vocabulary.stepReasons.get(step.api.reason);
          return (
            <li key={step.index}>
              {stepSentence(step, refused, names)}{" "}
              <span className="muted">
                Refused: {spaced(step.api.reason)}
                {meaning ? ` (${prose(meaning)})` : ""}
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
