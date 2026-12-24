// The path over the home's disc: a history's strokes and marks on a canvas (path.ts), its words, the link to its own
// answer, and the one control of the histories (useTour.ts). The disc under it never changes for it.
//
// One history is drawn while the one before it fades: two sheets, each a canvas with its words, take turns. While its
// pen goes a path is drawn by a thread of its own (./pen.ts); the page draws it once, when it stands.
import { useEffect, useId, useImperativeHandle, useLayoutEffect, useRef, type CSSProperties, type Ref } from "react";
import { PATH, type Place } from "../../lib/hero/course";
import type { History } from "../../lib/hero/histories";
import type { Along, Drawn, PathWords } from "../../lib/hero/pathWords";
import { arcOf, letterOf, sizeOf, type Disc } from "../../lib/hero/rings";
import { drawnIn, TIMES } from "../../lib/hero/tour";
import { devicePixels, readInks, reducedMotion, watchInks } from "../figure/canvas";
import { Link } from "../ui";
import { paintPath, wholeOf } from "./path";
import { inTime, penOver, type Pen } from "./pen";
import type { TourState } from "./useTour";

/** What the disc's entrance asks of the path drawn with it. */
export interface PathHandle {
  /** The share of its way the pen has gone; 1: the whole stands. */
  enter: (share: number) => void;
}

export function PathLayer({
  ref,
  disc,
  placed,
  side,
  place,
  tour,
  answer,
  inHand,
  onOver,
}: {
  ref: Ref<PathHandle>;
  disc: Disc;
  /** Each history as it is drawn on this disc, placed once: the one that goes was the one that came. */
  placed: (history: History) => Drawn;
  /** The side of the square drawn about the disc (CSS px), and that square in the disc's box. */
  side: number;
  place: CSSProperties;
  tour: TourState;
  /** The address of the answer of the history that stands. */
  answer: string;
  /** The point of the path in hand. */
  inHand: Place | null;
  /** The pointer has come to the path's words, or left them. */
  onOver: (over: boolean) => void;
}) {
  const { now, before, turn, stood } = tour;
  const layer = useRef<HTMLDivElement>(null);
  const sheets = useRef<(HTMLDivElement | null)[]>([null, null]);
  const front = turn % 2;
  const here = now && placed(now);
  const gone = before && placed(before);
  /** The drawing that stands, or did last (-1: none yet; the disc's entrance draws the first). */
  const done = useRef(-1);
  const entrance = useRef<PathHandle["enter"]>(() => undefined);
  useImperativeHandle(
    ref,
    () => ({
      enter: (share) => {
        entrance.current(share);
      },
    }),
    [],
  );
  const size = sizeOf(disc);
  /** The pen, once a history has followed another; null: this browser gives it no thread, and the page draws. */
  const pen = useRef<Pen | null>(undefined);
  useEffect(
    () => () => {
      pen.current?.close();
      pen.current = undefined;
    },
    [],
  );
  useLayoutEffect(() => {
    const element = layer.current;
    const sheet = sheets.current[front];
    const canvas = sheet?.querySelector("canvas");
    if (!element || !sheet || !canvas || !here) return;
    let inks = readInks(element);
    let frame = 0;
    /** Takes the pen's drawing away, with what the page was to do at its times. */
    let leave: (() => void) | null = null;
    const whole = wholeOf(here.course);
    const { dpr, width } = devicePixels(side, side);
    const words = [...sheet.querySelectorAll<SVGElement>("[data-at]")];
    const say = (to: number) => {
      for (const word of words) word.toggleAttribute("data-on", to > 0 && Number(word.dataset["at"]) <= to);
    };
    const show = (to: number) => {
      sheet.toggleAttribute("data-begun", to > 0 || done.current >= 0);
      paintPath(canvas, { course: here.course, width, dpr, size, inks }, to);
      say(to);
    };
    const rest = () => {
      if (frame) cancelAnimationFrame(frame);
      frame = 0;
      leave?.();
      leave = null;
    };
    const stand = () => {
      rest();
      entrance.current = () => undefined;
      done.current = turn;
      sheet.removeAttribute("data-comes");
      show(whole);
      stood();
    };
    if (done.current === turn || (done.current >= 0 && reducedMotion())) stand();
    else if (done.current < 0)
      entrance.current = (share) => {
        if (share >= 1) stand();
        else show(share * whole);
      };
    else {
      show(0);
      sheet.setAttribute("data-comes", "");
      const { outer, hub } = disc;
      const waits = 1000 * TIMES.setsOff;
      const lasts = 1000 * drawnIn(whole, outer - hub);
      if (pen.current === undefined)
        pen.current = penOver(sheets.current[1] ?? sheet, () => {
          pen.current?.close();
          pen.current = null;
        });
      const drawing = pen.current;
      if (drawing) {
        drawing.draw(sheet.style.cssText, { course: here.course, width, dpr, size, inks }, whole, waits, lasts);
        const places = new Set(words.map((word) => Number(word.dataset["at"])));
        const undo = inTime([
          ...[...places].map(
            (at) =>
              [
                waits + (lasts * at) / whole,
                () => {
                  say(at);
                },
              ] as const,
          ),
          [waits + lasts, stand],
        ]);
        leave = () => {
          undo();
          drawing.clear();
        };
      } else {
        let begun = 0;
        const step = (time: number) => {
          begun ||= time;
          const share = (time - begun - waits) / lasts;
          if (share >= 1) {
            stand();
            return;
          }
          if (share > 0) show(share * whole);
          frame = requestAnimationFrame(step);
        };
        frame = requestAnimationFrame(step);
      }
    }
    const stopInks = watchInks(element, (changed) => {
      inks = changed;
      if (done.current === turn) show(whole);
      else if (done.current >= 0) stand();
    });
    return () => {
      rest();
      stopInks();
    };
  }, [here, turn, front, side, size, disc, stood]);
  // The words under the pointer may have gone with their history.
  useEffect(() => {
    onOver(false);
  }, [turn, onOver]);
  if (!now || !here) return null;
  const { asked } = here.words;
  return (
    <div
      ref={layer}
      className="rings__tour"
      onPointerOver={(event) => {
        // The control is not a word: who presses it to go on sees them go on under the pointer.
        if (event.pointerType !== "touch")
          onOver(event.target instanceof Element && !event.target.closest(".rings__play"));
      }}
      onPointerLeave={() => {
        onOver(false);
      }}
    >
      {[0, 1].map((slot) => {
        const drawn = slot === front ? here : gone;
        return (
          <div
            key={slot}
            ref={(element) => {
              sheets.current[slot] = element;
            }}
            className="rings__sheet"
            data-front={slot === front ? "" : undefined}
            style={place}
            aria-hidden="true"
          >
            <canvas className="rings__path" />
            {drawn ? <Words key={slot === front ? turn : turn - 1} drawn={drawn} side={side} disc={disc} /> : null}
          </div>
        );
      })}
      {inHand ? <Bead at={inHand} side={side} disc={disc} style={place} /> : null}
      <span className="rings__asked" style={askedBox(asked, disc)}>
        <Link to={answer} transition label={`${now.identifier}, written at ${String(now.release)}: its answer`}>
          {null}
        </Link>
      </span>
      {tour.control ? <Control does={tour.control} press={tour.press} /> : null}
    </div>
  );
}

/** The box of the link over the identifier, about the disc's middle, in the disc's own box. */
function askedBox(asked: PathWords["asked"], disc: Disc): CSSProperties {
  const { letter } = PATH[sizeOf(disc)];
  const small = letterOf(disc);
  const [half, top, bottom] =
    "y" in asked
      ? [(asked.text.length * (asked.fine ? small.width : letter)) / 2 + 4, asked.y - 12, asked.y + 12]
      : [
          disc.hub,
          -disc.hub,
          -disc.hub + Math.max(24, asked.radius * (1 - Math.cos(Math.min(asked.half / asked.radius, 1.5))) + 16),
        ];
  const share = (length: number) => `${String((100 * length) / (2 * disc.outer))}%`;
  return {
    left: share(disc.outer - half),
    top: share(disc.outer + top),
    width: share(2 * half),
    height: share(bottom - top),
  };
}

/** The words of a history: the identifier where the path begins, what it is now over each end, and what happened. Each
 *  is a drawing of its own, because the browser fades a whole drawing in without the page's thread, a part of one not. */
function Words({ drawn: { words }, side, disc }: { drawn: Drawn; side: number; disc: Disc }) {
  const id = useId();
  const { asked, happened } = words;
  const drawing = {
    viewBox: `${String(-side / 2)} ${String(-side / 2)} ${String(side)} ${String(side)}`,
    focusable: "false",
  } as const;
  const size = `rings__words rings__words--${sizeOf(disc)}`;
  return (
    <>
      <svg {...drawing} className={`${size} rings__begins${asked.fine ? " rings__begins--fine" : ""}`}>
        {"y" in asked ? (
          <text className="rings__name" textAnchor="middle" y={asked.y}>
            {asked.text}
          </text>
        ) : (
          <AlongRing id={`${id}-asked`} word={asked} />
        )}
      </svg>
      {words.answers.map((answer) => (
        <svg key={answer.angle} {...drawing} data-at={answer.at} className={`${size} rings__word rings__answer`}>
          {Math.abs(answer.angle) < 1e-6 ? (
            <text className="rings__name" textAnchor="middle" y={-answer.radius}>
              {answer.text}
            </text>
          ) : (
            <AlongRing id={`${id}-${answer.text}`} word={answer} />
          )}
        </svg>
      ))}
      {happened ? (
        <svg {...drawing} data-at={happened.at} className={`${size} rings__word rings__happened`}>
          <AlongRing id={`${id}-happened`} word={happened} name={false} />
        </svg>
      ) : null}
    </>
  );
}

/** The point of the path in hand: a ring about it, on the line's own paper. */
function Bead({ at, side, disc, style }: { at: Place; side: number; disc: Disc; style: CSSProperties }) {
  const radius = PATH[sizeOf(disc)].mark + (at.mark ? 4 : 2);
  return (
    <svg
      className="rings__bead"
      viewBox={`${String(-side / 2)} ${String(-side / 2)} ${String(side)} ${String(side)}`}
      style={style}
      aria-hidden="true"
      focusable="false"
    >
      <circle className="rings__bead-paper" cx={at.x} cy={at.y} r={radius + 1.5} />
      <circle className="rings__bead-line" cx={at.x} cy={at.y} r={radius} />
    </svg>
  );
}

/** A word set along a ring. Its outline is a text of its own under it: a browser paints a text on a curve letter by
 *  letter, and the outline of each would cover the end of the one before. */
function AlongRing({ id, word, name = true }: { id: string; word: Along; name?: boolean }) {
  return (
    <>
      <path id={id} d={arcOf(word.radius, word.angle, word.half + 8)} fill="none" />
      {["rings__outline", "rings__along"].map((part) => (
        <text key={part} className={`${part}${name ? " rings__name" : ""}`} dy="0.35em">
          <textPath href={`#${id}`} startOffset="50%" textAnchor="middle">
            {word.text}
          </textPath>
        </text>
      ))}
    </>
  );
}

const SAID = {
  stop: "Stop the histories",
  start: "Go on with the histories",
  next: "Next history",
};
const SIGNS = {
  stop: "M4.5 3v10M11.5 3v10",
  start: "M4.5 2.5L13 8L4.5 13.5Z",
  next: "M3.5 2.5L11 8L3.5 13.5ZM13 3v10",
};

/** The control of the histories, in the corner the circle leaves free. */
function Control({ does, press }: { does: keyof typeof SAID; press: () => void }) {
  return (
    <button type="button" className="rings__play" aria-label={SAID[does]} onClick={press}>
      <svg viewBox="0 0 16 16" width="16" height="16" focusable="false" aria-hidden="true">
        <path className="rings__sign" d={SIGNS[does]} />
      </svg>
    </button>
  );
}
