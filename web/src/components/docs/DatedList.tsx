// A list of the documentation: an example of the site with its date, drawn as the page of a list draws a long one, from
// the recorded answer of the server (src/docs/recorded.json).
import type { DatingResponse, GraphDescription } from "../../api/types";
import type { DocBlock } from "../../lib/docs/types";
import { foundOf, spansOf } from "../../lib/list/date";
import { byDate, namesOf } from "../../lib/list/plate";
import { nounOf } from "../../lib/list/words";
import { useReleaseDates } from "../../lib/releaseDatesContext";
import { listKeyOf } from "../batch/listKey";
import { ListPlate } from "../batch/ListPlate";
import { Plate } from "../figure/Plate";
import { legendOf } from "../life/legendOf";
import { OpenList } from "./OpenList";
import { Run } from "./Text";

export function DatedList({ block }: { block: Extract<DocBlock, { kind: "dated" }> }) {
  const { dates } = useReleaseDates();
  const { identifiers } = block.list;
  const graph = block.graph as GraphDescription;
  const recorded = block.recorded as DatingResponse;
  const names = namesOf(identifiers, foundOf(recorded));
  const { releases } = graph;
  const last = releases.at(-1) ?? 0;
  const noun = nounOf(identifiers);
  const spans = spansOf(recorded.dating.range, null, dates, noun, last);
  return (
    <div className="docs-example">
      <Plate
        claim={`Each ${noun.one} of the list at the releases that have it`}
        legend={legendOf(
          listKeyOf(
            {
              noun,
              lanes: false,
              others: false,
              ways: null,
              band: spans.band !== null,
              fits: spans.fits !== null,
              outline: true,
              sum: false,
            },
            graph,
          ),
        )}
      >
        <ListPlate
          description={graph}
          names={byDate(names, { first: releases[0] ?? 0, last })}
          noun={noun}
          {...spans}
          long
        />
      </Plate>
      <p className="docs-example__caption">
        <Run content={block.caption} />{" "}
        <OpenList organism={block.list.organism} identifiers={identifiers} from="infer" />
      </p>
    </div>
  );
}
