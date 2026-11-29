// The answer of a names lookup as a plate (DESIGN.md, "The batch and the names"). The genes a name names: one group
// per gene (its id, its count of versions, its name at the graph's last release, whose card gives each database's
// name), one lane per database over the graph's releases: a thread in --thread-3 over the releases at which the
// database attaches the name to the gene, dashed where the name is one of its synonyms, a history tick with its label
// where the version changes; a hairline between genes; the release rule under the plate. The names of a gene: one
// lane per attachment. Pointing at a stretch (one version on one lane) gives its version and exact releases, as its
// note does for the keyboard: the plate is one tab stop, the arrow keys move along the stretches. Drawn along time once.
import { useMemo, useRef, useState, type ReactNode } from "react";
import { api } from "../api/client";
import type { GraphDescription, NameMatch } from "../api/types";
import { convertHref, plainConversion } from "../lib/convertParameters";
import { databaseLabel } from "../lib/databases";
import { useDrawAlong } from "../lib/drawAlong";
import { groupByGene, nameCounts, turnsOf, type GeneGroup, type NameCounts, type NameLane } from "../lib/nameGroups";
import { groupedInteger, releaseRanges } from "../lib/numbers";
import { assemblyBands, releaseScale, runsOf, axisOf, type ReleaseScale } from "./figure/releases";
import { href } from "../lib/router";
import { useRequest } from "../lib/useRequest";
import { statusTitle } from "../lib/vocabulary";
import { Bands, ReleaseTicks } from "./figure/axis";
import { FigureNote } from "./figure/FigureNote";
import { StepGlyph } from "./figure/glyphs";
import { placeLabels, type PlacedLabel } from "./figure/labels";
import { useRoving, type Roving } from "./figure/roving";
import { useWidth } from "./figure/useWidth";
import { useYearRow, YEAR_ROW } from "../lib/useYearRow";
import { Button, Link, Mono, TextInput } from "./ui";
import { Plate } from "./figure/Plate";
import { HoverCard } from "./v2/HoverCard";

/** Genes drawn at first, and how many more each press draws. */
const PAGE = 12;
/** Rows of the names of a gene drawn at first. */
const ROWS = 40;
/** The gutter of the lanes' names, on a plate wider than a phone's (on a phone each name stands over its lane). */
const GUTTER = 240;
/** A lane: its version labels, then its thread. */
const LANE_H = 26;
const THREAD_Y = 18;

export function NameMatches({
  matches,
  description,
  address,
  empty,
  first,
  release,
  endpoint,
  asked,
}: {
  matches: NameMatch[];
  description: GraphDescription;
  /** The page's address now: a link keeps the other lookup. */
  address: Record<string, string>;
  empty: ReactNode;
  first: "gene" | "name";
  /** The release asked for, marked on every lane. */
  release: number | null;
  endpoint: string;
  /** What was asked (the name, or the gene), for the sentence above the figure. */
  asked?: string;
}) {
  const counts = useMemo(() => nameCounts(matches), [matches]);
  const { ref, width } = useWidth<HTMLDivElement>(1232);
  const gutter = width >= 609 ? GUTTER : 0;
  const scale = useMemo(
    () => releaseScale(description.releases, 0, Math.max(1, width - gutter)),
    [description, width, gutter],
  );
  if (!matches.length) {
    return (
      <div className="empty empty--small">
        <p>{empty}</p>
      </div>
    );
  }
  const marked = release !== null && description.releases.includes(release) ? release : null;
  const lanes: LanesProps = { description, scale, gutter, release: marked, address };
  return (
    <div className="names-answer" ref={ref}>
      <Plate
        className="names-figure"
        claim={
          first === "gene" ? (
            <>Each lane: the releases at which a database attaches the name to the gene.</>
          ) : (
            <>Each lane: the releases at which a database attaches the name to the gene.</>
          )
        }
        request={endpoint}
        keyExtra={<Legend marks={marked !== null} />}
        rule={<NamesRule description={description} gutter={gutter} />}
        summary={
          first === "gene"
            ? `${groupedInteger(counts.genes)} genes in ${groupedInteger(counts.databases)} databases, ${groupedInteger(counts.attachments)} attachments; each lane's exact releases are on its stretches.`
            : `${groupedInteger(counts.attachments)} names in ${groupedInteger(counts.databases)} databases; each lane's exact releases are on its stretch.`
        }
        more={
          <>
            <Mono>{groupedInteger(counts.attachments)}</Mono> {counts.attachments === 1 ? "attachment" : "attachments"}{" "}
            in all, {counts.synonyms ? <Mono>{groupedInteger(counts.synonyms)}</Mono> : "none"} as{" "}
            {counts.synonyms === 1 ? "a synonym" : "synonyms"}.{" "}
            {first === "gene" ? (
              <>
                Each group is an Ensembl id, in each of its versions, with what the databases of its names call it at
                the graph&rsquo;s last release, <Mono>{description.snapshot_release}</Mono> (converted there by{" "}
                <Mono>POST …/convert/batch</Mono>). Every version stands on its database&rsquo;s lane, a tick and its
                label where the version changes; the thread is dashed where the name is one of the database&rsquo;s
                synonyms. Where a database&rsquo;s name of the gene becomes a synonym, a label on the synonym&rsquo;s
                lane says from which release and what the database names the gene there (that gene version converted
                into the database at that release).
              </>
            ) : (
              <>The thread is dashed where the name is one of the database&rsquo;s synonyms.</>
            )}{" "}
            Pointing at a stretch, or the arrow keys on the figure, give its version and its exact releases. Behind the
            lanes, the assemblies that serve the releases.
          </>
        }
      >
        {first === "gene" ? (
          <GenesNamed matches={matches} lanes={lanes} asked={asked ?? ""} counts={counts} />
        ) : (
          <NamesOf matches={matches} lanes={lanes} counts={counts} asked={asked ?? ""} />
        )}
      </Plate>
    </div>
  );
}

/** What every lane is drawn with. */
interface LanesProps {
  description: GraphDescription;
  scale: ReleaseScale;
  gutter: number;
  release: number | null;
  address: Record<string, string>;
}

/** The marks of the lanes, in the plate's Key card (the lanes' own marks). */
function Legend({ marks }: { marks: boolean }) {
  return (
    <ul className="names-legend">
      <li className="names-legend__item">
        <svg className="fig-swatch" width={30} height={16} aria-hidden="true">
          <line className="names-thread" x1={2} x2={28} y1={8} y2={8} />
        </svg>
        the database&rsquo;s name of the gene
      </li>
      <li className="names-legend__item">
        <svg className="fig-swatch" width={30} height={16} aria-hidden="true">
          <line className="names-thread names-thread--synonym" x1={2} x2={28} y1={8} y2={8} />
        </svg>
        dashed: one of its synonyms
      </li>
      <li className="names-legend__item">
        <svg className="fig-swatch" width={30} height={16} aria-hidden="true">
          <line className="names-thread" x1={2} x2={28} y1={8} y2={8} />
          <StepGlyph glyph="version" x={15} y={8} size="thin" />
        </svg>
        a tick: the gene&rsquo;s next version
      </li>
      {marks ? (
        <li className="names-legend__item">
          <svg className="fig-swatch" width={30} height={16} aria-hidden="true">
            <line className="names-mark" x1={15} x2={15} y1={1} y2={15} />
          </svg>
          the release asked
        </li>
      ) : null}
    </ul>
  );
}

/** The release rule under the lanes: the assemblies named in their bands, then the releases, under the lanes alone. */
function NamesRule({ description, gutter }: { description: GraphDescription; gutter: number }) {
  const { ref, width } = useWidth<HTMLDivElement>(1232);
  const scale = useMemo(
    () => releaseScale(description.releases, gutter, Math.max(gutter + 1, width)),
    [description, gutter, width],
  );
  const bands = useMemo(() => assemblyBands(description), [description]);
  const years = useYearRow(description.releases, width - gutter);
  return (
    <div ref={ref}>
      <svg className="names-rule" width={width} height={44 + (years.length ? YEAR_ROW : 0)} aria-hidden="true">
        <Bands bands={bands} scale={scale} top={0} bottom={16} labelY={11} />
        <ReleaseTicks scale={scale} y={17} releases={scale.releases} bounds={[gutter, width]} years={years} />
      </svg>
    </div>
  );
}

// ---- What each gene is called at the graph's last release -----------------------------------------------------

interface Today {
  /** By database: the gene's answer there (its genes at the last release and their ids), or the status without one. */
  byDatabase: Map<string, Map<string, { genes: string[]; targets: string[]; status: string }>>;
}

/** One batch per database of the names shown: each gene's id converted to the graph's last release in that database
 *  (the release inferred, as a conversion of the id alone infers it), so that the page says what each database calls
 *  the gene today. Only databases the graph can answer in; nothing is asked for a database it cannot. */
function useToday(description: GraphDescription, groups: readonly GeneGroup[]) {
  const organism = description.organism;
  const finals = useMemo(() => new Set(description.final_databases), [description]);
  const wanted = useMemo(() => {
    const byDatabase = new Map<string, string[]>();
    for (const g of groups)
      for (const lane of g.lanes) {
        if (!finals.has(lane.database)) continue;
        const list = byDatabase.get(lane.database) ?? [];
        if (!list.includes(g.gene)) list.push(g.gene);
        byDatabase.set(lane.database, list);
      }
    return [...byDatabase.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  }, [groups, finals]);
  const key = wanted.length ? `${organism}|today|${JSON.stringify(wanted)}` : null;
  const answer = useRequest(key, async (signal) => {
    const today: Today = { byDatabase: new Map() };
    let last = { requestId: null as string | null, serverTiming: null as string | null };
    for (const [database, genes] of wanted) {
      const reply = await api.batch(
        organism,
        {
          identifiers: genes,
          from_release: null,
          to_release: description.snapshot_release,
          final_database: database,
          from_database: null,
          explain: false,
          allow_bridges: true,
          read_copies: false,
        },
        signal,
      );
      last = reply;
      const map = new Map<string, { genes: string[]; targets: string[]; status: string }>();
      reply.data.results.forEach((r, k) => {
        const gene = genes[k];
        if (gene === undefined) return;
        const best = r.candidates.filter((c) => c.best);
        map.set(gene, {
          genes: [...new Set(best.map((c) => c.gene))],
          targets: r.no_target ? [] : [...new Set(best.map((c) => c.target))],
          status: r.status,
        });
      });
      today.byDatabase.set(database, map);
    }
    return { data: today, raw: "", requestId: last.requestId, serverTiming: last.serverTiming };
  });
  return answer.state === "done" ? answer.answer.data : answer.state === "failed" ? "failed" : "loading";
}

/** What a gene is called now, in its group's head: its name at the graph's last release (the first database of its
 *  lanes that names it), whose card gives what each database of its lanes calls it there and the gene's versions. */
function GeneNow({
  group,
  today,
  snapshot,
}: {
  group: GeneGroup;
  today: Today | "failed" | "loading";
  snapshot: number;
}) {
  const parts =
    typeof today === "string"
      ? []
      : [...new Set(group.lanes.map((l) => l.database))].flatMap((database) => {
          const found = today.byDatabase.get(database)?.get(group.gene);
          return found ? [{ database, ...found }] : [];
        });
  const symbol = parts.find((p) => p.targets.length)?.targets[0] ?? null;
  const genes = [...new Set(parts.flatMap((p) => p.genes))];
  const versions = `${group.versions.length === 1 ? "1 version" : `${String(group.versions.length)} versions`} ${versionsWords(group.versions)}`;
  return (
    <HoverCard
      className="names-now"
      triggerClassName={`names-now__button${symbol ? " mono" : ""}`}
      label={`${group.gene}: ${symbol ? `${symbol}, ` : ""}what it is called at ${String(snapshot)}, and its versions`}
      trigger={symbol ?? (today === "loading" ? "…" : `at ${String(snapshot)}`)}
    >
      <p className="names-now__lead">
        At release <Mono>{snapshot}</Mono>, the graph&rsquo;s last
        {today === "loading" ? ": asking…" : today === "failed" ? ": the server did not say." : ""}
      </p>
      {parts.length ? (
        <ul className="names-now__list">
          {genes.length ? (
            <li>
              {genes.slice(0, 3).map((g, i) => (
                <span key={g}>
                  {i ? ", " : ""}
                  <Mono strong>{g}</Mono>
                </span>
              ))}
              {genes.length > 3 ? ` and ${String(genes.length - 3)} more` : ""}
            </li>
          ) : (
            <li>{statusTitle(parts[0]?.status ?? "no_conversion")}: no gene</li>
          )}
          {parts.map((p) => (
            <li key={p.database}>
              {p.targets.length ? (
                <>
                  {p.targets.slice(0, 3).map((t, i) => (
                    <span key={t}>
                      {i ? ", " : ""}
                      <Mono strong>{t}</Mono>
                    </span>
                  ))}
                  {p.targets.length > 3 ? ` and ${String(p.targets.length - 3)} more` : ""}
                </>
              ) : (
                <span className="muted">none</span>
              )}{" "}
              <span className="muted">in {databaseLabel(p.database)}</span>
            </li>
          ))}
        </ul>
      ) : null}
      <p className="names-now__versions">
        The name is attached to <Mono>{versions}</Mono>.
      </p>
    </HoverCard>
  );
}

// ---- The lanes ---------------------------------------------------------------------------------------------------

/** One stretch of the plate: one version of the gene (or one attachment) on one lane, which the keyboard and the
 *  pointer reach. */
interface Stretch {
  lane: NameLane;
  part: NameMatch;
}

/** A stretch in words: its database, its version or name, its exact releases (the note, and its accessible name). */
function stretchWords({ lane, part }: Stretch, first: "gene" | "name"): string {
  const what = first === "gene" ? part.gene : part.name;
  return `${databaseLabel(lane.database)}${lane.synonym ? ", a synonym" : ""}: ${what} at ${
    part.releases.length === 1 ? "release" : "releases"
  } ${releaseRanges(part.releases)}`;
}

/** The labels of a lane's version ticks and of a turn into a synonym, placed where they have room. */
function laneLabels(
  lane: NameLane,
  scale: ReleaseScale,
  turns: { release: number; names: string[] | null }[],
): PlacedLabel[] {
  const requests = [
    ...turns.map((t) => ({
      key: `turn-${String(t.release)}`,
      anchor: scale.x(t.release) - scale.step / 2 + 4,
      forms: t.names?.length
        ? [`from ${String(t.release)} named ${t.names.join(", ")}`, `named ${t.names.join(", ")}`]
        : [`a synonym from ${String(t.release)}`],
      align: "start" as const,
      rows: ["v"],
    })),
    ...lane.parts.map((p, i) => ({
      key: p.gene,
      anchor: i ? scale.x(Math.min(...p.releases)) - scale.step / 2 : scale.x(Math.min(...p.releases)),
      forms: [/\.\d+$/.exec(p.gene)?.[0] ?? ""],
      align: i ? ("center" as const) : ("start" as const),
      rows: ["v"],
    })),
  ];
  return [...placeLabels(requests, { bounds: [0, scale.x1], gap: 4 }).values()];
}

const NO_TURNS: { release: number; names: string[] | null }[] = [];

/** A lane: the bands behind, a thread over each run of its releases (dashed for a synonym), a tick and its label where
 *  the version changes, the release asked marked; each stretch a hit area the keyboard and the pointer reach. */
function Lane({
  lane,
  lanes,
  stretches,
  roving,
  first,
  turns = NO_TURNS,
}: {
  lane: NameLane;
  lanes: LanesProps;
  /** The stretches of this lane with their index on the plate. */
  stretches: { index: number; stretch: Stretch }[];
  roving: Roving;
  first: "gene" | "name";
  turns?: { release: number; names: string[] | null }[];
}) {
  const { scale, description, release } = lanes;
  const axis = useMemo(() => axisOf(description.releases), [description]);
  const runs = useMemo(() => runsOf(axis, lane.releases), [axis, lane]);
  const bands = useMemo(() => assemblyBands(description), [description]);
  const x0 = (r: number) => scale.x(r) - scale.step / 2;
  const x1 = (r: number) => scale.x(r) + scale.step / 2;
  const labels = laneLabels(lane, scale, turns);
  const width = scale.x1;
  return (
    <svg className="names-lane__svg" width={width} height={LANE_H} aria-hidden="false" focusable="false">
      <Bands bands={bands} scale={scale} top={0} bottom={LANE_H} labels={false} />
      {runs.map((run) => (
        <line
          key={run.first}
          className={`names-thread${lane.synonym ? " names-thread--synonym" : ""}`}
          data-first={run.first}
          data-last={run.last}
          x1={x0(run.first)}
          x2={x1(run.last)}
          y1={THREAD_Y}
          y2={THREAD_Y}
        />
      ))}
      {lane.parts.slice(1).map((p) => (
        <StepGlyph key={p.gene} glyph="version" x={x0(Math.min(...p.releases))} y={THREAD_Y} size="thin" />
      ))}
      {release !== null ? (
        <line className="names-mark" x1={scale.x(release)} x2={scale.x(release)} y1={4} y2={LANE_H - 2} />
      ) : null}
      {labels.map((l) => (
        <text key={l.key} className="fig-text names-label" x={l.x} y={10} textAnchor={l.anchor}>
          {l.text}
        </text>
      ))}
      {stretches.map(({ index, stretch }) => {
        const lo = Math.min(...stretch.part.releases);
        const hi = Math.max(...stretch.part.releases);
        return (
          <g key={index}>
            {roving.focused === index ? (
              <rect
                className="fig-focus"
                x={x0(lo) - 1}
                y={THREAD_Y - 6}
                width={Math.max(4, x1(hi) - x0(lo) + 2)}
                height={12}
              />
            ) : null}
            <rect
              className="fig-hit names-hit"
              x={x0(lo)}
              y={0}
              width={Math.max(4, x1(hi) - x0(lo))}
              height={LANE_H}
              role="img"
              aria-label={stretchWords(stretch, first)}
              {...roving.bind(index)}
            />
          </g>
        );
      })}
    </svg>
  );
}

/** The note of the stretch shown, over its lane. */
function StretchNote({ stretch, first }: { stretch: Stretch; first: "gene" | "name" }) {
  return (
    <>
      <span className="fig-note__title">
        <Mono>{first === "gene" ? stretch.part.gene : stretch.part.name}</Mono>
      </span>
      <span>
        {databaseLabel(stretch.lane.database)}
        {stretch.lane.synonym ? ", one of its synonyms" : ""}
        {first === "gene" && stretch.part.name ? (
          <>
            {" "}
            as <Mono>{stretch.part.name}</Mono>
          </>
        ) : null}
      </span>
      <span>
        {stretch.part.releases.length === 1 ? "release" : "releases"}{" "}
        <Mono>{releaseRanges(stretch.part.releases)}</Mono>
      </span>
    </>
  );
}

/** A lane's row of the plate's table: its name in the gutter (over the lane under 720 px), the lane, and the note of
 *  its stretch shown. */
function LaneRow({
  gutter,
  children,
  note,
  width,
  pointer,
  className = "",
}: {
  gutter: ReactNode;
  children: ReactNode;
  note: ReactNode;
  width: number;
  pointer: Roving["note"];
  className?: string;
}) {
  return (
    <tr className={`names-lane ${className}`}>
      <th scope="row" className="names-lane__name">
        {gutter}
      </th>
      <td className="names-lane__track">
        {children}
        {note ? (
          <FigureNote x={width / 2} y={LANE_H + 4} width={width} pointer={pointer}>
            {note}
          </FigureNote>
        ) : null}
      </td>
    </tr>
  );
}

/** The plate's table: no frame and no header band (its head is for a screen reader), the gutter at its width. */
function LanesTable({ gutter, label, children }: { gutter: number; label: string; children: ReactNode }) {
  return (
    <table className="names-table" aria-label={label}>
      <colgroup>
        <col style={{ width: gutter ? `${String(gutter)}px` : undefined }} />
        <col />
      </colgroup>
      <thead className="visually-hidden">
        <tr>
          <th scope="col">Database</th>
          <th scope="col">Releases</th>
        </tr>
      </thead>
      {children}
    </table>
  );
}

// ---- The genes a name names --------------------------------------------------------------------------------------

function GenesNamed({
  matches,
  lanes,
  asked,
  counts,
}: {
  matches: NameMatch[];
  lanes: LanesProps;
  asked: string;
  counts: NameCounts;
}) {
  const { description, address, gutter, scale } = lanes;
  const organism = description.organism;
  const groups = useMemo(() => groupByGene(matches), [matches]);
  const [shown, setShown] = useState(PAGE);
  const [find, setFind] = useState("");
  const needle = find.trim().toLowerCase();
  const found = needle
    ? groups.filter(
        (g) =>
          g.gene.toLowerCase().includes(needle) ||
          g.lanes.some((l) => databaseLabel(l.database).toLowerCase().includes(needle)),
      )
    : groups;
  const page = found.slice(0, shown);
  const today = useToday(description, page);
  const turnNames = useTurnNames(description, page);
  const stretches = useMemo(
    () => page.flatMap((g) => g.lanes.flatMap((lane) => lane.parts.map((part) => ({ lane, part })))),
    [page],
  );
  const plate = useRef<HTMLDivElement>(null);
  const roving = useRoving(stretches.length, () => plate.current);
  useDrawAlong(plate, `names-${organism}-${asked}-${String(lanes.release)}`, 900);
  // The figure is first drawn once what the genes are called today has come (one short request per database), so that
  // its sentence and its genes' heads are drawn at their height once, and nothing under them moves; more genes shown
  // later say they are being asked in their own heads.
  const [drawn, setDrawn] = useState(false);
  if (!drawn && today !== "loading") setDrawn(true);
  if (!drawn && today === "loading") return <div className="names-skeleton" aria-hidden="true" />;
  let at = 0;
  return (
    <>
      <p className="names-verdict" tabIndex={-1}>
        {asked ? (
          <>
            <Mono>{asked}</Mono>{" "}
          </>
        ) : null}
        names {groups.length === 1 ? "one gene" : `${groupedInteger(groups.length)} genes`} in{" "}
        {counts.databases === 1 ? "one database" : `${groupedInteger(counts.databases)} databases`}
        {lanes.release !== null ? (
          <>
            {" "}
            at release <Mono>{lanes.release}</Mono>
          </>
        ) : null}
        .
      </p>
      {groups.length > PAGE ? (
        <div className="names-find">
          <label className="visually-hidden" htmlFor="names-find">
            Find a gene or a database among the genes
          </label>
          <TextInput
            id="names-find"
            className="input--mono input--small"
            placeholder="Find a gene or database"
            value={find}
            onChange={(e) => {
              setFind(e.target.value);
              setShown(PAGE);
            }}
          />
          <span className="muted" aria-live="polite">
            {groupedInteger(Math.min(shown, found.length))} of {groupedInteger(found.length)} genes shown
            {needle ? ` (of ${groupedInteger(groups.length)})` : ""}
          </span>
        </div>
      ) : null}
      <div className="names-plate" ref={plate} role="region" aria-label={`The genes ${asked} names`}>
        <LanesTable gutter={gutter} label={`The genes ${asked} names, one lane per database`}>
          {page.map((group) => (
            <tbody key={group.gene} className="names-gene">
              <tr className="names-gene__head">
                <th scope="rowgroup" colSpan={2}>
                  <span className="names-gene__line">
                    <span className="names-gene__id">
                      <Link
                        to={href("/names", {
                          ...address,
                          organism,
                          ask: "names",
                          gene: group.versions[group.versions.length - 1] ?? group.gene,
                          release: null,
                        })}
                      >
                        <Mono strong>{group.gene}</Mono>
                      </Link>
                    </span>
                    <span className="names-gene__versions">
                      <Mono>{groupedInteger(group.versions.length)}</Mono>{" "}
                      {group.versions.length === 1 ? "version" : "versions"}
                    </span>
                    <GeneNow group={group} today={today} snapshot={description.snapshot_release} />
                    <Link
                      className="row-link names-gene__convert"
                      to={convertHref(organism, plainConversion(group.gene))}
                    >
                      Convert<span className="visually-hidden"> {group.gene}</span>
                    </Link>
                  </span>
                </th>
              </tr>
              {group.lanes.map((lane) => {
                const mine = lane.parts.map((part) => ({ index: at++, stretch: { lane, part } }));
                const open = mine.find((m) => m.index === roving.shown);
                const turns = turnsOf(group)
                  .filter((t) => lane.synonym && t.database === lane.database)
                  .map((t) => ({
                    release: t.release,
                    names: turnNames?.get(`${t.database}|${String(t.release)}|${t.version}`) ?? null,
                  }));
                return (
                  <LaneRow
                    key={`${lane.database}|${String(lane.synonym)}`}
                    width={scale.x1}
                    pointer={roving.note}
                    gutter={
                      <>
                        {databaseLabel(lane.database)}
                        {lane.synonym ? <span className="tag">synonym</span> : null}
                        {lane.parts.some((p) => p.name !== asked) ? (
                          <span className="sub">
                            as <Mono>{[...new Set(lane.parts.map((p) => p.name))].join(", ")}</Mono>
                          </span>
                        ) : null}
                      </>
                    }
                    note={open ? <StretchNote stretch={open.stretch} first="gene" /> : null}
                  >
                    <Lane lane={lane} lanes={lanes} stretches={mine} roving={roving} first="gene" turns={turns} />
                  </LaneRow>
                );
              })}
            </tbody>
          ))}
        </LanesTable>
      </div>
      {shown < found.length ? (
        <div className="names-more">
          <Button
            onClick={() => {
              setShown(shown + PAGE * 2);
            }}
          >
            Show {groupedInteger(Math.min(PAGE * 2, found.length - shown))} more genes
          </Button>
          <span className="muted">
            {groupedInteger(found.length - shown)} more of {groupedInteger(found.length)}
          </span>
        </div>
      ) : null}
    </>
  );
}

/** The versions of a gene in short (`.4–.11` for a run of consecutive versions, else each). */
function versionsWords(versions: readonly string[]): string {
  const numbers = versions.map((v) => Number(/\.(\d+)$/.exec(v)?.[1] ?? NaN));
  if (numbers.some((n) => Number.isNaN(n))) return "";
  return releaseRanges(numbers)
    .split(", ")
    .map((part) =>
      part
        .split("–")
        .map((n) => `.${n}`)
        .join("–"),
    )
    .join(", ");
}

/** What each database calls a gene at each turn of its name into a synonym: one batch per database and release, the
 *  gene's version converted there into that database (read and answered at that release, no bridge). Only databases a
 *  conversion to that release can end in are asked; a turn whose name cannot be had is drawn without it. */
function useTurnNames(description: GraphDescription, groups: readonly GeneGroup[]) {
  const organism = description.organism;
  const finals = useMemo(() => new Set(description.final_databases), [description]);
  const wanted = useMemo(() => {
    const by = new Map<string, { database: string; release: number; versions: string[] }>();
    for (const g of groups)
      for (const t of turnsOf(g)) {
        if (!finals.has(t.database)) continue;
        const key = `${t.database}|${String(t.release)}`;
        const entry = by.get(key) ?? { database: t.database, release: t.release, versions: [] };
        if (!entry.versions.includes(t.version)) entry.versions.push(t.version);
        by.set(key, entry);
      }
    return [...by.values()].sort((x, y) => x.database.localeCompare(y.database) || x.release - y.release);
  }, [groups, finals]);
  const key = wanted.length ? `${organism}|turns|${JSON.stringify(wanted)}` : null;
  const answer = useRequest(key, async (signal) => {
    const names = new Map<string, string[]>();
    let last = { requestId: null as string | null, serverTiming: null as string | null };
    for (const w of wanted) {
      const reply = await api.batch(
        organism,
        {
          identifiers: w.versions,
          from_release: w.release,
          to_release: w.release,
          final_database: w.database,
          from_database: null,
          explain: false,
          allow_bridges: false,
          read_copies: false,
        },
        signal,
      );
      last = reply;
      reply.data.results.forEach((r, k) => {
        const version = w.versions[k];
        if (version === undefined || r.no_target) return;
        const targets = [...new Set(r.candidates.filter((c) => c.best).map((c) => c.target))];
        if (targets.length) names.set(`${w.database}|${String(w.release)}|${version}`, targets);
      });
    }
    return { data: names, raw: "", requestId: last.requestId, serverTiming: last.serverTiming };
  });
  return answer.state === "done" ? answer.answer.data : null;
}

// ---- The names of a gene -----------------------------------------------------------------------------------------

function NamesOf({
  matches,
  lanes,
  counts,
  asked,
}: {
  matches: NameMatch[];
  lanes: LanesProps;
  counts: NameCounts;
  asked: string;
}) {
  const { description, address, gutter, scale } = lanes;
  const organism = description.organism;
  const [shown, setShown] = useState(ROWS);
  const rows = matches.slice(0, shown);
  const plate = useRef<HTMLDivElement>(null);
  const roving = useRoving(rows.length, () => plate.current);
  useDrawAlong(plate, `names-of-${organism}-${asked}-${String(lanes.release)}`, 900);
  return (
    <>
      <p className="names-verdict" tabIndex={-1}>
        <Mono>{asked || matches[0]?.gene}</Mono> has{" "}
        {counts.names === 1 ? "one name" : `${groupedInteger(counts.names)} names`} in{" "}
        {counts.databases === 1 ? "one database" : `${groupedInteger(counts.databases)} databases`}
        {lanes.release !== null ? (
          <>
            {" "}
            at release <Mono>{lanes.release}</Mono>
          </>
        ) : null}
        .
      </p>
      <div
        className="names-plate"
        ref={plate}
        role="region"
        aria-label={`The names of ${matches[0]?.gene ?? "the gene"}`}
      >
        <LanesTable gutter={gutter} label={`The names of ${matches[0]?.gene ?? "the gene"}, one lane per attachment`}>
          <tbody>
            {rows.map((m, i) => {
              const lane: NameLane = { database: m.database, synonym: m.synonym, parts: [m], releases: m.releases };
              const previous = matches[i - 1];
              const start = previous?.database !== m.database;
              return (
                <LaneRow
                  key={i}
                  className={`names-of${start && i ? " names-of--group" : ""}`}
                  width={scale.x1}
                  pointer={roving.note}
                  gutter={
                    <>
                      <Link to={href("/names", { ...address, organism, name: m.name, ask: null })}>
                        <Mono>{m.name}</Mono>
                      </Link>{" "}
                      <span className={`names-db ${start ? "" : "is-repeat"}`}>
                        {databaseLabel(m.database)}
                        {m.synonym ? <span className="tag">synonym</span> : null}
                      </span>{" "}
                      <Link className="row-link names-convert" to={convertHref(organism, plainConversion(m.name))}>
                        Convert<span className="visually-hidden"> {m.name}</span>
                      </Link>
                    </>
                  }
                  note={roving.shown === i ? <StretchNote stretch={{ lane, part: m }} first="name" /> : null}
                >
                  <Lane
                    lane={lane}
                    lanes={lanes}
                    stretches={[{ index: i, stretch: { lane, part: m } }]}
                    roving={roving}
                    first="name"
                  />
                </LaneRow>
              );
            })}
          </tbody>
        </LanesTable>
      </div>
      {shown < matches.length ? (
        <div className="names-more">
          <Button
            onClick={() => {
              setShown(shown + ROWS * 2);
            }}
          >
            Show {groupedInteger(Math.min(ROWS * 2, matches.length - shown))} more names
          </Button>
          <span className="muted">
            {groupedInteger(matches.length - shown)} more of {groupedInteger(matches.length)}
          </span>
        </div>
      ) : null}
    </>
  );
}
