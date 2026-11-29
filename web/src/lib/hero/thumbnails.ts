// The picture menu's thumbnails (components/shell/HeroMenu.tsx): the stills of the graph in view, drawn small on 2D
// canvases (never a WebGL context: the page holds at most one) from the requests the home makes (the lineages at the
// size the server holds ready for a phone, the history), once a page session by organism and theme, and only once the
// menu is opened. The lineages' thumbnail is the field's strip (`createStrip`), the rings' the rings' still
// (`ringsStill`); the cords keep the sketch of their drawing (their renderer has no still of its own outside WebGL).
import { useEffect, useState } from "react";
import { api } from "../../api/client";
import type { GraphDescription } from "../../api/types";
import { assemblyBands } from "../../components/figure/releases";
import type { HeroChoice } from "./choice";

/** The size of a thumbnail (CSS px), as the menu's sketches stand. */
export const THUMB = { width: 44, height: 28 } as const;

/** The ids of the lineages' thumbnail: the size the server holds ready for a phone. */
const LIMIT = 1_500;

const made = new Map<string, Promise<Partial<Record<HeroChoice, string>>>>();

/** A canvas of the thumbnail's size, off the page, drawn by `draw` and read once it says it is done. */
function still(draw: (canvas: HTMLCanvasElement, done: () => void) => () => void): Promise<string> {
  return new Promise((resolve) => {
    const canvas = document.createElement("canvas");
    let stop: () => void = () => undefined;
    const done = () => {
      resolve(canvas.toDataURL("image/png"));
      stop();
    };
    stop = draw(canvas, done);
  });
}

/** The thumbnails of a graph; the renderers' code is asked for only here (never in the masthead's first paint). */
async function thumbnailsOf(description: GraphDescription) {
  const [{ readInks }, { createStrip, flatFrame }, { ringsOf, ringsStill }, { loadLineageLayout }] = await Promise.all([
    import("../../components/hero/canvas"),
    import("../../components/hero/field"),
    import("../../components/hero/rings"),
    import("./lineageLoad"),
  ]);
  const organism = description.organism;
  const signal = new AbortController().signal;
  const eras = assemblyBands(description)
    .slice(1)
    .map((b) => b.first);
  const inks = readInks(document.documentElement);
  const [layout, history] = await Promise.all([
    loadLineageLayout(organism, LIMIT, eras, signal, false).then((a) => a.data),
    api.history(organism, { signal }).then((a) => a.data),
  ]);
  const lineages = await still((canvas, done) => {
    const strip = createStrip(canvas, layout, { reduced: true, painted: done });
    strip.setColours(inks);
    strip.resize(THUMB.width, THUMB.height, flatFrame(1, THUMB.width - 1, 2, THUMB.height - 2));
    return () => {
      strip.destroy();
    };
  });
  const model = ringsOf(history, assemblyBands(description));
  // The whole disc, centred in the thumbnail (no words to keep clear of).
  const r = THUMB.height / 2 - 1;
  const place = {
    form: "disc" as const,
    cx: THUMB.width / 2,
    cy: THUMB.height / 2,
    inner: r * 0.14,
    outer: r,
    horizon: null,
  };
  const rings = await still((canvas, done) => ringsStill(canvas, model, place, inks, THUMB, done));
  return { lineages, rings };
}

/** The thumbnails of the graph in view once `open` (undefined for a picture without one), in the theme in force when
 *  the menu opened. */
export function useThumbnails(
  description: GraphDescription | null,
  open: boolean,
): Partial<Record<HeroChoice, string>> {
  const [shown, setShown] = useState<{ organism: string; urls: Partial<Record<HeroChoice, string>> } | null>(null);
  useEffect(() => {
    if (!open || !description) return;
    let live = true;
    const key = `${description.organism}|${document.documentElement.getAttribute("data-theme") ?? ""}`;
    let promise = made.get(key);
    if (!promise) {
      promise = thumbnailsOf(description).catch(() => ({}));
      made.set(key, promise);
    }
    void promise.then((urls) => {
      if (live) setShown({ organism: description.organism, urls });
    });
    return () => {
      live = false;
    };
  }, [open, description]);
  return shown && shown.organism === description?.organism ? shown.urls : {};
}
