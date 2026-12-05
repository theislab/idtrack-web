// The Key of a path drawing (DESIGN.md, "The path drawing", the Key): exactly the marks a drawing holds, each drawn by
// the drawing's own mark at the drawing's own scale and ink, with its name, in the order a path is read. One source
// for the Key of every drawing of one identifier's lineage: a plate passes the entries to its Key (`Plate`'s
// `legend`). An entry with a `glyph` lights its marks in the drawing while it is pointed at (`data-lit-glyph`).
import type { ReactNode } from "react";
import type { LegendEntry } from "../figure/legendEntries";
import type { Glyph } from "../figure/glyph";
import type { ConversionResult } from "../../api/types";
import { layoutLife, layoutPath, type PathLayout, type PathScale } from "../../lib/path/layout";
import { lifeOf, lineageOf, type KnotKind } from "../../lib/path/lineage";
import { ruleSpan } from "../figure/gutter";
import { readRelease } from "../../lib/values";
import type { Band } from "../figure/releases";
import { curve } from "../../lib/path/geometry";
import { Mark } from "./marks";
import { capitalized, NO_VOCABULARY, titleOf, type Vocabulary } from "../../lib/vocabulary";

/** An entry of a path drawing's Key: its swatch is the drawing's mark at the drawing's scale. */
export type PathKeyEntry = LegendEntry & { swatch: ReactNode };

const W = 30;
const H = 16;

/** A swatch of the Key: the drawing's own marks at its scale, in its classes. */
function swatch(scale: PathScale, children: ReactNode): ReactNode {
  return (
    <svg
      className={`fig-swatch pd pd--${scale}`}
      width={W}
      height={H}
      viewBox={`0 0 ${String(W)} ${String(H)}`}
      aria-hidden="true"
      focusable="false"
    >
      {children}
    </svg>
  );
}

/** A mark on its thread, as the drawing draws it (also a list of the kinds of step: Method's terms). */
export function onThread(kind: KnotKind, scale: PathScale, { framed = false, thread = true } = {}) {
  return swatch(
    scale,
    <>
      {thread ? (
        <path
          className={`pd-thread${scale === "full" ? " pd-thread--strong" : ""}`}
          d={`M2,${String(kind === "loop" ? 12 : 8)}H28`}
        />
      ) : null}
      <Mark kind={kind} x={15} y={kind === "loop" ? 12 : 8} scale={scale} framed={framed} loopHalf={4} />
    </>,
  );
}

/** A kind of history step as the full drawing draws it, with what tells it apart: a new version's tick on a level
 *  thread; a replacement's tick across the curve that parts the old id from the new; a split's disc with the other
 *  ids parting after it, a merge's with them meeting before it, both for a split and merge; a re-mapping's arc. */
export function stepFigure(code: string): ReactNode {
  const [w, h, y] = [44, 24, 12];
  const thread = (d: string) => <path className="pd-thread pd-thread--strong" d={d} />;
  const loose = (d: string) => <path className="pd-loose" d={d} />;
  const parting = `M2,${String(y)}${curve(22, y, 32, 4)}H42`;
  const meeting = `M2,20H12${curve(12, 20, 22, y)}`;
  let body: ReactNode = null;
  switch (code) {
    case "new_version":
      body = (
        <>
          {thread(`M2,${String(y)}H42`)}
          <Mark kind="version" x={22} y={y} scale="full" />
        </>
      );
      break;
    case "replaced":
      body = (
        <>
          {thread(`M2,6H12${curve(12, 6, 32, 18)}H42`)}
          <Mark kind="replacement" x={22} y={12} scale="full" angle={Math.atan2(1.5 * 12, 20)} />
        </>
      );
      break;
    case "split":
    case "merge":
    case "split_and_merge":
      body = (
        <>
          {code !== "merge" ? loose(parting.replace(`M2,${String(y)}`, `M22,${String(y)}`)) : null}
          {code !== "split" ? loose(meeting) : null}
          {thread(`M2,${String(y)}H42`)}
          <Mark kind="event" x={22} y={y} scale="full" />
        </>
      );
      break;
    case "self_loop":
      body = (
        <>
          {thread(`M2,16H42`)}
          <Mark kind="loop" x={22} y={16} scale="full" loopHalf={4} />
        </>
      );
      break;
    default:
      return null;
  }
  return (
    <svg
      className="fig-swatch pd pd--full"
      width={w}
      height={h}
      viewBox={`0 0 ${String(w)} ${String(h)}`}
      aria-hidden="true"
      focusable="false"
    >
      {body}
    </svg>
  );
}

interface Present {
  /** The kinds of the knots drawn plain; a framed knot is drawn (and named) as the step across an assembly change. */
  kinds: Set<KnotKind>;
  /** The reasons of the steps each kind of knot stands for (codes of the api's `step_reasons`), in the order met. */
  reasons: Map<KnotKind, Set<string>>;
  framed: boolean;
  /** The kind of the first framed knot, drawn in the crossing's swatch. */
  framedKind: KnotKind | null;
  loose: boolean;
  assemblies: boolean;
  folds: boolean;
  candidates: boolean;
  ties: boolean;
  caps: boolean;
}

function presentIn(layouts: readonly PathLayout[]): Present {
  const p: Present = {
    kinds: new Set(),
    reasons: new Map(),
    framed: false,
    framedKind: null,
    loose: false,
    assemblies: false,
    folds: false,
    candidates: false,
    ties: false,
    caps: false,
  };
  for (const l of layouts) {
    for (const k of l.knots) {
      if (k.framed) {
        p.framed = true;
        p.framedKind ??= k.kind;
      } else p.kinds.add(k.kind);
      const set = p.reasons.get(k.kind) ?? new Set<string>();
      for (const r of k.source.reasons) set.add(r);
      p.reasons.set(k.kind, set);
    }
    if (l.loose.length) p.loose = true;
    if (l.assemblies.length) p.assemblies = true;
    if (l.folds.length || l.rule?.folds.length) p.folds = true;
    if (l.candidates.some((c) => !c.tie)) p.candidates = true;
    if (l.candidates.some((c) => c.tie)) p.ties = true;
    if (l.pieces.some((x) => x.cap)) p.caps = true;
  }
  return p;
}

/** The Key of one or more drawings on one plate: the marks they hold, in the order a path is read. A mark that stands
 *  for steps of the api's codes is named by those steps' titles in the vocabulary (`step_reasons`, `step_kinds`). */
export function pathKey(layouts: readonly PathLayout[], vocabulary: Vocabulary = NO_VOCABULARY): PathKeyEntry[] {
  const scale = layouts[0]?.scale ?? "full";
  const p = presentIn(layouts);
  // The titles of the reasons drawn by some kinds of knot (or of the codes given where none is drawn), joined.
  const titles = (kinds: readonly KnotKind[], codes: readonly string[], join = ", ") => {
    const drawn = kinds.flatMap((k) => [...(p.reasons.get(k) ?? [])]);
    const shown = [...new Set(drawn.length ? drawn : codes)];
    return capitalized(shown.map((c) => titleOf(vocabulary, "stepReasons", c)).join(join));
  };
  const out: PathKeyEntry[] = [];
  const add = (key: string, swatch: ReactNode, text: string, glyph?: Glyph) =>
    out.push({ key, swatch, text, ...(glyph ? { glyph } : {}) });
  add(
    "thread",
    swatch(
      scale,
      <path className={`pd-thread${scale === "full" ? " pd-thread--strong" : ""}`} d="M2,4H10C15,4 15,12 20,12H28" />,
    ),
    "A stable gene id, over the releases the path holds it; the path parts where Ensembl's history takes it to another id",
  );
  if (p.kinds.has("read")) add("read", onThread("read", scale), "The release the identifier is read at", "form");
  if (p.kinds.has("read-external"))
    add("read-external", onThread("read-external", scale), "The identifier, read through another database", "read");
  if (p.kinds.has("version") || p.kinds.has("replacement")) {
    const version = titleOf(vocabulary, "stepReasons", "new_version");
    const replaced = titleOf(vocabulary, "stepReasons", "replaced");
    const text = !p.kinds.has("replacement")
      ? capitalized(version)
      : !p.kinds.has("version")
        ? `${capitalized(replaced)}, its tick across the parting`
        : `${capitalized(version)}; ${replaced}, its tick across the parting`;
    add("version", onThread("version", scale), text, "version");
  }
  if (p.kinds.has("event")) {
    const text = titles(["event"], ["split", "merge", "split_and_merge"], " or ");
    add(
      "event",
      onThread("event", scale),
      p.loose ? `${text}; its other ids as thin loose ends, those not drawn counted` : text,
      "event",
    );
  }
  if (p.kinds.has("loop")) add("loop", onThread("loop", scale), titles(["loop"], ["self_loop"]), "loop");
  if (p.framed)
    add(
      "crossing",
      onThread(p.framedKind ?? "event", scale, { framed: true }),
      "A step across a change of assembly, framed",
      "handoff",
    );
  if (p.assemblies)
    add(
      "assembly",
      swatch(scale, <line className="fig-band__edge" x1={15} x2={15} y1={1} y2={15} />),
      "The first release of another genome assembly",
    );
  // A link between two genes: its two ends joined by a dashed curve, named by its steps' titles.
  const link = (kind: "bridge" | "content" | "place", text: string) =>
    add(
      kind,
      swatch(
        scale,
        <>
          <path className="pd-bridge" d="M6,4C15,4 15,12 24,12" />
          <Mark kind={kind} x={6} y={4} scale={scale} />
          <Mark kind={kind} x={24} y={12} scale={scale} />
        </>,
      ),
      text,
      kind,
    );
  if (p.kinds.has("bridge"))
    link(
      "bridge",
      `${capitalized(titleOf(vocabulary, "stepKinds", "shared_identifier"))}: the two genes it joins, the id they carry beside the curve`,
    );
  if (p.kinds.has("content"))
    link("content", `${titles(["content"], ["kept_transcript"])}: the gene read and the gene of the release asked`);
  if (p.kinds.has("place"))
    link("place", `${titles(["place"], ["same_coordinates"])}: the gene read and the gene of the release asked`);
  if (p.folds)
    add(
      "fold",
      swatch(
        scale,
        <>
          <path className="pd-thread" d="M2,8H28" />
          <line className="pd-fold__halo" x1={12} x2={18} y1={8} y2={8} />
          <path className="pd-fold__mark" d="M10,12L14,4M16,12L20,4" />
        </>,
      ),
      "Releases at which nothing drawn happens, folded; the releases on its two sides written",
    );
  if (p.candidates)
    add(
      "candidate",
      swatch(
        scale,
        <>
          <path className="pd-candidate__thread" d="M2,8H24" />
          <rect className="pd-candidate__end" x={21} y={5} width={6} height={6} />
        </>,
      ),
      "Another candidate, with its place in IDTrack's list",
    );
  if (p.ties)
    add(
      "tie",
      swatch(
        scale,
        <g className="pd-candidate pd-candidate--tie">
          <path className="pd-candidate__thread" d="M2,8H24" />
          <rect className="pd-candidate__end" x={21} y={5} width={6} height={6} />
        </g>,
      ),
      "Another best answer, tied (=)",
    );
  if (p.kinds.has("answer")) add("answer", onThread("answer", scale), "The answer, at the release asked", "final");
  if (p.kinds.has("answer-external"))
    add(
      "answer-external",
      onThread("answer-external", scale),
      "The answer in the database asked, at the release asked",
      "final",
    );
  if (p.caps)
    add(
      "cap",
      swatch(
        scale,
        <>
          <path className="pd-thread" d="M2,8H15" />
          <path className="pd-thread" d="M15,4.5V11.5" />
        </>,
      ),
      "The gene's last release: its thread ends under a cap",
    );
  if (p.kinds.has("no-answer"))
    add(
      "no-answer",
      onThread("no-answer", scale, { thread: false }),
      "No id to answer with at the release asked",
      "final",
    );
  return out;
}

/** The Key of the drawings of some answers at a scale, as a plate of the site's widest frame draws them (a plate whose
 *  drawings it has laid out passes them to `pathKey` instead). */
export function pathKeyOf(
  results: readonly ConversionResult[],
  scale: PathScale,
  bands?: readonly Band[],
  vocabulary: Vocabulary = NO_VOCABULARY,
): PathKeyEntry[] {
  return pathKey(layoutsOf(results, scale, bands), vocabulary);
}

/** The Key of an answer's full drawing that also serves its verdict's miniature (which has none of its own): the full
 *  drawing's marks, then those the miniature draws that the full one does not (a new version in a folded quiet run);
 *  a step the full drawing frames as a crossing of assemblies, drawn plain in the miniature, is named by the crossing's
 *  entry. */
export function answerKeyOf(
  result: ConversionResult,
  bands?: readonly Band[],
  vocabulary: Vocabulary = NO_VOCABULARY,
): PathKeyEntry[] {
  const fullLayouts = layoutsOf([result], "full", bands);
  const full = pathKey(fullLayouts, vocabulary);
  const framed = new Set<string>(fullLayouts.flatMap((l) => l.knots.filter((k) => k.framed).map((k) => k.kind)));
  const named = new Set(full.map((e) => e.key));
  return [
    ...full,
    ...pathKeyOf([result], "mini", undefined, vocabulary).filter((e) => !named.has(e.key) && !framed.has(e.key)),
  ];
}

/** The drawings of some answers at a scale, as a plate of the site's widest frame lays them out. */
function layoutsOf(results: readonly ConversionResult[], scale: PathScale, bands?: readonly Band[]): PathLayout[] {
  const width = scale === "full" ? 1232 : scale === "row" ? 1032 : 160;
  const span = ruleSpan(width);
  const layouts = results.flatMap((r) => {
    const lineage = lineageOf(r);
    if (!lineage) {
      // An answer without a path: its gene's life, where the answer holds it.
      const life = scale === "mini" ? lifeOf(r) : null;
      return life ? [layoutLife(life, readRelease(r), r.to_release, { width, height: 28 })] : [];
    }
    return [
      layoutPath(lineage, {
        scale,
        width,
        ...(scale === "full" ? { x0: span.x0, x1: span.x1 } : {}),
        ...(scale === "mini" ? { height: 28 } : {}),
        ...(bands ? { bands } : {}),
      }),
    ];
  });
  return layouts;
}
