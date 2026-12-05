// The examples of the Convert page (lib/home/examples.ts), the showcase's most convoluted answers, as one plate under
// the form (components/figure/Plate.tsx). Each example is a row of the path drawing (components/path/PathDrawing.tsx,
// at `row`): its lanes, steps, splits and merges with their loose ends, links between genes and the answer, all on the plate's ONE
// elastic rule made from the union of the rows' marks (`plateRule`), drawn once under them (`PathRule`), so the three
// journeys are compared on one axis of time, their quiet runs folded behind the rule's break marks. In the plate's
// gutter, its identifier (underlined: the row is a link to its answer) and its kind. Its releases, its one claim and
// where its entry gene lies off the reference sequence are the link's name and description; the marks are the plate's
// Key. Pointing at a row or focusing it lights it (the others recede to 45 %) and opens nothing; a press opens
// its answer, its drawing carrying the view transition's `path` into the answer's. The rows are uncovered along time
// once on arrival.
import { useCallback, useEffect, useId, useMemo, useRef, useState, type MouseEvent, type RefObject } from "react";
import type { GraphDescription } from "../api/types";
import { useDrawAlong } from "../lib/drawAlong";
import type { Example } from "../lib/home/examples";
import { lineageOf } from "../lib/path/lineage";
import { plateRule } from "../lib/path/layout";
import { CONVOLUTION_WORDS } from "../lib/path/steps";
import { nameView } from "../lib/router";
import { usePhone } from "../lib/usePhone";
import { ruleSpan } from "./figure/gutter";
import { Plate } from "./figure/Plate";
import { assemblyBands } from "./figure/releases";
import { useWidth } from "./figure/useWidth";
import { pathKeyOf } from "./path/key";
import { useVocabulary } from "../lib/vocabularyContext";
import { PathDrawing, PathNames, PathRule } from "./path/PathDrawing";

/** The examples a phone shows (the most convoluted first). */
const PHONE_EXAMPLES = 2;

/** Where an example's entry gene lies off the reference sequence, in words ("Read on GRCh37 HG1287_PATCH, outside the
 *  reference sequence."), the assembly named as the graph names it; null where it lies on the reference. */
/** Where the example's entry gene lies, where that is off the reference sequence at the release read: the assembly
 *  and the region ("GRCh37 HG1287_PATCH"), or null. */
function offReferencePlace(example: Example, description: GraphDescription): string | null {
  const off = example.offReference;
  if (!off) return null;
  const assembly =
    description.assemblies.find((a) => a.assembly === off.assembly)?.name ?? `assembly ${String(off.assembly)}`;
  return `${assembly} ${off.region}`;
}

function offReferenceWords(example: Example, description: GraphDescription): string | null {
  const place = offReferencePlace(example, description);
  return place ? `Read on ${place}, outside the reference sequence.` : null;
}

/** The examples' plate. Its room is held while the showcase is on its way (nothing moves when they come); where the
 *  server gives none, none stand. `hrefOf` gives an example's answer's address (with the target the settings name),
 *  `onPick` opens it; `runWith` says the setting of the form a press keeps, or null. */
export function ConvertExamples({
  examples: all,
  waiting,
  runWith,
  description,
  hrefOf,
  onPick,
}: {
  examples: Example[];
  waiting: boolean;
  runWith: string | null;
  description: GraphDescription;
  hrefOf: (example: Example) => string;
  onPick: (example: Example) => void;
}) {
  const id = useId();
  // On a phone the two most convoluted, so that the first screen holds its six controls with the plate's Key.
  const phone = usePhone();
  const examples = useMemo(() => (phone ? all.slice(0, PHONE_EXAMPLES) : all), [all, phone]);
  const { ref, width: measured } = useWidth<HTMLDivElement>(1232);
  const width = Math.max(240, measured);
  const span = ruleSpan(width);
  const bands = useMemo(() => assemblyBands(description), [description]);
  const results = useMemo(() => examples.map((e) => e.result), [examples]);
  const lineages = useMemo(() => results.flatMap((r) => lineageOf(r) ?? []), [results]);
  // The plate's one rule: the union of the rows' marks, over the rule's place of every plate.
  const rule = useMemo(() => plateRule(lineages, "row", span.x0, span.x1, bands), [lineages, span.x0, span.x1, bands]);
  const vocabulary = useVocabulary();
  const legend = useMemo(() => pathKeyOf(results, "row", bands, vocabulary), [results, bands, vocabulary]);
  // Each row's svg, by its example's identifier: a press names it for the view transition.
  const svgs = useRef(new Map<string, SVGSVGElement>());
  const svgOf = useCallback(
    (identifier: string) => (svg: SVGSVGElement | null) => {
      if (svg) svgs.current.set(identifier, svg);
      else svgs.current.delete(identifier);
    },
    [],
  );
  const [active, setActive] = useState<string | null>(null);
  const list = useRef<HTMLUListElement>(null);
  useActiveRow(list, setActive, examples.length);
  useDrawAlong(list, rule ? `examples|${description.organism}` : null, 900);
  if (!examples.length && !waiting) return null;
  const organism = description.organism;
  const open = (event: MouseEvent, e: Example) => {
    // A link opened in another tab or window is the browser's; here the page opens it in place.
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    nameView(svgs.current.get(e.query.identifier) ?? null, "path");
    onPick(e);
  };
  return (
    <div
      ref={ref}
      className={`convert-examples${examples.length ? "" : " convert-examples--waiting"}`}
      role="group"
      aria-label="Examples from this graph's showcase"
      aria-describedby={`${id}-order`}
    >
      {/* The group is named in a few words; the order of its examples is its description. */}
      <span id={`${id}-order`} hidden>
        {`The most convoluted first: ${CONVOLUTION_WORDS}`}
      </span>
      {examples.length ? (
        <Plate
          className="convert-plate"
          legend={legend}
          claim={<>The most convoluted answers of this graph</>}
          request={`GET /api/v1/organisms/${organism}/showcase`}
          rule={rule ? <PathRule rule={rule} width={width} /> : null}
        >
          {rule ? <PathNames rule={rule} bands={bands} width={width} /> : null}
          <ul className="convert-examples__list" ref={list}>
            {examples.map((e, k) => (
              <li key={`${e.kind}-${e.query.identifier}`} data-example={e.query.identifier}>
                <a
                  className="convert-example"
                  href={hrefOf(e)}
                  aria-describedby={`${id}-${String(k)}`}
                  onClick={(event) => {
                    open(event, e);
                  }}
                >
                  <span className="convert-example__name">
                    <span className="convert-example__id mono">
                      <bdi>{e.query.identifier}</bdi>
                    </span>
                    <span className="convert-example__kind">{e.title}</span>
                    {/* Seen, not only heard: an example read off the reference sequence says where, under its kind. */}
                    {e.offReference ? (
                      <span className="convert-example__where" aria-hidden="true">
                        on {offReferencePlace(e, description)}
                      </span>
                    ) : null}
                  </span>
                  <span className="convert-example__figure" aria-hidden="true">
                    <PathDrawing
                      result={e.result}
                      scale="row"
                      width={width}
                      gutter
                      {...(rule ? { shared: rule } : {})}
                      bands={bands}
                      dimmed={active !== null && active !== e.query.identifier}
                      svgRef={svgOf(e.query.identifier)}
                    />
                  </span>
                  <span className="visually-hidden">{`: read at release ${String(e.from)}, answered at release ${String(e.to)}`}</span>
                </a>
                <span id={`${id}-${String(k)}`} hidden>
                  {[`${e.claim}.`, offReferenceWords(e, description), runWith].filter(Boolean).join(" ")}
                </span>
              </li>
            ))}
          </ul>
        </Plate>
      ) : null}
    </div>
  );
}

/** The row pointed at or in focus (its identifier), or null: it is lit, the others recede; nothing opens. */
function useActiveRow(
  list: RefObject<HTMLUListElement | null>,
  setActive: (identifier: string | null) => void,
  rows: number,
): void {
  useEffect(() => {
    const element = list.current;
    if (!element) return;
    const enter = (event: Event) => {
      setActive((event.target as Element).closest("[data-example]")?.getAttribute("data-example") ?? null);
    };
    const leave = (event: Event) => {
      const next = (event as FocusEvent | PointerEvent).relatedTarget;
      if (next instanceof Element && next.closest("[data-example]")) return;
      setActive(null);
    };
    element.addEventListener("pointerover", enter);
    element.addEventListener("focusin", enter);
    element.addEventListener("pointerleave", leave);
    element.addEventListener("focusout", leave);
    return () => {
      element.removeEventListener("pointerover", enter);
      element.removeEventListener("focusin", enter);
      element.removeEventListener("pointerleave", leave);
      element.removeEventListener("focusout", leave);
    };
  }, [list, setActive, rows]);
}
