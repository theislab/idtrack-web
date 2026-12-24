// The home's picture: Ensembl's releases as rings about one meridian (lib/hero/rings.ts states what every mark counts and
// where it stands), and one identifier after another followed through them, from the ring it is read at to what it is at
// the last (PathLayer.tsx, useTour.ts). The marks are drawn on a canvas (draw.ts); the words and the ring in hand are SVG
// over it, in the page's own type and colours. The box is the stylesheet's (hero.css): this part measures it and nothing
// else of the page.
//
// The disc is an instrument. The path can be taken in hand at any point of it: by the pointer, a finger or the arrow
// keys, which go from release to release; a note beside it says which gene the identifier is there, or what happened,
// and a press leads to the whole answer. Away from the path a ring is taken in hand: it is drawn in full ink, and its
// release, date and counts stand in the disc's lower corner. At rest the disc stands at the last release, or at the
// release the form beside it names (`held`).
//
// Once a page load it is drawn before the reader's eyes: the disc grows from the first release to the last while the
// year counts at its foot, then the path is drawn. Any press or key ends that; reduced motion never begins it; at rest
// no frame is asked for.
import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
} from "react";
import { api } from "../../api/client";
import type { GraphDescription } from "../../api/types";
import {
  arcOf,
  discOf,
  ENTRANCE,
  letterOf,
  pathOf,
  penAt,
  radiusOf,
  rimOf,
  ringAt,
  ringsOf,
  ringTime,
  RUNS,
  runOf,
  sizeOf,
  type Disc,
  type Lettering,
  type RingsModel,
  type Run,
} from "../../lib/hero/rings";
import { convertHref } from "../../lib/convertParameters";
import { placeNear, placeOf, type Place } from "../../lib/hero/course";
import { failureSentence } from "../../lib/hero/failure";
import { historyOfGene, type History } from "../../lib/hero/histories";
import { notePlace } from "../../lib/hero/notePlace";
import { pathNote } from "../../lib/hero/pathNote";
import { askedOf, onDisc, placing } from "../../lib/hero/pathWords";
import {
  fansCounted,
  genesLine,
  pictureSentences,
  readingOf,
  readingSentence,
  type Reading,
} from "../../lib/hero/words";
import { followedIn, parametersOf } from "../../lib/examples";
import { spoken, type Note } from "../../lib/note";
import { groupedInteger } from "../../lib/numbers";
import { organismName } from "../../lib/organismNames";
import { usePrinting } from "../../lib/printing";
import { dateOf } from "../../lib/releaseDates";
import { useReleaseDates } from "../../lib/releaseDatesContext";
import { navigate } from "../../lib/router";
import { useRequest } from "../../lib/useRequest";
import { useWidth } from "../../lib/useWidth";
import { exposeClock, readInks, reducedMotion, STEPPED, watchInks } from "../figure/canvas";
import { RingsOutline } from "../home/RingsOutline";
import { Link } from "../ui";
import { drawingOn } from "./draw";
import { PathLayer, type PathHandle } from "./PathLayer";
import { useTour, type TourState } from "./useTour";

/** Whether the disc was drawn before the reader's eyes in this page load: it is once, then it stands. */
let entered = false;

/** The width the disc is drawn for on paper (CSS px), and has on an upright A4 sheet: the title, its sentence, the disc
 *  and its caption fit one page. */
const SHEET_DISC = 600;

/** What is in hand: a ring, and the point of the path on it where that is what was taken. */
interface Hand {
  ring: number;
  place: Place | null;
}

/** How near to the path the pointer and a finger take it (CSS px). */
const REACH = { pointer: 16, finger: 28 };

/** A pointer that lies still beside the path for so long holds nothing: it was left there (ms). */
const LEFT = 2500;

/** True once `ms` have passed while `on`. */
function useAfter(on: boolean, ms: number): boolean {
  const [past, setPast] = useState(false);
  useEffect(() => {
    if (!on) return;
    const timer = window.setTimeout(() => {
      setPast(true);
    }, ms);
    return () => {
      window.clearTimeout(timer);
      setPast(false);
    };
  }, [on, ms]);
  return on && past;
}

/** Says once that the disc is drawn, or cannot be. */
function useStanding(disc: Disc | null, ready: boolean, history: string, onStands: () => void) {
  const stands = (ready && disc !== null) || history === "failed";
  useEffect(() => {
    if (stands) onStands();
  }, [stands, onStands]);
}

export function Rings({
  description,
  held,
  onStands,
}: {
  description: GraphDescription;
  /** The release the form beside the picture names, where it names one of the graph's. */
  held: number | null;
  /** The disc is drawn, or cannot be. */
  onStands: () => void;
}) {
  const id = useId();
  const organism = description.organism;
  const { dates } = useReleaseDates();
  const follow = followedIn(organism);
  // The picture has no press of its own to ask again.
  const history = useRequest(`history:${organism}`, (signal, fresh) => api.history(organism, { signal, fresh }), {
    faults: 1,
  });
  const life = useRequest(follow ? `gene:${organism}:${follow.gene}` : null, (signal, fresh) =>
    api.genePage(organism, follow?.gene ?? "", { signal, fresh }),
  );
  const slow = useAfter(history.state === "loading", 1000);
  const counts = history.state === "done" ? history.answer.data : null;
  const model = useMemo(
    () => (counts && counts.releases.length > 1 ? ringsOf(counts, description) : null),
    [counts, description],
  );
  const gene = life.state === "done" ? life.answer.data : null;
  const first = useMemo(
    () =>
      model && gene && follow
        ? historyOfGene(
            gene,
            follow.databases,
            model.rings.map((r) => r.release),
          )
        : null,
    [model, gene, follow],
  );
  // The picture is drawn once both answers are settled, so that the path is drawn with its disc.
  const ready = model !== null && life.state !== "loading";
  const { ref: box, width } = useWidth<HTMLDivElement>(undefined, SHEET_DISC);
  const disc = useMemo(() => (model ? discOf(model, width / 2) : null), [model, width]);
  useStanding(disc, ready, history.state, onStands);
  // What is in hand: pointed at, touched or reached by the arrow keys.
  const [hand, setHand] = useState<Hand | null>(null);
  const heldRing = held === null || !model ? -1 : model.rings.findIndex((r) => r.release === held);
  const lit = hand?.ring ?? (heldRing >= 0 ? heldRing : null);
  const at = lit ?? (model ? model.rings.length - 1 : 0);
  // The histories followed one after another; they wait while anything of the picture is in hand.
  const [over, setOver] = useState(false);
  const fits = useCallback((h: History) => disc !== null && askedOf(h.identifier, disc) !== null, [disc]);
  const tour = useTour(description, first, box, lit !== null || over, fits);
  // At rest the disc's own reading is of the gene it is drawn with, so that its value does not change by itself.
  const reading = model ? readingOf(model, at, dates, lit === null ? first : tour.now) : null;
  const state =
    history.state === "failed" ? failureSentence(history.error) : slow ? "The rings are being drawn." : null;
  return (
    <figure className="rings" aria-labelledby={`${id}-name`} aria-describedby={model ? `${id}-said` : undefined}>
      <div className="rings__disc" ref={box}>
        <RingsOutline />
        {ready && disc ? (
          <DiscFigure
            model={model}
            disc={disc}
            tour={tour}
            organism={organism}
            lit={lit}
            place={hand?.place ?? null}
            at={at}
            said={reading ? readingSentence(reading) : ""}
            onHand={setHand}
            onOver={setOver}
          />
        ) : null}
        {state ? (
          <p className="rings__state" role="status">
            {state}
          </p>
        ) : null}
      </div>
      <figcaption className="rings__caption">
        <span id={`${id}-name`} className="visually-hidden">
          Ensembl’s releases of <em>{organismName(organism)}</em>, one ring each
        </span>
        {model ? (
          <span id={`${id}-said`} className="visually-hidden">
            {pictureSentences(model, dates, first, tour.control !== null)}
          </span>
        ) : null}
        {ready ? (
          lit !== null && reading ? (
            <InHand reading={reading} noted={Boolean(hand?.place)} />
          ) : (
            <Key model={model} name={organismName(organism)} />
          )
        ) : (
          <div className="rings__lines" />
        )}
      </figcaption>
    </figure>
  );
}

/** A line of the caption that a mark of the disc stands beside. */
function MarkLine({ run, children }: { run: Run; children: ReactNode }) {
  return (
    <p className="rings__count" aria-hidden="true">
      <i className={`rings__mark rings__mark--${run}`} />
      <span>{children}</span>
    </p>
  );
}

/** An organism's name on a short line: its binomial, the genus abbreviated where it is long ("M. fascicularis"). */
function shortName(name: string): string {
  return name.length > 15 ? name.replace(/^(\p{Lu})\p{Ll}+ /u, "$1. ") : name;
}

/** The caption at rest: the organism, what a mark of each kind counts, and what a ring is (the sentences for a screen
 *  reader say the same), which leads to how to read them. */
function Key({ model, name }: { model: RingsModel; name: string }) {
  return (
    <div className="rings__lines">
      <p aria-hidden="true">
        <em>{shortName(name)}</em>
      </p>
      <MarkLine run="created">
        {groupedInteger(model.unit)} gene {model.unit === 1 ? "ID" : "IDs"} new
      </MarkLine>
      <MarkLine run="retired">{groupedInteger(model.unit)} retired</MarkLine>
      <MarkLine run="fans">{fansCounted(model.fanUnit)}</MarkLine>
      <p className="rings__each">
        <Link to="/docs/graph#rings">{model.rings.length} Ensembl releases, one ring each</Link>
      </p>
    </div>
  );
}

/** The caption while a ring is in hand: the same lines with that release's own counts (the slider's value says them in
 *  words), and the gene followed where no note says it (`noted`). */
function InHand({ reading, noted }: { reading: Reading; noted: boolean }) {
  const genes = noted ? null : genesLine(reading.genes);
  return (
    <div className="rings__lines" aria-hidden="true">
      <p className="rings__at">Ensembl {reading.release}</p>
      {reading.date ? <p>{reading.date}</p> : null}
      {reading.counts ? (
        <>
          <MarkLine run="created">{reading.counts.created} new</MarkLine>
          <MarkLine run="retired">{reading.counts.retired} retired</MarkLine>
          <MarkLine run="fans">{reading.counts.fans}</MarkLine>
        </>
      ) : (
        <p>{reading.active} gene IDs to begin with</p>
      )}
      {genes ? <p className="rings__followed">{genes}</p> : null}
    </div>
  );
}

/** The disc itself: the canvas of its marks, the words over it and its one control, then the path over both. */
function DiscFigure({
  model,
  disc,
  tour,
  organism,
  lit,
  place: taken,
  at,
  said,
  onHand,
  onOver,
}: {
  model: RingsModel;
  disc: Disc;
  tour: TourState;
  organism: string;
  lit: number | null;
  /** The point of the path in hand. */
  place: Place | null;
  /** The ring whose reading stands: the one in hand, else the one at rest. */
  at: number;
  said: string;
  onHand: (hand: Hand | null) => void;
  onOver: (over: boolean) => void;
}) {
  const { dates } = useReleaseDates();
  const { now } = tour;
  const root = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const path = useRef<PathHandle>(null);
  const size = 2 * disc.outer;
  const rim = rimOf(disc);
  const side = size + 2 * rim;
  // The square of the drawing about the disc: on paper in shares of the disc's width, which the sheet's height sets
  // (print.css).
  const printing = usePrinting();
  const ofDisc = (length: number) => (printing ? `${String((100 * length) / size)}%` : length);
  const [wide, off] = [ofDisc(side), ofDisc(-rim)];
  // While a window is made narrower the disc is smaller at once, and its size is read, and all drawn anew, a few frames
  // later: until then the drawing is no larger than the disc's present width lets it be.
  const most = `${String((100 * side) / size)}%`;
  const place = { width: wide, height: wide, maxWidth: most, maxHeight: most, left: off, top: off };
  const year = useCallback((release: number) => dateOf(dates, release)?.year ?? null, [dates]);
  const on = useMemo(() => onDisc(model, disc, year), [model, disc, year]);
  const placed = useMemo(() => placing(on), [on]);
  const course = now ? placed(now).course : null;
  const note = now && taken ? pathNote(now, taken, dates) : null;
  const answer = now
    ? convertHref(
        organism,
        parametersOf({ identifier: now.identifier, from_release: now.release, to_release: null, to_database: null }),
      )
    : "";

  // The drawing: the entrance once a page load, else the whole at once; anew at a change of size or theme.
  useLayoutEffect(() => {
    const element = root.current;
    const sheet = canvas.current;
    if (!element || !sheet) return;
    const drawing = drawingOn(sheet);
    let inks = readInks(element);
    let frame = 0;
    let standing = false;
    const stand = () => {
      if (frame) cancelAnimationFrame(frame);
      frame = 0;
      if (!standing) stopListening();
      standing = true;
      entered = true;
      drawing.still(model, disc, side, inks);
      showMoment(element, model, disc, () => null, ENTRANCE.end);
      element.setAttribute("data-still", "");
      path.current?.enter(1);
    };
    const finish = () => {
      if (!standing) stand();
    };
    const stopListening = () => {
      window.removeEventListener("pointerdown", finish, true);
      window.removeEventListener("keydown", finish, true);
    };
    const moment = (t: number) => {
      element.removeAttribute("data-still");
      drawing.grow(model, disc, side, inks, t);
      showMoment(element, model, disc, dates.size ? year : () => null, t);
      if (t >= ENTRANCE.setOff) path.current?.enter(Math.min(0.999, penAt(t)));
    };
    if (STEPPED) {
      // The development clock: any moment, forwards or back.
      const giveBack = exposeClock((t) => {
        drawing.still(model, disc, side, inks);
        if (t >= ENTRANCE.end) stand();
        else moment(t);
      });
      moment(0);
      return giveBack;
    }
    if (entered || reducedMotion()) stand();
    else {
      let begun = 0;
      const step = (now: number) => {
        entered = true;
        begun ||= now;
        const t = (now - begun) / 1000;
        if (t >= ENTRANCE.end) {
          stand();
          return;
        }
        moment(t);
        frame = requestAnimationFrame(step);
      };
      frame = requestAnimationFrame(step);
      window.addEventListener("pointerdown", finish, true);
      window.addEventListener("keydown", finish, true);
    }
    const stopInks = watchInks(element, (changed) => {
      inks = changed;
      stand();
    });
    return () => {
      if (frame) cancelAnimationFrame(frame);
      stopListening();
      stopInks();
    };
  }, [model, disc, side, dates, year]);

  // What was touched stays in hand until a touch elsewhere.
  const [touched, setTouched] = useState(false);
  useEffect(() => {
    if (!touched) return;
    const elsewhere = (event: globalThis.PointerEvent) => {
      if (event.target instanceof Node && root.current?.contains(event.target)) return;
      setTouched(false);
      onHand(null);
    };
    document.addEventListener("pointerdown", elsewhere);
    return () => {
      document.removeEventListener("pointerdown", elsewhere);
    };
  }, [touched, onHand]);
  const ringFor = useCallback(
    (release: number) =>
      Math.max(
        0,
        model.rings.findLastIndex((r) => r.release <= release),
      ),
    [model],
  );
  /** What lies under a point of the window: the path within a reach, else a ring. */
  const under = (event: PointerEvent<HTMLDivElement>, reach: number): Hand | null => {
    const box = event.currentTarget.getBoundingClientRect();
    const [x, y] = [event.clientX - box.left - box.width / 2, event.clientY - box.top - box.height / 2];
    const place = course && placeNear(course, x, y, reach);
    if (place) {
      const release = "lane" in place.on ? place.on.release : (now?.turns[place.on.turn]?.entered ?? 0);
      return { ring: ringFor(release), place };
    }
    const ring = ringAt(disc, model.rings.length, x, y);
    return ring === null ? null : { ring, place: null };
  };
  const left = useRef(0);
  useEffect(
    () => () => {
      window.clearTimeout(left.current);
    },
    [],
  );
  const point = (event: PointerEvent<HTMLDivElement>) => {
    const hand = under(event, REACH.pointer);
    window.clearTimeout(left.current);
    if (hand && !hand.place)
      left.current = window.setTimeout(() => {
        onHand(null);
      }, LEFT);
    onHand(hand);
  };
  /** Whether a press that ends here opens the answer: the path was in hand, and said so, as it began. */
  const opens = useRef(false);
  const last = model.rings.length - 1;
  const open = () => {
    navigate(answer, { transition: true });
  };
  const onKeyDown = (event: KeyboardEvent) => {
    const to: Record<string, number> = {
      ArrowUp: at + 1,
      ArrowRight: at + 1,
      ArrowDown: at - 1,
      ArrowLeft: at - 1,
      PageUp: at + 10,
      PageDown: at - 10,
      Home: 0,
      End: last,
    };
    const next = to[event.key];
    if (event.key === "Escape") onHand(null);
    else if (event.key === "Enter" && taken) open();
    else if (next !== undefined) {
      const ring = Math.max(0, Math.min(last, next));
      onHand({ ring, place: now && course ? placeOf(course, now, model.rings[ring]?.release ?? 0) : null });
    } else return;
    event.preventDefault();
  };
  return (
    <>
      <div
        ref={root}
        className="rings__drawing"
        role="slider"
        tabIndex={0}
        aria-label="Ensembl release"
        aria-orientation="vertical"
        aria-valuemin={model.rings[0]?.release}
        aria-valuemax={model.rings[last]?.release}
        aria-valuenow={model.rings[at]?.release}
        aria-valuetext={note && taken?.mark ? `${said}. ${spoken(note)}` : said}
        data-on-path={taken ? "" : undefined}
        onKeyDown={onKeyDown}
        onBlur={() => {
          onHand(null);
        }}
        onPointerMove={(event) => {
          if (event.pointerType !== "touch") point(event);
        }}
        onPointerDown={(event) => {
          opens.current = taken !== null;
          if (event.pointerType !== "touch") return;
          const hand = under(event, REACH.finger);
          opens.current &&= Boolean(hand?.place);
          setTouched(true);
          onHand(hand);
        }}
        onPointerLeave={(event) => {
          window.clearTimeout(left.current);
          if (event.pointerType !== "touch") onHand(null);
        }}
        onClick={() => {
          if (opens.current && taken) open();
        }}
      >
        <canvas ref={canvas} className="rings__canvas" style={{ ...place, width: wide, height: wide }} />
        <svg
          className={`rings__words rings__words--${sizeOf(disc)}`}
          viewBox={`${String(-side / 2)} ${String(-side / 2)} ${String(side)} ${String(side)}`}
          style={place}
          aria-hidden="true"
          focusable="false"
        >
          {lit === null ? null : <LitRing model={model} disc={disc} k={lit} />}
          <DiscWords model={model} disc={disc} lettering={on.lettering} lit={lit} year={year} />
        </svg>
      </div>
      <PathLayer
        ref={path}
        disc={disc}
        placed={placed}
        side={side}
        place={place}
        tour={tour}
        answer={answer}
        inHand={taken}
        onOver={onOver}
      />
      {note && taken && course ? <PlaceNote at={taken} note={note} disc={disc} places={course.places} /> : null}
    </>
  );
}

/** The note of the point of the path in hand, set beside it once its size is known (`notePlace`). A small disc has no
 *  room beside a point and is held by a finger: there it lies over the lower half, where no path goes. */
function PlaceNote({
  at,
  note: { title, lines },
  disc,
  places,
}: {
  at: Place;
  note: Note;
  disc: Disc;
  places: readonly Place[];
}) {
  const element = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const note = element.current;
    if (!note) return;
    const size = { width: note.offsetWidth, height: note.offsetHeight };
    const corner = notePlace(at, size, disc, places) ?? { x: -size.width / 2, y: disc.outer * 0.2 };
    note.style.left = `${String(Math.round(disc.outer + corner.x))}px`;
    note.style.top = `${String(Math.round(disc.outer + corner.y))}px`;
  });
  return (
    <div ref={element} className="fig-note rings__note" aria-hidden="true">
      <span className="fig-note__title">{title}</span>
      {lines.map((line) => (
        <span key={line} className="fig-note__quiet">
          {line}
        </span>
      ))}
      <span className="rings__opens">Press for the whole answer</span>
    </div>
  );
}

/** Show the words and the counting year as they stand `t` seconds into the entrance. */
function showMoment(
  element: HTMLElement,
  model: RingsModel,
  disc: Disc,
  yearOf: (release: number) => number | null,
  t: number,
): void {
  for (const part of element.querySelectorAll<SVGElement>("[data-at]"))
    part.toggleAttribute("data-on", Number(part.dataset["at"]) <= t);
  const n = model.rings.length;
  let front = 0;
  while (front < n - 1 && ringTime(front + 1, n) <= t) front++;
  const counter = element.querySelector<SVGElement>("[data-counter]");
  const release = model.rings[front]?.release ?? 0;
  counter?.setAttribute("transform", `translate(0 ${String(radiusOf(disc, front))})`);
  // The last ring's own words have come: on a small disc they stand under it, so that both would be read.
  counter?.toggleAttribute("data-counted", t >= ENTRANCE.grown);
  const [number, year] = counter?.querySelectorAll("text") ?? [];
  if (number) number.textContent = String(release);
  if (year) year.textContent = String(yearOf(release) ?? "");
}

/** The ring in hand: its line in full ink, its marks a stroke heavier. */
function LitRing({ model, disc, k }: { model: RingsModel; disc: Disc; k: number }) {
  return (
    <g className="rings__lit">
      <circle r={radiusOf(disc, k)} />
      {RUNS.map((run) => (
        <path key={run} className={`rings__run rings__run--${run}`} d={pathOf(runOf(model, disc, k, run))} />
      ))}
    </g>
  );
}

/** A release and its year on the ray straight down, the ring's own line the dash between them (a dash of their own under
 *  the disc). */
function ScaleMark({ release, year, under = false }: { release: number; year: number | null; under?: boolean }) {
  return (
    <>
      {under && year !== null ? <path className="rings__dash" d="M-3.5 0H3.5" /> : null}
      <text x={-6} textAnchor="end">
        {release}
      </text>
      {year === null ? null : (
        <text x={6} className="rings__year">
          {year}
        </text>
      )}
    </>
  );
}

function DiscWords({
  model,
  disc,
  lettering,
  lit,
  year,
}: {
  model: RingsModel;
  disc: Disc;
  lettering: Lettering;
  lit: number | null;
  year: (release: number) => number | null;
}) {
  const id = useId();
  const n = model.rings.length;
  const first = model.rings[0]?.release ?? 0;
  const litY = lit === null ? null : radiusOf(disc, lit);
  const litRing = lit === null ? null : model.rings[lit];
  const letter = letterOf(disc);
  // In a hub too small for three lines the first release stands without its year.
  const [firstLine, secondLine] =
    disc.hub < 26 ? [5, null] : ({ small: [-1, 11], page: [5, 20], large: [6, 25] } as const)[sizeOf(disc)];
  return (
    <>
      <g className="rings__scale">
        {lettering.scale.map((s) => (
          <g
            key={s.ring}
            data-at={
              s.ring === n - 1 ? ENTRANCE.grown : ringTime(Math.min(n - 1, s.ring + Math.ceil(16 / disc.step)), n)
            }
            transform={`translate(0 ${String(s.y)})`}
            visibility={litY !== null && Math.abs(litY - s.y) < letter.height + 2 ? "hidden" : undefined}
          >
            <ScaleMark release={s.release} year={s.year} under={s.under} />
          </g>
        ))}
        {/* The count of the entrance, which ends as the last ring's words come. */}
        <g data-counter="" className="rings__counter">
          <ScaleMark release={first} year={year(first)} />
        </g>
        {litRing && litY !== null && lit !== 0 ? (
          <g className="rings__in-hand" transform={`translate(0 ${String(litY)})`}>
            <ScaleMark release={litRing.release} year={year(litRing.release)} />
          </g>
        ) : null}
      </g>
      {lettering.assemblies.map((a) => {
        const half = (a.name.length * letter.width * 1.1) / 2 + 3;
        const arc = arcOf(a.radius, a.angle, half);
        return (
          <g key={a.ring} data-at={ringTime(a.ring, n) + 0.4} className="rings__assembly">
            <path className="rings__halo" d={arc} />
            <path id={`${id}-${String(a.ring)}`} d={arc} fill="none" />
            <text dy="0.35em">
              <textPath href={`#${id}-${String(a.ring)}`} startOffset="50%" textAnchor="middle">
                {a.name}
              </textPath>
            </text>
          </g>
        );
      })}
      <g className="rings__hub" data-at={0}>
        <text textAnchor="middle" y={firstLine}>
          {first}
        </text>
        {year(first) === null || secondLine === null ? null : (
          <text textAnchor="middle" y={secondLine} className="rings__year">
            {year(first)}
          </text>
        )}
      </g>
    </>
  );
}
