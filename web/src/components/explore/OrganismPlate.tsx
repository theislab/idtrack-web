// The plate of an organism's page (DESIGN.md, "Explore"): on one rule the section through every gene ID Ensembl gave the
// organism (lib/explore/section.ts) and, under it, the home's rings laid flat (lib/explore/flat.ts): what each release
// brought, retired, split and merged. The words of both stand in the plates' gutter. A layer and a release each say
// their numbers when they are pointed at, touched or reached by the arrow keys, two tab stops in all; a release in hand
// shows its layer in the section. All the numbers as a table take the drawings' place at a press.
import { useEffect, useMemo, useRef, useState, type PointerEvent, type ReactNode } from "react";
import type { GraphDescription, HistoryResponse, LayersResponse } from "../../api/types";
import { assemblyBands } from "../../lib/assemblyBands";
import { useDrawAlong } from "../../lib/drawAlong";
import { flatOn, layersOn, LINE } from "../../lib/explore/plate";
import { sectionOf, type Section } from "../../lib/explore/section";
import { largestSentence, layerNote, releaseLines, releaseNote } from "../../lib/explore/sectionWords";
import { AS_TABLE } from "../../lib/geneWords";
import { ringsOf, RUNS, type RingsModel } from "../../lib/hero/rings";
import { spoken } from "../../lib/note";
import { groupedInteger, plural } from "../../lib/numbers";
import { organismName } from "../../lib/organismNames";
import { useOrganisms } from "../../lib/organisms";
import { pixelRatio, snap } from "../../lib/path/geometry";
import type { ReleaseDates } from "../../lib/releaseDates";
import { useReleaseDates } from "../../lib/releaseDatesContext";
import { href } from "../../lib/router";
import { usePrinting } from "../../lib/printing";
import { FigureNote } from "../figure/FigureNote";
import { Plate } from "../figure/Plate";
import { PlateWaiting } from "../figure/PlateWaiting";
import { ReleaseRule, type RuleFrame } from "../figure/ReleaseRule";
import { useRoving } from "../figure/roving";
import { assemblyLines } from "../figure/rule";
import { useTableTurn } from "../figure/useTableTurn";
import { PictureMenu } from "../life/PictureMenu";
import { InfoPanel } from "../v2/InfoPanel";
import { pictureOfOrganism } from "./pictureOfOrganism";
import { ReleaseTable } from "./ReleaseTable";
import { AssemblyLines, SectionMarks } from "./SectionMarks";
import { sectionKey } from "./sectionKey";
import "../../styles/explore.css";

/** The width of a note (FigureNote.tsx), which stands beside a release's ticks. */
const NOTE = 320;

/** A level or an upright line of 1 px on whole device pixels, and an edge on one. */
const hair = (v: number) => snap(v, 1, pixelRatio());
const whole = (v: number) => Math.round(v * pixelRatio()) / pixelRatio();

/** The two answers the plate is drawn from. */
interface Answers {
  layers: LayersResponse;
  history: HistoryResponse;
}

export interface OrganismPlateProps {
  description: GraphDescription;
  /** Null while they are asked: the rule stands. */
  answers: Answers | null;
}

const CLAIM = "Every gene ID by the release that listed it first";

export function OrganismPlate({ description, answers }: OrganismPlateProps) {
  if (!answers) return <PlateWaiting graph={description} claim={CLAIM} picture view={AS_TABLE} />;
  return <Drawn description={description} answers={answers} />;
}

function Drawn({ description, answers }: { description: GraphDescription; answers: Answers }) {
  const model = useMemo(() => ringsOf(answers.history, description), [answers, description]);
  const section = useMemo(() => sectionOf(answers.layers), [answers]);
  const legend = useMemo(() => sectionKey(model), [model]);
  const { dates } = useReleaseDates();
  const idtrack = useOrganisms().version?.idtrack_version ?? null;
  const picture = useMemo(() => {
    const address = new URL(href(`/organisms/${description.organism}`), window.location.origin).href;
    return pictureOfOrganism(section, model, description, { dates, address, idtrack });
  }, [section, model, description, dates, idtrack]);
  const { asTable, box, first, press } = useTableTurn("Read the drawings as a table");
  const lines = useMemo(
    () => releaseLines(section, model, answers.layers, answers.history, dates),
    [section, model, answers, dates],
  );
  return (
    <div className="organism-turn" ref={box}>
      {first}
      <Plate
        key={asTable ? "table" : "drawing"}
        headed
        className="organism-plate"
        claim={CLAIM}
        info={<InfoPanel about="layers" name="Every gene ID, release by release" />}
        legend={asTable ? [] : legend}
        tools={
          <>
            {asTable ? null : (
              <PictureMenu source={picture} request={`/api/v1/organisms/${description.organism}/layers`} />
            )}
            {press}
          </>
        }
      >
        {asTable ? (
          <ReleaseTable organism={description.organism} lines={lines} />
        ) : (
          <ReleaseRule graph={description}>
            {(frame) =>
              frame.width > 0 ? (
                <Drawings frame={frame} description={description} answers={answers} model={model} section={section} />
              ) : null
            }
          </ReleaseRule>
        )}
      </Plate>
    </div>
  );
}

interface DrawingProps {
  frame: RuleFrame;
  description: GraphDescription;
  answers: Answers;
  model: RingsModel;
  section: Section;
}

function Drawings({ frame, description, answers, model, section }: DrawingProps) {
  const { dates } = useReleaseDates();
  const box = useRef<HTMLDivElement>(null);
  useDrawAlong(box, `section|${description.organism}`, 600);
  // The release in hand in the flat rings: its layer shows in the section.
  const [release, setRelease] = useState<number | null>(null);
  const lines = useMemo(() => assemblyLines(frame.scale, assemblyBands(description)), [description, frame]);
  const name = organismName(description.organism);
  return (
    <div ref={box} className={frame.gutter ? "organism-plate__parts" : "organism-plate__parts is-narrow"}>
      <Layers frame={frame} section={section} dates={dates} lines={lines} lit={release} name={name} />
      <Flat
        frame={frame}
        model={model}
        returned={answers.layers}
        dates={dates}
        lines={lines}
        name={name}
        onRelease={setRelease}
      />
    </div>
  );
}

/** A part's words beside its drawing: in the gutter, or over it where there is none. */
function Beside({ gutter, className = "", children }: { gutter: number; className?: string; children: ReactNode }) {
  return (
    <div className={`beside ${className}`} style={gutter ? { width: gutter } : undefined}>
      {children}
    </div>
  );
}

// ---------------------------------------------------------------------------------------------------------------------

function Layers({
  frame: { width, gutter, scale, low = false },
  section,
  dates,
  lines,
  lit,
  name,
}: {
  frame: RuleFrame;
  section: Section;
  dates: ReleaseDates;
  lines: readonly number[];
  /** The place of the release whose layer is lit from elsewhere. */
  lit: number | null;
  name: string;
}) {
  const box = useRef<HTMLDivElement>(null);
  const { layout, words } = useMemo(
    () => layersOn(section, { gutter, scale, low }, { dates, lines, crisp: hair }),
    [section, scale, gutter, low, dates, lines],
  );
  // The layers of releases that brought no gene ID have nothing to point at.
  const laid = useMemo(() => section.layers.flatMap((l, i) => (l.created ? [i] : [])), [section]);
  const roving = useRoving(laid.length, () => box.current);
  /** Where the pointer is: the release under it, and its height. */
  const [at, setAt] = useState<{ release: number; y: number } | null>(null);
  const point = (event: PointerEvent) => {
    const frame = box.current?.getBoundingClientRect();
    if (!frame) return;
    const k = Math.floor((event.clientX - frame.left - layout.x0) / scale.step);
    const y = event.clientY - frame.top;
    if (k !== at?.release || Math.abs(y - at.y) > 12) setAt({ release: k, y });
  };
  const shown = roving.shown === null ? null : (laid[roving.shown] ?? null);
  const pointed = roving.focused === null || laid[roving.focused] !== shown ? at : null;
  const last = section.releases.length - 1;
  const place = pointed?.release ?? last;
  const middle = shown === null ? { top: 0, bottom: 0 } : layout.spanAt(shown, last);
  const y = pointed?.y ?? (middle.top + middle.bottom) / 2;
  const above = y > layout.ground * 0.6;
  const active = shown ?? lit;
  const area = active === null ? null : layout.areas[active];
  const [listed = 0, gone = 0] = [section.listed[last], section.gone[last]];
  return (
    <div className="layers" ref={box} style={{ height: layout.height }}>
      <svg
        className="layers__svg"
        width={width}
        height={layout.height}
        role="group"
        aria-label={`The gene IDs of ${name} in layers, by the release that listed them first: ${groupedInteger(listed)} are listed today, ${groupedInteger(gone)} are retired. The arrow keys go from layer to layer.`}
      >
        {gutter ? null : <AssemblyLines lines={lines} height={layout.height} />}
        <SectionMarks layout={layout} />
        {area ? (
          <g className="layers__lit" aria-hidden="true">
            <path d={area.listed + area.gone} />
          </g>
        ) : null}
        {words.map((w) => (
          <text
            key={w.release}
            x={w.x}
            y={w.y + 4.5}
            textAnchor="end"
            className={`layers__words${w.release === section.releases[0] ? " layers__words--first" : ""}`}
            aria-hidden="true"
          >
            {w.text}
          </text>
        ))}
        {laid.map((i, k) => {
          const areas = layout.areas[i];
          const { onPointerEnter, onPointerMove, ...bind } = roving.bind(k);
          return (
            <path
              key={i}
              d={areas ? areas.listed + areas.gone : ""}
              className={`fig-hit layers__hit${roving.focused === k ? " layers__hit--focus" : ""}`}
              role="img"
              aria-label={spoken(layerNote(section, i, null, dates))}
              {...bind}
              onPointerEnter={(event) => {
                onPointerEnter(event);
                point(event);
              }}
              onPointerMove={(event) => {
                onPointerMove();
                point(event);
              }}
            />
          );
        })}
      </svg>
      {gutter ? (
        <>
          <p className="layers__sum layers__sum--listed" style={{ width: gutter, top: layout.ground }}>
            <strong>{groupedInteger(listed)}</strong> gene IDs listed today
          </p>
          <p className="layers__sum" style={{ width: gutter, top: layout.ground }}>
            <strong>{groupedInteger(gone)}</strong> listed once, now retired
          </p>
        </>
      ) : null}
      {shown !== null ? (
        <FigureNote
          x={scale.x(section.releases[place] ?? scale.last)}
          over={y - 16}
          under={y + 20}
          above={above}
          width={width}
          pointer={roving.note}
          note={layerNote(section, shown, pointed?.release ?? null, dates)}
        />
      ) : null}
    </div>
  );
}

// ---------------------------------------------------------------------------------------------------------------------

/** One tick, before the words of what it counts. */
const UnitTick = ({ run }: { run: "created" | "fans" }) => (
  <svg width={14} height={9} viewBox="0 0 14 9" aria-hidden="true" focusable="false">
    <path d={run === "created" ? "M1,4.5H9" : "M4,4.5H9"} className={`flat__${run}`} />
  </svg>
);

function Flat({
  frame: { width, gutter, scale, low = false },
  model,
  returned,
  dates,
  lines,
  name,
  onRelease,
}: {
  frame: RuleFrame;
  model: RingsModel;
  returned: LayersResponse;
  dates: ReleaseDates;
  lines: readonly number[];
  name: string;
  onRelease: (release: number | null) => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const paper = usePrinting();
  const { layout, largest, texts, placed } = useMemo(
    () => flatOn(model, { gutter, scale, low, paper }, { dates, lines, crisp: whole }),
    [model, gutter, scale, low, paper, dates, lines],
  );
  const sentence = largestSentence(model, largest);
  const roving = useRoving(layout.columns.length, () => box.current);
  const shown = roving.shown;
  // The section above lights the layer of the release in hand.
  useEffect(() => {
    onRelease(shown);
  }, [shown, onRelease]);
  const column = shown === null ? undefined : layout.columns[shown];
  const listedOnly = largest.filter((ring) => !placed.some((label) => label.release === ring.release));
  return (
    <div className="flat">
      <Beside gutter={gutter} className="flat__words">
        <h2 className="beside__name">What each release changed</h2>
        {sentence ? <p>{sentence}</p> : null}
        <ul className="flat__units">
          <li>
            <UnitTick run="created" />
            {plural(model.unit, "gene ID")}
            {gutter ? "" : ", new over the line, retired under it"}
          </li>
          {model.rings.some((r) => r.fans) ? (
            <li>
              <UnitTick run="fans" />
              {plural(model.fanUnit, "split or merge", "splits and merges")}
            </li>
          ) : null}
        </ul>
      </Beside>
      <div className="flat__drawing" ref={box} style={{ height: layout.height }}>
        <svg
          className="flat__svg"
          width={width}
          height={layout.height}
          role="group"
          aria-label={`What each release changed in the gene IDs of ${name}. The arrow keys go from release to release.`}
        >
          {gutter ? null : <AssemblyLines lines={lines} height={layout.height} />}
          {column ? (
            <rect
              className="flat__lit"
              x={column.x0}
              width={column.x1 - column.x0}
              height={layout.height}
              aria-hidden="true"
            />
          ) : null}
          <g aria-hidden="true">
            <g transform={`matrix(1 0 0 ${String(layout.scale)} 0 ${String(layout.ground * (1 - layout.scale))})`}>
              {layout.columns.map((c) =>
                RUNS.map((run) =>
                  c.runs[run] ? (
                    <path
                      key={`${String(c.release)}${run}`}
                      d={c.runs[run]}
                      className={`flat__${run}`}
                      data-glyph={run}
                    />
                  ) : null,
                ),
              )}
            </g>
            <line
              x1={scale.x0}
              x2={scale.x1}
              y1={hair(layout.ground)}
              y2={hair(layout.ground)}
              className="flat__ground"
            />
            {placed.map((label) => (
              <text key={label.release} y={label.y + 12} textAnchor={label.anchor} className="flat__label">
                {(texts.get(label.release) ?? []).map((line, i) => (
                  <tspan
                    key={line}
                    x={label.x}
                    dy={i ? LINE : 0}
                    className={i ? "flat__label-line" : "flat__label-name"}
                  >
                    {line}
                  </tspan>
                ))}
              </text>
            ))}
          </g>
          {layout.columns.map((c, k) => (
            <rect
              key={c.release}
              x={c.x0}
              width={c.x1 - c.x0}
              height={layout.height}
              className={`fig-hit${roving.focused === k ? " flat__hit--focus" : ""}`}
              role="img"
              aria-label={spoken(releaseNote(model, k, returned, dates))}
              {...roving.bind(k)}
            />
          ))}
        </svg>
        {gutter ? (
          <>
            <p className="flat__side" style={{ bottom: layout.height - layout.ground, width: gutter }}>
              New
            </p>
            <p className="flat__side" style={{ top: layout.ground, width: gutter }}>
              Retired
            </p>
          </>
        ) : null}
        {column && shown !== null ? (
          <FigureNote
            x={column.x1 + NOTE + 8 < width ? column.x1 + 8 + NOTE / 2 : column.x0 - 8 - NOTE / 2}
            over={layout.ground - 14}
            under={gutter ? layout.ground + 14 : column.foot + 10}
            width={width}
            pointer={roving.note}
            note={releaseNote(model, shown, returned, dates)}
          />
        ) : null}
      </div>
      {listedOnly.length ? (
        <ul className="flat__largest">
          {listedOnly.map((ring) => {
            const [title, ...rest] = texts.get(ring.release) ?? [];
            return (
              <li key={ring.release}>
                <strong>{title}</strong> {rest.join(", ")}
              </li>
            );
          })}
        </ul>
      ) : null}
    </div>
  );
}
