// The path of an answer that holds no step of Ensembl's history: every step at one release, so a time axis would be
// empty. Drawn instead as what did happen, on one line of the path drawing's marks (no rule): the identifier read (the
// ring, or the open square through another database), the gene it is read as (a stretch of thread), and the answer
// (the filled square, in its database's hue), joined by the dashed line of a crossing between databases; left to right
// (top to bottom on a phone), each with its id and its databases. The release is named once, in the plate's claim.
import type { ReactNode } from "react";
import { pathSummary } from "../lib/pathLayout";
import type { ModelCandidate, ModelNode, ModelStep, PathModel } from "../lib/pathModel";
import { databaseLabel } from "../lib/databases";
import { nodeKindWords } from "../lib/pathReading";
import { titleOf, type Vocabulary } from "../lib/vocabulary";
import { useVocabulary } from "../lib/vocabularyContext";
import type { KnotKind } from "../lib/path/lineage";
import { Mark } from "./path/marks";
import { lifeSwatch, markSwatch } from "./path/lifeKey";
import { Plate } from "./figure/Plate";
import { PlainId, SymbolOf, type IdContext } from "./Identifier";

/** The candidates drawn: the best, at most this many. */
const SHOWN = 4;

/** What a station is drawn as: the answer (the line's last) its filled square; a gene on the way a stretch of thread;
 *  the id read its ring (an Ensembl form) or open square (another database's id). */
type Station = KnotKind | "gene";

function stationOf(node: ModelNode | undefined, last: boolean, external: boolean): Station {
  // The line's last station is the answer, whatever kind of id it is.
  if (last) return external ? "answer-external" : "answer";
  if (node?.api.kind === "ensembl_gene") return "gene";
  if (node?.api.kind === "external" || node?.api.kind === "synonym") return "read-external";
  return "read";
}

const MARK_W = 24;
const MARK_H = 16;

/** A station's mark, in the row's classes, as the path drawing draws it. */
function StationMark({ station }: { station: Station }) {
  return (
    <svg
      className="pd pd--row crossing__mark"
      width={MARK_W}
      height={MARK_H}
      viewBox={`0 0 ${String(MARK_W)} ${String(MARK_H)}`}
      aria-hidden="true"
      focusable="false"
    >
      {station === "gene" ? (
        <path className="pd-thread" d={`M2,8H${String(MARK_W - 2)}`} />
      ) : (
        <Mark kind={station} x={MARK_W / 2} y={8} scale="row" />
      )}
    </svg>
  );
}

/** The dashed line of a crossing between databases: across on a wide frame, down on a phone (CSS shows one). */
function CrossingLine() {
  return (
    <svg className="pd pd--row crossing__line" aria-hidden="true" focusable="false" preserveAspectRatio="none">
      <line className="pd-bridge crossing__line-across" x1="0" x2="100%" y1="50%" y2="50%" />
      <line className="pd-bridge crossing__line-down" x1="50%" x2="50%" y1="0" y2="100%" />
    </svg>
  );
}

/** A step's words on its crossing: its reason by its title in the api's vocabulary, then the databases it crosses
 *  through. */
function stepWords(step: ModelStep, vocabulary: Vocabulary): string {
  const dbs = step.api.databases.map(databaseLabel).join(", ");
  const title = titleOf(vocabulary, "stepReasons", step.api.reason);
  return dbs ? `${title}, through ${dbs}` : title;
}

function Chain({
  candidate,
  model,
  context,
  external,
}: {
  candidate: ModelCandidate;
  model: PathModel;
  context: IdContext;
  external: boolean;
}) {
  const vocabulary = useVocabulary();
  const steps = candidate.steps.map((i) => model.steps[i]).filter((s): s is ModelStep => s !== undefined);
  const first = steps[0];
  const nodes: { id: string; via: ModelStep | null }[] = [];
  if (first && first.api.source !== null) nodes.push({ id: first.api.source, via: null });
  for (const step of steps) {
    if (step.api.kind === "identity") {
      if (!nodes.length) nodes.push({ id: step.api.target, via: step });
      continue;
    }
    nodes.push({ id: step.api.target, via: step });
  }
  return (
    <ol className="crossing__chain" aria-label={`Candidate ${candidate.index + 1}`}>
      {nodes.map(({ id, via }, i) => {
        const node = model.nodeById.get(id);
        const last = i === nodes.length - 1;
        return (
          <li key={`${id}|${i}`} className="crossing__station">
            {via && i > 0 ? (
              <span className="crossing__link">
                <CrossingLine />
                <span className="crossing__words">{stepWords(via, vocabulary)}</span>
              </span>
            ) : null}
            <span className="crossing__node">
              <StationMark station={stationOf(node, last, external)} />
              <span className="crossing__id">
                <PlainId id={node?.label ?? id} strong={last} />
                {node?.api.kind === "ensembl_gene" ? (
                  <>
                    {" "}
                    <SymbolOf gene={id} context={context} />
                  </>
                ) : null}
              </span>
              <span className="crossing__kind">
                {last && node?.role === "target" ? (
                  `${databaseLabel(context.finalDatabase ?? "ensembl_gene")}: the answer`
                ) : node?.api.kind === "external" || node?.api.kind === "synonym" ? (
                  node.api.databases.length ? (
                    <DatabaseList databases={node.api.databases} />
                  ) : (
                    nodeKindWords(node.api.kind)
                  )
                ) : (
                  nodeKindWords(node?.api.kind ?? "")
                )}
              </span>
            </span>
          </li>
        );
      })}
    </ol>
  );
}

/** The databases that hold an id, every one by name. */
function DatabaseList({ databases }: { databases: readonly string[] }) {
  return <>{databases.map(databaseLabel).join(", ")}</>;
}

/** The marks the reading holds, for its Key: exactly those drawn, in the order the line is read. */
function keyOf(model: PathModel, shown: readonly ModelCandidate[], external: boolean) {
  const stations = new Set<Station>();
  for (const candidate of shown) {
    const steps = candidate.steps.map((i) => model.steps[i]).filter((s): s is ModelStep => s !== undefined);
    const ids = [steps[0]?.api.source, ...steps.map((s) => s.api.target)].filter((id): id is string => Boolean(id));
    ids.forEach((id, i) => stations.add(stationOf(model.nodeById.get(id), i === ids.length - 1, external)));
  }
  const out: { key: string; swatch: ReactNode; text: string; glyph?: "form" | "read" | "final" }[] = [];
  if (stations.has("read"))
    out.push({
      key: "read",
      glyph: "form",
      swatch: markSwatch("read", { thread: false }),
      text: "The identifier read, a form of an Ensembl gene",
    });
  if (stations.has("read-external"))
    out.push({
      key: "read-external",
      glyph: "read",
      swatch: markSwatch("read-external", { thread: false }),
      text: "An id of another database",
    });
  if (stations.has("gene"))
    out.push({
      key: "gene",
      swatch: lifeSwatch(<path className="pd-thread" d="M5,8H25" />),
      text: "The Ensembl gene it is read as",
    });
  out.push({
    key: "crossing",
    swatch: lifeSwatch(<path className="pd-bridge" d="M2,8H28" />),
    text: "A crossing between databases, at the one release",
  });
  if (stations.has("answer") || stations.has("answer-external"))
    out.push({
      key: "answer",
      glyph: "final",
      swatch: markSwatch(external ? "answer-external" : "answer", { thread: false }),
      text: "The answer, in the database asked",
    });
  return out;
}

export function CrossingView({
  model,
  release,
  context,
  request,
}: {
  model: PathModel;
  release: number;
  context: IdContext;
  /** The request the reading was drawn from. */
  request: string;
}) {
  const vocabulary = useVocabulary();
  const bests = model.candidates.filter((c) => c.best);
  const shown = bests.slice(0, SHOWN);
  const rest = model.candidates.length - shown.length;
  const external = !(model.result.final_database ?? "ensembl_gene").startsWith("ensembl");
  return (
    <Plate
      className="crossing-plate"
      claim={
        <>
          The reading of{" "}
          <span className="mono">
            <bdi>{model.result.query_id}</bdi>
          </span>{" "}
          at release <span className="mono">{release}</span>, across databases
          {model.result.to_release !== release ? (
            <>
              ; the genes unchanged, answered at release <span className="mono">{model.result.to_release}</span>
            </>
          ) : null}
        </>
      }
      request={request}
      summary={pathSummary(model, vocabulary)}
      legend={keyOf(model, shown, external)}
      more={
        <>
          Every step holds at release {release}, so no time axis is drawn: the line shows the databases crossed, from
          the identifier read to the answer
          {model.result.to_release !== release
            ? `, which holds unchanged to release ${String(model.result.to_release)}, the release answered`
            : ""}
          . “In words” says every step.
        </>
      }
    >
      <div className="crossing fig" role="group" aria-label={`The reading at release ${release}`}>
        {shown.map((candidate) => (
          <Chain key={candidate.index} candidate={candidate} model={model} context={context} external={external} />
        ))}
        {rest > 0 ? (
          <p className="crossing__more muted">
            and {rest} more candidate{rest === 1 ? "" : "s"}, each listed on the Decision tab.
          </p>
        ) : null}
      </div>
    </Plate>
  );
}
