// The section through an organism's gene IDs (DESIGN.md, "Explore"): every release lays down a layer, the gene IDs it
// lists first, the oldest at the ground. Over the ground stands what a release lists, layer on layer; under it lies what
// was listed before and is gone. From the api's count of every gene ID (`GET /organisms/{organism}/layers`), never from
// a sample. An ID that vanishes and comes back stays in its layer: gone while no release lists it, listed again after.
// Pure: an organism's page draws one section with words, Explore a small one for each organism, at one scale.
import type { ReleaseScale } from "../../components/figure/releases";

/** What is read of the api's answer. */
interface Layers {
  releases: readonly number[];
  genes: number;
  layers: readonly { release: number; created: number; listed: readonly number[] }[];
}

export interface Layer {
  release: number;
  /** The gene IDs the release lists first. */
  created: number;
  /** How many of them each release lists (none before the layer's own). */
  listed: readonly number[];
  /** How many of them the last release lists, and how many it does not. */
  now: number;
  gone: number;
}

export interface Section {
  releases: readonly number[];
  /** Every gene ID the releases ever listed. */
  genes: number;
  layers: Layer[];
  /** The gene IDs listed at each release, and those listed before it and not there. */
  listed: number[];
  gone: number[];
}

export function sectionOf({ releases, genes, layers }: Layers): Section {
  const last = releases.length - 1;
  const held = layers.map((layer): Layer => {
    const now = layer.listed[last] ?? 0;
    return { ...layer, now, gone: layer.created - now };
  });
  const upTo = (j: number, count: (layer: Layer) => number) =>
    held.slice(0, j + 1).reduce((sum, layer) => sum + count(layer), 0);
  return {
    releases,
    genes,
    layers: held,
    listed: releases.map((_, j) => upTo(j, (l) => l.listed[j] ?? 0)),
    gone: releases.map((_, j) => upTo(j, (l) => l.created - (l.listed[j] ?? 0))),
  };
}

// ---------------------------------------------------------------------------------------------------------------------
// The drawing.

/** An edge of the drawing, by the place of its release: its height at every release from there on. */
type Edge = readonly number[];

export interface SectionLayout {
  scale: ReleaseScale;
  /** From the section's first release to its last. */
  x0: number;
  x1: number;
  /** The line between what is listed and what is gone. */
  ground: number;
  height: number;
  /** The outer edges: all that is listed, and all that is gone. */
  listed: string;
  gone: string;
  /** The edges between the layers, a line for each layer thick enough to have one. */
  between: { release: number; d: string }[];
  /** The area of each layer, over the ground and under it (empty: it has none). */
  areas: { listed: string; gone: string }[];
  /** The span of a layer at a release, from its upper edge to its lower. */
  spanAt: (layer: number, at: number) => { top: number; bottom: number };
}

/** The least height at which a layer has an edge of its own (CSS px): under it, its edge is its neighbour's. */
const LEAST = 0.35;

const written = (v: number) => String(Math.round(v * 100) / 100);

export interface SectionOptions {
  /** The rule's scale; a section may have fewer releases than the rule. */
  scale: ReleaseScale;
  /** The height of a gene ID (CSS px), and the room kept over the highest edge. */
  perId: number;
  head?: number;
  /** Puts an edge on the screen's whole pixels. */
  crisp?: (y: number) => number;
}

/** The section on a rule: an edge is level over a release and steps between two. */
export function layoutSection(
  section: Section,
  { scale, perId, head = 0, crisp = (y) => y }: SectionOptions,
): SectionLayout {
  const { releases, layers } = section;
  const n = releases.length;
  const half = scale.step / 2;
  const left = releases.map((r) => crisp(scale.x(r) - half));
  const right = crisp(scale.x(releases[n - 1] ?? scale.last) + half);
  const ground = crisp(head + Math.max(0, ...section.listed) * perId);
  const over: Edge[] = [];
  const under: Edge[] = [];
  let below: Edge = releases.map(() => ground);
  let above: Edge = below;
  const heights = (edge: Edge, sign: 1 | -1, count: (j: number) => number) =>
    edge.map((y, j) => y + sign * count(j) * perId);
  layers.forEach((layer, i) => {
    const had = (j: number) => (j < i ? 0 : layer.created);
    const has = (j: number) => (j < i ? 0 : (layer.listed[j] ?? 0));
    below = heights(below, -1, has);
    above = heights(above, 1, (j) => had(j) - has(j));
    over.push(below);
    under.push(above);
  });
  const flat: Edge = releases.map(() => ground);
  /** The steps of an edge from a release on, after `move`. */
  const steps = (edge: Edge, from: number, move: string): string => {
    let y = crisp(edge[from] ?? ground);
    let d = `${move}${written(left[from] ?? 0)},${written(y)}`;
    for (let j = from + 1; j < n; j++) {
      const next = crisp(edge[j] ?? ground);
      if (next !== y) d += `H${written(left[j] ?? 0)}V${written(next)}`;
      y = next;
    }
    return `${d}H${written(right)}`;
  };
  /** The same steps from the last release back. */
  const back = (edge: Edge, from: number): string => {
    let d = "";
    for (let j = n - 1; j >= from; j--) d += `V${written(crisp(edge[j] ?? ground))}H${written(left[j] ?? 0)}`;
    return `${d}Z`;
  };
  const areaOf = (upper: Edge, lower: Edge, from: number): string =>
    upper.some((y, j) => j >= from && (lower[j] ?? y) - y > 0) ? steps(upper, from, "M") + back(lower, from) : "";
  const thick = (a: Edge, b: Edge) => a.some((y, j) => Math.abs((b[j] ?? y) - y) >= LEAST);
  const between: SectionLayout["between"] = [];
  layers.forEach(({ release }, i) => {
    const [upper, lower] = [over[i] ?? flat, under[i] ?? flat];
    if (thick(upper, over[i - 1] ?? flat)) between.push({ release, d: steps(upper, i, "M") });
    if (thick(lower, under[i - 1] ?? flat)) between.push({ release, d: steps(lower, i, "M") });
  });
  return {
    scale,
    x0: left[0] ?? scale.x0,
    x1: right,
    ground,
    height: ground + Math.max(0, ...section.gone) * perId,
    listed: steps(over[n - 1] ?? flat, 0, "M"),
    gone: steps(under[n - 1] ?? flat, 0, "M"),
    between,
    areas: layers.map((_, i) => ({
      listed: areaOf(over[i] ?? flat, over[i - 1] ?? flat, i),
      gone: areaOf(under[i - 1] ?? flat, under[i] ?? flat, i),
    })),
    spanAt: (layer, at) => ({ top: over[layer]?.[at] ?? ground, bottom: (over[layer - 1] ?? flat)[at] ?? ground }),
  };
}

// ---------------------------------------------------------------------------------------------------------------------
// The words on the layers.

export interface LayerWords {
  release: number;
  text: string;
  /** Where the words end, and their middle line. */
  x: number;
  y: number;
}

/** The height of words of 13.5 px (they have capitals and figures, and no letter under the line), and their distance to
 *  the drawing's edge (CSS px). */
const LINE = 11;
const EDGE = 8;
/** The least height of a layer that carries words, whose edges they stand clear of: more where a comma hangs under
 *  their line. */
const CLEAR = 13;
const leastFor = (text: string) => (text.includes(",") ? CLEAR + 2 : CLEAR);

type Form = (layer: Layer) => string;

/** The words of the layers thick enough to carry them, each within its own, or, for one laid down so late that it has no
 *  room, on the paper before it. They have one form and end at one edge, the rule's end or a line at which the assembly
 *  changes: the first form and edge at which the most have a place across no such line. A layer left over takes the
 *  first form with a place of its own, the last along it, which may cut such a line; one with none has no words.
 *  `forms`: a layer's words, the longest first; `bare`: what is left of them where none has room. `lines`: where the
 *  assembly changes. `measure`: the width of a text. */
export function placeWords(
  section: Section,
  layout: SectionLayout,
  { forms, bare }: { forms: readonly Form[]; bare: Form },
  lines: readonly number[],
  measure: (text: string) => number,
): LayerWords[] {
  const { scale, x0: from, x1: to } = layout;
  const last = section.releases.length - 1;
  const half = scale.step / 2;
  const top = section.layers.length - 1;
  const start = (i: number) => scale.x(section.releases[i] ?? 0) - half;
  /** The places of the releases a text covers. */
  const covered = (a: number, b: number) =>
    section.releases.flatMap((r, j) => (scale.x(r) + half > a && scale.x(r) - half < b ? [j] : []));
  type Placed = LayerWords & { a: number };
  /** Where a layer's words stand, or null. */
  const place = (i: number, form: Form, edge: number, cuts: boolean, others: readonly Placed[]): Placed | null => {
    const layer = section.layers[i];
    if (!layer) return null;
    const text = form(layer);
    const width = measure(text);
    const within = edge - width - EDGE / 2 >= start(i);
    const x = within ? edge : start(i) - EDGE;
    const a = x - width;
    if (a < from || (!cuts && lines.some((line) => line > a - 2 && line < x + 2))) return null;
    const under = covered(a, x);
    let y: number;
    if (within) {
      const upper = Math.max(...under.map((j) => layout.spanAt(i, j).top));
      const lower = Math.min(...under.map((j) => layout.spanAt(i, j).bottom));
      if (lower - upper < leastFor(text)) return null;
      y = (upper + lower) / 2;
    } else {
      const own = layout.spanAt(i, i);
      y = (own.top + own.bottom) / 2;
      if (y + LINE / 2 > Math.min(...under.map((j) => layout.spanAt(top, j).top))) return null;
    }
    const touches = others.some((w) => Math.abs(w.y - y) < LINE && a < w.x + EDGE && w.a < x + EDGE);
    return touches ? null : { release: layer.release, text, x, y, a };
  };
  const thick = section.layers.flatMap((_, i) => {
    const { top: upper, bottom: lower } = layout.spanAt(i, last);
    return lower - upper >= CLEAR ? [i] : [];
  });
  const edges = [to, ...lines.filter((x) => x > from && x < to).reverse()].map((x) => x - EDGE);
  const ends = section.releases.map((r) => scale.x(r) + half - EDGE).reverse();
  let common = { form: 0, edge: to - EDGE, words: new Map<number, Placed>() };
  for (const edge of edges)
    forms.forEach((form, k) => {
      const words = new Map<number, Placed>();
      for (const i of thick) {
        const placed = place(i, form, edge, false, [...words.values()]);
        if (placed) words.set(i, placed);
      }
      if (words.size > common.words.size) common = { form: k, edge, words };
    });
  const { words } = common;
  const tries = [...forms.slice(common.form), bare].flatMap((form) =>
    [false, true].flatMap((cuts) => ends.map((edge) => ({ form, cuts, edge }))),
  );
  for (const i of thick) {
    if (words.has(i)) continue;
    for (const { form, cuts, edge } of tries) {
      const placed = place(i, form, edge, cuts, [...words.values()]);
      if (!placed) continue;
      words.set(i, placed);
      break;
    }
  }
  return [...words.values()]
    .sort((a, b) => a.release - b.release)
    .map(({ release, text, x, y }) => ({ release, text, x, y }));
}
