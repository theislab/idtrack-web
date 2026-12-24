// The wait for another page (lib/router.ts): the page in view stands until the one asked for can be drawn, and the
// masthead's light says that something is on its way. Where that lasts, one line under the masthead says what.
import { useTurnAsked } from "../../lib/router";
import { useQuiet } from "../../lib/waits";

export function TurnWait() {
  const quiet = useQuiet(useTurnAsked());
  return (
    <div className="turn-wait">
      {quiet ? (
        <div className="turn-wait__line" role="status">
          <p>The page you asked for is still on its way.</p>
        </div>
      ) : null}
    </div>
  );
}
