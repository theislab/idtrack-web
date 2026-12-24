// What the site holds (About): each organism on the one rule of releases, a line as long as its releases, with the
// assemblies they were read on, the day its data were built and the digest that names them; and under them in a sentence
// the organisms the Python package also has, with the release each begins at.
import { useMemo } from "react";
import idtrack from "../../generated/idtrack.json" with { type: "json" };
import type { GraphDescription } from "../../api/types";
import { assemblyBands } from "../../lib/assemblyBands";
import { shortDigest } from "../../lib/convertParameters";
import type { LifeGraph } from "../../lib/life/model";
import { commonName, organismName } from "../../lib/organismNames";
import { comingInWords } from "../../lib/site/coming";
import { hairline } from "../../lib/path/geometry";
import { useOrganisms } from "../../lib/organisms";
import { href } from "../../lib/router";
import { writtenDate } from "../../lib/site/dates";
import { assemblyNames } from "../figure/assemblyNames";
import { ReleaseRule, type RuleFrame } from "../figure/ReleaseRule";
import { Line } from "../Line";
import { CopyButton, Link, Mono } from "../ui";

/** A line's place in its row, and the row's height, px. */
const LINE = 20;
const HELD = 26;

export function Held() {
  const { organisms, status } = useOrganisms();
  const graph = useMemo((): Pick<LifeGraph, "releases" | "assemblies" | "serving_assembly"> => {
    // Without a server's data the rule stands over the releases of the package's.
    const spans = organisms.length
      ? organisms.flatMap((o) => o.releases)
      : idtrack.organisms.flatMap((o) => [o.graph.first, o.graph.last]);
    const first = Math.min(...spans);
    return {
      releases: Array.from({ length: Math.max(...spans) - first + 1 }, (_, i) => first + i),
      assemblies: [],
      serving_assembly: {},
    };
  }, [organisms]);
  const coming = comingInWords(organisms);
  return (
    <>
      <div className="held">
        <ReleaseRule graph={graph} through={false}>
          {(frame) =>
            organisms.length ? (
              <ul className="held__organisms">
                {organisms.map((o) => (
                  <Organism key={o.organism} graph={o} frame={frame} />
                ))}
              </ul>
            ) : (
              <p className="held__none" aria-busy={status !== "failed"}>
                {status === "failed"
                  ? "The server does not answer now, so its own data cannot be listed."
                  : "The data of this site come from the server and appear here once it has answered."}
              </p>
            )
          }
        </ReleaseRule>
      </div>
      {coming ? (
        <p>
          <Line text={coming} />
        </p>
      ) : null}
    </>
  );
}

function Organism({ graph, frame }: { graph: GraphDescription; frame: RuleFrame }) {
  const { width, gutter, scale } = frame;
  const bands = useMemo(() => assemblyBands(graph), [graph]);
  const names = useMemo(() => assemblyNames(bands, scale), [bands, scale]);
  const digest = shortDigest(graph);
  const common = commonName(graph.organism);
  const [first, last] = [Math.min(...graph.releases), Math.max(...graph.releases)];
  return (
    <li>
      <p className="held__name" style={gutter ? { width: gutter } : undefined}>
        <Link to={href(`/organisms/${graph.organism}`)}>
          <em>{organismName(graph.organism)}</em>
        </Link>
        {common ? <span>{common}</span> : null}
      </p>
      {width ? (
        <svg className="held__drawing" width={width} height={HELD} aria-hidden="true" focusable="false">
          {bands.map((band, i) => {
            const x = scale.x(band.first - 0.5);
            const name = names.get(`${String(band.assembly)}-${String(band.first)}`);
            return (
              <g key={band.first}>
                <line
                  className="held__line"
                  x1={x + (i ? 2 : 0)}
                  x2={scale.x(band.last + 0.5) - (i < bands.length - 1 ? 2 : 0)}
                  y1={LINE}
                  y2={LINE}
                />
                {i ? <line className="life-stroke--assembly" x1={hairline(x)} x2={hairline(x)} y1={2} y2={26} /> : null}
                {name ? (
                  <text className="held__assembly" data-first={i ? undefined : ""} x={name.x} y={11}>
                    {name.text}
                  </text>
                ) : null}
              </g>
            );
          })}
        </svg>
      ) : null}
      <p className="held__facts" style={gutter ? { marginLeft: gutter } : undefined}>
        <span>
          Ensembl {first} to {last}
          <span className="visually-hidden">, on {bands.map((band) => band.name).join(", ")}</span>
        </span>
        <span>
          {graph.build_date ? `built ${writtenDate(graph.build_date.slice(0, 10), "en")}` : "build date not stated"}
        </span>
        {digest ? (
          <span className="held__digest">
            digest <Mono>{digest}</Mono>
            <CopyButton
              text={graph.content_digest ?? digest}
              what={`the whole digest of ${organismName(graph.organism)}`}
            />
          </span>
        ) : null}
      </p>
    </li>
  );
}
