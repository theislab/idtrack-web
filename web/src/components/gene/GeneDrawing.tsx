// The drawing of a gene's plate under its rule (DESIGN.md, "A gene's page"): the gene's line with its symbols as large
// words, its versions and the gene IDs its events join to it (components/life/LifeDrawing.tsx), and under it the rows
// of every other name (lib/gene/rows.ts). The rows are one tab stop: the arrow keys go from name to name through the
// groups, a name pointed at, touched or in focus says what every database says of it in a note, and a press on it adds
// the other genes that have had it to the drawing over the rows. A long group folds at a press beside its title.
import { useLayoutEffect, useMemo, useRef } from "react";
import type { GroupKey } from "../../lib/gene/model";
import type { GeneLayout } from "../../lib/gene/layout";
import type { GroupLayout, RowPoint } from "../../lib/gene/rows";
import type { LifeGraph, LifeModel } from "../../lib/life/model";
import { useDrawAlong } from "../../lib/drawAlong";
import { pressesOn, type Press } from "../../lib/life/open";
import { rowNote } from "../../lib/life/opened";
import { stepText } from "../../lib/life/steps";
import { signMarks } from "../../lib/life/sign";
import { groupedInteger } from "../../lib/numbers";
import { reducedMotion } from "../../lib/motion";
import type { Note } from "../../lib/note";
import { usePrinting } from "../../lib/printing";
import { FigureNote } from "../figure/FigureNote";
import { roomOver } from "../figure/inWindow";
import { useRoving, type Roving } from "../figure/roving";
import { Hit, LifeDrawing, Lit } from "../life/LifeDrawing";
import { LifeMarks } from "../life/LifeMarks";
import { hitName, useFinger } from "../life/pressing";
import type { Opening } from "../life/useOpening";
import { FoldChevron } from "../v2/fold";

/** How long the plate takes to stand, drawn along time once in a visit. */
const DRAW_MS = 600;

/** The place of a row on the page, which a reader who scrolls does not move. */
function placeOf(box: HTMLElement | null, key: string): number | null {
  const row = box?.querySelector(`[data-row="${CSS.escape(key)}"]`);
  return row ? row.getBoundingClientRect().top + window.scrollY : null;
}

/** Keep the row that was pressed where it stands in the window while a part over the rows comes or goes, and where the
 *  part that came lies over the window, bring its head into it. `stands`: what is drawn over the rows; `waits`: some of
 *  it is still to come. */
function useRowKept(box: { readonly current: HTMLElement | null }, stands: string, waits: boolean) {
  const held = useRef<{ key: string; at: number; adds: boolean } | null>(null);
  useLayoutEffect(() => {
    const { current } = held;
    if (!current || waits) return;
    held.current = null;
    const now = placeOf(box.current, current.key);
    if (now !== null && Math.abs(now - current.at) >= 1)
      window.scrollBy({ top: now - current.at, behavior: "instant" });
    if (!current.adds || !box.current) return;
    const parts = box.current.querySelectorAll("[data-part]");
    const over = (parts[parts.length - 1]?.getBoundingClientRect().top ?? Infinity) - 24 - roomOver(box.current);
    if (over < 0) window.scrollBy({ top: over, behavior: reducedMotion() ? "instant" : "smooth" });
  }, [box, stands, waits]);
  return (key: string, press: Press) => {
    const at = placeOf(box.current, key);
    if (at !== null) held.current = { key, at, adds: "add" in press };
  };
}

export function GeneDrawing({
  life,
  description,
  layout,
  opening,
  onFold,
}: {
  life: LifeModel;
  description: LifeGraph;
  layout: GeneLayout;
  /** What the marks of its line open. */
  opening: Opening;
  /** Open a group of rows, or fold it again. */
  onFold: (key: GroupKey) => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  useDrawAlong(box, `gene|${description.organism}|${life.query}`, DRAW_MS);
  const { groups } = layout;
  const count = groups.reduce((n, group) => n + group.points.length, 0);
  const starts = groups.map((_, i) => groups.slice(0, i).reduce((n, group) => n + group.points.length, 0));
  const rows = useRef<HTMLDivElement>(null);
  const roving = useRoving(count, () => rows.current);
  const { opened } = opening;
  const paper = usePrinting();
  const press = useMemo(() => (opened && !paper ? pressesOn(opened) : () => null), [opened, paper]);
  const steps = opened?.parts ?? [];
  const waits = steps.some(({ waiting }) => waiting);
  const keep = useRowKept(box, steps.map(({ step }) => stepText(step)).join(" "), waits);
  const finger = useFinger();
  return (
    <div ref={box}>
      <LifeDrawing life={life} description={description} width={layout.width} layout={layout.head} opening={opening} />
      {groups.length ? (
        <div className="life gene-rows" ref={rows}>
          {groups.map((group, i) => (
            <Group
              key={group.key}
              group={group}
              layout={layout}
              roving={roving}
              start={starts[i] ?? 0}
              finger={finger}
              noteOf={({ row }) => rowNote(row, opened)}
              pressOf={({ row }) => press({ name: row.name })}
              onPress={(point, given) => {
                keep(point.key, given);
                roving.dismiss();
                opening.press(given);
              }}
              onFold={() => {
                onFold(group.key);
              }}
            />
          ))}
        </div>
      ) : null}
    </div>
  );
}

function Group({
  group,
  layout: { width, gutter },
  roving,
  start,
  finger,
  noteOf,
  pressOf,
  onPress,
  onFold,
}: {
  group: GroupLayout;
  layout: GeneLayout;
  roving: Roving;
  start: number;
  finger: ReturnType<typeof useFinger>;
  noteOf: (point: RowPoint) => Note;
  /** What a press on a row gives. */
  pressOf: (point: RowPoint) => Press | null;
  onPress: (point: RowPoint, press: Press) => void;
  onFold: () => void;
}) {
  const { words, count, total, shown, folds, height, marks, points, title } = group;
  const open = shown === total;
  const point: RowPoint | undefined = roving.shown === null ? undefined : points[roving.shown - start];
  const above = point !== undefined && point.y > height - 40 && height > 160;
  const pointed = point && pressOf(point);
  const signs = points.flatMap((one) => {
    const given = pressOf(one);
    return given && "add" in given ? signMarks(one.sign.x, one.sign.y, one.key) : [];
  });
  const all = [...marks, ...signs];
  return (
    <section className={`gene-group${gutter ? "" : " gene-group--under"}`} aria-label={words}>
      <div className="gene-group__head" style={gutter ? { width: gutter - 16, top: title - 15 } : undefined}>
        <h2 className="gene-group__title">{words}</h2>
        {folds ? (
          <>
            {count ? <span className="gene-group__count">{count}</span> : null}
            <button
              type="button"
              className="fold__toggle gene-group__fold"
              aria-expanded={open}
              aria-label={`${words}: all ${groupedInteger(total)}`}
              onClick={onFold}
            >
              <FoldChevron />
              All {groupedInteger(total)}
            </button>
          </>
        ) : null}
      </div>
      <svg
        className="life__svg"
        width={width}
        height={height}
        role="group"
        aria-label={`${words}, ${groupedInteger(shown)} of ${groupedInteger(total)}. The arrow keys go along them.`}
        data-lit={point ? "" : undefined}
      >
        <LifeMarks marks={all} />
        {point ? <Lit marks={all} of={point.key} presses={Boolean(pointed)} /> : null}
        {points.map((one, i) => {
          const given = pressOf(one);
          return (
            <Hit
              key={one.key}
              point={one}
              row={one.key}
              name={hitName(noteOf(one), given)}
              focused={roving.focused === start + i}
              bind={roving.bind(start + i)}
              onDown={finger.onDown}
              onPress={
                given
                  ? (by) => {
                      if (finger.pressed(by, given)) onPress(one, given);
                    }
                  : undefined
              }
            />
          );
        })}
      </svg>
      {point ? (
        <FigureNote
          x={point.x}
          over={point.area.y - 4}
          under={point.y}
          above={above}
          width={width}
          pointer={roving.note}
          note={noteOf(point)}
          press={
            pointed
              ? {
                  words: pointed.words,
                  onPress: finger.touched
                    ? () => {
                        onPress(point, pointed);
                      }
                    : undefined,
                }
              : null
          }
        />
      ) : null}
    </section>
  );
}
