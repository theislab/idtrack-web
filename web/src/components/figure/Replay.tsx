// One replay control for every figure that walks a path step by step (Explore's journey up close, Method's play): at
// rest one button; once started, Pause (or Continue), Previous and Next in one style, on one row; and one readout line
// of the step it stands on (a polite live region). Each figure keeps its own marks (a veil and a gliding ring, a lit
// thread); the controls and their words are one, so a reader who learned one replay knows the other.
import type { ReactNode } from "react";

export function ReplayControls({
  label,
  start,
  cursor,
  total,
  running,
  onPlay,
  onBack,
  onForward,
  readout,
  unit = "step",
}: {
  /** The group's name and the button's words at rest ("Replay the path"). */
  label: string;
  start: string;
  /** The step the replay stands on (null: at rest), of `total`. */
  cursor: number | null;
  total: number;
  running: boolean;
  onPlay: () => void;
  /** Previous and Next, beside Play once started; without them (Method's play, whose acts are tabs) Play stands alone. */
  onBack?: () => void;
  onForward?: () => void;
  readout: ReactNode;
  /** What one press of Previous or Next moves by, for their names ("step"; Method's play: "act"). */
  unit?: string;
}) {
  const started = running || cursor !== null;
  return (
    <div className={`replay${started ? " replay--started" : ""}`} role="group" aria-label={label}>
      <div className="replay__buttons">
        <button type="button" className="button replay__play" onClick={onPlay} aria-pressed={running}>
          {running ? "Pause" : cursor !== null && cursor < total ? "Continue" : start}
        </button>
        {started && onBack && onForward ? (
          <>
            <button
              type="button"
              className="button replay__step"
              aria-label={`Previous ${unit}`}
              disabled={cursor === null || cursor <= 0}
              onClick={onBack}
            >
              Previous
            </button>
            <button
              type="button"
              className="button replay__step"
              aria-label={`Next ${unit}`}
              disabled={cursor !== null && cursor >= total}
              onClick={onForward}
            >
              Next
            </button>
          </>
        ) : null}
      </div>
      <output className="replay__readout" aria-live="polite">
        {readout}
      </output>
    </div>
  );
}
