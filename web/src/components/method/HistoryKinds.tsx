// The kinds of history step, each by its mark as every drawing of a lineage draws it (the path drawing's own `Mark` on
// a short thread: a new version's or a replacement's tick, a split's or a merge's disc, a re-mapping's arc, a step
// across an assembly change framed) beside what Ensembl recorded, in IDTrack's documentation's words (its table of
// version events, src/generated/idtrack_docs.json), and the code a result names the step by. The list names each mark
// beside it: it is its own key.
import type { ReactNode } from "react";
import docs from "../../generated/idtrack_docs.json";
import type { KnotKind } from "../../lib/path/lineage";
import type { Vocabulary } from "../../lib/vocabulary";
import { onThread } from "../path/key";
import { Prose } from "../ui";
import { Term } from "../ResultParts";

/** Each kind's mark, as the drawings draw it. */
const KIND_MARKS: Record<string, KnotKind> = {
  new_version: "version",
  replaced: "replacement",
  split: "event",
  merge: "event",
  split_and_merge: "event",
  self_loop: "loop",
};

const markOf = (code: string): ReactNode => {
  const kind = KIND_MARKS[code];
  return kind ? onThread(kind, "full") : null;
};

function Kind({
  figures,
  codes,
  words,
  v,
}: {
  figures: ReactNode[];
  codes: string[];
  words: ReactNode;
  v: Vocabulary;
}) {
  return (
    <li className={`method-kind${figures.length > 1 ? " method-kind--group" : ""}`}>
      <div className="method-kind__figures">
        {figures.map((figure, i) => (
          <figure key={i} className="method-kind__figure">
            {figure}
            {codes[i] && figures.length > 1 ? (
              <figcaption>
                <Term code={codes[i] ?? ""} meaning={v.stepReasons.get(codes[i] ?? "")} />
              </figcaption>
            ) : null}
          </figure>
        ))}
      </div>
      <div className="method-kind__text">
        {figures.length === 1 && codes.length ? (
          <p className="method-kind__codes">
            {codes.map((code) => (
              <Term key={code} code={code} meaning={v.stepReasons.get(code)} />
            ))}
          </p>
        ) : null}
        <p className="method-kind__words">{words}</p>
      </div>
    </li>
  );
}

export function HistoryKinds({ v }: { v: Vocabulary }) {
  return (
    <ul className="method-kinds" aria-label="The kinds of history step">
      {[...docs.events.items]
        // The row of several kinds stands first, across the width; the single kinds flow in columns under it.
        .sort((a, b) => b.reasons.length - a.reasons.length)
        .map((event) => (
          // A row of the documentation that names several kinds in one sentence ("One id became several, several became
          // one, or both at one release") stays one row: a schematic per kind, the sentence once.
          <Kind
            key={event.reasons.join("-")}
            figures={event.reasons.map(markOf)}
            codes={event.reasons}
            v={v}
            words={<Prose text={event.recorded} />}
          />
        ))}
      <Kind
        figures={[onThread("version", "full", { framed: true })]}
        codes={[]}
        v={v}
        words={
          <>
            <strong>Across an assembly change.</strong> <Prose text={docs.assemblyMapping.lead} />{" "}
            <a href={docs.assemblyMapping.source}>
              {docs.assemblyMapping.title}
              <span aria-hidden="true">&nbsp;↗</span>
            </a>
          </>
        }
      />
      <Kind
        figures={[]}
        codes={["mitochondrial_genome"]}
        v={v}
        words={
          <>
            <strong>Not followed.</strong> <Prose text={v.stepReasons.get("mitochondrial_genome") ?? ""} />
          </>
        }
      />
    </ul>
  );
}
