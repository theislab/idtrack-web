// What to weigh beside an answer: a line for each note of IDTrack that the lines above do not already say, a warning
// with its triangle, a fact with its dot.
import type { Weighed as Line } from "../../lib/answer/words";
import { BoundHere, EvidenceGlyph } from "../Evidence";
import { Said } from "./Said";

export function Weighed({ lines, organism, label }: { lines: readonly Line[]; organism: string; label: string }) {
  if (!lines.length) return null;
  return (
    <ul className="weighed" aria-label={label}>
      {lines.map((line) => (
        <li key={line.code} className="weighed__line">
          <EvidenceGlyph tone={line.tone} />
          <p>
            <strong className="weighed__lead">
              {line.tone === "warning" ? <span className="visually-hidden">Warning: </span> : null}
              {line.lead}.
            </strong>{" "}
            <Said said={line.text} organism={organism} />
            <BoundHere code={line.code} />
          </p>
        </li>
      ))}
    </ul>
  );
}
