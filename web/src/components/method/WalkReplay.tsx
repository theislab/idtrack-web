// The controls of a walk's replay on the Method page (lib/method/useReplay.ts): the site's one replay control
// (components/figure/Replay.tsx), the step it stands on written out beside it.
import type { Replay } from "../../lib/method/useReplay";
import { ReplayControls as Controls } from "../figure/Replay";

export function ReplayControls({ replay, total, readout }: { replay: Replay; total: number; readout: string }) {
  return (
    <Controls
      label="Replay the walk"
      start="Replay the walk"
      cursor={replay.cursor}
      total={total}
      running={replay.running}
      onPlay={replay.play}
      onBack={replay.back}
      onForward={replay.forward}
      readout={readout}
    />
  );
}
