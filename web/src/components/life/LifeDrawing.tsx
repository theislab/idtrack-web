// The drawing of a gene's life (DESIGN.md, "The life line"): the marks of lib/life/layout.ts for the width of the
// release rule it stands under. It draws once along time, for at most 0.9 s, and any press or key ends it. Everything
// in it can be pointed at, touched or reached with the arrow keys (one tab stop), and says its exact values in a note. A
// press on a mark with more behind it adds to the drawing (useOpening.ts) and never leaves the page: the only links are
// the gene IDs of the lanes, each to its gene's page.
import {
  Fragment,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react";
import {
  isGround,
  layoutLife,
  marksOf,
  type AddedPart,
  type LifeLayout,
  type LifeOptions,
  type LifePoint,
} from "../../lib/life/layout";
import { openedSentences, stepsWithout, type Opened } from "../../lib/life/open";
import { withOpened } from "../../lib/life/opened";
import { sameStep, stepText, type Step } from "../../lib/life/steps";
import { isId, type LifeMark, type Role, type TextMark } from "../../lib/life/marks";
import type { LifeGraph, LifeModel } from "../../lib/life/model";
import { reducedMotion } from "../../lib/motion";
import { lifeSentences, lifeTitle, noteOf } from "../../lib/life/words";
import type { Note } from "../../lib/note";
import { usePrinting } from "../../lib/printing";
import { FigureNote } from "../figure/FigureNote";
import { widthOf } from "../figure/rule";
import { assemblyBands } from "../../lib/assemblyBands";
import { roomOver } from "../figure/inWindow";
import { useRoving } from "../figure/roving";
import { GeneLink } from "./GeneLink";
import { hitName, useFinger } from "./pressing";
import { LifeMarks } from "./LifeMarks";
import { SheetDrawing } from "./SheetDrawing";
import type { Opening } from "./useOpening";
import "../../styles/life.css";

/** What is drawn along time: what IDTrack followed and where it leads. The genes and their names stand from the first. */
const FOLLOWED = new Set<Role>(["path", "path-transcripts", "path-inferred", "event", "end", "end-name", "tie"]);

/** What stands over what is followed: the circle it is read in, and the marks of events that a press opens or closes. */
const OVER = new Set<Role>(["read", "ground", "event-open", "event-more", "event-less"]);

/** The lives drawn in this visit: a life is drawn along time once, and stands finished when it is seen again. */
const drawn = new Set<string>();

/** Whether a life is drawn along time now (never where motion is reduced); ended by a press or a key anywhere. */
function useDrawAlong(key: string | null): { drawing: boolean; done: () => void } {
  const [drawing, setDrawing] = useState(() => key !== null && !drawn.has(key) && !reducedMotion());
  const done = useCallback(() => {
    setDrawing(false);
  }, []);
  useEffect(() => {
    if (!drawing || key === null) return;
    drawn.add(key);
    window.addEventListener("pointerdown", done);
    window.addEventListener("keydown", done);
    return () => {
      window.removeEventListener("pointerdown", done);
      window.removeEventListener("keydown", done);
    };
  }, [drawing, done, key]);
  return { drawing, done };
}

export interface LifeDrawingProps {
  life: LifeModel;
  description: LifeGraph;
  /** The width of the rule's frame (0: not measured yet). */
  width: number;
  /** The rule it stands under, where that is not one of its own over the frame. */
  on?: LifeOptions["on"];
  /** Other words stand before the rule: it writes no gene's ID there. */
  gutterTaken?: boolean;
  /** It says its question over itself, a row among rows under one rule (else the rule says it). */
  words?: boolean;
  /** It can be pointed at, touched and walked with the arrow keys (false: a still picture, read by its sentences). */
  interactive?: boolean;
  /** What holds its room until its width is known. */
  waiting?: ReactNode | undefined;
  /** Draw it along time once in a visit, under this name of the life; null: it stands finished. */
  drawAlong?: string | null;
  /** Its layout, where its plate laid it out already with more than the life. */
  layout?: LifeLayout | undefined;
  /** What its marks open (useOpening.ts); none: they are only read. */
  opening?: Opening | null;
}

export function LifeDrawing({
  life,
  description,
  width,
  on,
  words = false,
  gutterTaken = false,
  interactive = true,
  waiting,
  drawAlong = null,
  layout: given,
  opening = null,
}: LifeDrawingProps) {
  const closed = useMemo(
    () =>
      given ??
      (width > 0
        ? layoutLife(life, {
            width,
            on,
            releases: description.releases,
            bands: assemblyBands(description),
            words,
            gutterTaken,
          })
        : null),
    [life, width, on, description, words, gutterTaken, given],
  );
  const opened = opening?.opened ?? null;
  // A sheet of paper shows what is opened, and nothing of a press.
  const paper = usePrinting();
  const layout = useMemo(
    () =>
      closed &&
      withOpened(closed, opened, {
        releases: description.releases,
        bands: assemblyBands(description),
        live: !paper,
      }),
    [closed, opened, description, paper],
  );
  return (
    <div className="life" ref={opening?.near}>
      {layout ? (
        paper && layout.added.length ? (
          <SheetDrawing life={life} layout={layout} organism={description.organism} />
        ) : interactive ? (
          <LiveDrawing
            key={drawAlong ?? ""}
            life={life}
            layout={layout}
            organism={description.organism}
            drawAlong={drawAlong}
            opening={opening}
          />
        ) : (
          <StillDrawing life={life} layout={layout} />
        )
      ) : (
        (waiting ?? <div className="life__waiting" aria-hidden="true" />)
      )}
    </div>
  );
}

function StillDrawing({ life, layout }: { life: LifeModel; layout: LifeLayout }) {
  return (
    <svg
      className="life__svg"
      width={layout.width}
      height={layout.height}
      viewBox={`0 0 ${String(layout.width)} ${String(layout.height)}`}
      role="img"
      aria-label={`${lifeTitle(life)}. ${lifeSentences(life).join(" ")}`}
    >
      <LifeMarks marks={layout.marks} />
    </svg>
  );
}

/** What stands from the first and what is drawn along time, each under and over the other as the layout orders them. */
function layersOf(layout: LifeLayout) {
  const parts = {
    ground: [] as LifeMark[],
    lives: [] as LifeMark[],
    followed: [] as LifeMark[],
    over: [] as LifeMark[],
    answers: [] as TextMark[],
    ids: [] as TextMark[],
  };
  for (const mark of layout.marks) {
    const text = mark.type === "text";
    if (isGround(mark)) parts.ground.push(mark);
    else if (text && mark.href !== undefined) parts.ids.push(mark);
    else if (FOLLOWED.has(mark.role)) {
      if (text) parts.answers.push(mark);
      else parts.followed.push(mark);
    } else (text || OVER.has(mark.role) ? parts.over : parts.lives).push(mark);
  }
  return parts;
}

/** Keep the drawing where a press found it while the line of its steps over it takes a row more or less, and bring as
 *  much of what the press added into the window as leaves the mark there. What it gives is told where a press stands. */
function useBroughtIntoView(box: { readonly current: HTMLElement | null }, added: readonly AddedPart[], steps: number) {
  const held = useRef(added.length);
  const pressed = useRef<number | null>(null);
  const stood = useRef<number | null>(null);
  useLayoutEffect(() => {
    const at = stood.current;
    stood.current = null;
    if (at === null || !box.current) return;
    const by = box.current.getBoundingClientRect().top - at;
    if (Math.abs(by) >= 1) window.scrollBy({ top: by, behavior: "instant" });
  }, [steps, box]);
  useEffect(() => {
    const more = added.length > held.current;
    held.current = added.length;
    const last = added[added.length - 1];
    const at = pressed.current;
    if (!more || !last || at === null || !box.current) return;
    pressed.current = null;
    const top = box.current.getBoundingClientRect().top;
    const under = top + last.top + last.height + 16 - window.innerHeight;
    const over = top + at - 24 - roomOver(box.current);
    const by = Math.min(under, over);
    if (by > 0) window.scrollBy({ top: by, behavior: reducedMotion() ? "instant" : "smooth" });
  }, [added, box]);
  return (y: number) => {
    pressed.current = y;
    stood.current = box.current?.getBoundingClientRect().top ?? null;
  };
}

/** Escape takes back the last step of the drawing the reader is at: after the note it hides first, and never where a
 *  panel over the page takes it. */
function useEscape(opening: Opening | null, box: { readonly current: HTMLElement | null }, noted: boolean) {
  const steps = opening?.opened?.parts;
  const last = steps?.[steps.length - 1]?.step;
  useEffect(() => {
    if (!opening || !last) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented || noted) return;
      const at = document.activeElement;
      const plate = box.current?.closest(".fate, .life-row, .plate");
      if (at !== null && at !== document.body && !plate?.contains(at)) return;
      if (lastOpened !== null && lastOpened !== box.current && !plate?.contains(at)) return;
      event.preventDefault();
      opening.close([last]);
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
    };
  }, [opening, last, box, noted]);
}

/** The drawing a reader pressed last, on a page with several. */
let lastOpened: HTMLElement | null = null;
const holdLast = (box: HTMLElement | null) => {
  lastOpened = box;
};

function LiveDrawing({
  life,
  layout,
  organism,
  drawAlong,
  opening,
}: {
  life: LifeModel;
  layout: LifeLayout;
  organism: string;
  drawAlong: string | null;
  opening: Opening | null;
}) {
  const id = useId();
  const box = useRef<HTMLDivElement>(null);
  const { points, added } = layout;
  const keys = useMemo(() => points.map(({ key }) => key), [points]);
  const roving = useRoving(keys, () => box.current);
  const { drawing, done } = useDrawAlong(life.links.length || life.returned ? drawAlong : null);
  const shown = roving.shown === null ? null : (points[roving.shown] ?? null);
  const lit = shown ? (shown.marks ?? shown.key) : null;
  const { ground, lives, followed, over, answers, ids } = useMemo(() => layersOf(layout), [layout]);
  const all = useMemo(() => marksOf(layout), [layout]);
  const time = drawing ? `url(#${id}-time)` : undefined;
  const back = life.read !== null && life.asked !== null && life.asked < life.read.release;
  // From the release read to the drawing's end in time, and round the words of the answer that begin before it.
  const from = life.read ? layout.scale.x(life.read.release) : 0;
  const start = Math.min(from, ...answers.map((mark) => mark.x)) - 8;
  const end = Math.max(from, ...answers.map((mark) => mark.x + widthOf(mark.text, mark.role))) + 8;
  const reach = back ? { x: 0, width: end } : { x: start, width: layout.width - start + 8 };
  const noteAt = (point: LifePoint) => point.note ?? noteOf(life, point.of);
  const note = shown ? noteAt(shown) : null;
  const pressedAt = useBroughtIntoView(box, added, opening?.opened?.parts.length ?? 0);
  useEscape(opening, box, note !== null);
  const { touched, onDown, pressed } = useFinger();
  const pressOn = (point: LifePoint) => {
    if (!point.press || !opening) return;
    pressedAt(point.y);
    holdLast(box.current);
    // The focus stays on the mark. One that goes with what it closes hands it to the one that opened it, as the note does
    // to its mark.
    const closed = "close" in point.press ? point.press.close : [];
    const [step] = closed;
    const goes = opening.opened !== null && partGoes(point, opening.opened, closed);
    const opener = step && goes ? points.findIndex((one) => one !== point && opens(one, step)) : -1;
    if (box.current?.contains(document.activeElement))
      box.current
        .querySelector<SVGElement>(`[data-index="${String(opener < 0 ? points.indexOf(point) : opener)}"]`)
        ?.focus({ preventScroll: true });
    roving.dismiss();
    opening.press(point.press);
  };
  const said = opening?.opened ? openedSentences(opening.opened) : [];
  return (
    <div className="life__box" ref={box}>
      <p id={`${id}-words`} className="visually-hidden">
        {[...lifeSentences(life), ...said].join(" ")}
      </p>
      <svg
        className="life__svg"
        width={layout.width}
        height={layout.height}
        viewBox={`0 0 ${String(layout.width)} ${String(layout.height)}`}
        role="group"
        aria-label={`${lifeTitle(life)}. The arrow keys go along its marks${points.some(({ press }) => press) ? ", Enter opens one" : ""}.`}
        aria-describedby={`${id}-words`}
        data-lit={lit ? "" : undefined}
      >
        {drawing ? (
          <clipPath id={`${id}-time`}>
            <rect
              className={`life__time${back ? " life__time--back" : ""}`}
              x={reach.x}
              y={-8}
              width={reach.width}
              height={layout.height + 16}
              onAnimationEnd={done}
            />
          </clipPath>
        ) : null}
        <LifeMarks marks={ground} />
        {added.map((part) => (
          <Fragment key={part.key}>
            <LifeMarks marks={part.ground} />
            <Added part={part} marks={part.joins} layout={layout} />
          </Fragment>
        ))}
        <LifeMarks marks={lives} />
        <g clipPath={time}>
          <LifeMarks marks={followed} />
        </g>
        <LifeMarks marks={over} />
        <g clipPath={time}>
          <LifeMarks marks={answers} />
        </g>
        {added.map((part) => (
          <Added key={part.key} part={part} marks={part.marks.filter((mark) => !isId(mark))} layout={layout} />
        ))}
        {lit ? <Lit marks={all} of={lit} presses={Boolean(shown?.press)} /> : null}
        {points.map((point, i) => (
          <Hit
            key={point.key}
            point={point}
            name={hitName(noteAt(point), point.press)}
            focused={roving.focused === i}
            bind={roving.bind(i)}
            onDown={onDown}
            onPress={
              point.press && opening
                ? (by) => {
                    if (pressed(by, point.press)) pressOn(point);
                  }
                : undefined
            }
          />
        ))}
      </svg>
      {[...ids, ...added.flatMap((part) => part.marks.filter(isId))].map((mark, i) => (
        <GeneLink
          key={`${mark.of ?? ""} ${String(i)}`}
          mark={mark}
          organism={organism}
          gutter={layout.labelled}
          points={points}
        />
      ))}
      {shown && note ? (
        <NoteOfMark
          point={shown}
          note={note}
          layout={layout}
          pointer={roving.note}
          pressable={opening !== null}
          onPress={
            touched
              ? () => {
                  pressOn(shown);
                }
              : undefined
          }
        />
      ) : null}
    </div>
  );
}

/** The note of a mark, rather over it where the drawing ends soon under it; `onPress`: the note holds the press, as a button. */
function NoteOfMark({
  point: { x, y, press },
  note,
  layout: { width, height },
  pointer,
  pressable,
  onPress,
}: {
  point: LifePoint;
  note: Note;
  layout: LifeLayout;
  pointer: ReturnType<typeof useRoving>["note"];
  pressable: boolean;
  onPress: (() => void) | undefined;
}) {
  const above = y > height * 0.6 && y > 110;
  return (
    <FigureNote
      {...{ x, above, width, pointer, note }}
      over={y - 26}
      under={y + 12}
      press={press && pressable ? { words: press.words, onPress } : null}
    />
  );
}

/** Whether a mark stands in a part of the drawing that goes as steps are closed (opened.ts writes the part in its key). */
function partGoes({ key }: LifePoint, opened: Opened, closed: readonly Step[]): boolean {
  const [step = ""] = key.split("#");
  const held = (steps: readonly Step[]) => steps.some((one) => stepText(one) === step);
  return key.includes("#") && held(opened.parts.map((part) => part.step)) && !held(stepsWithout(opened, closed));
}

/** Whether a press on a mark takes a step, or takes it back. */
const opens = ({ press }: LifePoint, step: Step): boolean =>
  Boolean(press && ("add" in press ? sameStep(press.add, step) : press.close.some((one) => sameStep(one, step))));

/** What a step added, uncovered once along time as it comes. */
function Added({ part, marks, layout }: { part: AddedPart; marks: readonly LifeMark[]; layout: LifeLayout }) {
  const id = useId();
  const [stands, setStands] = useState(reducedMotion);
  return (
    <g clipPath={stands ? undefined : `url(#${id})`} data-part={part.key}>
      {stands ? null : (
        <clipPath id={id}>
          <rect
            className="life__time life__time--added"
            x={-8}
            y={-8}
            width={layout.width + 16}
            height={layout.height + 16}
            onAnimationEnd={() => {
              setStands(true);
            }}
          />
        </clipPath>
      )}
      <LifeMarks marks={marks} />
    </g>
  );
}

/** The marks of what is pointed at, drawn again over the rest, which recedes; `presses`: a press on it gives more, and
 *  the look says so (life.css). */
export function Lit({ marks, of, presses = false }: { marks: readonly LifeMark[]; of: string; presses?: boolean }) {
  return (
    <g className={`life__lit${presses ? " life__lit--presses" : ""}`} aria-hidden="true">
      <LifeMarks marks={marks.filter((m) => m.of === of && !(m.type === "text" && m.href !== undefined))} />
    </g>
  );
}

/** What can be pointed at: its area, a finger's width round a line, and its ring when it has the focus; a button where a
 *  press gives something (`onPress`). */
export function Hit({
  point,
  name,
  row,
  focused,
  bind,
  onDown,
  onPress,
}: {
  point: Pick<LifePoint, "area" | "x" | "y">;
  name: string;
  /** The row it stands in, by its name among them. */
  row?: string;
  focused: boolean;
  bind: ReturnType<ReturnType<typeof useRoving>["bind"]>;
  onDown?: (event: ReactPointerEvent) => void;
  onPress?: ((by: "key" | "pointer") => void) | undefined;
}) {
  const { area } = point;
  return (
    <g
      role={onPress ? "button" : "img"}
      aria-label={name}
      data-row={row}
      className={`life__hit${onPress ? " life__hit--presses" : ""}`}
      {...bind}
      onPointerDown={onDown}
      onClick={
        onPress &&
        (() => {
          onPress("pointer");
        })
      }
      onKeyDown={(event: ReactKeyboardEvent) => {
        if (onPress && (event.key === "Enter" || event.key === " ")) {
          event.preventDefault();
          onPress("key");
        } else bind.onKeyDown(event);
      }}
    >
      {"d" in area ? (
        <path d={area.d} className="life__area life__hit-line" />
      ) : (
        <rect x={area.x} y={area.y} width={area.width} height={area.height} className="life__area" />
      )}
      {focused ? (
        "d" in area ? (
          <circle cx={point.x} cy={point.y} r={9} className="fig-focus" />
        ) : area.width === area.height ? (
          <circle
            cx={area.x + area.width / 2}
            cy={area.y + area.height / 2}
            r={area.width / 2 - 1}
            className="fig-focus"
          />
        ) : (
          <rect
            x={area.x - 2}
            y={area.y - 2}
            width={area.width + 4}
            height={area.height + 4}
            rx={3}
            className="fig-focus"
          />
        )
      ) : null}
    </g>
  );
}
