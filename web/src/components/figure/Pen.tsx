// The pen's layer (usePen.ts): the light, the wet ink behind it and the ring it leaves at the end, drawn as a figure's
// last child so that it passes over every mark. At rest nothing of it shows; a draw moves and shows it. In light the
// light is a 7 px disc of the accent with a 3 px halo of the paper; in dark a white disc with a 16 px glow of the
// accent (tokens.css, `--pen`, `--pen-halo`, `--pen-glow`). Forced colours and reduced motion never draw it.
export function Pen() {
  return (
    <g className="pen" data-pen-layer="" aria-hidden="true">
      <path className="pen__wet" d="M0,0" />
      <circle className="pen__ring" r={5} />
      <g className="pen__light">
        <circle className="pen__glow" r={8} />
        <circle className="pen__disc" r={3.5} />
      </g>
    </g>
  );
}
