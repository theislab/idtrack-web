// The examples of the documentation: a conversion written in the text, drawn as every answer of the site is (the life
// line) from the server's answer, with what to see in it and the way to the whole answer; and a name with the genes it
// has named, drawn as a name's page draws it. The recorded answer (src/docs/recorded.json) is the server's own where both hold
// one graph, by its digest; a server with another graph is asked once the figure comes near the window, and its answer
// takes the recorded one's place.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ConversionResult, GenesNamedResponse } from "../../api/types";
import { api, API_BASE, genesNamedQuery, queryString, type Answer } from "../../api/client";
import type { DocBlock } from "../../lib/docs/types";
import { conversionQuery, convertHref, fromReleaseOf, releaseOf } from "../../lib/convertParameters";
import { useOrganisms } from "../../lib/organisms";
import { href } from "../../lib/router";
import { useRequest } from "../../lib/useRequest";
import { layoutLife } from "../../lib/life/layout";
import { lifeOfAnswer, lifeOfName, type LifeGraph, type LifeModel } from "../../lib/life/model";
import { assemblyBands } from "../../lib/assemblyBands";
import { LifeFigure } from "../life/LifeFigure";
import { Link } from "../ui";
import { Room, type Heights } from "./Room";
import { Run } from "./Text";

/** Whether the element given `ref` has come within a window's height of view, once. */
function useNear() {
  const ref = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(false);
  useEffect(() => {
    const element = ref.current;
    if (!element || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((e) => e.isIntersecting)) return;
        setNear(true);
        observer.disconnect();
      },
      { rootMargin: "100% 0px" },
    );
    observer.observe(element);
    return () => {
      observer.disconnect();
    };
  }, []);
  return { ref, near };
}

/** The widths a figure has on a page: over the ten columns of a wide window, and on a phone. */
const WIDTHS = { wide: 1023, phone: 358 } as const;

/** The heights of a life's drawing at the two widths. */
function heightsOf(life: LifeModel, graph: LifeGraph): Heights {
  const bands = assemblyBands(graph);
  const at = (width: number) => layoutLife(life, { width, releases: graph.releases, bands }).height;
  return { wide: at(WIDTHS.wide), phone: at(WIDTHS.phone) };
}

/** What is drawn of an example, and on which graph: the recorded answer, or the one of a server that holds another
 *  graph, where that answer holds a drawing. */
function useDrawn<T>(
  recorded: T,
  graph: LifeGraph,
  lifeOf: (answer: T) => LifeModel | null,
  key: string,
  ask: (signal: AbortSignal) => Promise<Answer<T>>,
) {
  const { organisms } = useOrganisms();
  const held = organisms.find((o) => o.organism === graph.organism);
  const { ref, near } = useNear();
  const asks = near && held !== undefined && held.content_digest !== graph.content_digest;
  const own = useRequest(asks ? `docs-example ${key}` : null, ask);
  const drawn = useMemo(() => {
    const life = own.state === "done" && held ? lifeOf(own.answer.data) : null;
    return life && held ? { life, on: held } : { life: lifeOf(recorded), on: graph };
  }, [own, held, recorded, graph, lifeOf]);
  return { ref, ...drawn };
}

export function Example({ block }: { block: Extract<DocBlock, { kind: "answer" }> }) {
  const { request, caption } = block;
  const parameters = useMemo(
    () => ({
      identifier: request.identifier,
      fromRelease: fromReleaseOf(request.from_release ?? null),
      toRelease: releaseOf(request.to_release ?? null),
      finalDatabase: request.to_database ?? null,
      fromDatabase: null,
      inference: true,
      explain: true,
    }),
    [request],
  );
  const query = conversionQuery(parameters) ?? { identifier: request.identifier };
  const { ref, life, on } = useDrawn(
    block.recorded as ConversionResult,
    block.graph as LifeGraph,
    lifeOfAnswer,
    JSON.stringify(query),
    (signal) => api.convert(request.organism, query, { signal }),
  );
  const asked = `${API_BASE}/organisms/${request.organism}/convert?identifier=${encodeURIComponent(request.identifier)}${request.from_release === undefined ? "" : `&from_release=${request.from_release}`}&explain=true`;
  const address = convertHref(request.organism, parameters);
  return (
    <div className="docs-example" ref={ref}>
      {life ? (
        <LifeFigure
          life={life}
          description={on}
          request={asked}
          address={address}
          name={[request.identifier, ...[request.from_release ?? []].flat()].join("-")}
          waiting={<Room heights={heightsOf(life, on)} />}
        />
      ) : null}
      <p className="docs-example__caption">
        <Run content={caption} />{" "}
        <Link className="docs-example__open" to={address}>
          Open this answer
        </Link>
      </p>
    </div>
  );
}

/** A name with the genes it has named: the caption is the figure's own line. */
export function Named({ block }: { block: Extract<DocBlock, { kind: "named" }> }) {
  const { organism, name } = block.name;
  const { ref, life, on } = useDrawn(
    block.recorded as GenesNamedResponse,
    block.graph as LifeGraph,
    useCallback((answer: GenesNamedResponse) => lifeOfName(name, answer), [name]),
    `${organism} ${name}`,
    (signal) => api.genesNamed(organism, name, false, null, { signal }),
  );
  const address = href("/names", { organism, name });
  return (
    <div className="docs-example" ref={ref}>
      {life ? (
        <LifeFigure
          life={life}
          description={on}
          claim={
            <>
              <Run content={block.caption} />{" "}
              <Link className="docs-example__open" to={address}>
                Open this name
              </Link>
            </>
          }
          request={`${API_BASE}/organisms/${organism}/genes-named${queryString(genesNamedQuery(name, false, null))}`}
          name={name}
          address={address}
          waiting={<Room heights={heightsOf(life, on)} />}
        />
      ) : null}
    </div>
  );
}
