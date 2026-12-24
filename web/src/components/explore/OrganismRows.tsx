// The organisms of the site, each with its small section (lib/explore/section.ts) on one rule and at one scale, so that
// a gene ID is as high in every row: how many there are, how they came, and how many are gone. A row leads to its
// organism's page.
import { useMemo } from "react";
import { api } from "../../api/client";
import type { GraphDescription, LayersResponse } from "../../api/types";
import { assemblyBands } from "../../lib/assemblyBands";
import { layoutSection, sectionOf, type Section } from "../../lib/explore/section";
import type { LifeGraph } from "../../lib/life/model";
import { groupedInteger } from "../../lib/numbers";
import { commonName, organismName } from "../../lib/organismNames";
import { hairline, pixelRatio, snap } from "../../lib/path/geometry";
import { href } from "../../lib/router";
import { useRequest } from "../../lib/useRequest";
import { ErrorPanel } from "../ErrorPanel";
import { assemblyNames } from "../figure/assemblyNames";
import { Plate } from "../figure/Plate";
import { ReleaseRule, type RuleFrame } from "../figure/ReleaseRule";
import { Link } from "../ui";
import { sectionKey } from "./sectionKey";
import { SectionMarks } from "./SectionMarks";
import "../../styles/explore.css";

/** The height of the most gene IDs a release of any organism lists, in a frame with a gutter and without (CSS px). */
const LISTED = 112;
const LISTED_NARROW = 74;
/** The row of the assemblies' names over a section, and the room between it and the highest edge. */
const NAMES = 16;
const HEAD = NAMES + 6;

const hair = (v: number) => snap(v, 1, pixelRatio());

/** The counts of all organisms, asked together: the scale is the largest's. */
function useSections(organisms: readonly GraphDescription[]) {
  return useRequest(`layers|${organisms.map((o) => o.organism).join("|")}`, async (signal, fresh) => {
    const answers = await Promise.all(organisms.map((o) => api.layers(o.organism, { signal, fresh })));
    const [first] = answers;
    if (!first) throw new Error("This site holds no organism.");
    return { ...first, data: answers.map((a): LayersResponse => a.data) };
  });
}

export function OrganismRows({ organisms }: { organisms: readonly GraphDescription[] }) {
  const answer = useSections(organisms);
  const sections = useMemo(
    () => (answer.state === "done" ? new Map(answer.answer.data.map((a) => [a.organism, sectionOf(a)])) : null),
    [answer],
  );
  // One rule for all: every release an organism has. It has no assembly of its own; each row names its organism's.
  const graph = useMemo((): LifeGraph | null => {
    const [first] = organisms;
    if (!first) return null;
    const releases = [...new Set(organisms.flatMap((o) => o.releases))].sort((a, b) => a - b);
    return { ...first, releases, assemblies: [], serving_assembly: {} };
  }, [organisms]);
  if (!graph) return null;
  if (answer.state === "failed")
    return <ErrorPanel error={answer.error} onRetry={answer.retry} context="The counts of the gene IDs" level={3} />;
  const most = Math.max(1, ...[...(sections?.values() ?? [])].flatMap((s) => s.listed));
  return (
    <Plate
      claim="Over each line the gene IDs listed, under it those retired; one scale"
      legend={sectionKey()}
      waiting={sections === null}
    >
      <ReleaseRule graph={graph}>
        {(frame) => (
          <ul className={`organism-rows${frame.gutter ? "" : " is-narrow"}`}>
            {organisms.map((o) => (
              <OrganismRow
                key={o.organism}
                description={o}
                section={sections?.get(o.organism) ?? null}
                frame={frame}
                perId={(frame.gutter ? LISTED : LISTED_NARROW) / most}
              />
            ))}
          </ul>
        )}
      </ReleaseRule>
    </Plate>
  );
}

function OrganismRow({
  description: d,
  section,
  frame: { width, gutter, scale },
  perId,
}: {
  description: GraphDescription;
  section: Section | null;
  frame: RuleFrame;
  perId: number;
}) {
  const layout = useMemo(
    () => (section ? layoutSection(section, { scale, perId, head: HEAD, crisp: hair }) : null),
    [section, scale, perId],
  );
  const bands = useMemo(() => assemblyBands(d), [d]);
  const names = useMemo(() => assemblyNames(bands, scale), [bands, scale]);
  const last = d.releases.length - 1;
  const common = commonName(d.organism);
  return (
    <li className="organism-row">
      <div className="organism-row__words" style={gutter ? { width: gutter } : undefined}>
        <h3 className="organism-row__name">
          <Link to={href(`/organisms/${d.organism}`)}>
            <em>{organismName(d.organism)}</em>
          </Link>
        </h3>
        {common ? <span>{common}</span> : null}
        {section ? (
          <>
            <strong>{groupedInteger(section.listed[last] ?? 0)} listed</strong>
            <span>{groupedInteger(section.gone[last] ?? 0)} retired</span>
          </>
        ) : null}
      </div>
      {layout && width > 0 ? (
        <svg className="organism-row__section" width={width} height={layout.height + 2} aria-hidden="true">
          <SectionMarks layout={layout} />
          {bands.slice(1).map((band) => {
            const x = hairline(scale.x(band.first - 0.5));
            const name = names.get(`${String(band.assembly)}-${String(band.first)}`);
            return (
              <g key={band.first} data-glyph="assembly">
                <line x1={x} x2={x} y1={0} y2={layout.height} className="life-stroke--assembly" />
                {name ? (
                  <text x={name.x} y={NAMES - 5} className="organism-row__assembly">
                    {name.text}
                  </text>
                ) : null}
              </g>
            );
          })}
        </svg>
      ) : null}
    </li>
  );
}
