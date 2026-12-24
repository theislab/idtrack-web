// What the search weighed beside the path drawn: every link through a shared identifier it considered, taken or
// refused, with the rule of each id the two genes carried and where the genes lie relative to each other, and the
// history steps it did not follow, each with its rule. The values are the api's (`path.shared_identifiers`,
// `path.refused`); every code is shown by its title in the api's vocabulary, and what a part's words mean is behind
// the (i) at its head.
import type { ExplainedPath, SharedIdentifierCheck } from "../api/types";
import { naturalCompare } from "../lib/byName";
import { buildModel, type PathModel } from "../lib/pathModel";
import { stepSentence, type AssemblyNames } from "../lib/pathReading";
import { groupedInteger } from "../lib/numbers";
import { yesNo } from "../lib/values";
import { meaningOf, titleOf } from "../lib/vocabulary";
import { termsOf } from "../lib/terms";
import { useVocabulary } from "../lib/vocabularyContext";
import { Mono, Prose, TableFrame } from "./ui";
import { Code, PartHead } from "./ResultParts";
import { InfoPanel } from "./v2/InfoPanel";

function nodeLabel(model: PathModel, id: string): string {
  return model.nodeById.get(id)?.label ?? id;
}

function ThroughList({ check, model }: { check: SharedIdentifierCheck; model: PathModel }) {
  return (
    <ul className="plain-list bridge-through">
      {check.through.map(([node, rule]) => (
        <li key={`${node}|${rule}`}>
          <Mono>{nodeLabel(model, node)}</Mono>: <Code table="sharedIdentifierRules" code={rule} />
        </li>
      ))}
    </ul>
  );
}

function CheckTable({
  checks,
  model,
  label,
  onPath,
}: {
  checks: SharedIdentifierCheck[];
  model: PathModel;
  label: string;
  onPath: (c: SharedIdentifierCheck) => boolean;
}) {
  return (
    <TableFrame label={label} className="table-frame--cards">
      <table className="table table--bridges table--cards">
        <caption className="visually-hidden">
          {label}: the gene it would leave, the gene it would enter, where the two lie, whether a rule takes it, and
          each id the two genes carried with its rule.
        </caption>
        <thead>
          <tr>
            <th scope="col">Leaves</th>
            <th scope="col">Enters</th>
            <th scope="col">Places</th>
            <th scope="col">Taken</th>
            <th scope="col">Through (id: rule)</th>
          </tr>
        </thead>
        <tbody>
          {checks.map((check) => {
            const chosen = onPath(check);
            return (
              <tr
                key={`${check.source}|${check.target}`}
                className={`${check.taken ? "is-taken" : "is-refused"} ${chosen ? "is-chosen" : ""}`}
              >
                <td data-label="Leaves">
                  <Mono>{nodeLabel(model, check.source)}</Mono>
                </td>
                <td data-label="Enters">
                  <Mono>{nodeLabel(model, check.target)}</Mono>
                  {chosen ? <span className="tag tag--best bridge-chosen">on the chosen path</span> : null}
                </td>
                <td data-label="Places">
                  <Code table="placeRelations" code={check.places} />
                </td>
                <td data-label="Taken">
                  <span className={`bridge-verdict bridge-verdict--${check.taken ? "taken" : "refused"}`}>
                    {yesNo(check.taken)}
                  </span>
                </td>
                <td data-label="Through (id: rule)">
                  <ThroughList check={check} model={model} />
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </TableFrame>
  );
}

/** The links through a shared identifier the search considered, of one verdict: those a rule takes (the chosen path's
 *  first), or those every rule refuses (counted by where their genes lie): every one, each with every id the two
 *  genes carried and its rule. */
export function SharedIdentifiersConsidered({
  path,
  model,
  id,
  verdict,
}: {
  path: ExplainedPath;
  model: PathModel;
  id: string;
  /** "allowed": the links a rule takes; "refused": those every rule refuses. */
  verdict: "allowed" | "refused";
}) {
  const vocabulary = useVocabulary();
  // The links of the chosen path: both genes on the path of a best answer.
  const chosenNodes = new Set(
    model.candidates
      .filter((c) => c.best)
      .flatMap((c) => c.steps.flatMap((i) => [model.steps[i]?.api.source, model.steps[i]?.api.target])),
  );
  const onPath = (c: SharedIdentifierCheck) => c.taken && chosenNodes.has(c.source) && chosenNodes.has(c.target);
  const order = (a: SharedIdentifierCheck, b: SharedIdentifierCheck) =>
    Number(onPath(b)) - Number(onPath(a)) ||
    naturalCompare(nodeLabel(model, a.source), nodeLabel(model, b.source)) ||
    naturalCompare(nodeLabel(model, a.target), nodeLabel(model, b.target));
  const checks = path.shared_identifiers.filter((c) => c.taken === (verdict === "allowed")).sort(order);
  if (!checks.length) return null;
  // The refused by where the two genes lie, the reason a refusal most often has.
  const byPlace = new Map<string, number>();
  for (const c of checks) byPlace.set(c.places, (byPlace.get(c.places) ?? 0) + 1);
  const name = verdict === "allowed" ? "Shared identifiers taken" : "Shared identifiers refused";
  const info = (
    <InfoPanel
      about="inferred-links"
      name={name}
      terms={termsOf(
        vocabulary,
        checks.flatMap((c) => [
          ...c.through.map(([, rule]) => ["sharedIdentifierRules", rule] as const),
          ["placeRelations", c.places] as const,
        ]),
      )}
    />
  );
  return (
    <section className="result__bridges reading-part" aria-labelledby={`${id}-shared-${verdict}`}>
      <h3 className="visually-hidden" id={`${id}-shared-${verdict}`}>
        {name}
      </h3>
      {verdict === "allowed" ? (
        <div className="reading-part__lede">
          Each pair of genes a rule takes, with every ID the two carried and its rule: those of the chosen path first,
          the versions of an ID in their order.
          {info}
        </div>
      ) : (
        <div className="reading-part__lede">
          Each pair of genes every rule refuses, by where the two lie:{" "}
          {[...byPlace]
            .map(([places, n]) => `${groupedInteger(n)} ${titleOf(vocabulary, "placeRelations", places)}`)
            .join(", ")}
          .{info}
        </div>
      )}
      <CheckTable
        checks={checks}
        model={model}
        label={`${name}, one row per pair of genes`}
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
      <PartHead id={`${id}-refused`} title="History steps not followed" count={String(path.refused.length)} />
      {[...new Set(path.refused.map((step) => step.reason))].map((reason) => (
        <p key={reason} className="reading-part__lede">
          <Prose text={meaningOf(vocabulary, "stepReasons", reason) ?? ""} />
        </p>
      ))}
      <ul className="plain-list refused-list">
        {refused.steps.map((step) => (
          <li key={step.index}>{stepSentence(step, refused, names, vocabulary)}</li>
        ))}
      </ul>
    </section>
  );
}
