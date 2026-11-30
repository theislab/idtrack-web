// The names of a figure's assemblies (DESIGN.md, "The figure grammar", one mark of an assembly): one row, one rule at
// every width, for the SVG figures (`Bands`) and the waiting answer's axis alike.
import { placeLabels, textWidth, type LabelRequest, type PlacedLabel } from "./labels";
import { bandRange, shortNames, type Band, type ReleaseScale } from "./releases";

/** The names of a figure's assemblies on one row, by the rule of `Bands` (axis.tsx): the current (last) assembly
 *  first, then the first, then the others in order; each from its hairline, in the first form that ends 4 px before
 *  the next hairline; the current in its shortest form past it where no form fits. The first (it has no hairline) is
 *  named only where a form fits before the next hairline: no name lies across another assembly's hairline. */
export function assemblyNames(
  bands: readonly Band[],
  scale: ReleaseScale,
  view: [number, number],
  ranges = true,
): Map<string, PlacedLabel> {
  const [v0, v1] = view;
  const short = shortNames(bands.map((b) => b.name));
  const last = bands.length - 1;
  const requests: LabelRequest[] = [];
  const order = [last, 0, ...bands.map((_, i) => i).filter((i) => i !== 0 && i !== last)].filter(
    (i, n, all) => i >= 0 && all.indexOf(i) === n,
  );
  for (const i of order) {
    const band = bands[i];
    if (!band) continue;
    const left = Math.max(v0, scale.x(band.first - 0.5));
    const right = Math.min(v1, scale.x(band.last + 0.5));
    if (right <= left) continue;
    const anchor = i === 0 ? left : left + 4;
    const name = band.name;
    const forms = [...(ranges ? [`${name} ${bandRange(band)}`] : []), name, short.get(name) ?? name].filter(
      (f, k, all) => all.indexOf(f) === k,
    );
    const kept = i === last;
    const room = right - 4;
    const fitting = forms.filter((f) => anchor + textWidth(f) <= room);
    const chosen = fitting.length ? fitting : kept ? [forms[forms.length - 1] ?? name] : [];
    if (!chosen.length) continue;
    requests.push({
      key: `${band.assembly}-${band.first}`,
      anchor,
      forms: chosen,
      align: "start",
      rows: ["names"],
      bounds: [anchor, kept && !fitting.length ? v1 : room],
    });
  }
  return placeLabels(requests, { bounds: [v0, v1], gap: 8 });
}
