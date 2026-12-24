// A few names of a text with their answers, drawn as the rows of an answered list are (components/batch/), and two short
// lists joined, drawn as the page of two lists draws them (components/join/Bridge.tsx): both from the recorded answers of
// the server (src/docs/recorded.json).
import { useMemo } from "react";
import type { ConversionResult, DatingResponse, GraphDescription, JoinResponse } from "../../api/types";
import { coveredBy } from "../../lib/answer/record";
import type { DocBlock } from "../../lib/docs/types";
import { NO_FITS } from "../../lib/join/bridge";
import { joinPairs } from "../../lib/join/pairs";
import { foundOf, spansOf } from "../../lib/list/date";
import { answeredOf, stretchesIn } from "../../lib/list/outcome";
import { byDate, namesOf } from "../../lib/list/plate";
import { nounOf } from "../../lib/list/words";
import { useReleaseDates } from "../../lib/releaseDatesContext";
import { FormRows, type FormRow } from "../batch/FormRows";
import { listKeyOf } from "../batch/listKey";
import { ListPlate } from "../batch/ListPlate";
import { PAD, ROW } from "../batch/measures";
import { Plate } from "../figure/Plate";
import { Bridge } from "../join/Bridge";
import { legendOf } from "../life/legendOf";
import { OpenList } from "./OpenList";
import { Laid } from "./Room";
import { Run } from "./Text";
import "../../styles/list.css";

export function Converted({ block }: { block: Extract<DocBlock, { kind: "converted" }> }) {
  const { dates } = useReleaseDates();
  const { identifiers, from_release: from } = block.list;
  const graph = block.graph as GraphDescription;
  const { dating, results } = block.recorded as { dating: DatingResponse; results: ConversionResult[] };
  const { releases, snapshot_release: last } = graph;
  const names = byDate(namesOf(identifiers, foundOf(dating)), { first: releases[0] ?? 0, last });
  const answers = new Map(results.map((result) => [result.query_id, answeredOf(result, coveredBy(graph))]));
  const rows = names.map((name, line): FormRow => {
    const answer = answers.get(name.id);
    return { name, line, ...(answer ? { answer } : {}) };
  });
  const noun = nounOf(identifiers);
  const spans = spansOf({ first: from, last: from }, null, dates, noun, last);
  const others = rows.some(({ name, answer }) => stretchesIn(name.found, answer ?? null, {}).others.length > 0);
  const key = {
    noun,
    lanes: true,
    others,
    ways: "today",
    band: spans.band !== null,
    fits: false,
    outline: false,
    sum: true,
  };
  const heights = { wide: 204 + rows.length * ROW, phone: 196 + rows.length * 40 };
  return (
    <div className="docs-example">
      <Laid heights={heights}>
        <Plate
          claim="Each name at its releases, and what its gene is called today"
          legend={legendOf(listKeyOf(key, graph))}
        >
          <ListPlate
            description={graph}
            names={names}
            noun={noun}
            {...spans}
            heads={{ given: null, name: "Name now", id: "Gene ID" }}
            field={
              <ul className="docs-names mono">
                {names.map(({ id }) => (
                  <li key={id}>{id}</li>
                ))}
              </ul>
            }
            least={rows.length * ROW + 2 * PAD}
          >
            {(frame) => <FormRows rows={rows} lines={rows.length} to={last} frame={frame} />}
          </ListPlate>
        </Plate>
      </Laid>
      <p className="docs-example__caption">
        <Run content={block.caption} /> <OpenList organism={graph.organism} identifiers={identifiers} from={from} />
      </p>
    </div>
  );
}

export function Joined({ block }: { block: Extract<DocBlock, { kind: "joined" }> }) {
  const graph = block.graph as GraphDescription;
  const { join, each_identifier } = block.recorded as Pick<JoinResponse, "join" | "each_identifier">;
  const joined = useMemo(() => joinPairs(join, each_identifier), [join, each_identifier]);
  return (
    <div className="docs-example">
      <Laid heights={{ wide: 221 + joined.pairs.length * ROW, phone: 279 + joined.pairs.length * 44 }}>
        <Bridge joined={joined} fits={NO_FITS} summary={join.summary} description={graph} arriving={false} />
      </Laid>
      <p className="docs-example__caption">
        <Run content={block.caption} />
      </p>
    </div>
  );
}
