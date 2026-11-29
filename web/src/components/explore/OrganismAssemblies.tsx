// An organism's assemblies (its page's head): the drawing of each assembly on the graph's release axis (its name once,
// at its bar), and under the plate the assemblies as one row of quiet names with the releases each serves, each a
// press that opens its facts (its key, the releases it serves and holds data at, the change from the assembly before
// it with whether Ensembl maps it, its external databases whole) in one expandable under the row. Drawn in the
// hairlines and ink weights of the home's picture: the graph's releases a faint hairline, the releases at which the
// graph holds data of the assembly a stronger hairline, the releases it serves a band between two ink hairlines,
// lightly filled, a diamond where it takes over from the assembly before (filled where Ensembl publishes a mapping of
// the two, open where it publishes none). Every value is the api's.
import { useId, useState } from "react";
import type { AssemblyDescription, GraphDescription } from "../../api/types";
import { databaseLabel } from "../../lib/databases";
import { MAPPING_WORDS, type Handoff } from "../../lib/explore/handoffs";
import { namePlace } from "../../lib/explore/names";
import { runs } from "../../lib/explore/runs";
import { releaseRanges } from "../../lib/numbers";
import { ReleaseSpan } from "../ReleaseDate";
import { ReleaseTicks } from "../figure/axis";
import { textWidth } from "../figure/labels";
import { releaseScale, type ReleaseScale } from "../figure/releases";
import { useWidth } from "../figure/useWidth";
import { Absent, Mono } from "../ui";

/** The strip's height, the y of its rule and the baseline of its name above the rule. */
const STRIP = 34;
const RULE_Y = 24;
const NAME_Y = 13;
/** The height of the band of the releases an assembly serves. */
const BAND = 6;
/** The size of an assembly's name. */
const NAME_SIZE = 11.5;

function Strip({
  a,
  releases,
  handoff,
  scaleOf,
}: {
  a: AssemblyDescription;
  releases: readonly number[];
  handoff: Handoff | null;
  scaleOf: (width: number) => ReleaseScale;
}) {
  const { ref, width } = useWidth<HTMLSpanElement>(600);
  const scale = scaleOf(width);
  const name = a.name ?? String(a.assembly);
  const serves = runs(a.serves);
  const held = runs(a.releases);
  const span = serves.length ? serves : held;
  const x0 = scale.x((span[0]?.[0] ?? releases[0] ?? 0) - 0.5);
  const x1 = scale.x((span[span.length - 1]?.[1] ?? releases[0] ?? 0) + 0.5);
  const place = namePlace(textWidth(name, NAME_SIZE, "mono") + 2, x0, x1, width);
  return (
    <span className="astrip" ref={ref}>
      <svg width={width} height={STRIP} aria-hidden="true" focusable="false" className="astrip__svg">
        <line
          x1={scale.x0 - scale.step / 2}
          x2={scale.x1 + scale.step / 2}
          y1={RULE_Y}
          y2={RULE_Y}
          className="astrip__track"
        />
        {held.map(([p, q]) => (
          <line
            key={`h${p}`}
            x1={scale.x(p - 0.5)}
            x2={scale.x(q + 0.5)}
            y1={RULE_Y}
            y2={RULE_Y}
            className="astrip__held"
          />
        ))}
        {serves.map(([p, q]) => {
          const left = scale.x(p - 0.5) + 1;
          const right = Math.max(left + 2, scale.x(q + 0.5) - 1);
          return (
            <g key={`s${p}`}>
              <rect x={left} y={RULE_Y - BAND / 2} width={right - left} height={BAND} className="astrip__serve" />
              <path
                d={`M${left},${RULE_Y - BAND / 2}H${right}M${left},${RULE_Y + BAND / 2}H${right}`}
                className="astrip__edge"
              />
            </g>
          );
        })}
        {handoff ? (
          <path
            d={`M${scale.x(handoff.release - 0.5)},${RULE_Y - 6} l5,6 l-5,6 l-5,-6 Z`}
            className={`arows__handoff arows__handoff--${handoff.mapping}`}
          />
        ) : null}
        <text x={place.x} y={NAME_Y} textAnchor={place.anchor} className="astrip__name">
          {name}
        </text>
      </svg>
    </span>
  );
}

/** What an assembly's row opens: its key, the releases it serves and holds data at, the change from the assembly
 *  before it and its external databases, whole. */
function AssemblyFacts({ a, handoff: h }: { a: AssemblyDescription; handoff: Handoff | null }) {
  return (
    <dl className="assembly-row__facts">
      <div>
        <dt>Key in IDTrack&apos;s organism table</dt>
        <dd>
          <Mono>{a.assembly}</Mono>
        </dd>
      </div>
      <div>
        <dt>Serves releases</dt>
        <dd>
          {a.serves.length ? (
            <>
              <Mono>{releaseRanges(a.serves)}</Mono>
              <ReleaseSpan releases={a.serves} />
            </>
          ) : (
            <Absent meaning="It serves no release" />
          )}
        </dd>
      </div>
      <div>
        <dt>Holds data at</dt>
        <dd>
          <Mono>{releaseRanges(a.releases)}</Mono>
        </dd>
      </div>
      <div>
        <dt>From the assembly before</dt>
        <dd>
          {h ? (
            <>
              {h.from.name} at release <Mono>{h.release}</Mono>: {MAPPING_WORDS[h.mapping]}
            </>
          ) : (
            <Absent meaning="It serves the graph's first releases, or no release" />
          )}
        </dd>
      </div>
      <div className="assembly-row__wide">
        <dt>External databases ({a.external_databases.length})</dt>
        <dd>
          <ul className="db-chips">
            {a.external_databases.map(databaseLabel).map((n) => (
              <li key={n}>{n}</li>
            ))}
          </ul>
        </dd>
      </div>
    </dl>
  );
}

/** The releases an assembly serves, in a few characters ("48–54"), or that it serves none. */
const servesText = (a: AssemblyDescription) => (a.serves.length ? releaseRanges(a.serves) : "no release");

/** The assemblies on the graph's release axis, each named once at its bar, the axis under them: the drawing. */
export function OrganismAssemblies({
  description: d,
  assemblies,
  handoffs,
}: {
  description: GraphDescription;
  /** The assemblies in the order they serve releases. */
  assemblies: AssemblyDescription[];
  handoffs: Handoff[];
}) {
  const releases = d.releases;
  const scaleOf = (width: number) => releaseScale(releases, 6, width - 6);
  const { ref: axisRef, width: axisWidth } = useWidth<HTMLSpanElement>(600);
  const handoffOf = (a: AssemblyDescription) => handoffs.find((x) => x.to.assembly === a.assembly) ?? null;
  return (
    <div className="astrips" aria-hidden="true">
      {assemblies.map((a) => (
        <Strip key={a.assembly} a={a} releases={releases} handoff={handoffOf(a)} scaleOf={scaleOf} />
      ))}
      <span className="astrips__axis" ref={axisRef}>
        <svg width={axisWidth} height={26}>
          <ReleaseTicks scale={scaleOf(axisWidth)} y={2} releases={releases} bounds={[0, axisWidth]} />
        </svg>
      </span>
    </div>
  );
}

/** The assemblies as one row of quiet names, each with the releases it serves ("primary" a word after the primary
 *  one), each a press that opens its facts in one expandable under the row; a second press, or another name, closes
 *  it. */
export function AssemblyNames({
  description: d,
  assemblies,
  handoffs,
}: {
  description: GraphDescription;
  assemblies: AssemblyDescription[];
  handoffs: Handoff[];
}) {
  const id = useId();
  const [open, setOpen] = useState<number | null>(null);
  const handoffOf = (a: AssemblyDescription) => handoffs.find((x) => x.to.assembly === a.assembly) ?? null;
  const opened = assemblies.find((a) => a.assembly === open) ?? null;
  return (
    <div className="anames" role="region" aria-label="Assemblies">
      <ul className="anames__row">
        {assemblies.map((a) => (
          <li key={a.assembly}>
            <button
              type="button"
              className="anames__name"
              aria-expanded={open === a.assembly}
              aria-controls={`${id}-facts`}
              onClick={() => {
                setOpen((o) => (o === a.assembly ? null : a.assembly));
              }}
            >
              <span className="anames__assembly mono">{a.name ?? String(a.assembly)}</span>{" "}
              <span className="anames__serves mono">{servesText(a)}</span>
              {a.assembly === d.primary_assembly ? <span className="anames__primary">, primary</span> : null}
            </button>
          </li>
        ))}
      </ul>
      <div id={`${id}-facts`} className="anames__facts" hidden={opened === null}>
        {opened ? <AssemblyFacts a={opened} handoff={handoffOf(opened)} /> : null}
      </div>
    </div>
  );
}
