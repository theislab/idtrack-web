// An organism's assemblies under its head figure's release rule: one row of quiet names (the releases each serves are
// its band over the rule, and its facts; "the primary assembly" words after the primary one), each a press that opens
// its facts (its key, the releases it serves and holds data at, the change from the assembly before it with whether
// Ensembl maps it, its external databases whole) in one expandable under the row. Every value is the api's.
import { useId, useState } from "react";
import type { AssemblyDescription, GraphDescription } from "../../api/types";
import { databaseLabel } from "../../lib/databases";
import { MAPPING_WORDS, type Handoff } from "../../lib/explore/handoffs";
import { releaseRanges } from "../../lib/numbers";
import { ReleaseSpan } from "../ReleaseDate";
import { Absent, Mono } from "../ui";
import { FoldChevron } from "../v2/fold";

/** What an assembly's row opens: its key, the releases it serves and holds data at, the change from the assembly
 *  before it and its external databases, whole. */
function AssemblyFacts({
  a,
  handoff: h,
  first,
}: {
  a: AssemblyDescription;
  handoff: Handoff | null;
  /** Whether it is the graph's first assembly (the earliest to serve a release). */
  first: boolean;
}) {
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
          ) : first ? (
            <Absent meaning="The graph's first assembly: none before it." />
          ) : (
            <Absent meaning="It serves no release: no change of the serving assembly leads to it." />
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

/** Every assembly's facts, flat, each under its name (the strip's More, where the names stand at the head of their
 *  hairlines). */
export function AssemblyFactsList({
  description: d,
  assemblies,
  handoffs,
}: {
  description: GraphDescription;
  assemblies: AssemblyDescription[];
  handoffs: Handoff[];
}) {
  const handoffOf = (a: AssemblyDescription) => handoffs.find((x) => x.to.assembly === a.assembly) ?? null;
  return (
    <span className="anames anames--flat" role="region" aria-label="Assemblies">
      {assemblies.map((a) => (
        <span key={a.assembly} className="anames__one">
          <span className="anames__heading mono">
            {a.name ?? String(a.assembly)}
            {a.assembly === d.primary_assembly ? <span className="anames__primary">, the primary assembly</span> : null}
          </span>
          <AssemblyFacts a={a} handoff={handoffOf(a)} first={a === assemblies[0]} />
        </span>
      ))}
    </span>
  );
}

/** The releases an assembly serves, in a few characters ("48–54"), or that it serves none. */
const servesText = (a: AssemblyDescription) => (a.serves.length ? releaseRanges(a.serves) : "no release");

/** The assemblies as one row of quiet names ("the primary assembly" after the primary one; the releases each serves are its
 *  band over the rule, and said to a screen reader), the whole row one press that opens every assembly's facts in one
 *  expandable under it, each under its name; a second press closes it. One control, however many assemblies. */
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
  const [open, setOpen] = useState(false);
  const handoffOf = (a: AssemblyDescription) => handoffs.find((x) => x.to.assembly === a.assembly) ?? null;
  return (
    <div className="anames" role="region" aria-label="Assemblies">
      <button
        type="button"
        className="anames__row"
        aria-expanded={open}
        aria-controls={`${id}-facts`}
        aria-describedby={`${id}-serves`}
        onClick={() => {
          setOpen((o) => !o);
        }}
      >
        <FoldChevron />
        <span>
          {/* Its name is its visible label, whole (WCAG 2.5.3); what each assembly serves is its description. */}
          {assemblies.map((a, i) => (
            <span key={a.assembly} className="anames__name">
              {i ? <span className="anames__dot">{" · "}</span> : null}
              <span className="anames__assembly mono">{a.name ?? String(a.assembly)}</span>
              {a.assembly === d.primary_assembly ? (
                <span className="anames__primary">, the primary assembly</span>
              ) : null}
            </span>
          ))}
        </span>
      </button>
      <span id={`${id}-serves`} hidden>
        {`The assemblies: ${assemblies.map((a) => `${a.name ?? String(a.assembly)} serves ${servesText(a)}`).join("; ")}.`}
      </span>
      <div id={`${id}-facts`} className="anames__facts" hidden={!open}>
        {open
          ? assemblies.map((a) => (
              <div key={a.assembly} className="anames__one">
                <h3 className="anames__heading mono">
                  {a.name ?? String(a.assembly)}
                  {a.assembly === d.primary_assembly ? (
                    <span className="anames__primary">, the primary assembly</span>
                  ) : null}
                </h3>
                <AssemblyFacts a={a} handoff={handoffOf(a)} first={a === assemblies[0]} />
              </div>
            ))
          : null}
      </div>
    </div>
  );
}
