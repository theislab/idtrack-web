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
import type { Band } from "../figure/releases";
import { Mark } from "./marks";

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

interface Present {
  /** The kinds of the knots drawn plain; a framed knot is drawn (and named) as the step across an assembly change. */
  kinds: Set<KnotKind>;
  framed: boolean;
  /** The kind of the first framed knot, drawn in the crossing's swatch. */
  framedKind: KnotKind | null;
  loose: boolean;
  assemblies: boolean;
  folds: boolean;
  candidates: boolean;
  ties: boolean;
  bridges: boolean;
  caps: boolean;
}

function presentIn(layouts: readonly PathLayout[]): Present {
  const p: Present = {
    kinds: new Set(),
    framed: false,
    framedKind: null,
    loose: false,
    assemblies: false,
    folds: false,
    candidates: false,
    ties: false,
    bridges: false,
    caps: false,
  };
  for (const l of layouts) {
    for (const k of l.knots) {
      if (k.framed) {
        p.framed = true;
        p.framedKind ??= k.kind;
      } else p.kinds.add(k.kind);
    }
    if (l.loose.length) p.loose = true;
    if (l.assemblies.length) p.assemblies = true;
    if (l.folds.length || l.rule?.folds.length) p.folds = true;
    if (l.candidates.some((c) => !c.tie)) p.candidates = true;
    if (l.candidates.some((c) => c.tie)) p.ties = true;
    if (l.pieces.some((x) => x.dashed)) p.bridges = true;
    if (l.pieces.some((x) => x.cap)) p.caps = true;
  }
  return p;
}

/** The Key of one or more drawings on one plate: the marks they hold, in the order a path is read. */
export function pathKey(layouts: readonly PathLayout[]): PathKeyEntry[] {
  const scale = layouts[0]?.scale ?? "full";
  const p = presentIn(layouts);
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
  if (p.kinds.has("version") || p.kinds.has("replacement"))
    add(
      "version",
      onThread("version", scale),
      "A new version of the gene, or (on a parting) its id replaced by another",
      "version",
    );
  if (p.kinds.has("event"))
    add(
      "event",
      onThread("event", scale),
      p.loose ? "A split or a merge; its other ids as thin loose ends, those not drawn counted" : "A split or a merge",
      "event",
    );
  if (p.kinds.has("loop")) add("loop", onThread("loop", scale), "A re-mapping of the gene to itself", "loop");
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
  if (p.bridges)
    add(
      "bridge",
      swatch(
        scale,
        <>
          <path className="pd-bridge" d="M6,4C15,4 15,12 24,12" />
          <Mark kind="bridge" x={6} y={4} scale={scale} />
          <Mark kind="bridge" x={24} y={12} scale={scale} />
        </>,
      ),
      "A bridge through an id two genes carry: IDTrack's inference, which no record of Ensembl states",
      "bridge",
    );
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
      "Another candidate, with its rank",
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
): PathKeyEntry[] {
  return pathKey(layoutsOf(results, scale, bands));
}

/** The Key of an answer's full drawing that also serves its verdict's miniature (which has none of its own): the full
 *  drawing's marks, then those the miniature draws that the full one does not (a new version in a folded quiet run);
 *  a step the full drawing frames as a crossing of assemblies, drawn plain in the miniature, is named by the crossing's
 *  entry. */
export function answerKeyOf(result: ConversionResult, bands?: readonly Band[]): PathKeyEntry[] {
  const fullLayouts = layoutsOf([result], "full", bands);
  const full = pathKey(fullLayouts);
  const framed = new Set<string>(fullLayouts.flatMap((l) => l.knots.filter((k) => k.framed).map((k) => k.kind)));
  const named = new Set(full.map((e) => e.key));
  return [...full, ...pathKeyOf([result], "mini").filter((e) => !named.has(e.key) && !framed.has(e.key))];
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
      return life ? [layoutLife(life, r.from_release, r.to_release, { width, height: 28 })] : [];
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
