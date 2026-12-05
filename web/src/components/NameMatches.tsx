// The answer of a names lookup as a plate (DESIGN.md, "The batch and the names"), a figure of lives on the graph's
// linear rule. The genes a name names: one group per gene (its id, its count of versions, its name at the graph's last
// release, whose hint gives each database's name); under its head the gene's own thread (the path drawing's thread and
// version tick, components/path/marks.tsx, each version labelled once on its own stretch), then one 1 px tag line per
// database in ink over the releases at which it attaches the name, dashed where the name is one of its synonyms; a
// hairline between genes; the release rule under the plate. The names of a gene: its thread, then one line per
// attachment. Pointing at a stretch (one version on one lane) gives its version and exact releases, as its
// note does for the keyboard: the plate is one tab stop, the arrow keys move along the stretches. Drawn along time once.
import { useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { api } from "../api/client";
import type { GraphDescription, NameMatch } from "../api/types";
import { convertHref, plainConversion } from "../lib/convertParameters";
import { databaseLabel } from "../lib/databases";
import { useDrawAlong } from "../lib/drawAlong";
import { threadOf, versionLabels, type ThreadVersion } from "../lib/nameThread";
import { groupByGene, nameCounts, turnsOf, type GeneGroup, type NameCounts, type NameLane } from "../lib/nameGroups";
import { groupedInteger, plural, releaseRanges } from "../lib/numbers";
import { assemblyBands, releaseScale, runsOf, axisOf, type ReleaseScale } from "./figure/releases";
import { useRequest } from "../lib/useRequest";
import { capitalized, titleOf } from "../lib/vocabulary";
import { useVocabulary } from "../lib/vocabularyContext";
import { Bands, ReleaseTicks } from "./figure/axis";
import { FigureNote } from "./figure/FigureNote";
import { placeLabels, type PlacedLabel } from "./figure/labels";
import { useRoving, type Roving } from "./figure/roving";
import { ruleSpan } from "./figure/gutter";
import { useWidth } from "./figure/useWidth";
import { useYearRow, YEAR_ROW } from "../lib/useYearRow";
import { Button, Link, Mono, TextInput } from "./ui";
import { Plate } from "./figure/Plate";
import { Mark } from "./path/marks";
import type { LegendEntry } from "./figure/legendEntries";
import { HoverCard } from "./v2/HoverCard";

/** Genes drawn at first, and how many more each press draws. */
const PAGE = 12;
/** Rows of the names of a gene drawn at first. */
const ROWS = 40;
/** Where a stretch's note stands under its lane, px. */
const NOTE_Y = 20;

export function NameMatches({
  matches,
  description,
  empty,
  first,
  release,
  endpoint,
  asked,
  readAs,
}: {
  matches: NameMatch[];
  description: GraphDescription;
  empty: ReactNode;
  first: "gene" | "name";
  /** The release asked for, marked on every lane. */
  release: number | null;
  endpoint: string;
  /** What was asked (the name, or the gene), for the sentence above the figure. */
  asked?: string;
  /** The gene id written without its version that IDTrack read as `asked` at the release (its sentence says so). */
  readAs?: string;
}) {
  const counts = useMemo(() => nameCounts(matches), [matches]);
  const [drawn, setDrawn] = useState(false);
  const { ref, width } = useWidth<HTMLDivElement>(1232);
  // The lanes' names stand in the plates' one gutter (`ruleSpan`; on a phone each name stands over its lane).
  const gutter = ruleSpan(width).gutter;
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
  // The genes of a name are drawn once what they are called today has come: until then their plate's rule and
  // signature line hold their place unseen, so that they appear where they stand and nothing seen moves.
  const waiting = first === "gene" && !drawn;
  const lanes: LanesProps = { description, scale, gutter, release: marked };
  return (
    <div className="names-answer" ref={ref}>
      <Plate
        className={`names-figure${waiting ? " names-figure--waiting" : ""}`}
        claim={<>Each database&rsquo;s name of the gene, by release</>}
        request={endpoint}
        legend={keyOf(matches, marked !== null)}
        rule={<NamesRule description={description} gutter={gutter} />}
        summary={
          first === "gene"
            ? `${plural(counts.genes, "gene")} in ${plural(counts.databases, "database")}, ${plural(counts.attachments, "attachment")}; each lane's exact releases are on its stretches.`
            : `${plural(counts.attachments, "attachment")} of ${plural(counts.names, "name")} in ${plural(counts.databases, "database")}; each lane's exact releases are on its stretch.`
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
                <Mono>POST …/convert/batch</Mono>). The gene&rsquo;s own thread stands over its databases&rsquo; lines,
                a tick and its label once where the version changes; a database&rsquo;s line is dashed where the name is
                one of its synonyms. Where a database&rsquo;s name of the gene becomes a synonym, a label on the
                synonym&rsquo;s line says from which release and what the database names the gene there (that gene
                version converted into the database at that release).
              </>
            ) : (
              <>
                The gene&rsquo;s own thread stands over the names&rsquo; lines, a tick and its label once where the
                version changes; a line is dashed where the name is one of the database&rsquo;s synonyms.
              </>
            )}{" "}
            Pointing at a stretch, or the arrow keys on the figure, give its version and its exact releases. Behind the
            lanes, the assemblies that serve the releases.
          </>
        }
      >
        {first === "gene" ? (
          <GenesNamed
            matches={matches}
            lanes={lanes}
            asked={asked ?? ""}
            counts={counts}
            onDrawn={() => {
              setDrawn(true);
            }}
          />
        ) : (
          <NamesOf matches={matches} lanes={lanes} counts={counts} asked={asked ?? ""} readAs={readAs} />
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
}

/** The plate's Key: the marks the lanes draw, only those drawn (a version's tick where a gene changes version, the dashed
 *  line where a database attaches the name as a synonym, the release asked where one is). */
function keyOf(matches: readonly NameMatch[], marked: boolean): LegendEntry[] {
  const swatch = (children: ReactNode) => (
    <svg className="fig-swatch" width={30} height={16} aria-hidden="true">
      {children}
    </svg>
  );
  const versions = new Map<string, Set<string>>();
  for (const m of matches) {
    const stable = m.gene.replace(/\.\d+$/, "");
    versions.set(stable, (versions.get(stable) ?? new Set()).add(m.gene));
  }
  const entries: LegendEntry[] = [
    {
      key: "thread",
      swatch: swatch(<path className="pd-thread" d="M2,8H28" />),
      text: "The gene\u2019s own thread: the releases a version of it holds the name at",
    },
  ];
  if ([...versions.values()].some((v) => v.size > 1))
    entries.push({
      key: "version",
      swatch: swatch(
        <>
          <path className="pd-thread" d="M2,8H28" />
          <Mark kind="version" x={15} y={8} scale="row" />
        </>,
      ),
      lights: "version",
      text: "Its next version, labelled once",
    });
  entries.push({
    key: "tag",
    swatch: swatch(<path className="names-tag" d="M2,8H28" />),
    text: "A database that attaches the name, over the releases it does",
  });
  if (matches.some((m) => m.synonym))
    entries.push({
      key: "synonym",
      swatch: swatch(<path className="names-tag names-tag--synonym" d="M2,8H28" />),
      text: "Dashed: as one of its synonyms",
    });
  if (marked)
    entries.push({
      key: "asked",
      swatch: swatch(<line className="names-mark" x1={15} x2={15} y1={1} y2={15} />),
      text: "The release asked",
    });
  return entries;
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
      <svg className="names-rule" width={width} height={44 + YEAR_ROW} aria-hidden="true">
        <Bands bands={bands} scale={scale} top={0} bottom={16} labelY={11} ranges={false} />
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
          to_database: database,
          from_database: null,
          explain: false,
          inference: true,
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
  const vocabulary = useVocabulary();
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
            <li>{capitalized(titleOf(vocabulary, "statuses", parts[0]?.status ?? "unresolved"))}: no gene</li>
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

/** The height of the gene's thread (its version labels' row, then the thread) and of a database's tag line, px. */
const THREAD_H = 26;
const TAG_H = 16;
/** A tag line with labels of its turns into a synonym: their row, then the line. */
const TAG_LABELLED_H = 26;

/** The labels of a tag line's turns into a synonym ("from 77 named Sept7"), placed where they have room. */
function turnLabels(scale: ReleaseScale, turns: readonly { release: number; names: string[] | null }[]): PlacedLabel[] {
  const requests = turns.map((t) => ({
    key: `turn-${String(t.release)}`,
    anchor: scale.x(t.release) - scale.step / 2 + 4,
    forms: t.names?.length
      ? [`from ${String(t.release)} named ${t.names.join(", ")}`, `named ${t.names.join(", ")}`]
      : [`a synonym from ${String(t.release)}`],
    align: "start" as const,
    rows: ["v"],
  }));
  return [...placeLabels(requests, { bounds: [0, scale.x1], gap: 4 }).values()];
}

const NO_TURNS: { release: number; names: string[] | null }[] = [];

/** The release asked, on a drawing of the lanes: a hairline from `top` to the drawing's foot. */
function AskedMark({ x, top, bottom }: { x: number; top: number; bottom: number }) {
  return <line className="names-mark" x1={x} x2={x} y1={top} y2={bottom} />;
}

/** The gene's own thread at the head of its group: one line in full ink over every release a version of it holds the
 *  name at, a version tick (the path drawing's own mark) where the version changes, each version's label once. */
function GeneThread({ thread, lanes }: { thread: readonly ThreadVersion[]; lanes: LanesProps }) {
  const { scale, description, release } = lanes;
  const axis = useMemo(() => axisOf(description.releases), [description]);
  const bands = useMemo(() => assemblyBands(description), [description]);
  const all = useMemo(() => [...new Set(thread.flatMap((v) => v.releases))].sort((x, y) => x - y), [thread]);
  const runs = useMemo(() => runsOf(axis, all), [axis, all]);
  const x0 = (r: number) => scale.x(r) - scale.step / 2;
  const x1 = (r: number) => scale.x(r) + scale.step / 2;
  const y = THREAD_H - 8;
  return (
    <svg className="names-lane__svg" width={scale.x1} height={THREAD_H} aria-hidden="true" focusable="false">
      <Bands bands={bands} scale={scale} top={0} bottom={THREAD_H} labels={false} />
      {runs.map((run) => (
        <path
          key={run.first}
          className="pd-thread"
          d={`M${String(x0(run.first))},${String(y)}H${String(x1(run.last))}`}
        />
      ))}
      {thread.slice(1).map((v) => (
        <Mark key={v.version} kind="version" x={x0(Math.min(...v.releases))} y={y} scale="row" />
      ))}
      {release !== null ? <AskedMark x={scale.x(release)} top={y - 6} bottom={THREAD_H} /> : null}
      {versionLabels(thread, scale, release).map((l) => (
        <text key={l.key} className="fig-text names-label" x={l.x} y={10} textAnchor={l.anchor}>
          {l.text}
        </text>
      ))}
    </svg>
  );
}

/** A database's tag line under the gene's thread: a hairline in ink over the releases at which it attaches the name
 *  (dashed for a synonym), the release asked marked; each stretch (one version) a mark the keyboard and the pointer
 *  reach, whose reading gives its version and releases. */
function TagLane({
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
  const labels = turns.length ? turnLabels(scale, turns) : [];
  const height = labels.length ? TAG_LABELLED_H : TAG_H;
  // A 1 px line on a whole device pixel.
  const y = height - 8 + 0.5;
  return (
    <svg className="names-lane__svg" width={scale.x1} height={height} aria-hidden="false" focusable="false">
      <Bands bands={bands} scale={scale} top={0} bottom={height} labels={false} />
      {runs.map((run) => (
        <path
          key={run.first}
          className={`names-tag${lane.synonym ? " names-tag--synonym" : ""}`}
          data-first={run.first}
          data-last={run.last}
          d={`M${String(x0(run.first))},${String(y)}H${String(x1(run.last))}`}
        />
      ))}
      {release !== null ? <AskedMark x={scale.x(release)} top={y - 5} bottom={height} /> : null}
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
                y={y - 5}
                width={Math.max(4, x1(hi) - x0(lo) + 2)}
                height={10}
              />
            ) : null}
            <rect
              className="fig-hit names-hit"
              x={x0(lo)}
              y={0}
              width={Math.max(4, x1(hi) - x0(lo))}
              height={height}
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

/** The centre of a stretch on the lanes' scale. */
function stretchCentre({ part }: Stretch, scale: ReleaseScale): number {
  return (scale.x(Math.min(...part.releases)) + scale.x(Math.max(...part.releases))) / 2;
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
  noteAt,
  width,
  pointer,
  className = "",
}: {
  gutter: ReactNode;
  children: ReactNode;
  note: ReactNode;
  /** The centre of the stretch the note reads (it stands at its mark, inside the plate). */
  noteAt?: number | undefined;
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
          <FigureNote x={noteAt ?? width / 2} y={NOTE_Y} width={width} pointer={pointer}>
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
  onDrawn,
}: {
  matches: NameMatch[];
  lanes: LanesProps;
  asked: string;
  counts: NameCounts;
  /** Said once the genes are first drawn. */
  onDrawn: () => void;
}) {
  const { description, gutter, scale } = lanes;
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
  // The figure is first drawn once what the genes are called today has come (one short request per database), so that
  // its sentence and its genes' heads are drawn at their height once, and nothing under them moves; more genes shown
  // later say they are being asked in their own heads. It draws along time once it is there (its key is given then).
  const [drawn, setDrawn] = useState(false);
  if (!drawn && today !== "loading") setDrawn(true);
  useDrawAlong(plate, drawn ? `names-${organism}-${asked}-${String(lanes.release)}` : null, 900);
  useLayoutEffect(() => {
    if (drawn) onDrawn();
  }, [drawn, onDrawn]);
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
        {counts.databases === 1 ? "one database" : `${groupedInteger(counts.databases)} databases`}.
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
                      <Mono strong>{group.gene}</Mono>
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
              <LaneRow
                className="names-lane--thread"
                width={scale.x1}
                pointer={roving.note}
                gutter={<span className="visually-hidden">Its versions</span>}
                note={null}
              >
                <GeneThread thread={threadOf(group.lanes.flatMap((l) => l.parts))} lanes={lanes} />
              </LaneRow>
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
                            {" "}
                            as <Mono>{[...new Set(lane.parts.map((p) => p.name))].join(", ")}</Mono>
                          </span>
                        ) : null}
                      </>
                    }
                    note={open ? <StretchNote stretch={open.stretch} first="gene" /> : null}
                    noteAt={open ? stretchCentre(open.stretch, scale) : undefined}
                  >
                    <TagLane lane={lane} lanes={lanes} stretches={mine} roving={roving} first="gene" turns={turns} />
                  </LaneRow>
                );
              })}
            </tbody>
          ))}
        </LanesTable>
      </div>
      {shown < found.length ? (
        <div className="names-more">
          <span className="muted">
            The first {groupedInteger(shown)} of {groupedInteger(found.length)} genes.
          </span>
          <Button
            onClick={() => {
              setShown(found.length);
            }}
          >
            Show all {groupedInteger(found.length)}
          </Button>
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
          to_database: w.database,
          from_database: null,
          explain: false,
          inference: false,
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
  readAs,
}: {
  matches: NameMatch[];
  lanes: LanesProps;
  counts: NameCounts;
  asked: string;
  readAs: string | undefined;
}) {
  const { description, gutter, scale } = lanes;
  const organism = description.organism;
  const [shown, setShown] = useState(ROWS);
  const rows = matches.slice(0, shown);
  const plate = useRef<HTMLDivElement>(null);
  const roving = useRoving(rows.length, () => plate.current);
  useDrawAlong(plate, `names-of-${organism}-${asked}-${String(lanes.release)}`, 900);
  return (
    <>
      <p className="names-verdict" tabIndex={-1}>
        {readAs ? (
          <>
            <Mono>{readAs}</Mono> is version <Mono>{asked.slice(readAs.trim().length)}</Mono> there, with{" "}
          </>
        ) : (
          <>
            <Mono>{asked || matches[0]?.gene}</Mono> has{" "}
          </>
        )}
        {counts.names === 1 ? "one name" : `${groupedInteger(counts.names)} names`} in{" "}
        {counts.databases === 1 ? "one database" : `${groupedInteger(counts.databases)} databases`}.
      </p>
      <div
        className="names-plate"
        ref={plate}
        role="region"
        aria-label={`The names of ${matches[0]?.gene ?? "the gene"}`}
      >
        <LanesTable gutter={gutter} label={`The names of ${matches[0]?.gene ?? "the gene"}, one lane per attachment`}>
          <tbody>
            <LaneRow
              className="names-lane--thread"
              width={scale.x1}
              pointer={roving.note}
              gutter={<span className="visually-hidden">Its versions</span>}
              note={null}
            >
              <GeneThread thread={threadOf(matches)} lanes={lanes} />
            </LaneRow>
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
                    <span className="names-of__gutter">
                      <span className="names-of__name mono">{m.name}</span>
                      <Link className="row-link names-convert" to={convertHref(organism, plainConversion(m.name))}>
                        Convert<span className="visually-hidden"> {m.name}</span>
                      </Link>
                      <span className={`names-db ${start ? "" : "is-repeat"}`}>
                        {databaseLabel(m.database)}
                        {m.synonym ? <span className="tag">synonym</span> : null}
                      </span>
                    </span>
                  }
                  note={roving.shown === i ? <StretchNote stretch={{ lane, part: m }} first="name" /> : null}
                  noteAt={stretchCentre({ lane, part: m }, scale)}
                >
                  <TagLane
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
          <span className="muted">
            The first {groupedInteger(shown)} of {groupedInteger(matches.length)} names.
          </span>
          <Button
            onClick={() => {
              setShown(matches.length);
            }}
          >
            Show all {groupedInteger(matches.length)}
          </Button>
        </div>
      ) : null}
    </>
  );
}
