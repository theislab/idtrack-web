// The path drawing (DESIGN.md, "The path drawing"): every drawing of one identifier's lineage on the site is this one
// component, at one of three scales: `mini` (a sketch beside words), `row` (one journey among several on one rule, or
// on a card), `full` (the one path of a page). It draws the layout of lib/path/layout.ts and nothing else; a page asks
// only which candidate is drawn strong, which step is lit (the answer's shared highlight), whether the pen draws it,
// and to be told of a knot pointed at or focused. Pointing at a knot or focusing it shows its reading as a hint; a
// press does nothing more (a page that leads on from a step says so in a link or a button beside the drawing). No
// page passes geometry, colours or glyphs.
//
// Crisp on every screen: its lines are laid out on whole device pixels for the screen's pixel ratio, and the drawing is
// moved by the fraction of a pixel at which the page places it. The pen draws it once (usePen.ts): the context first,
// then the walk from the release read to the answer, each knot tied as the pen passes it.
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type KeyboardEvent,
} from "react";
import type { ConversionResult } from "../../api/types";
import { lifeOf, lineageOf, type GeneLife, type Lineage, type LineageKnot } from "../../lib/path/lineage";
import {
  layoutFull,
  layoutLife,
  layoutPath,
  RING_REACH,
  ruleLayout,
  hairlineParts,
  type DrawnKnot,
  type DownRule,
  type DrawnRule,
  type LayoutOptions,
  type PathLayout,
  type PathScale,
  type PlateRule,
} from "../../lib/path/layout";
import type { Elastic } from "../../lib/path/elastic";
import type { Highlight } from "../../lib/highlight";
import { useLitKey, litKey } from "../../lib/lit";
import { stepSentence } from "../../lib/path/steps";
import { readRelease } from "../../lib/values";
import type { Vocabulary } from "../../lib/vocabulary";
import { useVocabulary } from "../../lib/vocabularyContext";
import type { Band } from "../figure/releases";
import { Bands } from "../figure/axis";
import { ruleSpan } from "../figure/gutter";
import { placeYears } from "../figure/labels";
import { Pen } from "../figure/Pen";
import { penRole } from "../figure/penRole";
import { usePen, type PenControl, type PenStart } from "../figure/usePen";
import { markHue } from "../../lib/path/hue";
import { useReleaseDates } from "../../lib/releaseDatesContext";
import { useYearRow } from "../../lib/useYearRow";
import { useViewName, type ViewName } from "../../lib/router";
import type { YearMark } from "../../lib/releaseDates";
import { Mark } from "./marks";
import { f, snap } from "../../lib/path/geometry";

export interface PathStepEvent {
  /** The knot (the same key in every drawing of the answer) and the first step of `journeySteps` it stands for. */
  knot: string;
  step: number | null;
  how: "point" | "focus";
  /** The knot's reading, as its hint says it. */
  text: string;
}

export interface PathDrawingProps {
  result: ConversionResult;
  scale: PathScale;
  /** The drawing's width in px (a miniature's at least 96), and a miniature's height. */
  width: number;
  height?: number;
  /** A miniature of an answer without a path: the life of its gene (`GET …/lineages?id=`), where the answer does not
   *  hold it itself (`lifeOf`). */
  life?: GeneLife;
  /** The graph's assemblies, named at full scale. */
  bands?: readonly Band[];
  /** A row's labels (the row lit or in focus). */
  labels?: boolean;
  /** Every candidate drawn (full), not the best six. */
  allCandidates?: boolean;
  /** The candidate drawn strong (its place in the api's `candidates`). */
  strongCandidate?: number | null;
  /** The answer's shared highlight: its lit step rings its knot, its lit candidate is drawn strong. */
  highlight?: Highlight;
  /** A row on a plate draws on the plate's shared rule (`plateRule`) and without a rule of its own. */
  shared?: PlateRule;
  /** The rule starts at the plate's gutter (full: always; a row beside its id and kind in the gutter). */
  gutter?: boolean;
  /** The drawing in the context's ink (a case in the palette not in hand), or receding (another row pointed at). */
  tone?: "ink" | "context";
  dimmed?: boolean;
  /** When the pen draws it (none: it stands drawn). */
  pen?: PenStart;
  penKey?: string;
  onPen?: (pen: PenControl | null) => void;
  svgRef?: (element: SVGSVGElement | null) => void;
  /** The view transition's name the drawing carries while it is on the page (`path`: the drawing an example's sketch
   *  grows into, lib/router.ts). */
  viewName?: ViewName;
  /** The image's accessible name (a miniature); none: hidden from a screen reader, its words beside it. */
  label?: string;
  /** One tab stop whose arrow keys go along the walk, each knot named; pointing at a knot or focusing it shows its
   *  reading as a hint (a press does nothing more). A drawing inside a link is never interactive. */
  interactive?: boolean;
  /** Told of a knot pointed at or focused (null: none any more), so that the page lights what belongs to it. */
  onStep?: (event: PathStepEvent | null) => void;
  /** Where the page names a split's or merge's other ids (its loose ends name none), said in that knot's name and hint
   *  ("Each is named in words."). */
  othersNamed?: string;
  className?: string;
}

/** The screen's pixel ratio, followed as it changes (a window moved to another screen, a zoom). */
function useDevicePixelRatio(): number {
  const subscribe = useCallback((tell: () => void) => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return () => undefined;
    let media: MediaQueryList | null = null;
    const watch = () => {
      media?.removeEventListener("change", onChange);
      media = window.matchMedia(`(resolution: ${String(window.devicePixelRatio)}dppx)`);
      media.addEventListener("change", onChange);
    };
    const onChange = () => {
      watch();
      tell();
    };
    watch();
    return () => media?.removeEventListener("change", onChange);
  }, []);
  return useSyncExternalStore(
    subscribe,
    () => (typeof window === "undefined" ? 1 : window.devicePixelRatio || 1),
    () => 1,
  );
}

/** The colour of the surface a drawing stands on: the first opaque background behind it. */
function groundBehind(element: Element): string | null {
  for (let e = element.parentElement; e; e = e.parentElement) {
    const color = getComputedStyle(e).backgroundColor;
    const alpha = /rgba?\(([^)]+)\)/
      .exec(color)?.[1]
      ?.split(/[\s,/]+/)
      .filter(Boolean)[3];
    if (color && color !== "transparent" && (alpha === undefined || Number(alpha) >= 1)) return color;
  }
  return null;
}

/** The drawing's ground (DESIGN.md, "The path drawing", the ground): its halos and open marks take the colour of the
 *  surface it stands on, read from the page behind it (`--fig-ground` on its own root), again when the theme changes;
 *  no caller sets it. */
function useGround(ref: React.RefObject<SVGSVGElement | null>, layout: PathLayout | null): void {
  useLayoutEffect(() => {
    const svg = ref.current;
    if (!svg || typeof getComputedStyle !== "function") return;
    const read = () => {
      const ground = groundBehind(svg);
      if (ground) svg.style.setProperty("--fig-ground", ground);
    };
    read();
    const observer = typeof MutationObserver === "function" ? new MutationObserver(read) : null;
    observer?.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme", "class"] });
    const media = typeof window.matchMedia === "function" ? window.matchMedia("(prefers-color-scheme: dark)") : null;
    media?.addEventListener("change", read);
    return () => {
      observer?.disconnect();
      media?.removeEventListener("change", read);
    };
  }, [ref, layout]);
}

/** A knot's name for a screen reader: its step in Ensembl's terms, or the release read and the answer. */
function knotName(
  lineage: Lineage,
  vocabulary: Vocabulary,
  knot: DrawnKnot,
  othersNamed?: string,
  bands?: readonly Band[],
): string {
  // An assembly by the name the graph gives it, as its hairline writes it.
  const named = (n: number) => bands?.find((b) => b.assembly === n)?.name ?? `assembly ${String(n)}`;
  const k = knot.source;
  const held = heldStep(lineage, k);
  const step = held !== undefined ? lineage.steps[held] : undefined;
  const lane = lineage.lanes[k.lane]?.label ?? "";
  switch (k.kind) {
    case "read":
    case "read-external":
      return `Read at release ${String(lineage.read)}: ${k.name ?? lane}${k.kind === "read-external" ? ", through another database" : ""}, as ${lane}.`;
    case "answer":
    case "answer-external":
      return `The answer at release ${String(lineage.answered)}: ${k.name ?? lane}.`;
    case "no-answer":
      return `No id to answer with at release ${String(lineage.answered)}.`;
    default:
      return step
        ? `${stepSentence(step, vocabulary, {
            backward: lineage.back,
            assembly: k.crossing ? [named(k.crossing[0]), named(k.crossing[1])] : null,
          })}${othersNamed && (k.splits || k.merges) ? ` ${othersNamed}` : ""}`
        : lane;
  }
}

/** The step a knot stands for: its first; the end a link leaves holds none and stands for its other end's step. */
function heldStep(lineage: Lineage, k: LineageKnot): number | undefined {
  return (
    k.steps[0] ??
    (k.bridge === null ? undefined : lineage.knots.find((o) => o !== k && o.bridge === k.bridge)?.steps[0])
  );
}

/** The layout of a drawing for its props and the screen's pixel ratio. */
function useLayout(
  lineage: Lineage | null,
  {
    result,
    life,
    scale,
    width,
    height,
    bands,
    labels,
    allCandidates = false,
    shared,
    gutter = scale === "full",
  }: PathDrawingProps,
  dpr: number,
): PathLayout | null {
  const span = ruleSpan(width);
  const x0 = scale === "mini" ? undefined : gutter ? span.x0 : 0;
  const x1 = scale === "mini" ? undefined : span.x1;
  return useMemo(() => {
    if (!lineage) {
      // A gene that answers nothing: its life in miniature, where the answer or the page gives it.
      const lived = scale === "mini" ? (life ?? lifeOf(result)) : null;
      return lived
        ? layoutLife(lived, readRelease(result), result.to_release, {
            width,
            dpr,
            ...(height !== undefined ? { height } : {}),
          })
        : null;
    }
    const options: LayoutOptions = {
      scale,
      width: scale === "mini" ? Math.max(96, width) : width,
      labels: labels === true,
      allCandidates,
      dpr,
    };
    if (height !== undefined) options.height = height;
    if (x0 !== undefined && x1 !== undefined) Object.assign(options, { x0, x1 });
    if (bands) options.bands = bands;
    if (shared) Object.assign(options, { shared, rule: false });
    // A full drawing runs down the page where it does not fit across its frame (a phone's frame always).
    return scale === "full" ? layoutFull(lineage, options) : layoutPath(lineage, options);
  }, [lineage, result, life, scale, width, height, x0, x1, labels, bands, allCandidates, shared, dpr]);
}

/** The answer's shared highlight, read (its step is a step of the api's path; its candidate a place in `candidates`). */
function useHighlight(highlight: Highlight | undefined): { step: number | null; candidate: number | null } {
  const subscribe = highlight?.subscribe ?? noSubscribe;
  const step = useSyncExternalStore(
    subscribe,
    () => highlight?.step() ?? null,
    () => null,
  );
  const candidate = useSyncExternalStore(
    subscribe,
    () => highlight?.candidate() ?? null,
    () => null,
  );
  return { step, candidate };
}

/** How long a hint stays after the pointer leaves the drawing, so that it can reach the hint. */
const HINT_LEAVE_MS = 160;

/** The knot in focus and the knot pointed at, the keyboard along the walk, and the hint they show. A knot the keyboard
 *  moves to is brought into the window (a phone's drawing runs down past it), so that it and its hint are seen. */
function useKnots(
  count: number,
  tell: (i: number | null, how: PathStepEvent["how"]) => void,
  knotAt: (i: number) => Element | null,
) {
  const [focusAt, setFocus] = useState<number | null>(null);
  const [pointed, setPointed] = useState<number | null>(null);
  const [hidden, setHidden] = useState(false);
  const focus = focusAt !== null && focusAt < count ? focusAt : null;
  const onKey = (event: KeyboardEvent) => {
    if (event.key === "Escape") {
      setHidden(true);
      return;
    }
    const steps: Record<string, (at: number) => number> = {
      ArrowRight: (at) => at + 1,
      ArrowDown: (at) => at + 1,
      ArrowLeft: (at) => at - 1,
      ArrowUp: (at) => at - 1,
      Home: () => 0,
      End: () => count - 1,
    };
    const move = steps[event.key];
    if (!move || !count) return;
    event.preventDefault();
    const next = Math.min(count - 1, Math.max(0, move(focus ?? -1)));
    setFocus(next);
    setHidden(false);
    tell(next, "focus");
    const knot = knotAt(next);
    if (typeof knot?.scrollIntoView === "function") knot.scrollIntoView({ block: "nearest", inline: "nearest" });
    // Its hint, drawn on the next frame beside the knot, is brought in too (it may stand past the window's edge).
    if (knot && typeof window.requestAnimationFrame === "function")
      window.requestAnimationFrame(() => {
        const hint = knot.closest(".pd-frame")?.querySelector(".pd-hint");
        if (typeof hint?.scrollIntoView === "function") hint.scrollIntoView({ block: "nearest", inline: "nearest" });
      });
  };
  // Leaving the drawing clears its hint a moment later, so that the pointer can move onto the hint (WCAG 1.4.13).
  const timer = useRef<number | null>(null);
  const stay = () => {
    if (timer.current !== null) window.clearTimeout(timer.current);
    timer.current = null;
  };
  const point = (i: number | null) => {
    stay();
    setPointed(i);
    setHidden(false);
    tell(i, "point");
  };
  const leave = () => {
    stay();
    timer.current = window.setTimeout(() => {
      timer.current = null;
      point(null);
    }, HINT_LEAVE_MS);
  };
  useEffect(() => stay, []);
  const blur = () => {
    setFocus(null);
  };
  const hinted = hidden ? null : (pointed ?? focus);
  // Escape hides a hint wherever the focus is (WCAG 1.4.13); it shows again on the next pointing or key.
  useEffect(() => {
    if (hinted === null) return;
    const onEscape = (event: globalThis.KeyboardEvent) => {
      if (event.key === "Escape") setHidden(true);
    };
    document.addEventListener("keydown", onEscape);
    return () => {
      document.removeEventListener("keydown", onEscape);
    };
  }, [hinted]);
  return { focus, pointed, hinted, onKey, point, blur, leave, stay };
}

/** The pen of a drawing (usePen.ts): drawn once a key, told to the page (`onPen`). */
function usePathPen(own: React.RefObject<SVGSVGElement | null>, props: PathDrawingProps, drawn: boolean): void {
  const { result, scale, pen, penKey, onPen } = props;
  const key =
    penKey ??
    `path|${scale}|${result.query_id}|${result.read_at ? `${String(result.read_at.first)}-${String(result.read_at.last)}` : "none"}|${String(result.to_release)}`;
  const control = usePen(own, { key: pen && drawn ? key : null, start: pen ?? "call" });
  useLayoutEffect(() => {
    if (!onPen) return;
    onPen(control);
    return () => {
      onPen(null);
    };
  }, [onPen, control]);
}

/** A row that can be lit (its labels written over its marks) keeps the room of its lit form at rest too, its marks
 *  where the lit form has them (the room its labels take is above them), so that lighting it moves nothing: the
 *  drawing's height (`room`) and how far its marks stand under its top at rest (`above`). */
function useLitRoom(
  lineage: Lineage | null,
  props: PathDrawingProps,
  dpr: number,
  layout: PathLayout | null,
): { room: number; above: number } {
  const litable = props.scale === "row" && props.labels !== undefined;
  const lit = useLayout(litable ? lineage : null, { ...props, labels: true }, dpr);
  const height = layout?.height ?? 0;
  const room = Math.max(height, lit?.height ?? 0);
  return { room, above: room - height };
}

export function PathDrawing(props: PathDrawingProps) {
  const { result, scale, width, highlight, tone = "ink", dimmed = false, svgRef, label } = props;
  const { interactive = false, onStep, strongCandidate = null, className = "" } = props;
  const lineage = useMemo(() => lineageOf(result), [result]);
  const vocabulary = useVocabulary();
  const dpr = useDevicePixelRatio();
  const layout = useLayout(lineage, props, dpr);
  const { room, above } = useLitRoom(lineage, props, dpr, layout);
  const own = useRef<SVGSVGElement | null>(null);
  usePathPen(own, props, layout !== null);
  useGround(own, layout);
  const named = useViewName(props.viewName ?? "path", props.viewName !== undefined);
  const years = useYearRow(layout?.rule?.releases ?? NO_RELEASES, width);
  const lit = useHighlight(highlight);
  const apiSteps = useMemo(() => bestSteps(result), [result]);
  const knots = layout?.knots ?? NO_KNOTS;
  const tell = (i: number | null, how: PathStepEvent["how"]) => {
    const k = i === null ? undefined : knots[i];
    if (!onStep || !lineage) return;
    onStep(
      k
        ? {
            knot: k.key,
            step: apiSteps[heldStep(lineage, k.source) ?? -1] ?? null,
            how,
            text: knotName(lineage, vocabulary, k, props.othersNamed, props.bands),
          }
        : null,
    );
  };
  const id = `pd-${result.query_id.replace(/[^A-Za-z0-9_-]/g, "_")}-${scale}`;
  const focus = useKnots(knots.length, tell, (i) => document.getElementById(`${id}-k${String(i)}`));
  // A miniature whose box is too small for its marks to stand apart is not drawn.
  if (!layout || (scale === "mini" && layout.tight)) return null;
  const drawn = lineage ?? NO_LINEAGE;
  const ringed = ringedKnots(knots, [focus.focus, focus.pointed], lit.step, apiSteps);
  // The pointer's and the keyboard's ring is the accent's; a step the page lights (Method's act, a row of the words)
  // is ringed in ink, so that the two are told apart where both stand.
  const pointer = new Set([focus.focus, focus.pointed].filter((i): i is number => i !== null));
  const strong = strongCandidate ?? lit.candidate;
  const hint = focus.hinted === null || !interactive ? undefined : knots[focus.hinted];
  const drawing = (
    <svg
      ref={(element) => {
        own.current = element;
        svgRef?.(element);
        return named(element);
      }}
      className={`pd pd--${scale} pd--${tone}${dimmed ? " pd--dimmed" : ""} ${className}`}
      width={layout.width}
      height={room}
      viewBox={`0 ${f(-above)} ${f(layout.width)} ${f(room)}`}
      {...svgRole({ label, interactive, id, focus: focus.focus, hinted: hint !== undefined, query: result.query_id })}
      onKeyDown={interactive ? focus.onKey : undefined}
      onBlur={interactive ? focus.blur : undefined}
      onPointerLeave={interactive ? focus.leave : undefined}
      data-scale={scale}
    >
      <g>
        <Context layout={layout} years={years} strong={strong} />
        <Walk layout={layout} lineage={drawn} />
        <Knots
          layout={layout}
          lineage={drawn}
          id={id}
          interactive={interactive}
          point={focus.point}
          othersNamed={props.othersNamed}
          bands={props.bands}
          vocabulary={vocabulary}
        />
        <Texts layout={layout} />
        {[...ringed].map((i) => {
          const k = knots[i];
          return k ? (
            <circle
              key={`ring-${k.key}`}
              className={pointer.has(i) ? "pd-ring" : "pd-ring pd-ring--lit"}
              cx={f(k.x)}
              cy={f(k.y)}
              r={f(ringR(k))}
            />
          ) : null;
        })}
        {layout.track ? <path className="pd-track" d={layout.track} {...penRole("track")} /> : null}
        <Pen />
      </g>
    </svg>
  );
  if (!interactive) return drawing;
  return (
    <div className="pd-frame">
      {drawing}
      {hint ? (
        <div
          className="fig-note pd-hint"
          role="tooltip"
          id={`${id}-hint`}
          style={hintPlace(hint, layout)}
          onPointerEnter={focus.stay}
          onPointerLeave={focus.leave}
        >
          {knotName(drawn, vocabulary, hint, props.othersNamed, props.bands)}
        </div>
      ) : null}
    </div>
  );
}

/** The drawing's role for a screen reader: an image named by `label`, a group whose arrow keys go along the walk
 *  (interactive), or hidden where its words stand beside it. */
function svgRole({
  label,
  interactive,
  id,
  focus,
  hinted,
  query,
}: {
  label: string | undefined;
  interactive: boolean;
  id: string;
  focus: number | null;
  hinted: boolean;
  query: string;
}) {
  if (!interactive)
    return label === undefined
      ? { "aria-hidden": "true" as const, focusable: "false" as const }
      : { role: "img", "aria-label": label, focusable: "false" as const };
  return {
    role: "group",
    "aria-label": label ?? `The path of ${query}; the arrow keys go along it.`,
    "aria-activedescendant": focus === null ? undefined : `${id}-k${String(focus)}`,
    "aria-describedby": hinted ? `${id}-hint` : undefined,
    tabIndex: 0,
    focusable: "true" as const,
  };
}

/** The api's index of each step of the best path (`journeySteps`' places), to read the answer's shared highlight. */
function bestSteps(result: ConversionResult): number[] {
  const best = result.candidates.find((c) => c.best);
  return best ? [...best.path, ...best.final_path] : [];
}

/** The knots ringed: in focus, pointed at, and those that hold the step the answer's highlight lights. */
function ringedKnots(
  knots: readonly DrawnKnot[],
  held: readonly (number | null)[],
  step: number | null,
  apiSteps: readonly number[],
): Set<number> {
  const out = new Set(held.filter((i): i is number => i !== null));
  if (step !== null) knots.forEach((k, i) => (k.source.steps.some((s) => apiSteps[s] === step) ? out.add(i) : null));
  return out;
}

/** A ring round a knot: its mark's reach and 3 px. */
const ringR = (k: DrawnKnot) => Math.max(k.box.x1 - k.x, k.box.y1 - k.y) + RING_REACH - 0.75;

/** Where a knot's hint stands: off the drawing's marks, so that it covers no knot, fan or label of the walk ahead and
 *  the pointer can go on along it. Across the page, under the drawing's rule at the knot's x; down the page, over the
 *  knot (the walk ahead runs down from it), inside the drawing's width. */
function hintPlace(k: DrawnKnot, layout: PathLayout): { left: number; top: number; width: number; transform?: string } {
  const width = Math.min(280, layout.width - 8);
  const left = Math.max(4, Math.min(layout.width - width - 4, k.x - width / 2));
  if (layout.down) return { left, top: k.box.y0 - 10, width, transform: "translateY(-100%)" };
  return { left, top: layout.height + 4, width };
}

/** The labels that belong to the walk: each appears as the pen passes its place (the rest is the context's, at once). */
const PATH_LABELS = new Set<string>(["lane", "name", "through", "rank", "count", "version"]);

/** The context, drawn first (the pen shows it at once): the assemblies, the rule, the loose ends, the candidates. */
function Context({ layout, years, strong }: { layout: PathLayout; years: readonly YearMark[]; strong: number | null }) {
  // A tie's answers are of the database the best answer is in: their squares take its hue (ink for an Ensembl gene).
  const tieHue = markHue(layout.knots[layout.knots.length - 1]?.kind ?? "answer");
  return (
    <>
      {layout.assemblies.map((a) => (
        <g key={`asm-${f(a.x)}`} className="pd-assembly" {...penRole("context")}>
          {hairlineParts(a).map(([p, q]) =>
            layout.down ? (
              <line key={f(p)} className="fig-band__edge" x1={p} x2={q} y1={a.x} y2={a.x} />
            ) : (
              <line key={f(p)} className="fig-band__edge" x1={a.x} x2={a.x} y1={p} y2={q} />
            ),
          )}
          {a.name ? (
            <text className="fig-band__name" x={f(a.name.x)} y={f(a.name.y)} textAnchor={a.name.anchor}>
              {a.name.text}
            </text>
          ) : null}
        </g>
      ))}
      {layout.rule && layout.elastic ? <Rule rule={layout.rule} el={layout.elastic} years={years} /> : null}
      {layout.down ? <RuleDown rule={layout.down} /> : null}
      {layout.loose.map((l) => (
        // A knot's loose ends appear as the pen reaches the knot, not before.
        <path key={`${l.knot}-${l.side}-${String(l.j)}`} className="pd-loose" d={l.d} {...penRole("label")} />
      ))}
      {layout.candidates.map((c) => (
        <g
          key={`cand-${String(c.index)}`}
          className={`pd-candidate${c.tie ? ` pd-candidate--tie fig-hue--${tieHue}` : ""}${strong === c.index ? " pd-candidate--strong" : ""}`}
          data-candidate={c.index}
          {...penRole("context")}
        >
          <path className="pd-candidate__thread" d={c.d} />
          <rect className="pd-candidate__end" x={f(c.x - 3)} y={f(c.y - 3)} width={6} height={6} />
        </g>
      ))}
    </>
  );
}

/** The walk: its halo (full), its pieces in the walk's order (drawn by the pen), an id lit on the page, the folds. */
function Walk({ layout, lineage }: { layout: PathLayout; lineage: Lineage }) {
  const lit = useLitKey();
  return (
    <>
      {layout.scale === "full"
        ? layout.pieces.map((p) => <path key={`halo-${String(p.order)}`} className="pd-thread-halo" d={p.d} />)
        : null}
      {layout.pieces.map((p) => (
        <path
          key={`piece-${String(p.order)}`}
          className={`${p.dashed ? "pd-bridge" : "pd-thread"}${p.strong ? " pd-thread--strong" : ""}`}
          d={p.d}
          {...penRole("path", p.order)}
        />
      ))}
      {layout.lanes.map((l, i) => {
        const laneId = lineage.lanes[i]?.id;
        if (!laneId || lit !== litKey(laneId)) return null;
        return <line key={`lit-${laneId}`} className="pd-lit" x1={l.x0} x2={l.x1} y1={l.y} y2={l.y} data-lit="" />;
      })}
      {layout.folds.flatMap((fo) =>
        fo.quiet.map((y) =>
          layout.down ? (
            <line
              key={`gap-${String(fo.a)}-${f(y)}`}
              className="pd-fold__halo"
              x1={y}
              x2={y}
              y1={fo.x - 3}
              y2={fo.x + 3}
            />
          ) : (
            <line
              key={`gap-${String(fo.a)}-${f(y)}`}
              className="pd-fold__halo"
              x1={fo.x - 3}
              x2={fo.x + 3}
              y1={y}
              y2={y}
            />
          ),
        ),
      )}
      {layout.folds.flatMap((fo) =>
        fo.ys.map((y) =>
          layout.down ? (
            <g key={`fold-${String(fo.a)}-${f(y)}`} className="pd-fold" {...penRole("label")}>
              <line className="pd-fold__halo" x1={y} x2={y} y1={fo.x - 3} y2={fo.x + 3} />
              <path
                className="pd-fold__mark"
                d={`M${f(y - 4)},${f(fo.x - 2)}L${f(y + 4)},${f(fo.x - 6)}M${f(y - 4)},${f(fo.x + 6)}L${f(y + 4)},${f(fo.x + 2)}`}
              />
            </g>
          ) : (
            <g key={`fold-${String(fo.a)}-${f(y)}`} className="pd-fold" {...penRole("label")}>
              <line className="pd-fold__halo" x1={fo.x - 3} x2={fo.x + 3} y1={y} y2={y} />
              <path
                className="pd-fold__mark"
                d={`M${f(fo.x - 6)},${f(y + 4)}L${f(fo.x - 2)},${f(y - 4)}M${f(fo.x + 2)},${f(y + 4)}L${f(fo.x + 6)},${f(y - 4)}`}
              />
            </g>
          ),
        ),
      )}
    </>
  );
}

/** The rule of a drawing that runs down the page: at the left, its numbers at its left. */
function RuleDown({ rule }: { rule: DownRule }) {
  const { dates } = useReleaseDates();
  return (
    <g className="fig-axis pd-rule" aria-hidden="true" {...penRole("context")}>
      {rule.parts.map(([a, b]) => (
        <line key={`part-${f(a)}`} className="fig-axis__line" x1={rule.x} x2={rule.x} y1={a} y2={b} />
      ))}
      {rule.ticks.map((t) => (
        <line
          key={`tick-${f(t.y)}`}
          className="fig-axis__tick"
          x1={rule.x - (t.long ? 6 : 3)}
          x2={rule.x}
          y1={t.y}
          y2={t.y}
        />
      ))}
      {rule.folds.map((m) => (
        <path
          key={`fold-${f(m.y)}`}
          className="pd-fold__mark"
          d={`M${f(rule.x - 4)},${f(m.y - 2)}L${f(rule.x + 4)},${f(m.y - 6)}M${f(rule.x - 4)},${f(m.y + 6)}L${f(rule.x + 4)},${f(m.y + 2)}`}
        />
      ))}
      {rule.numbers.map((n) => (
        <text key={n.key} className="fig-axis__label" x={f(n.x)} y={f(n.y)} textAnchor="end">
          {n.text}
        </text>
      ))}
      {rule.years.map((y) => {
        const year = dates.get(y.release)?.year;
        return year === undefined ? null : (
          <text key={`year-${String(y.release)}`} className="fig-axis__year" x={f(y.x)} y={f(y.y)}>
            {year}
          </text>
        );
      })}
    </g>
  );
}

/** The knots: each its mark, tied by the pen; in an interactive drawing named, and a hint where pointed at. */
function Knots({
  layout,
  lineage,
  id,
  interactive,
  point,
  othersNamed,
  bands,
  vocabulary,
}: {
  layout: PathLayout;
  lineage: Lineage;
  id: string;
  interactive: boolean;
  point: (i: number | null) => void;
  othersNamed: string | undefined;
  bands: readonly Band[] | undefined;
  vocabulary: Vocabulary;
}) {
  return (
    <>
      {layout.knots.map((k, i) => (
        <g
          key={k.key}
          id={interactive ? `${id}-k${String(i)}` : undefined}
          className="pd-knot"
          data-knot={k.key}
          data-step={k.source.steps[0]}
          data-steps={k.source.steps.join(" ")}
          role={interactive ? "img" : undefined}
          aria-label={interactive ? knotName(lineage, vocabulary, k, othersNamed, bands) : undefined}
          onPointerEnter={interactive ? () => point(i) : undefined}
        >
          {interactive ? (
            <rect
              className="fig-hit"
              x={k.box.x0 - 4}
              y={k.box.y0 - 4}
              width={k.box.x1 - k.box.x0 + 8}
              height={k.box.y1 - k.box.y0 + 8}
            />
          ) : null}
          <Mark
            kind={k.kind}
            x={k.x}
            y={k.y}
            scale={layout.scale}
            angle={k.angle}
            framed={k.framed}
            loopHalf={k.loopHalf}
            down={layout.down !== null}
            pen={penRole("knot")}
          />
        </g>
      ))}
    </>
  );
}

/** The labels, each in its role's ink, over a halo of the ground. */
function Texts({ layout }: { layout: PathLayout }) {
  return (
    <>
      {layout.labels.map((l) => (
        <text
          key={l.key}
          className={`fig-text pd-label pd-label--${l.role}${l.face === "sans" ? " fig-text--sans" : ""}${l.strong ? " fig-text--strong" : ""}`}
          x={f(l.x)}
          y={f(l.y)}
          textAnchor={l.anchor}
          {...penRole(PATH_LABELS.has(l.role) ? "label" : "context")}
        >
          {l.text}
        </text>
      ))}
    </>
  );
}

const NO_KNOTS: readonly DrawnKnot[] = [];

/** The lineage of a drawing of a life (no path): nothing to name. */
const NO_LINEAGE: Lineage = {
  query: "",
  read: 0,
  answered: 0,
  back: false,
  first: 0,
  last: 0,
  lanes: [],
  knots: [],
  candidates: [],
  tie: false,
  steps: [],
};
const NO_RELEASES: readonly number[] = [];
const noSubscribe = () => () => undefined;

/** The rule of a plate of rows (lib/path/layout.ts, `plateRule`), drawn once under them: the same rule as a full
 *  drawing's, the releases read and answered of no one row marked. Its height is `PATH_RULE_HEIGHT`. */
export function PathRule({ rule: el, width }: { rule: Elastic; width: number }) {
  const dpr = useDevicePixelRatio();
  const rule = useMemo(() => ruleLayout(null, el, 0.5, true, dpr), [el, dpr]);
  const years = useYearRow(rule.releases, width);
  return (
    // The break's strokes reach 4 px over the rule, past the svg's top: the svg does not clip them.
    <svg
      className="pd-plate-rule"
      width={width}
      height={PATH_RULE_HEIGHT}
      style={{ overflow: "visible" }}
      aria-hidden="true"
      focusable="false"
    >
      <Rule rule={rule} el={el} years={years} />
    </svg>
  );
}

/** The height of a plate's rule with its numbers and its row of years, px. */
export const PATH_RULE_HEIGHT = 40;

/** The height of a plate of rows' row of assembly names, px. */
export const PATH_NAMES_HEIGHT = 22;

/** The assemblies' names of a plate of rows, once, over its first row (lib/path/layout.ts, `plateRule`): each at the
 *  head of its hairline by the one rule of the figures' names (`Bands`, `assemblyNames`), the hairline begun under it
 *  at the place the rows draw theirs. */
export function PathNames({ rule: el, bands, width }: { rule: Elastic; bands: readonly Band[]; width: number }) {
  const dpr = useDevicePixelRatio();
  const scale = useMemo(() => {
    // A place between releases (r + 0.5, an assembly's boundary) on the elastic rule, on whole device pixels as the
    // rows draw it.
    const x = (v: number) => {
      const r = Math.floor(v);
      return snap(el.x(r, v - r), 1, dpr);
    };
    return { first: el.first, last: el.last, x0: el.x0, x1: el.x1, x, step: el.pitch, releases: [] as number[] };
  }, [el, dpr]);
  const shown = useMemo(
    () => bands.filter((b) => b.last >= el.first && b.first <= el.last),
    [bands, el.first, el.last],
  );
  if (shown.length < 2) return null;
  return (
    <svg
      className="pd-plate-names"
      width={width}
      height={PATH_NAMES_HEIGHT}
      style={{ display: "block" }}
      aria-hidden="true"
      focusable="false"
    >
      <Bands bands={[...shown]} scale={scale} top={0} bottom={PATH_NAMES_HEIGHT} labels ranges={false} />
    </svg>
  );
}

/** A drawing's rule: the hairline cut at its folds, a tick a busy release, its numbers, the folds' marks and counts,
 *  the row of years. */
function Rule({
  rule,
  el,
  years,
}: {
  rule: DrawnRule;
  el: Elastic;
  years: readonly { release: number; year: number }[];
}) {
  const yearsPlaced = years.length ? placeYears(years, (r) => el.x(r, 0), [el.x0, el.x1]) : null;
  return (
    <g className="fig-axis pd-rule" aria-hidden="true" {...penRole("context")}>
      {rule.parts.map(([a, b]) => (
        <line key={`part-${f(a)}`} className="fig-axis__line" x1={a} x2={b} y1={rule.y} y2={rule.y} />
      ))}
      {rule.ticks.map((t) => (
        <line
          key={`tick-${f(t.x)}`}
          className="fig-axis__tick"
          x1={t.x}
          x2={t.x}
          y1={rule.y}
          y2={rule.y + (t.long ? 6 : 3)}
        />
      ))}
      {rule.folds.map((m) => (
        <g key={`fold-${f(m.x)}`}>
          <path
            className="pd-fold__mark"
            d={`M${f(m.x - 6)},${f(rule.y + 4)}L${f(m.x - 2)},${f(rule.y - 4)}M${f(m.x + 2)},${f(rule.y + 4)}L${f(m.x + 6)},${f(rule.y - 4)}`}
          />
          {m.count ? (
            <text className="fig-axis__year" x={f(m.count.x)} y={f(m.count.y)} textAnchor="middle">
              {m.count.text}
            </text>
          ) : null}
        </g>
      ))}
      {rule.numbers.map((n) => (
        <text key={n.key} className="fig-axis__label" x={f(n.x)} y={f(n.y)} textAnchor="middle">
          {n.text}
        </text>
      ))}
      {yearsPlaced
        ? [...yearsPlaced.values()].map((p) => (
            <text key={`year-${p.key}`} className="fig-axis__year" x={f(p.x)} y={f(rule.yearsY)} textAnchor={p.anchor}>
              {p.text}
            </text>
          ))
        : null}
    </g>
  );
}
