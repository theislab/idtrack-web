// An organism's head figure: its graph's own field as a strip (`GET /organisms/{organism}/lineages?limit=1500`, laid
// out in the page's worker), drawn as the engraved still on a 2D canvas (`createStrip` of components/explore/field.ts:
// no WebGL context), shown from the left along time once; behind it each assembly a band over the releases it serves
// (alternately shaded, a dashed hairline where the serving assembly changes). The pointer names the id under it (the
// layout's own picking); a press, or Enter, opens that id in the History tab's field, lifted, the strip becoming the
// field (the view transition's `field`). An SVG over the canvas holds the keyboard's focus: ← → along a line's
// releases, ↑ ↓ to the lines beside it. Its room is held from the first paint (160 px), so nothing below it moves.
import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import type { GraphDescription } from "../../api/types";
import { keyMove, linePath, lineWords, releaseFor, type Picked } from "../../lib/explore/lineageView";
import type { LineageLayout } from "../../lib/explore/lineageLayout";
import { organismName } from "../../lib/organismNames";
import { href, nameView, navigate, useViewName } from "../../lib/router";
import { readInks, reducedMotion, watchTheme } from "../figure/canvas";
import { createStrip, flatFrame, pickAt, type Strip } from "./field";
import { Bands } from "../figure/axis";
import { FigureNote } from "../figure/FigureNote";
import { assemblyBands } from "../figure/releases";
import { STRIP, stripScale } from "../../lib/explore/strip";

export function OrganismStrip({
  description: d,
  layout,
  width,
}: {
  description: GraphDescription;
  /** The graph's lineages laid out (null while they come: the strip's room is held, empty). */
  layout: LineageLayout | null;
  width: number;
}) {
  const box = useRef<HTMLDivElement>(null);
  const strip = useRef<Strip | null>(null);
  const named = useViewName("field");
  const scale = stripScale(d.releases, width);
  const frame = flatFrame(scale.x(scale.first), scale.x(scale.last), STRIP.INSET, STRIP.HEIGHT - STRIP.INSET);
  const sized = useRef({ width, frame });
  const [picked, setPicked] = useState<Picked | null>(null);
  const [focused, setFocused] = useState(false);

  useEffect(() => {
    const element = box.current;
    if (!element || !layout) return;
    const canvas = document.createElement("canvas");
    canvas.className = "ostrip__canvas";
    canvas.setAttribute("aria-hidden", "true");
    element.querySelector(".ostrip__bands")?.after(canvas);
    const made = createStrip(canvas, layout, { reduced: reducedMotion() });
    strip.current = made;
    // Placed before it is inked: the still is drawn once it has both.
    if (sized.current.width > 0) made.resize(sized.current.width, STRIP.HEIGHT, sized.current.frame);
    made.setColours(readInks(element));
    const stopTheme = watchTheme(() => {
      made.setColours(readInks(element));
    });
    return () => {
      stopTheme();
      made.destroy();
      canvas.remove();
      strip.current = null;
    };
  }, [layout]);

  useEffect(() => {
    sized.current = { width, frame };
    if (width > 0) strip.current?.resize(width, STRIP.HEIGHT, frame);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the frame is a function of the width and the releases
  }, [width, layout, d]);

  const n = layout?.releases.length ?? 0;
  const local = (event: { clientX: number; clientY: number }) => {
    const rect = box.current?.getBoundingClientRect();
    return rect ? { x: event.clientX - rect.left, y: event.clientY - rect.top } : { x: 0, y: 0 };
  };
  const pick = (p: { x: number; y: number }): Picked | null => {
    if (!layout) return null;
    const id = pickAt(layout, frame, p);
    if (id < 0) return null;
    const span = frame.near.x - frame.far.x || 1;
    return { id, k: Math.max(0, Math.min(n - 1, Math.round(((p.x - frame.far.x) / span) * (n - 1)))) };
  };
  // A press opens the id in the History tab's field, lifted at the release pointed at; the strip carries itself into
  // the field.
  const open = (p: Picked) => {
    const id = layout?.ids[p.id];
    if (!layout || !id) return;
    nameView(box.current, "field");
    navigate(href(`/organisms/${d.organism}`, { tab: "history", id, release: releaseFor(layout, p.id, p.k) }), {
      transition: true,
    });
  };
  const onKeyDown = (event: KeyboardEvent<SVGSVGElement>) => {
    if (!layout) return;
    const current = picked ?? middle(layout);
    if (!current) return;
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      open(current);
      return;
    }
    const next = keyMove(layout, current, event.key);
    if (next === undefined) return;
    event.preventDefault();
    if (next) setPicked(next);
  };
  const line = layout && picked ? linePath(layout, picked, frame) : null;
  const id = layout && picked ? layout.ids[picked.id] : null;
  return (
    <div
      className="ostrip"
      data-ids={layout ? String(layout.shown) : undefined}
      data-first-id={layout?.ids[0]}
      data-last-id={layout?.ids[layout.ids.length - 1]}
      ref={(element) => {
        box.current = element;
        const release = named(element);
        return () => {
          release();
          box.current = null;
        };
      }}
      onPointerMove={(event) => {
        if (event.pointerType !== "touch") setPicked(pick(local(event)));
      }}
      onPointerLeave={() => {
        if (!focused) setPicked(null);
      }}
      onPointerUp={(event) => {
        if (event.button !== 0) return;
        const hit = pick(local(event));
        if (hit) open(hit);
      }}
    >
      <svg className="ostrip__bands" width={width} height={STRIP.HEIGHT} aria-hidden="true" focusable="false">
        <Bands bands={assemblyBands(d)} scale={scale} top={0} bottom={STRIP.HEIGHT} labels={false} />
      </svg>
      <svg
        className="ostrip__layer"
        width={width}
        height={STRIP.HEIGHT}
        role="application"
        tabIndex={0}
        aria-label={`${layout ? `${String(layout.shown)} of the ${String(layout.genes)} gene ids` : "The gene ids"} of the ${organismName(d.organism)} graph, a line each over the releases. Arrow keys move along a line and between lines; Enter opens the id in the History tab.`}
        onKeyDown={onKeyDown}
        onFocus={() => {
          setFocused(true);
          if (!picked && layout) setPicked(middle(layout));
        }}
        onBlur={() => {
          setFocused(false);
          setPicked(null);
        }}
      >
        {line ? (
          <g aria-hidden="true">
            <path d={line.d} className="ostrip__line" />
            <circle cx={line.at.x} cy={line.at.y} r={4} className="ostrip__at" />
          </g>
        ) : null}
      </svg>
      <p className="visually-hidden" aria-live="polite">
        {focused && layout && picked && id
          ? `${id}, release ${String(layout.releases[picked.k] ?? "")}: ${lineWords(layout, picked.id)}`
          : ""}
      </p>
      {line && layout && picked && id ? (
        <FigureNote x={line.at.x} y={line.at.y + 12} width={width}>
          <p className="fig-note__title mono">{id}</p>
          <p>
            Release <span className="mono">{layout.releases[picked.k]}</span>
          </p>
          <p className="fig-note__quiet">{lineWords(layout, picked.id)}</p>
          <p className="fig-note__quiet">A press opens it in the History tab.</p>
        </FigureNote>
      ) : null}
    </div>
  );
}

/** The line in the middle of the graph's middle release: where the keyboard starts. */
function middle(layout: LineageLayout): Picked | null {
  const k = Math.floor((layout.releases.length - 1) / 2);
  const column = layout.columns[k] ?? new Int32Array();
  const id = column[Math.floor(column.length / 2)];
  return id === undefined ? null : { id, k };
}
