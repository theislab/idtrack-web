// The controls of a walk's replay on the Method page (lib/method/useReplay.ts): at rest one button that starts it; once
// it has started, a step back and a step on beside it, and the step it stands on written out (a polite live region,
// present from the first so that what it says once the replay starts is announced).
import type { Replay } from "../../lib/method/useReplay";

export function ReplayControls({ replay, total, readout }: { replay: Replay; total: number; readout: string }) {
  const { cursor, running } = replay;
  const started = running || cursor !== null;
  return (
    <div className="stage-replay" role="group" aria-label="Replay the walk">
      <button
        type="button"
        className="button button--secondary stage-replay__play"
        onClick={replay.play}
        aria-pressed={running}
      >
        {running ? "Pause" : cursor !== null && cursor < total ? "Continue" : "Replay the walk"}
      </button>
      {started ? (
        <>
          <button
            type="button"
            className="button button--quiet stage-replay__step"
            disabled={cursor === null || cursor <= 0}
            onClick={replay.back}
          >
            Previous step
          </button>
          <button
            type="button"
            className="button button--quiet stage-replay__step"
            disabled={cursor !== null && cursor >= total}
            onClick={replay.forward}
          >
            Next step
          </button>
        </>
      ) : null}
      <output className="stage-replay__readout mono" aria-live="polite">
        {readout}
      </output>
    </div>
  );
}
