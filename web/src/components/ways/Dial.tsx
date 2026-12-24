// The dial of releases (DESIGN.md, "The dial"): one hand on the site's axis of releases, for the home and for Convert.
//
//   <Dial releases={…} dateOf={…} assemblies={…} value={84} label="Release" onTurn={setRelease} plate={plate} />
//
//   value    the release in hand, or null while none is chosen: then the knob is dashed at `rest`, and `idle` stands
//            in the place of the date ("Turn to its year")
//   onTurn   each release passed on the way, at once; the dial holds nothing itself, so give it back as `value`
//   plate    an element whose parts marked `data-turns` turn the dial too, wherever they are pressed or drawn along
//            (they must lie under the axis on its scale; styles/dial.css gives them the cursor and leaves a finger
//            that goes up or down to the page). Links and buttons in them keep their press
//   aside    words over ‹ and › in the gutter before the axis (left out below `split`, where all stands over the axis)
//
// The knob is a native range, so the arrow keys, Home, End and a screen reader turn it. Every place is a share of the
// axis (lib/ways/dial.ts), so it stands in the page the build sends, and nothing is measured but where a pointer is.
import { memo, useEffect, useLayoutEffect, useRef, type ReactNode, type RefObject } from "react";
import { APART, indexAt, namedOn, placeOf } from "../../lib/ways/dial";
import { longMonthYear, type ReleaseDate } from "../../lib/releaseDates";
import { Button } from "../ui";
import "../../styles/dial.css";

type Month = Pick<ReleaseDate, "year" | "month">;

export interface DialProps {
  releases: readonly number[];
  /** When a release was published (null: not known, and the dial names its number alone). */
  dateOf: (release: number) => Month | null;
  /** The assemblies, each with the first release it serves. */
  assemblies: readonly (readonly [name: string, first: number])[];
  value: number | null;
  /** Where the knob stands while nothing is chosen. */
  rest?: number;
  idle?: ReactNode;
  /** The knob's name to a screen reader. */
  label: string;
  onTurn: (release: number) => void;
  plate?: RefObject<HTMLElement | null>;
  aside?: ReactNode;
}

/** From the dial's top: the assemblies' names, the axis, the releases under it and their years (px; styles/dial.css
 *  holds the height, and the row of the date between the first two). */
const ROW = { names: 10, axis: 58, tick: 65, release: 78, year: 92 } as const;
const KNOB = 9;

/** Where a release is named: under its tick, and at an end of the axis up to that end. */
const PLACE = { first: "0", last: "100%" } as const;

const pct = (share: number) => `${String(Math.round(share * 1e5) / 1e3)}%`;

/** A finger draws the dial only where it goes along the axis: before it has gone this far it may be a scroll. */
const ALONG = 4;

/** Turn the dial by the pointer, on every part of `within` marked `data-turns`. */
function useTurnedBy(
  within: RefObject<HTMLElement | null>,
  axis: RefObject<HTMLElement | null>,
  onPlace: RefObject<(share: number) => void>,
) {
  useEffect(() => {
    const element = within.current;
    if (!element) return;
    /** The press in hand: its pointer, where it began, the axis as it lies in the window, and whether it turns yet. */
    let press: { id: number; x: number; y: number; left: number; width: number; turns: boolean } | null = null;
    const turn = (x: number) => {
      if (press?.width) onPlace.current((x - press.left) / press.width);
    };
    const take = (part: Element, id: number) => {
      if (!press) return;
      press.turns = true;
      part.setPointerCapture(id);
      element.dataset["turning"] = "";
    };
    let part: Element | null = null;
    const down = (event: PointerEvent) => {
      const { target, pointerId: id, clientX: x, clientY: y } = event;
      if (press || event.button !== 0 || !(target instanceof Element) || target.closest("a, button")) return;
      part = target.closest("[data-turns]");
      const box = axis.current?.getBoundingClientRect();
      if (!part || !box) return;
      press = { id, x, y, left: box.left, width: box.width, turns: false };
      // A mouse turns it from its press on, and so that the arrow keys go on from there the knob takes the focus.
      if (event.pointerType === "touch") return;
      take(part, id);
      turn(x);
      axis.current?.querySelector("input")?.focus({ preventScroll: true });
    };
    const end = () => {
      press = null;
      part = null;
      delete element.dataset["turning"];
    };
    const move = (event: PointerEvent) => {
      if (press?.id !== event.pointerId || !part) return;
      // The button came up where the window was not told of it.
      if (event.pointerType !== "touch" && event.buttons === 0) {
        end();
        return;
      }
      const [dx, dy] = [Math.abs(event.clientX - press.x), Math.abs(event.clientY - press.y)];
      if (!press.turns && dx > ALONG && dx > dy) take(part, event.pointerId);
      if (press.turns) turn(event.clientX);
    };
    const up = (event: PointerEvent) => {
      if (press?.id !== event.pointerId) return;
      // A finger that only touched has pressed its place.
      if (!press.turns) turn(event.clientX);
      end();
    };
    const cancel = (event: PointerEvent) => {
      if (press?.id === event.pointerId) end();
    };
    // The press must neither select words nor give the focus to the page round the knob.
    const hold = (event: MouseEvent) => {
      if (press) event.preventDefault();
    };
    element.addEventListener("pointerdown", down);
    element.addEventListener("mousedown", hold);
    element.addEventListener("pointermove", move);
    element.addEventListener("pointerup", up);
    element.addEventListener("pointercancel", cancel);
    return () => {
      element.removeEventListener("pointerdown", down);
      element.removeEventListener("mousedown", hold);
      element.removeEventListener("pointermove", move);
      element.removeEventListener("pointerup", up);
      element.removeEventListener("pointercancel", cancel);
      delete element.dataset["turning"];
    };
  }, [within, axis, onPlace]);
}

/** What of the axis stands whatever the dial says: its line, a tick a release, and the assemblies. */
const Axis = memo(function Axis({ releases, assemblies }: Pick<DialProps, "releases" | "assemblies">) {
  const named = new Set(namedOn(releases).map(({ index }) => index));
  return (
    <>
      <line className="dial__line" x1="0" x2="100%" y1={ROW.axis} y2={ROW.axis} />
      {releases.map((release, i) => {
        const x = pct(placeOf(i, releases.length));
        const foot = named.has(i) ? ROW.tick : ROW.axis + (release % 5 ? 3 : 4);
        return <line key={release} className="dial__line" x1={x} x2={x} y1={ROW.axis} y2={foot} />;
      })}
      {assemblies.map(([name, first], i) => {
        const index = releases.indexOf(first);
        if (index < 0) return null;
        const x = pct(index / releases.length);
        // The assembly the data begin with has its name where the next does not stand in its room, and no line.
        return (
          <g key={name} className={i ? "dial__assembly" : "dial__assembly dial__assembly--first"}>
            {i ? <line x1={x} x2={x} y1="1" y2={ROW.axis} /> : null}
            <text x={x} y={ROW.names} dx={i ? 4 : 0}>
              {name}
            </text>
          </g>
        );
      })}
    </>
  );
});

export function Dial({
  releases,
  dateOf,
  assemblies,
  value,
  rest = releases[Math.floor(releases.length / 2)] ?? 0,
  idle,
  label,
  onTurn,
  plate,
  aside,
}: DialProps) {
  const count = releases.length;
  const chosen = value === null ? -1 : releases.indexOf(value);
  const index = chosen < 0 ? Math.max(0, releases.indexOf(rest)) : chosen;
  const release = releases[index] ?? rest;
  const date = dateOf(release);
  const place = placeOf(index, count);

  const root = useRef<HTMLDivElement>(null);
  const axis = useRef<HTMLDivElement>(null);
  const words = useRef<HTMLParagraphElement>(null);
  const to = (next: number) => {
    const found = releases[Math.max(0, Math.min(count - 1, next))];
    if (found !== undefined && found !== value) onTurn(found);
  };
  // The listeners stay while the dial turns: each finds here what to do now.
  const onPlace = useRef<(share: number) => void>(() => undefined);
  useLayoutEffect(() => {
    onPlace.current = (share) => {
      to(indexAt(share, count));
    };
  });
  const none = useRef<HTMLElement>(null);
  useTurnedBy(root, axis, onPlace);
  useTurnedBy(plate ?? none, axis, onPlace);
  // The words are placed by the style alone, which the page's security policy takes from a script and not from its text;
  // the page the build sends has the place of its opening release from styles/dial.css.
  useLayoutEffect(() => {
    words.current?.style.setProperty("--dial-at", String(place));
  }, [place]);

  /** Whether the release in hand needs the room of another's name. */
  const near = (at: number, apart: number) => chosen >= 0 && Math.abs(at - chosen) < apart;
  const ofEnd = index === 0 ? "first" : index === count - 1 ? "last" : null;
  const under = ofEnd ? PLACE[ofEnd] : pct(place);
  const step = (by: -1 | 1, name: string, sign: string) => {
    const none = by < 0 ? index === 0 : index === count - 1;
    return (
      <Button
        className="dial__step"
        aria-label={name}
        aria-disabled={none || undefined}
        onClick={() => {
          to(index + by);
        }}
      >
        {sign}
      </Button>
    );
  };
  const numbers = (x: string, one: number) => {
    const year = dateOf(one)?.year;
    return (
      <>
        <text x={x} y={ROW.release}>
          {one}
        </text>
        {year === undefined ? null : (
          <text className="dial__year" x={x} y={ROW.year}>
            {year}
          </text>
        )}
      </>
    );
  };
  return (
    <div className="dial" ref={root} data-idle={chosen < 0 || undefined}>
      <div className="dial__aside">
        {aside === undefined ? null : <p className="dial__aside-words">{aside}</p>}
        <div className="dial__steps">
          {step(-1, "One release back", "‹")}
          {step(1, "One release on", "›")}
        </div>
      </div>
      <div className="dial__axis" ref={axis} data-turns="">
        <svg className="dial__svg" aria-hidden="true" focusable="false">
          <Axis releases={releases} assemblies={assemblies} />
          {namedOn(releases).map(({ release: one, index: at, end, narrow }) =>
            at === chosen ? null : (
              <g
                key={one}
                className={`dial__named${end ? ` dial__named--${end}` : ""}${narrow ? "" : " dial__named--wide"}${near(at, APART.wide) ? " dial__named--hid" : near(at, APART.narrow) ? " dial__named--hid-narrow" : ""}`}
              >
                {numbers(end ? PLACE[end] : pct(placeOf(at, count)), one)}
              </g>
            ),
          )}
          {chosen < 0 ? null : (
            <>
              <line className="dial__stem dial__stem--date" x1={pct(place)} x2={pct(place)} y1="24" y2={ROW.axis} />
              <line className="dial__stem" x1={pct(place)} x2={pct(place)} y1={ROW.axis} y2="100%" />
              <g className={`dial__named dial__named--now${ofEnd ? ` dial__named--${ofEnd}` : ""}`}>
                <rect className="dial__ground" x={under} y={ROW.tick + 3} />
                {numbers(under, release)}
              </g>
            </>
          )}
          <circle className="dial__knob" cx={pct(place)} cy={ROW.axis} r={KNOB} />
        </svg>
        <p className="dial__words" aria-hidden="true">
          <span className="dial__mast" ref={words}>
            {chosen < 0 && idle !== undefined ? (
              <span className="dial__idle">{idle}</span>
            ) : (
              <>
                <span className="dial__date">{date ? longMonthYear(date) : null}</span>
                <span className="dial__release">release {release}</span>
              </>
            )}
          </span>
        </p>
        <input
          className="dial__input"
          type="range"
          min={0}
          max={count - 1}
          step={1}
          value={index}
          aria-label={label}
          aria-valuetext={
            chosen < 0 ? "not chosen" : `release ${String(release)}${date ? `, ${longMonthYear(date)}` : ""}`
          }
          onChange={(event) => {
            to(Number(event.target.value));
          }}
        />
      </div>
    </div>
  );
}
